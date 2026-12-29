// The Best reuse page of a state: every site there, its best use from the land's side and from the
// community's side, and the sourced findings that bear on siting. Rules are in docs/engine/reuse.mjs.
//
//   docs/a/place/<ST>.json           the page
//   docs/a/place/<ST>-tracked.json   sites a state program or EPA lists today that the atlas does not hold
// Both are written by build/atlas.mjs for each state with rows in siting-findings.json.
//
// A state gets a page when it has findings (scripts/siting_findings.py) and local facts
// (scripts/build_community_context.py --state XX).
//
// Run: node build/places.mjs VA [--limit 25] [--site ID] [--sort first|site|community] [--csv FILE]
// Reads docs/a, so build the atlas first. It recomputes the page, so an edit to reuse.mjs shows at once.
import fs from "node:fs";
import path from "node:path";
import {ROOT, isMain, read, exists} from "./corpus.mjs";
import {usesForSite} from "../docs/engine/engine.mjs";
import {activeUses} from "../docs/engine/uses.mjs";
import {bestReuse, prioritize, FACTORS, PROFILES} from "../docs/engine/reuse.mjs";
import {toCsv} from "../docs/app/place-csv.mjs";

const r2 = v => Math.round(v * 100) / 100;
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
export const loadFindings = () => exists("siting-findings.json") ? read("siting-findings.json").findings : [];
export const statesWithPage = findings => [...new Set(findings.map(f => f.state))].sort();

/** Rows of state-program-sites.json for a state: what the atlas lacks, and the state's status by atlas id. */
export function trackedSites(state) {
  const rows = exists("state-program-sites.json") ? read("state-program-sites.json").sites.filter(r => r.state === state) : [];
  const known = new Map(rows.filter(r => r.list === "state" && r.atlas_id).map(r => [r.atlas_id, `${r.program}: ${[r.status, r.detail].filter(Boolean).join(", ").toLowerCase()}`]));
  const missing = rows.filter(r => !r.atlas_id && !r.same_as).map(r => ({id: r.id, n: r.name, l: r.list, st: r.status || null, d: r.detail || null, ad: r.address || null, p: r.city || null, u: r.source_url}))
    .sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : a.id < b.id ? -1 : 1));
  return {known, missing, checked: rows.map(r => r.verified_at).sort().pop() || null};
}

/** recs: detail records of one state (facts plus `st`, the standing in each published ranking). */
export function buildPlace(state, recs, uses, counts, findings, today, tracked = {known: new Map(), missing: [], checked: null}) {
  const rows = recs.map(site => {
    const evaluated = usesForSite(site, uses);
    return {site, evaluated, best: bestReuse(site, evaluated, site.st || {}, counts, findings, today)};
  });
  const {topN} = prioritize(rows);
  const statewide = new Set(findings.filter(f => !f.places.length).map(f => f.id));
  const text = (r, use) => {
    const e = r.evaluated.find(x => x.use === use);
    return e.weakest ? `${lower(e.weakest.label)}${e.weakest.limiting?.text ? `, ${e.weakest.limiting.text}` : ""}` : "";
  };
  const sites = rows.map(r => {
    const s = r.site, b = r.best, c = b.community[0], next = b.community[1];
    const base = {id: s.id, i: s.i, n: s.name, p: s.city || null, y: s.county || null, g: s.program, b: s.band, a: s.land ?? null, c: [s.lat, s.lon],
      x: [s.in_reuse && "in use", s.fed && "federal facility", s.landfill && "landfill", s.approx && "location approximate", (s.oz2 || s.oz) && "Opportunity Zone", s.ec && "energy community", (s.controls === "Y" || s.control_types?.length) && "use controls on record"].filter(Boolean),
      k: b.status};
    if (tracked.known.has(s.id)) base.vp = tracked.known.get(s.id);
    if (s.research?.summary) base.re = [s.research.summary, s.research.researched_at];
    const near = b.findings.filter(id => !statewide.has(id));        // a statewide finding is listed once, for the page
    if (near.length) base.fi = near;
    if (b.status === "open") base.q = [b.gap.fact, b.gap.uses];
    if (b.status === "none") base.no = b.blockers;
    if (b.status !== "fit") return base;
    base.s = {u: b.site[0].use, r: b.site[0].rank, t: b.site[0].tied, of: b.site[0].of, pl: r2(b.site[0].place), wk: text(r, b.site[0].use), close: b.close, all: b.site.map(x => [x.use, r2(x.place)]), rk: r.siteRank};
    if (b.barred.length) base.bar = b.barred;
    if (c) {
      base.m = {u: c.use, w: [r2(c.low), r2(c.high)], v: c.values.map(v => v.map(r2)), f: FACTORS.map(f => f.show(s)), rk: r.communityRank, t: r.communityTied, sh: r.communityShare.map(r2),
        all: b.community.map(x => [x.use, r2(x.low), r2(x.high)])};
      if (next && next.high > c.low) base.m.next = next.use;
      base.o = r.first;
    }
    return base;
  });
  const order = s => s.o ?? (s.k === "fit" ? 1e6 : s.k === "open" ? 1e7 : 1e8);
  sites.sort((a, b) => order(a) - order(b) || (a.n < b.n ? -1 : a.n > b.n ? 1 : a.id < b.id ? -1 : 1));
  const tally = pick => { const t = {}; for (const s of sites) if (s.k === "fit" && pick(s)) t[pick(s)] = (t[pick(s)] || 0) + 1; return Object.entries(t).sort((a, b) => b[1] - a[1]); };
  const local = {};
  for (const s of sites) for (const id of s.fi || []) local[id] = (local[id] || 0) + 1;
  return {state, tracked_checked: tracked.checked, topN, counts: {sites: sites.length, fit: sites.filter(s => s.k === "fit").length, open: sites.filter(s => s.k === "open").length, none: sites.filter(s => s.k === "none").length, tracked: tracked.missing.length,
      agree: sites.filter(s => s.m && s.s.u === s.m.u).length}, by_program: sites.reduce((t, s) => ({...t, [s.g]: (t[s.g] || 0) + 1}), {}),
    site_best: tally(s => s.s.u), community_best: tally(s => s.m?.u),
    factors: FACTORS.map(({u, show, ...f}) => f), profiles: PROFILES,
    findings: findings.filter(f => f.state === state).map(f => ({...f, sites: f.places.length ? local[f.id] || 0 : sites.length})), sites};
}

