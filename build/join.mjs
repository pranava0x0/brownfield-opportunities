#!/usr/bin/env node
// Join declared layers onto sites and write docs/data/<output>.json.
//
//   node build/join.mjs --list
//   node build/join.mjs rail-network              one output
//   node build/join.mjs all                       every output
//   node build/join.mjs population --limit 500    trial run (never overwrites docs/data)
//   --points corpus|overlays|all   other points than the output's own (trial run)
//   --verify 40     recheck 40 random sites per distance by brute force
//   --refresh       ignore the disk cache
//
// Exit 1 if any layer failed. An output with a failed layer is not written, so
// a bad source never blanks good data on disk.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {Fetcher} from "./fetch.mjs";
import {PointIndex, SegmentIndex, haversineMi, pointInRings, validCoord, vectorSegmentMi} from "./geo.mjs";
import {LAYERS, OUTPUTS} from "./layers.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "docs", "data");
const TRIAL_DIR = path.join(ROOT, "data", "cache", "join-preview");
const POLYGON_BATCH = 200;
const log = (...a) => console.error(...a);
const secs = t => `${((performance.now() - t) / 1000).toFixed(1)} s`;
const round1 = v => Math.round(v * 10) / 10;

export function loadPoints(which) {
  const read = f => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
  const corpus = () => ["sites.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json"].flatMap(f => read(f).sites);
  const DOE = {hanford: "WA", srs: "SC", portsmouth: "OH", paducah: "KY", wipp: "NM"};
  // Curated files: the file's own id behind a prefix that names the set.
  const curated = (rows, program, prefix, state) => rows.filter(s => validCoord(s.lat, s.lon)).map(s => ({id: `${prefix}-${s.id}`, program, name: s.name, state: s.state || state, lat: s.lat, lon: s.lon}));
  const overlays = () => [
    ...read("coal-plants.json").plants.map(s => ({...s, program: "coal"})),
    ...read("retired-industrial.json").sites.map(s => ({...s, program: "industry"})),
    ...curated(read("ap1000-sites.json").sites, "military", "MIL"),
    ...curated(read("nuclear-civilian-sites.json").sites, "nuclear", "NPP"),
    ...Object.entries(DOE).flatMap(([f, state]) => curated(read(`${f}-e2e.json`).parcels, "doe", "DOE", state)),
  ];
  const points = {corpus, overlays, all: () => [...corpus(), ...overlays()]}[which]?.();
  if (!points) throw new Error(`--points must be corpus, overlays or all, not "${which}"`);
  const ids = new Set(points.map(p => p.id));
  if (ids.size !== points.length) throw new Error(`${points.length - ids.size} duplicate site ids`);
  return points;
}

/** Fetch a line or point layer and index it. */
export async function loadLayer(layer, fetcher) {
  const attrs = [], lats = [], lons = [], lines = layer.kind === "line" ? new SegmentIndex() : null;
  let fetched = 0, oldest = null, lastEdit = null;
  const add = (a, place) => { const kept = layer.attrs ? layer.attrs(a) : a; if (kept) { place(attrs.length); attrs.push(kept); } };
  if (layer.load) {
    const src = await layer.load({fetcher});
    fetched = src.fetched ?? src.features.length; oldest = src.retrievedAt; lastEdit = src.lastEdit || null;
    for (const f of src.features) add(f.attrs, () => { lats.push(f.lat); lons.push(f.lon); });
  } else {
    const info = await fetcher.describe(layer.url, layer.where);
    lastEdit = info.lastEdit;
    for await (const {features, retrievedAt} of fetcher.layerPages(layer, info)) {
      fetched += features.length;
      if (!oldest || retrievedAt < oldest) oldest = retrievedAt;
      for (const {attributes, geometry} of features) {
        if (lines ? !geometry?.paths : !validCoord(geometry?.y, geometry?.x)) continue;
        add(attributes, lines ? n => { for (const p of geometry.paths) lines.addPath(p, n); } : () => { lats.push(geometry.y); lons.push(geometry.x); });
      }
    }
  }
  if (!attrs.length) throw new Error(`${layer.title}: no usable features`);
  return {attrs, index: lines ? lines.build() : new PointIndex(lats, lons), meta: {feature_count: fetched, retrieved_at: oldest, data_last_edit: lastEdit}};
}

/** Fields one line/point layer gives one site. */
export function factsFor(site, layer, {attrs, index}) {
  const out = {};
  for (const fact of layer.facts) {
    if (fact.applies && !fact.applies(site)) continue;
    if (fact.withinMi) {
      if (index.nearest(site.lat, site.lon, {maxMi: fact.nearMi})) Object.assign(out, fact.write(index.sumWithin(site.lat, site.lon, fact.withinMi, fact.weights ||= attrs.map(fact.weight))));
      continue;
    }
    const hit = index.nearest(site.lat, site.lon, {maxMi: fact.maxMi, accept: acceptor(fact, site, {attrs, index})});
    if (hit) Object.assign(out, fact.write(round1(hit.mi), attrs[hit.feat]));
  }
  return out;
}

