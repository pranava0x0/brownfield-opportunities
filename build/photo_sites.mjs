// Run: node build/photo_sites.mjs --output FILE [--lead 30] [--kinds coal,nuclear] [--per-state 3 --uses dc,mfg] [--all]
// The sites that should have a stored aerial photograph and have none: the first rows of
// every use, whole kinds of site, and the leading sites of each state for a few uses.
// Reads the ranked files in docs/a (build them first). Writes one line per site for
// scripts/build_site_imagery.py --ids-file: id, acres, latitude and longitude, tab separated.
import fs from "node:fs";
import path from "node:path";
import {ROOT, loadCorpus, isMain} from "./corpus.mjs";

const ATLAS = path.join(ROOT, "docs", "a");

/** Ids in the order they were asked for, each once. `ranks` is {use: {fit: [{id}]}}, `standing(use, state)` gives a state's ids best first. */
export function photoIds(sites, ranks, {lead = 0, kinds = [], perState = 0, uses = []} = {}) {
  const ids = new Set();
  for (const r of Object.values(ranks)) for (const row of r.fit.slice(0, lead)) ids.add(row.id);
  for (const s of sites) if (kinds.includes(s.program)) ids.add(s.id);
  for (const use of uses) {
    const taken = {};
    // Ranked rows of the whole country, best first; a state gets its first few.
    for (const row of ranks[use].fit) {
      const st = row.state;
      if (!st || (taken[st] || 0) >= perState) continue;
      taken[st] = (taken[st] || 0) + 1;
      ids.add(row.id);
    }
  }
  return [...ids];
}

// A reactor site covers hundreds of acres and its recorded point can sit half a mile from the
// buildings. With no area on record it gets the frame of a 500-acre site, 2.3 miles across.
const FRAME_ACRES = {nuclear: 500};

// Recorded points that fall outside the base or away from the plant (issues.md, 2026-12-29). A photograph there
// shows somewhere else. Take an id out when its point is corrected.
const WRONG_POINT = new Set(["MIL-arnold-afb-tn", "MIL-fort-campbell-ky", "MIL-fort-hood-tx", "NPP-clinton-il", "NPP-grand-gulf-ms", "NPP-quad-cities-il"]);

/** One line per site that has a point and no entry in the photograph index. */
export function photoLines(sites, ids, have) {
  const byId = new Map(sites.map(s => [s.id, s]));
  return ids.filter(id => !Object.hasOwn(have, id) && !WRONG_POINT.has(id)).map(id => byId.get(id)).filter(s => s && Number.isFinite(s.lat) && Number.isFinite(s.lon))
    .map(s => [s.id, s.land ?? s.acres ?? FRAME_ACRES[s.program] ?? "", s.lat, s.lon].join("\t"));
}

/** Every fitting site of a use, best first, from the standings stored in the site files. */
function allRanked(sites, use, standing) {
  return sites.map(s => ({id: s.id, state: s.state, st: standing.get(s.id)?.[use]})).filter(x => x.st && x.st[0])
    .sort((a, b) => a.st[0] - b.st[0] || (a.id < b.id ? -1 : 1));
}

if (isMain(import.meta.url)) {
  const arg = (name, dflt) => { const k = process.argv.indexOf(name); return k < 0 ? dflt : process.argv[k + 1]; };
  const list = name => String(arg(name, "")).split(",").filter(Boolean);
  const output = arg("--output", null);
  if (!output) { console.error("give --output FILE"); process.exit(2); }
  const load = f => JSON.parse(fs.readFileSync(path.join(ATLAS, f), "utf8"));
  const manifest = load("manifest.json"), perState = Number(arg("--per-state", 0)), uses = list("--uses");
  const unknown = uses.filter(k => !manifest.uses.some(u => u.key === k));
  if (unknown.length) { console.error(`no use named ${unknown.join(", ")}. Uses: ${manifest.uses.map(u => u.key).join(", ")}`); process.exit(2); }
  const sites = loadCorpus().sites;
  const ranks = Object.fromEntries(manifest.uses.map(u => [u.key, load(`rank/${u.key}.json`)]));
  if (perState && uses.length) {
    const standing = new Map();
    for (const f of fs.readdirSync(path.join(ATLAS, "detail"))) for (const [id, s] of Object.entries(load(`detail/${f}`))) if (s.st) standing.set(id, s.st);
    for (const u of uses) ranks[u] = {fit: allRanked(sites, u, standing)};
  }
  const have = process.argv.includes("--all") ? {} : JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "img", "index.json"), "utf8")).sites;
  const lines = photoLines(sites, photoIds(sites, ranks, {lead: Number(arg("--lead", 0)), kinds: list("--kinds"), perState, uses}), have);
  fs.writeFileSync(output, lines.join("\n") + (lines.length ? "\n" : ""));
  console.log(`${lines.length} sites without a photograph`);
}
