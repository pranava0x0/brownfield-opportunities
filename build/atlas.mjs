// Build the files the site loads, from the connector outputs in docs/data.
//
//   docs/a/manifest.json      counts, use list, column layout, source dates
//   docs/a/geo.bin            position, kind, state and cleanup band of every site (gzip)
//   docs/a/facts.bin          every fact a use reads, one column each (gzip)
//   docs/a/rank/<use>.json    funnel, first rows of the ranked and open lists
//   docs/a/rank/<use>.bin     one byte per site: verdict and the gate that decided it (gzip)
//   docs/a/topic/<group>.json  reference tables of a use group (build/topics.mjs)
//   docs/a/points.json         points for the reference maps and the map's plant layers (build/map_points.mjs)
//   docs/a/place/<ST>.json    best reuse of every site in one state (build/places.mjs)
//   docs/a/audit.json         today's verdicts beside plants opened since 2022 (build/outcome_audit.mjs)
//   docs/a/years.json         sites with a run of dated pictures (build/photo_years.mjs)
//   docs/a/index.json         id, name and town of every site, for search and lists
//   docs/a/detail/<xx>.json   everything on record for the sites in one of 1,024 groups
//
// Run: node build/atlas.mjs            (writes docs/a)
//      node build/atlas.mjs --check    (fails if docs/a is out of date)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import {ROOT, loadCorpus, BANDS, programLabel, PROGRAMS, read, exists, isMain} from "./corpus.mjs";
import {rankUse, factsUsed, factorOf, isNum, missingRequirements, tieOrder, TOP_N, MAIN_N, WEIGHTINGS, SEED, VERSION} from "../docs/engine/engine.mjs";
import {USES, GROUPS, activeUses} from "../docs/engine/uses.mjs";
import {buildTopics, PAGES} from "./topics.mjs";
import {outcomeAudit} from "./outcome_audit.mjs";
import {buildMapPoints} from "./map_points.mjs";
import {loadPhotoYears, photoRows} from "./photo_years.mjs";
import {buildPlace, loadFindings, statesWithPage, trackedSites} from "./places.mjs";
import {encode, decode, toSites, kindOf, morton, shardOf} from "../docs/engine/columns.mjs";

const OUT = path.join(ROOT, "docs", "a");
const ROWS_FIT = 100, ROWS_OPEN = 40;
const GEO = ["lat", "lon", "program", "state", "band"];
const ALWAYS = ["acres", "land", "land_basis", "landfill", "mine_land", "in_reuse", "fed", "approx", "oz2", "ec"];

export {shardOf};
// Inside a tie: further along in cleanup first, then the fixed order of the files.
export const tiebreak = tieOrder;
const r2 = v => Math.round(v * 100) / 100;
const DROP = new Set(["kind_label", "conus", "coord_flags"]);

function factorText(f) {
  const p = f.limiting;
  if (!p) return "";
  return f.parts.length > 1 ? `${p.label}: ${p.text}` : p.text;
}
function flagsOf(s) {
  const x = [];
  if (s.in_reuse) x.push("in use");
  if (s.fed) x.push("federal facility");
  if (s.landfill) x.push("landfill");
  if (s.mine_land) x.push("mine land");
  if (s.approx) x.push("location approximate");
  return x;
}

/** Estimated megawatts across the sites that fit. Sites beside the same plant count it once, at its largest. */
export function totalMw(fits, use) {
  const plants = new Map();
  let sum = 0;
  for (const s of fits) {
    const [mw, plant] = use.mw(s);
    if (plant) plants.set(plant, Math.max(plants.get(plant) || 0, mw)); else sum += mw;
  }
  for (const mw of plants.values()) sum += mw;
  return sum;
}
/** The order uses are listed in: by group, then uses marked listLast after the rest, then the group's measure. */
export function listOrder(uses, groups) {
  const at = new Map(groups.map((g, i) => [g.key, i]));
  const size = u => groups[at.get(u.group)].order === "mw" ? u.mw : u.counts.fit;
  return [...uses].sort((a, b) => at.get(a.group) - at.get(b.group) || (a.list_last ? 1 : 0) - (b.list_last ? 1 : 0) || size(b) - size(a));
}

