// Cached, throttled, retried HTTP for the layer build.
//
// One request at a time per host with a minimum gap, backoff from 10 s on
// 429/5xx, and every good response stored under data/cache/layers/. A bad
// response is never cached.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {fileURLToPath} from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CACHE_DIR = path.join(ROOT, "data", "cache", "layers");
const USER_AGENT = "BrownfieldOpportunities/1.0 (research; static public atlas build)";
const HOST_GAP_MS = {"www.peeringdb.com": 3000};
const TIMEOUT_MS = 180_000;
const TRIES = 6;

export class ArcGISError extends Error {
  constructor(error, url) {
    super(`ArcGIS error ${error.code}: ${error.message} ${(error.details || []).join("; ")} (${url})`);
    this.code = error.code;
  }
}

/** ArcGIS reports failures with HTTP 200 and an `error` object. */
export function assertArcGIS(json, url = "") {
  if (json?.error) throw new ArcGISError(json.error, url);
  return json;
}

const transient = e => e.transient || (e instanceof ArcGISError && (e.code === 429 || e.code >= 500));

export class Fetcher {
  constructor({cacheDir = CACHE_DIR, refresh = false, fetchImpl = fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), gapMs = 1500, log = () => {}} = {}) {
    Object.assign(this, {cacheDir, refresh, fetchImpl, sleep, gapMs, log});
    this.hosts = new Map(); this.requests = 0; this.hits = 0;
  }

  /** GET (or POST when `form` is given) -> {data, retrievedAt}. `check` throws on a bad body. */
  async get(url, {as = "json", form = null, check = null} = {}) {
    const body = form && new URLSearchParams(form).toString();
    const u = new URL(url);
    const file = path.join(this.cacheDir, u.host, crypto.createHash("sha1").update(`${url}\n${body || ""}`).digest("hex") + ".gz");
    if (!this.refresh && fs.existsSync(file)) {
      this.hits++;
      const raw = zlib.gunzipSync(fs.readFileSync(file)), nl = raw.indexOf(10);
      return {data: decode(raw.subarray(nl + 1), as), retrievedAt: JSON.parse(raw.subarray(0, nl)).retrieved_at};
    }
    const prev = this.hosts.get(u.host) || Promise.resolve();
    const job = prev.catch(() => {}).then(() => this.#attempt(url, u.host, body, as, check));
    this.hosts.set(u.host, job);
    const {raw, data} = await job, retrievedAt = new Date().toISOString();
    fs.mkdirSync(path.dirname(file), {recursive: true});
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, zlib.gzipSync(Buffer.concat([Buffer.from(JSON.stringify({url, retrieved_at: retrievedAt}) + "\n"), raw])));
    fs.renameSync(tmp, file);
    return {data, retrievedAt};
  }

  async #attempt(url, host, body, as, check) {
    for (let n = 0; ; n++) {
      let wait = 10_000 * 2 ** n;
      try {
        this.requests++;
        const res = await this.fetchImpl(url, {
          method: body ? "POST" : "GET", body: body || undefined, signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {"User-Agent": USER_AGENT, ...(body && {"Content-Type": "application/x-www-form-urlencoded"})},
        }).catch(e => { throw Object.assign(new Error(`${host}: ${e.cause?.message || e.message}`), {transient: true}); });
        if (!res.ok) {
          const after = Number(res.headers.get("retry-after"));
          if (after > 0) wait = Math.max(wait, Math.min(after, 900) * 1000);
          throw Object.assign(new Error(`HTTP ${res.status} from ${url}`), {transient: res.status === 429 || res.status >= 500});
        }
        let raw, data;
        try { raw = Buffer.from(await res.arrayBuffer()); data = decode(raw, as); }
        catch (e) { throw Object.assign(new Error(`Unreadable response from ${url}: ${e.message}`), {transient: true}); }
        check?.(data, url);
        return {raw, data};
      } catch (e) {
        if (!transient(e) || n + 1 >= TRIES) throw e;
        this.log(`${e.message}; retrying in ${wait / 1000} s`);
        await this.sleep(wait);
      } finally {
        await this.sleep(HOST_GAP_MS[host] || this.gapMs);
      }
    }
  }

  arcgis(url, params) {
    return this.get(url, {form: {...params, f: "json"}, check: assertArcGIS});
  }

  /** Layer facts needed to page it: object id field, count, last edit, paging support. */
  async describe(url, where = "1=1") {
    const {data: m} = await this.get(`${url}?f=json`, {check: assertArcGIS});
    const oid = m.objectIdField || m.fields?.find(f => f.type === "esriFieldTypeOID")?.name;
    if (!oid) throw new Error(`No object id field on ${url}`);
    const {data: c} = await this.arcgis(`${url}/query`, {where, returnCountOnly: "true"});
    const edit = m.editingInfo?.dataLastEditDate || m.editingInfo?.lastEditDate;
    return {oid, count: c.count, maxRecordCount: m.maxRecordCount || 1000, paged: m.advancedQueryCapabilities?.supportsPagination === true, lastEdit: edit ? new Date(edit).toISOString() : null};
  }

  /** Yields {features, retrievedAt} per page. Throws unless exactly the advertised
   *  number of distinct features arrives. */
  async *layerPages({url, where = "1=1", outFields = [], pageSize = 1000}, info) {
    const size = Math.min(pageSize, info.maxRecordCount), seen = new Set();
    const base = {outFields: [...new Set([info.oid, ...outFields])].join(","), returnGeometry: "true", outSR: "4326", geometryPrecision: "5"};
    const take = features => {
      for (const f of features) {
        const id = f.attributes?.[info.oid];
        if (id == null || seen.has(id)) throw new Error(`Repeated or missing object id ${id} from ${url}`);
        seen.add(id);
      }
    };
    if (info.paged) {
      for (let offset = 0; ;) {
        const {data, retrievedAt} = await this.arcgis(`${url}/query`, {...base, where, orderByFields: info.oid, resultOffset: String(offset), resultRecordCount: String(size)});
        take(data.features); offset += data.features.length;
        if (data.features.length) yield {features: data.features, retrievedAt};
        if (!data.features.length || offset >= info.count) break;
      }
    } else {
      const {data} = await this.arcgis(`${url}/query`, {where, returnIdsOnly: "true"});
      const ids = (data.objectIds || []).sort((a, b) => a - b);
      for (let i = 0; i < ids.length; i += size) {
        const page = await this.arcgis(`${url}/query`, {...base, objectIds: ids.slice(i, i + size).join(",")});
        take(page.data.features); yield {features: page.data.features, retrievedAt: page.retrievedAt};
      }
    }
    if (seen.size !== info.count) throw new Error(`Incomplete layer ${url}: expected ${info.count}, got ${seen.size}`);
  }

  /** Polygons (attributes + rings) containing or touching any of `points` ([lon, lat]). */
  async polygonsAt({url, where, outFields}, points) {
    const {data, retrievedAt} = await this.arcgis(`${url}/query`, {
      where, outFields: outFields.join(","), returnGeometry: "true", outSR: "4326", inSR: "4326", geometryPrecision: "6",
      geometry: JSON.stringify({points, spatialReference: {wkid: 4326}}), geometryType: "esriGeometryMultipoint", spatialRel: "esriSpatialRelIntersects",
    });
    if (!data.exceededTransferLimit) return {features: data.features, retrievedAt};
    if (points.length === 1) throw new Error(`Transfer limit exceeded for a single point at ${url}`);
    const mid = points.length >> 1;
    const a = await this.polygonsAt({url, where, outFields}, points.slice(0, mid)), b = await this.polygonsAt({url, where, outFields}, points.slice(mid));
    return {features: [...a.features, ...b.features], retrievedAt: a.retrievedAt};
  }
}