if (isMain(import.meta.url)) {
  const arg = (name, dflt) => { const k = process.argv.indexOf(name); return k < 0 ? dflt : process.argv[k + 1]; };
  const state = (process.argv[2] || "").toUpperCase(), A = path.join(ROOT, "docs", "a");
  if (!/^[A-Z]{2}$/.test(state)) { console.error("usage: node build/places.mjs VA [--limit 25] [--site ID] [--sort first|site|community] [--csv FILE]"); process.exit(2); }
  const m = JSON.parse(fs.readFileSync(path.join(A, "manifest.json"), "utf8"));
  const recs = fs.readdirSync(path.join(A, "detail")).flatMap(f => Object.values(JSON.parse(fs.readFileSync(path.join(A, "detail", f), "utf8")))).filter(r => r.state === state);
  const uses = activeUses(f => (m.coverage[f] || 0) > 0 || m.geo.columns.some(c => c.name === f));
  const p = buildPlace(state, recs, uses, Object.fromEntries(m.uses.map(u => [u.key, u.counts.fit])), loadFindings(), m.generated_at, trackedSites(state));
  const label = Object.fromEntries(m.uses.map(u => [u.key, u.label])), pct = v => `${Math.round(v * 100)}%`;
  if (arg("--csv")) { fs.writeFileSync(arg("--csv"), toCsv(p, m, id => `#/site/${encodeURIComponent(id)}`)); console.log(`${p.sites.length} rows -> ${arg("--csv")}`); process.exit(0); }
  const one = arg("--site");
  if (one) { console.log(JSON.stringify(p.sites.find(s => s.id === one) || "no such site in this state", null, 1)); process.exit(0); }
  console.log(p.counts, p.by_program);
  console.log("site view:     ", p.site_best.map(([u, n]) => `${label[u]} ${n}`).join(", "));
  console.log("community view:", p.community_best.map(([u, n]) => `${label[u]} ${n}`).join(", "));
  const key = {first: s => s.o, site: s => s.s?.rk, community: s => s.m?.rk}[arg("--sort", "first")];
  for (const s of p.sites.filter(s => key(s)).sort((a, b) => key(a) - key(b)).slice(0, Number(arg("--limit", 25))))
    console.log(`${String(s.o ?? "-").padStart(4)}  ${s.n.slice(0, 44).padEnd(44)} ${(s.p || "").slice(0, 16).padEnd(16)} land #${s.s.rk} ${label[s.s.u]} (top ${pct(s.s.pl)})  |  place #${s.m?.rk ?? "-"} ${s.m ? `${label[s.m.u]} ${pct(s.m.w[0])}-${pct(s.m.w[1])}` : "none allowed"}  ${s.x.join(", ")}`);
}