export function build() {
  const t0 = Date.now();
  const corpus = loadCorpus();
  let full = corpus.sites.filter(s => isNum(s.lat) && isNum(s.lon));
  const dropped = corpus.sites.length - full.length;
  // Nearby sites sit next to each other in every file.
  full.forEach(s => { s._m = morton((s.lon + 180) / 360 * 65535, (s.lat + 90) / 180 * 65535); });
  full.sort((a, b) => a._m - b._m || (a.id < b.id ? -1 : 1));
  full.forEach((s, i) => { s.i = i; delete s._m; });
  const n = full.length;

  const cover = {};
  for (const s of full) for (const k in s) if (s[k] !== null && s[k] !== false) cover[k] = (cover[k] || 0) + 1;
  const uses = activeUses(f => cover[f] > 0);

  // Columns: every fact a use reads, plus what lists and the map filter on.
  const wanted = new Set(ALWAYS);
  for (const u of uses) for (const f of factsUsed(u)) wanted.add(f);
  const describe = name => {
    const sample = full.find(s => s[name] !== null && s[name] !== undefined)?.[name];
    if (sample === undefined) return null;
    const kind = kindOf(name, sample);
    if (kind === "e8") {
      const values = [...new Set(full.map(s => s[name]).filter(v => v !== null))].sort();
      return values.length <= 250 ? {name, kind, values} : null;      // free text is not a column
    }
    return {name, kind};
  };
  const geoCols = GEO.map(describe);
  const factCols = [...wanted].filter(f => !GEO.includes(f)).sort().map(describe).filter(Boolean);
  const geo = encode(full, geoCols), facts = encode(full, factCols);

  // Rank on the values as the browser will read them back.
  const decoded = {...decode(geo.bytes, geo.columns, n), ...decode(facts.bytes, facts.columns, n)};
  const sites = toSites(decoded, n);

  const standing = full.map(() => ({}));
  const rankFiles = {}, useMeta = [];
  for (const u of uses) {
    const r = rankUse(sites, u, {tiebreak});
    const mi = r.topN.indexOf(r.mainN);
    const row = (x, open) => {
      const s = full[x.i], d = sites[x.i];
      const fs_ = u.factors.map(f => { const v = factorOf(d, f); return [r2(v.lo), r2(v.hi), factorText(v)]; });
      const base = {i: x.i, id: s.id, n: s.name, p: [s.city, s.state].filter(Boolean).join(", "), g: s.program, b: s.band, f: fs_, x: flagsOf(s),
        c: [Math.round(s.lat * 1e4) / 1e4, Math.round(s.lon * 1e4) / 1e4], a: s.land};
      return open ? {...base, h: x.best.map(r2), q: missingRequirements(d, u).join(", ")}
        : {...base, r: x.rank, t: x.tied, w: x.worst.map(r2), h: x.best.map(r2)};
    };
    const byState = {}, byProgram = {};
    for (let i = 0; i < n; i++) {
      const v = r.verdict[i];
      if (!v) continue;
      const st = full[i].state || "--";
      (byState[st] = byState[st] || [0, 0, 0])[v - 1]++;
      (byProgram[full[i].program] = byProgram[full[i].program] || [0, 0, 0])[v - 1]++;
    }
    const bytes = new Uint8Array(n);
    for (let i = 0; i < n; i++) bytes[i] = r.verdict[i] | ((r.blocker[i] < 0 ? 7 : Math.min(6, r.blocker[i])) << 2);
    r.fit.slice(0, 100).forEach(x => { bytes[x.i] |= 0x80; });
    r.fit.forEach(x => { standing[x.i][u.key] = [x.rank, x.tied, r2(x.worst[mi]), r2(x.best[mi])]; });
    r.open.forEach(x => { if (x.best[mi] > 0) standing[x.i][u.key] = [0, 0, 0, r2(x.best[mi])]; });
    rankFiles[u.key] = {
      json: {use: u.key, version: VERSION, weightings: r.weightings, topN: r.topN, mainN: r.mainN, counts: r.counts, funnel: r.funnel,
        by_state: byState, by_program: byProgram, fit: r.fit.slice(0, ROWS_FIT).map(x => row(x, false)), open: r.open.slice(0, ROWS_OPEN).map(x => row(x, true))},
      bin: bytes};
    useMeta.push({key: u.key, label: u.label, group: u.group, blurb: u.blurb, counts: r.counts, full_acres: u.fullAcres,
      ...(u.mw ? {mw: Math.round(totalMw(r.fit.map(x => full[x.i]), u)), mw_basis: u.mwBasis} : {}), ...(u.listLast ? {list_last: true} : {}),
      funnel: r.funnel.slice(1).map(g => [g.failed, g.unknown]),
      gates: u.gates.map(g => ({id: g.id, label: g.label, kind: g.kind, fail: g.fail, note: g.note || null, source: g.source})),
      factors: u.factors.map(f => ({id: f.id, label: f.label, combine: f.combine || null, why: f.why || null,
        parts: (f.parts || [f]).map(p => ({id: p.id, label: p.label, zero: p.zero, full: p.full, scale: p.scale || "linear", kind: p.kind, note: p.note || null, source: p.source}))})),
      unassessed: u.unassessed});
  }

  // The six nearest other sites within 30 miles, so a site page needs no national file.
  const nearby = (() => {
    const R = 3958.8, rad = Math.PI / 180, CELL = 0.5, grid = new Map();
    const key = (a, b) => a * 4096 + b, cell = v => Math.floor(v / CELL) + 1024;
    for (const s of full) { const k = key(cell(s.lat), cell(s.lon)); (grid.get(k) || grid.set(k, []).get(k)).push(s); }
    return s => {
      const out = [], reach = Math.ceil(30 / 69 / Math.cos(Math.min(72, Math.abs(s.lat)) * rad) / CELL);
      for (let a = cell(s.lat) - 1; a <= cell(s.lat) + 1; a++) for (let b = cell(s.lon) - reach; b <= cell(s.lon) + reach; b++)
        for (const o of grid.get(key(a, b)) || []) {
          if (o === s) continue;
          const h = Math.sin((o.lat - s.lat) * rad / 2) ** 2 + Math.cos(s.lat * rad) * Math.cos(o.lat * rad) * Math.sin((o.lon - s.lon) * rad / 2) ** 2;
          const d = 2 * R * Math.asin(Math.sqrt(h));
          if (d <= 30) out.push([d, o]);
        }
      return out.sort((x, y) => x[0] - y[0] || x[1].i - y[1].i).slice(0, 6).map(([d, o]) => [o.id, o.name, Math.round(d * 10) / 10]);
    };
  })();

  // Per-site detail: every fact on record, standings, and the cited extras.
  const extras = loadExtras(), photos = loadPhotoYears();
  const columnNames = new Set(factCols.map(c => c.name));
  const shards = {};
  for (const s of full) {
    const rec = {};
    // Column facts are stored as the browser reads them, so a page and a ranking never disagree.
    const merged = {...s, ...sites[s.i]};
    for (const [k, v] of Object.entries(merged)) {
      if (v === null || v === undefined || (Array.isArray(v) && !v.length) || DROP.has(k)) continue;
      if (v === false && !columnNames.has(k)) continue;              // a recorded "no" is a fact; keep it for facts a use reads
      if (k === "url" && s.program === "brownfield") continue;      // EPA's property pages now sit behind a login
      rec[k] = v;
    }
    if (Object.keys(standing[s.i]).length) rec.st = standing[s.i];
    const near = nearby(s);
    if (near.length) rec.near = near;
    for (const [k, map] of Object.entries(extras)) if (map.has(s.id)) rec[k] = map.get(s.id);
    if (photos.years[s.id] && !s.approx) {
      const {older, ...runs} = photos.years[s.id];
      if (older) rec.older = older;
      if (runs.near || runs.sat) rec.years = runs;
    }
    (shards[shardOf(s.id)] = shards[shardOf(s.id)] || {})[s.id] = rec;
  }

  const count = by => { const c = {}; for (const s of full) c[by(s)] = (c[by(s)] || 0) + 1; return c; };
  const findings = loadFindings(), places = {}, fitCounts = Object.fromEntries(useMeta.map(u => [u.key, u.counts.fit]));
  for (const st of statesWithPage(findings)) {
    const tracked = trackedSites(st);
    places[`${st}-tracked`] = {state: st, sites: tracked.missing};
    places[st] = buildPlace(st, full.filter(s => s.state === st).map(s => shards[shardOf(s.id)][s.id]), uses, fitCounts, findings, new Date().toISOString().slice(0, 10), tracked);
  }
  const states = geoCols.find(c => c.name === "state").values;
  const landKnown = {};
  for (const s of full) { const k = s.state || "--"; (landKnown[k] = landKnown[k] || [0, 0])[1]++; if (s.land !== null) landKnown[k][0]++; }
  const manifest = {
    version: VERSION, generated_at: new Date().toISOString().slice(0, 10), sites: n, without_coordinates: dropped,
    engine: {weightings: WEIGHTINGS, top_n: TOP_N, main_n: MAIN_N, seed: SEED},
    programs: PROGRAMS.map(p => ({key: p, label: programLabel(p), sites: count(s => s.program)[p] || 0})),
    bands: BANDS, states, land_known: landKnown, groups: GROUPS, pages: PAGES, places: statesWithPage(findings), uses: listOrder(useMeta, GROUPS),
    geo: {columns: geo.columns}, facts: {columns: facts.columns},
    coverage: Object.fromEntries(facts.columns.map(c => [c.name, cover[c.name] || 0])),
    sources: corpus.dates, photo_sources: photos.sources,
  };
  const index = {id: full.map(s => s.id), n: full.map(s => s.name), c: full.map(s => s.city || "")};
  const topics = buildTopics(full.map(s => ({...s, ...sites[s.i]})), uses, GROUPS);
  const audit = outcomeAudit(full.map(s => ({...s, ...sites[s.i]})), uses, read("new-generators.json"));
  if (exists("screening-snapshot.json")) {
    const f = read("screening-snapshot.json");
    audit.frozen = {at: f.frozen_at, window: f.window, planned: f.planned_plant_ids.length};
  }
  const years = {sources: photos.sources, sites: photoRows(photos.years, full)};
  return {manifest, topics, places, audit, years, geo: geo.bytes, facts: facts.bytes, rankFiles, shards, index, n, ms: Date.now() - t0};
}

