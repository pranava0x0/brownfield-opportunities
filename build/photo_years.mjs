// The dated pictures of each site, oldest first, for the site page and the page of sites seen from above.
// Reads docs/img/index.json (the site's own photographs, scripts/build_site_imagery.py) and
// docs/img/history.json (archives, the years between and satellite, scripts/build_photo_history.py).
import fs from "node:fs";
import path from "node:path";
import {ROOT} from "./corpus.mjs";

const IMG = path.join(ROOT, "docs", "img");
const load = f => { const p = path.join(IMG, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {sites: {}}; };
const fileId = id => id.replace(/[^A-Za-z0-9_-]/g, "_");
export const MIN_SHOTS = 3;             // two pictures are a slider on the site page

/** {id: {near: [{y, l, s, f}], sat: [...], m, w}}: year, date in words, source key, file under docs/. `older` is the archive picture of a site
 * with only that and its photograph: the site page compares the two. */
export function photoYears(index, history) {
  const out = {};
  for (const [id, chip] of Object.entries(index.sites || {})) {
    if (chip.none || !chip.d) continue;
    const e = history.sites?.[id] || {}, base = `img/s/${fileId(id)}`, near = new Map();
    for (const s of e.near || []) near.set(s.y, {y: s.y, l: s.l, s: s.s, f: `img/h/${fileId(id)}.${s.y}.avif`});
    // The site's own photographs carry a full date, so they win a shared year.
    for (const [d, f] of [[chip.d0, `${base}.0.avif`], [chip.d, `${base}.avif`]]) if (d) near.set(Number(d.slice(0, 4)), {y: Number(d.slice(0, 4)), l: d, s: "naip", f});
    const by = (a, b) => a.y - b.y, rec = {};
    if (near.size >= MIN_SHOTS) Object.assign(rec, {near: [...near.values()].sort(by), m: chip.m});
    else if (near.size === 2 && !chip.d0) rec.older = [...near.values()].sort(by)[0];
    if ((e.sat || []).length >= MIN_SHOTS) Object.assign(rec, {sat: e.sat.map(s => ({y: s.y, l: s.d, s: s.s, f: `img/t/${fileId(id)}.${s.y}.avif`})).sort(by), w: e.w});
    if (rec.near || rec.sat || rec.older) out[id] = rec;
  }
  return out;
}

/** Rows of the page of sites seen from above, without sites whose point is rough: the longest record of each state, then the second of each. */
export function photoRows(years, sites) {
  const rows = [];
  for (const s of sites) {
    const e = years[s.id];
    if (!(e?.near || e?.sat) || s.approx) continue;                    // the frame around a rough point shows other land
    const all = [...(e.near || []), ...(e.sat || [])].map(x => x.y);
    rows.push({i: s.id, n: s.name, p: [s.city, s.state].filter(Boolean).join(", "), st: s.state, g: s.program, a: Math.min(...all), z: Math.max(...all), k: all.length, ...e, older: undefined});
  }
  rows.sort((x, y) => (y.z - y.a) - (x.z - x.a) || y.k - x.k || (x.i < y.i ? -1 : 1));
  // One state with an old archive would fill the first pages, so states take turns.
  const seen = {}, turn = new Map(rows.map(r => [r, seen[r.st] = (seen[r.st] ?? -1) + 1]));
  return rows.sort((x, y) => turn.get(x) - turn.get(y));
}

export function loadPhotoYears() {
  const history = load("history.json");
  return {years: photoYears(load("index.json"), history), sources: history.sources || {}};
}