function acceptor({accept, skip}, site, {attrs, index}) {
  if (!accept && !skip) return null;
  return i => (!accept || accept(attrs[i])) && !(skip && skip(attrs[i], site, () => haversineMi(site.lat, site.lon, index.lat[i], index.lon[i])));
}

/** Point-in-polygon facts, asking the service about batches of nearby sites. */
export async function polygonFacts(points, layer, fetcher) {
  const out = new Map(), seen = new Set();
  let oldest = null, boundary = 0;
  const usable = points.filter(p => validCoord(p.lat, p.lon)).sort((a, b) => morton(a) - morton(b));
  const {lastEdit, count} = await fetcher.describe(layer.url, layer.where);
  // Without this a query that matches nothing (a renamed field value) would write "no" for every site.
  if (!count) throw new Error(`no features match ${layer.where || "the layer"} on ${layer.url}`);
  for (let i = 0; i < usable.length; i += POLYGON_BATCH) {
    const batch = usable.slice(i, i + POLYGON_BATCH);
    const {features, retrievedAt} = await fetcher.polygonsAt(layer, batch.map(p => [p.lon, p.lat]));
    if (!oldest || retrievedAt < oldest) oldest = retrievedAt;
    const units = features.filter(f => f.geometry?.rings).map(f => ({a: layer.attrs(f.attributes), rings: f.geometry.rings, box: bounds(f.geometry.rings), hits: 0}));
    for (const p of batch) {
      const inside = units.filter(({box, rings}) => p.lon >= box[0] && p.lon <= box[2] && p.lat >= box[1] && p.lat <= box[3] && pointInRings(p.lon, p.lat, rings));
      for (const u of inside) u.hits++;
      out.set(p.id, layer.write(inside.map(u => u.a).sort(layer.prefer)[0] || null));
    }
    for (const u of units) { seen.add(JSON.stringify([u.a, u.box])); if (!u.hits) boundary++; }
  }
  if (boundary) log(`  ${boundary} returned polygons touch no site point after the exact test`);
  return {facts: out, meta: {feature_count: seen.size, retrieved_at: oldest, data_last_edit: lastEdit}};
}

function morton({lat, lon}) {
  const x = Math.floor((lon + 180) / 360 * 65535), y = Math.floor((lat + 90) / 180 * 65535);
  let m = 0;
  for (let b = 15; b >= 0; b--) m = m * 4 + ((y >> b) & 1) * 2 + ((x >> b) & 1);
  return m;
}

function bounds(rings) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) for (const [x, y] of r) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return b;
}

/** One record per point, always: a site with nothing in reach is {id, program}. */
export function buildRecords(points, factSources) {
  return points.map(p => {
    const rec = {id: p.id, program: p.program};
    for (const facts of factSources) for (const [k, v] of Object.entries(facts(p) || {})) if (v != null && v !== "") rec[k] = v;
    return rec;
  });
}

/** Largest distance error a verified output may carry: twice the rounding of a stored tenth of a mile. */
export const VERIFY_TOLERANCE_MI = 0.1;

/** Re-measure a sample over every raw feature, without the index or its math. Returns the facts that disagree. */
export function verify(points, records, layer, loaded, n) {
  const {index, attrs} = loaded, byId = new Map(records.map(r => [r.id, r])), bad = [];
  for (const fact of layer.facts.filter(f => !f.withinMi)) {
    const field = Object.keys(fact.write(1, attrs[0]))[0];
    let worst = 0, missed = 0;
    const sample = shuffled(points.filter(p => validCoord(p.lat, p.lon))).slice(0, n);
    for (const p of sample) {
      const accept = acceptor(fact, p, loaded);
      let best = Infinity;
      if (layer.kind === "line") {
        for (let i = 0; i < index.seg.length; i++) {
          if (accept && !accept(index.feat[i])) continue;
          const v = index.seg[i];
          best = Math.min(best, vectorSegmentMi(p.lat, p.lon, index.lat[v], index.lon[v], index.lat[v + 1], index.lon[v + 1]));
        }
      } else for (let i = 0; i < index.size; i++) if (!accept || accept(i)) best = Math.min(best, vectorSegmentMi(p.lat, p.lon, index.lat[i], index.lon[i], index.lat[i], index.lon[i]));
      const got = byId.get(p.id)[field];
      if ((got == null) !== (best > fact.maxMi)) { if (Math.abs(best - fact.maxMi) > VERIFY_TOLERANCE_MI) missed++; }   // at the limit, rounding decides
      else if (got != null) worst = Math.max(worst, Math.abs(got - best));
    }
    log(`  verify ${field}: ${sample.length} sites, max |stored - brute force| ${worst.toFixed(3)} mi (0.05 is rounding), ${missed} present/absent mismatches`);
    if (missed || worst > VERIFY_TOLERANCE_MI) bad.push(field);
  }
  return bad;
}