function loadExtras() {
  const out = {docs: new Map(), echo: new Map(), research: new Map(), records: new Map(), news: new Map()};
  if (exists("epa-superfund-docs.json")) for (const r of read("epa-superfund-docs.json").sites) {
    if (r.documents?.length) out.docs.set(r.id, r.documents.slice(0, 6).map(d => ({t: d.title, u: d.url, d: d.date || null, p: d.pages || null})));
  }
  if (exists("epa-echo.json")) for (const r of read("epa-echo.json").sites) {
    const e = r.enforcement;
    if (e && (e.formal_actions_5yr || e.penalties_5yr_usd || e.inspections_5yr)) out.echo.set(r.id, e);
  }
  if (exists("site-research.json")) for (const r of read("site-research.json").sites) {
    const {history, id, name, ...rest} = r;
    out.research.set(r.id, rest);
  }
  for (const [key, file] of [["records", "local-records.json"], ["news", "local-news.json"]]) {
    if (exists(file)) for (const r of read(file).sites) if (r.facts?.length) out[key].set(r.id, {at: r.researched_at, facts: r.facts});
  }
  return out;
}

const gz = bytes => zlib.gzipSync(bytes, {level: 9});
const json = o => Buffer.from(JSON.stringify(o));

export function files(b) {
  const out = new Map();
  out.set("manifest.json", json(b.manifest));
  out.set("geo.bin", gz(b.geo));
  out.set("facts.bin", gz(b.facts));
  out.set("index.json", json(b.index));
  out.set("audit.json", json(b.audit));
  out.set("years.json", json(b.years));
  out.set("points.json", json(buildMapPoints()));
  for (const [k, f] of Object.entries(b.rankFiles)) { out.set(`rank/${k}.json`, json(f.json)); out.set(`rank/${k}.bin`, gz(f.bin)); }
  for (const [k, t] of Object.entries(b.topics)) out.set(`topic/${k}.json`, json(t));
  for (const [k, p] of Object.entries(b.places)) out.set(`place/${k}.json`, json(p));
  for (const [k, s] of Object.entries(b.shards)) out.set(`detail/${k}.json`, json(s));
  return out;
}

