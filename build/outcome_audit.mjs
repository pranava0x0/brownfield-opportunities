// The outcome audit: today's verdicts beside solar and battery plants that opened since 2022.
//
// This describes the past with present facts. A new plant can be in the substation and
// line data the verdicts read, and "near" is not "on". Sites cluster and share plants, so the rates are
// descriptive: each comes with its count of distinct plants, and no range or test of difference is given. It is no test of prediction: that
// needs verdicts frozen before the plants opened (docs/data/screening-snapshot.json).
//
//   node build/outcome_audit.mjs        print the tables in docs/a/audit.json (node build/atlas.mjs writes it)
import fs from "node:fs";
import {evaluate} from "../docs/engine/engine.mjs";
import {haversineMi, isMain} from "./corpus.mjs";

export const NEAR_MI = [0.25, 0.5, 1];
export const LIST_MI = 0.5;                  // sites this close are named on the page
/** Which plants each use is set beside. Sizes in MW: `min` counts, `below` does not. */
export const AUDITS = [
  {use: "solar", kind: "solar", min: 5, plants: "solar plants of 5 MW or more"},
  {use: "csolar", kind: "solar", min: 1, below: 5, plants: "solar plants from 1 to 5 MW"},
  {use: "storage", kind: "battery", min: 1, plants: "battery plants of 1 MW or more"},
];
const VERDICTS = ["fit", "open", "out"];

/** site -> [distance, plant] of the nearest plant within `reach` miles, or null. */
export function nearest(plants, reach) {
  const CELL = 0.1, grid = new Map(), key = (a, b) => `${a},${b}`, cell = v => Math.floor(v / CELL);
  for (const p of plants) { const k = key(cell(p.lat), cell(p.lon)); (grid.get(k) || grid.set(k, []).get(k)).push(p); }
  return s => {
    const up = Math.ceil(reach / 68 / CELL), side = Math.ceil(reach / (68 * Math.cos(Math.min(75, Math.abs(s.lat)) * Math.PI / 180)) / CELL);
    let best = null;
    for (let a = cell(s.lat) - up; a <= cell(s.lat) + up; a++) for (let b = cell(s.lon) - side; b <= cell(s.lon) + side; b++)
      for (const p of grid.get(key(a, b)) || []) {
        const d = haversineMi(s.lat, s.lon, p.lat, p.lon);
        if (d <= reach && (!best || d < best[0] || d === best[0] && p.mw > best[1].mw)) best = [d, p];
      }
    return best;
  };
}

/** sites carry id, name, state, program, lat, lon, approx and every fact a use reads. A rough point is left out:
 * its nearest plant says nothing. */
export function outcomeAudit(sites, uses, file) {
  const placed = sites.filter(s => !s.approx);
  const audits = AUDITS.flatMap(a => {
    const use = uses.find(u => u.key === a.use);
    if (!use) return [];
    const plants = file.records.filter(p => p.kind === a.kind && p.mw >= a.min && (a.below === undefined || p.mw < a.below));
    const find = nearest(plants, Math.max(...NEAR_MI));
    const total = {fit: 0, open: 0, out: 0}, near = Object.fromEntries(VERDICTS.map(v => [v, NEAR_MI.map(() => 0)])),
      beside = Object.fromEntries(VERDICTS.map(v => [v, NEAR_MI.map(() => new Set())]));
    const rules = new Map(use.gates.map(g => [g.id, {id: g.id, label: g.label, failed: 0, alone: 0}]));
    const rows = [], seen = new Set();
    for (const s of placed) {
      const e = evaluate(s, use);
      total[e.verdict]++;
      const hit = find(s);
      if (!hit) continue;
      const [d, p] = hit;
      NEAR_MI.forEach((mi, k) => { if (d <= mi) { near[e.verdict][k]++; beside[e.verdict][k].add(p.plant_id); } });
      if (d > LIST_MI) continue;
      seen.add(p.plant_id);
      const failed = e.gates.filter(g => g.status === "fail");
      failed.forEach(g => { rules.get(g.id).failed++; });
      if (failed.length === 1) rules.get(failed[0].id).alone++;
      rows.push({id: s.id, n: s.name, st: s.state, g: s.program, v: e.verdict, mi: Math.round(d * 100) / 100, p: p.name, mw: p.mw, y: p.year,
        ...(failed.length ? {x: failed.map(g => g.fail)} : {}), ...(e.verdict === "open" ? {q: e.gates.filter(g => g.status === "unknown").map(g => g.missing)} : {})});
    }
    rows.sort((x, y) => VERDICTS.indexOf(x.v) - VERDICTS.indexOf(y.v) || y.mw - x.mw || (x.id < y.id ? -1 : 1));
    return [{use: a.use, label: use.label, plants: a.plants, plant_count: plants.length, near_plants: seen.size,
      groups: VERDICTS.map(v => ({verdict: v, sites: total[v], near: near[v], plants: beside[v].map(x => x.size)})),
      rules: [...rules.values()].filter(r => r.failed).sort((x, y) => y.failed - x.failed), rows}];
  });
  return {miles: NEAR_MI, list_mi: LIST_MI, first_year: file.first_year, through: file.through, source: file.source, source_url: file.source_url,
    sites: placed.length, rough_points: sites.length - placed.length, audits};
}

if (isMain(import.meta.url)) {
  const file = new URL("../docs/a/audit.json", import.meta.url);
  if (!fs.existsSync(file)) { console.error("docs/a/audit.json is missing. Run: node build/atlas.mjs"); process.exit(1); }
  for (const a of JSON.parse(fs.readFileSync(file, "utf8")).audits) {
    console.log(`\n${a.label}: ${a.plant_count} ${a.plants}`);
    for (const g of a.groups) console.log(`  ${g.verdict.padEnd(5)} ${String(g.sites).padStart(6)} sites  ` + g.near.map((k, i) => `${NEAR_MI[i]} mi: ${k} (${(k / g.sites * 100).toFixed(2)}%, ${g.plants[i]} plants)`).join("  "));
    for (const r of a.rules) console.log(`  ruled out within ${LIST_MI} mi by "${r.label}": ${r.failed}, by that rule alone: ${r.alone}`);
  }
}