function shuffled(a, seed = 20261227) {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = Math.floor(seed / 2147483648 * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

async function run(keys, opt) {
  const fetcher = new Fetcher({refresh: opt.refresh, log});
  const sources = new Map(); // layer key -> promise, shared between outputs
  const wanted = [...new Set(keys.flatMap(k => OUTPUTS[k].layers))].filter(k => LAYERS[k].kind !== "polygon");
  for (const k of wanted) {
    const t = performance.now();
    const p = loadLayer(LAYERS[k], fetcher).then(s => { log(`${k}: ${s.meta.feature_count} features, ${s.index.size} index items, ${secs(t)}`); return s; });
    p.catch(() => {}); sources.set(k, p);
  }
  const failed = [];
  for (const key of keys) {
    const t = performance.now(), def = OUTPUTS[key];
    let points = loadPoints(opt.points || def.points);
    const trial = Boolean(opt.limit) || (opt.points && opt.points !== def.points);
    if (opt.limit) points = shuffled(points).slice(0, opt.limit);
    const parts = [], meta = {};
    let ok = true;
    for (const lk of def.layers) {
      const layer = LAYERS[lk];
      try {
        const src = layer.kind === "polygon" ? await polygonFacts(points, layer, fetcher) : await sources.get(lk);
        parts.push({layer, src, facts: src.facts ? p => src.facts.get(p.id) : p => (validCoord(p.lat, p.lon) ? factsFor(p, layer, src) : null)});
        const maxMi = Math.max(0, ...(layer.facts || []).map(f => f.maxMi || 0));
        meta[lk] = Object.fromEntries(Object.entries({title: layer.title, source_url: layer.url, where: layer.where, ...src.meta, max_mi: maxMi || null, note: layer.note}).filter(([, v]) => v != null));
      } catch (e) { ok = false; failed.push(`${key}/${lk}`); log(`FAILED ${key}/${lk}: ${e.message}`); }
    }
    if (!ok) { log(`${key}: not written`); continue; }
    const tj = performance.now();
    const records = buildRecords(points, parts.map(p => p.facts));
    const joinTime = secs(tj);
    if (opt.verify) {
      const bad = parts.filter(({layer}) => layer.kind !== "polygon").flatMap(({layer, src}) => verify(points, records, layer, src, opt.verify));
      if (bad.length) { failed.push(...bad.map(f => `${key}/verify ${f}`)); log(`${key}: not written, the brute-force check disagrees on ${bad.join(", ")}`); continue; }
    }
    const titles = def.layers.map(k => LAYERS[k].title);
    const file = path.join(trial ? TRIAL_DIR : DATA, `${key}.json`);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, JSON.stringify({generated_at: new Date().toISOString().replace(/\.\d+Z/, "Z"), source: titles.join("; "), source_url: LAYERS[def.layers[0]].url, source_metadata: meta, count: records.length, sites: records}));
    log(`${path.relative(ROOT, file)}: ${records.length} records, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB, joined in ${joinTime}, total ${secs(t)}`);
    const cover = {};
    for (const r of records) for (const k of Object.keys(r)) if (k !== "id" && k !== "program") cover[k] = (cover[k] || 0) + 1;
    for (const [k, n] of Object.entries(cover)) log(`  ${k.padEnd(28)} ${String(n).padStart(6)}  ${(100 * n / records.length).toFixed(1)}%`);
  }
  log(`${fetcher.requests} requests, ${fetcher.hits} cache hits`);
  if (failed.length) { log(`Failed: ${failed.join(", ")}`); process.exitCode = 1; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {values, positionals} = parseArgs({allowPositionals: true, options: {list: {type: "boolean"}, points: {type: "string"}, limit: {type: "string"}, verify: {type: "string"}, refresh: {type: "boolean", default: false}}});
  const keys = positionals.includes("all") ? Object.keys(OUTPUTS) : positionals;
  const unknown = keys.filter(k => !OUTPUTS[k]);
  if (values.list) for (const [k, o] of Object.entries(OUTPUTS)) console.log(`${k} (${o.points})\n${o.layers.map(l => `  ${l}: ${LAYERS[l].title}`).join("\n")}`);
  else if (!keys.length || unknown.length) { console.error(`${unknown.length ? `Unknown output: ${unknown.join(", ")}. ` : ""}Usage: node build/join.mjs <${Object.keys(OUTPUTS).join("|")}|all> [--points corpus|overlays|all] [--limit N] [--verify N] [--refresh] | --list`); process.exitCode = 2; }
  else await run(keys, {...values, limit: Number(values.limit) || 0, verify: Number(values.verify) || 0});
}