if (isMain(import.meta.url)) {
  const check = process.argv.includes("--check");
  const b = build();
  const out = files(b);
  if (check) {
    // The build date changes daily; compare everything else.
    const strip = buf => buf.toString().replace(/"generated_at":"[^"]*"/, "");
    let stale = 0;
    for (const [name, buf] of out) {
      const p = path.join(OUT, name);
      const same = fs.existsSync(p) && (name === "manifest.json" ? strip(fs.readFileSync(p)) === strip(buf)
        : name.endsWith(".bin") ? zlib.gunzipSync(fs.readFileSync(p)).equals(zlib.gunzipSync(buf)) : fs.readFileSync(p).equals(buf));
      if (!same) { stale++; if (stale <= 5) console.error(`out of date: docs/a/${name}`); }
    }
    if (stale) { console.error(`${stale} files differ. Run: node build/atlas.mjs`); process.exit(1); }
    console.log(`docs/a matches the data (${out.size} files)`);
  } else {
    for (const dir of ["rank", "detail", "topic", "place"]) fs.rmSync(path.join(OUT, dir), {recursive: true, force: true});
    let total = 0;
    for (const [name, buf] of out) {
      const p = path.join(OUT, name);
      fs.mkdirSync(path.dirname(p), {recursive: true});
      fs.writeFileSync(p, buf);
      total += buf.length;
    }
    const size = name => { const buf = out.get(name); return `${name} ${(buf.length / 1024).toFixed(0)} KB (${(name.endsWith(".bin") ? buf.length : zlib.gzipSync(buf).length) / 1024 | 0} KB on the wire)`; };
    console.log(`${b.n} sites, ${b.manifest.uses.length} uses, ${out.size} files, ${(total / 1e6).toFixed(1)} MB in ${b.ms} ms`);
    for (const f of ["manifest.json", "geo.bin", "facts.bin", "index.json", "rank/dc.json", "rank/dc.bin", "detail/000.json"]) console.log("  " + size(f));
    for (const u of b.manifest.uses) console.log(`  ${u.key.padEnd(12)} fit ${String(u.counts.fit).padStart(6)}  open ${String(u.counts.open).padStart(6)}  out ${String(u.counts.out).padStart(6)}`);
  }
}