function decode(raw, as) {
  if (as === "buffer") return raw;
  const text = raw.toString("utf8").replace(/^\uFEFF/, "");
  return as === "json" ? JSON.parse(text) : text;
}

/** Rows of an XLSX workbook's first sheet as arrays of strings/numbers. */
export function xlsxRows(buf) {
  const files = {};
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("Not an XLSX file");
  for (let i = 0, p = buf.readUInt32LE(eocd + 16); i < buf.readUInt16LE(eocd + 10); i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (/sharedStrings\.xml$|sheet1\.xml$/.test(name)) {
      const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), body = buf.subarray(from, from + size);
      files[path.basename(name)] = (method ? zlib.inflateRawSync(body) : body).toString("utf8");
    }
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  const plain = s => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const strings = [...(files["sharedStrings.xml"] || "").matchAll(/<si>(.*?)<\/si>/gs)].map(m => plain(m[1]));
  return [...files["sheet1.xml"].matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(([, row]) => {
    const out = [];
    for (const [, ref, attrs, v] of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:.*?<v>(.*?)<\/v>)?.*?<\/c>/gs)) {
      const col = [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      out[col] = v == null ? null : /t="s"/.test(attrs) ? strings[+v] : /t="str"/.test(attrs) ? plain(v) : +v;
    }
    return out;
  });
}
