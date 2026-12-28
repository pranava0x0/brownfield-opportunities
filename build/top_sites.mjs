// Run: node build/top_sites.mjs [--per-use 5] [--output FILE]
// The sites worth a researcher's time: the first rows of every use, with the facts
// a records search needs. Reads the ranked files in docs/a (build them first) and
// writes data/validation/tab-sites.json, the list scripts/local_records.py queues from.
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {ROOT, loadCorpus} from "./corpus.mjs";

const ATLAS = path.join(ROOT, "docs", "a");
const OUTPUT = path.join(ROOT, "data", "validation", "tab-sites.json");

// rank: {useKey: {fit: [{id, r}]}}. Returns one row per site, with every use it leads.
export function topSites(sites, ranks, perUse) {
  const byId = new Map(sites.map(s => [s.id, s])), out = new Map();
  for (const [use, r] of Object.entries(ranks)) {
    // By row, not by rank: 388 sites can share rank 1 in a use with few factors.
    for (const row of r.fit.slice(0, perUse)) {
      const s = byId.get(row.id);
      if (!s) continue;
      if (!out.has(s.id)) out.set(s.id, {id: s.id, name: s.name, program: s.program, address: s.address ?? null, city: s.city ?? null,
        county: s.county ?? null, state: s.state ?? null, zip: s.zip ?? null, lat: s.lat, lon: s.lon, acreage: s.land ?? null,
        current_owner: s.owner ?? null, current_owner_source: s.owner_src ?? null, parcel_id: s.parcel_id ?? null, tabs: []});
      out.get(s.id).tabs.push({tab: use, rank: row.r});
    }
  }
  return [...out.values()];
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name, dflt) => { const k = process.argv.indexOf(name); return k < 0 ? dflt : process.argv[k + 1]; };
  const perUse = Number(arg("--per-use", 5)), output = arg("--output", OUTPUT);
  const manifest = JSON.parse(fs.readFileSync(path.join(ATLAS, "manifest.json"), "utf8"));
  const ranks = Object.fromEntries(manifest.uses.map(u => [u.key, JSON.parse(fs.readFileSync(path.join(ATLAS, "rank", `${u.key}.json`), "utf8"))]));
  const rows = topSites(loadCorpus().sites, ranks, perUse);
  fs.mkdirSync(path.dirname(output), {recursive: true});
  fs.writeFileSync(output, JSON.stringify({generated_at: new Date().toISOString(), per_use: perUse, corpus_sites: rows}, null, 1));
  console.log(`${rows.length} sites lead a use in its first ${perUse} rows -> ${path.relative(ROOT, output)}`);
}
