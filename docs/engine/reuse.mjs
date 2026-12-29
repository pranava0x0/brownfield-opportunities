// The best reuse for one site, from two points of view kept apart.
//
//   Site view       which use the land hosts best. Read from the published rankings: the fitting use
//                   for which the site stands highest among all the sites that fit it.
//   Community view  which of the same fitting uses does most for the place around it. Five measures
//                   (FACTORS) are the same for every use, so uses can be compared at one site. There
//                   are no fixed weights: the engine's 1,000 weightings are tried, and a use is best
//                   when it comes first in more of them than any other. A missing fact gives a low
//                   and a high answer, as in the rankings.
//
// A use the site cannot host is never named by either view, and a missing fact is never a pass: a site
// with no fit and an open question says which fact would decide it. Cleanup status and incentives are
// not read here. The file runs unchanged in node and in the browser.
import {isNum, valueOf, weightings, WEIGHTINGS, rankUse, tieOrder, MAIN_N} from "./engine.mjs";
import {SRC} from "./sources.mjs";

const n0 = v => Math.round(v).toLocaleString("en-US");
export const CLOSE = 0.05;                 // places this near the best one are named as close seconds
const LARGE_ACRES = 125;                   // a quarter-mile circle; past it, homes are counted to a mile

// What each use brings, on three steps: 0 none or little, 0.5 some, 1 a lot. `burden` is what it asks of
// the neighbors: noise, trucks, lights and height. Every level is this project's judgment (kind "ours").
//   jobs     per acre once open. Our plant catalog runs from 4 an acre (minerals) to 12 (transformers); the
//            state study of Virginia data centers gives about 50 workers to a 250,000 sq ft building.
//   revenue  taxable equipment and buildings for the locality.
const profile = (jobs, revenue, burden, homes = 0, green = 0) => ({jobs, revenue, burden, homes, green});
export const PROFILES = {
  micro: profile(0, 0.5, 0.5), nuclear: profile(0.5, 1, 1), large: profile(0.5, 1, 1),
  storage: profile(0, 0.5, 0.5), firm: profile(0, 1, 1), coal: profile(0.5, 1, 1), solar: profile(0, 0.5, 0.5), csolar: profile(0, 0, 0.5),
  dc: profile(0.5, 1, 1), edge: profile(0, 0.5, 0.5),
  logistics: profile(0.5, 0.5, 1), mfg: profile(1, 1, 1), transformer: profile(1, 1, 1), turbine: profile(1, 1, 1), robotics: profile(1, 1, 0.5),
  port: profile(0.5, 0.5, 1), truck: profile(0, 0.5, 1), lightind: profile(1, 0.5, 0.5),
  minerals: profile(0.5, 1, 1), nickel: profile(0.5, 1, 1),
  housing: profile(0, 0.5, 0, 1), park: profile(0, 0, 0, 0, 1), commercial: profile(1, 0.5, 0),
};

const JOBLESS = {zero: 2, full: 6}, RENT = {zero: 0.35, full: 0.55}, INCOME = {zero: 100000, full: 50000};
const HOMES_NEAR = {zero: 10, full: 1000, scale: "log"}, HOMES_MILE = {zero: 100, full: 5000, scale: "log"};
const large = s => isNum(s.land) && s.land > LARGE_ACRES;
const homesBy = s => large(s) ? s.homes_mile : s.homes_near;
const homesText = s => isNum(homesBy(s)) ? `${n0(homesBy(s))} homes within ${large(s) ? "a mile" : "half a mile"}` : "homes nearby not on record";
// Need in the place times what the use gives. A use that gives none scores 0 whatever the need.
const answer = (give, need) => give === 0 ? 0 : need === null ? null : give * need;

export const FACTORS = [
  {id: "jobs", label: "Work", kind: "ours", source: SRC.qcew, zero: "2% unemployed", full: "6% unemployed",
    why: "County unemployment, times how many permanent jobs the use brings.",
    u: (s, p) => answer(p.jobs, valueOf(s.jobless, JOBLESS)), show: s => isNum(s.jobless) ? `${s.jobless.toFixed(1)}% unemployed in the county` : "unemployment not on record"},
  {id: "homes", label: "Homes", kind: "ours", source: SRC.acsRent, zero: "35% of renters", full: "55% of renters",
    why: "Share of the county's renters who pay 30% or more of income in rent, times whether the use adds homes. The 30% line is HUD's.",
    u: (s, p) => answer(p.homes, valueOf(s.rent_burden, RENT)), show: s => isNum(s.rent_burden) ? `${Math.round(s.rent_burden * 100)}% of renters pay 30% or more of income` : "rent burden not on record"},
  {id: "revenue", label: "Local tax base", kind: "ours", source: SRC.acsIncome, zero: "$100,000 median income", full: "$50,000 median income",
    why: "Median household income in the county, a stand-in for how much its services need new revenue, times how much taxable value the use brings.",
    u: (s, p) => answer(p.revenue, valueOf(s.median_income, INCOME)), show: s => isNum(s.median_income) ? `median household income $${n0(s.median_income)}` : "income not on record"},
  {id: "neighbors", label: "Easy on the neighbors", kind: "ours", source: SRC.jlarcDc, zero: "1,000 homes nearby", full: "10 homes nearby",
    why: "Homes within half a mile (a mile for land over 125 acres), times the noise, trucks and scale the use brings. Virginia's legislative audit commission found data centers largely incompatible with homes next door.",
    u: (s, p) => { if (p.burden === 0) return 1; const near = valueOf(homesBy(s), HOMES_NEAR); return near === null ? null : 1 - p.burden * near; }, show: homesText},
  {id: "green", label: "Green space and flood room", kind: "ours", source: SRC.blocks, zero: "100 homes within a mile", full: "5,000 homes within a mile, or land in a flood zone",
    why: "Homes within a mile that could walk to it, or land inside the mapped flood zone, times whether the use leaves the land open.",
    u: (s, p) => { if (p.green === 0) return 0; if (s.sfha === true) return p.green; return answer(p.green, valueOf(s.homes_mile, HOMES_MILE)); },
    show: s => s.sfha === true ? "inside the mapped flood zone" : isNum(s.homes_mile) ? `${n0(s.homes_mile)} homes within a mile` : "homes nearby not on record"},
];

/** The five measures for one use at one site, each as [low, high]. */
export function communityValues(site, key) {
  const p = PROFILES[key];
  if (!p) throw new Error(`no community profile for use ${key}`);
  return FACTORS.map(f => { const u = f.u(site, p); return u === null ? [0, 1] : [u, u]; });
}

/** Where a site stands among all the sites that fit a use: 0 is first, 1 is last. A tie takes its middle. */
export const placeOf = ([rank, tied], fits) => (rank - 1 + (tied - 1) / 2) / Math.max(1, fits);

/** Site view. standing: {use: [rank, tied, ...]}; counts: {use: fitting sites}. Best first. */
export function siteView(fits, standing, counts) {
  return fits.map(key => {
    const st = standing[key];
    if (!st || !st[0]) throw new Error(`no published rank for ${key}`);
    return {use: key, place: placeOf(st, counts[key]), rank: st[0], tied: st[1], of: counts[key]};
  }).sort((a, b) => a.place - b.place || a.of - b.of || (a.use < b.use ? -1 : 1));
}

/** Community view over the same uses. Shares are of the weightings in which a use comes first. */
export function communityView(site, fits, count = WEIGHTINGS) {
  const k = FACTORS.length, W = weightings(k, {count});
  const rows = fits.map(use => ({use, values: communityValues(site, use), low: 0, high: 0, mean: 0}));
  const lo = new Float64Array(rows.length), hi = new Float64Array(rows.length);
  for (let t = 0; t < count; t++) {
    rows.forEach((r, j) => {
      let a = 0, b = 0;
      for (let c = 0; c < k; c++) { const w = W[t * k + c]; a += w * r.values[c][0]; b += w * r.values[c][1]; }
      lo[j] = a; hi[j] = b; r.mean += (a + b) / 2 / count;
    });
    rows.forEach((r, j) => {
      let beatenAtWorst = false, beatenAtBest = false;
      for (let o = 0; o < rows.length; o++) if (o !== j) {
        if (hi[o] > lo[j] + 1e-12) beatenAtWorst = true;
        if (lo[o] > hi[j] + 1e-12) beatenAtBest = true;
      }
      if (!beatenAtWorst) r.low++;
      if (!beatenAtBest) r.high++;
    });
  }
  for (const r of rows) { r.low /= count; r.high /= count; }
  return rows.sort((a, b) => b.low - a.low || b.high - a.high || b.mean - a.mean || (a.use < b.use ? -1 : 1));
}

/** Findings in force for a site today: statewide rows, and rows that name its county or city. */
export const findingsFor = (site, findings, today) => findings.filter(f => f.state === site.state && (!f.until || f.until >= today)
  && (!f.places.length || f.places.some(p => p.fips === site.fips)));

/** Both views of one site. `evaluated` is usesForSite() output. */
export function bestReuse(site, evaluated, standing, counts, findings = [], today = "") {
  const local = findingsFor(site, findings, today);
  const barred = new Map();
  for (const f of local) if (f.effect === "bars") for (const u of f.uses) if (!barred.has(u)) barred.set(u, f.id);
  const fits = evaluated.filter(e => e.verdict === "fit").map(e => e.use);
  const allowed = fits.filter(u => !barred.has(u));
  const land = siteView(fits, standing, counts);
  // The fact that would settle the most uses, when nothing fits yet.
  const byGap = new Map();
  for (const e of evaluated) if (e.verdict === "open") {
    const gap = e.gates.filter(g => g.status === "unknown").map(g => g.missing).join(" and ");
    byGap.set(gap, [...(byGap.get(gap) || []), e.use]);
  }
  const [gap, uses] = [...byGap].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))[0] || [null, []];
  const blockers = {};
  if (!fits.length && !gap) for (const e of evaluated) if (e.blocker) blockers[e.blocker.fail] = (blockers[e.blocker.fail] || 0) + 1;
  return {status: fits.length ? "fit" : gap ? "open" : "none", site: land, close: land.slice(1).filter(x => x.place - land[0].place <= CLOSE).map(x => x.use),
    community: communityView(site, allowed), barred: fits.filter(u => barred.has(u)).map(u => [u, barred.get(u)]), findings: local.map(f => f.id),
    gap: gap ? {fact: gap, uses} : null, blockers: Object.entries(blockers).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 3)};
}

/**
 * Which sites go first. rows: [{site, best}] with status "fit". Adds to each row:
 *   siteRank       by how high the site stands for its best use
 *   communityRank  the engine's ranking over the five measures of its best community use
 *   first          by the weaker of the two ranks, so a site leads only when both views rank it high. The two
 *                  views may still name different uses. A site
 *                  EPA reports in use goes after the rest: it already has its reuse.
 */
export function prioritize(rows) {
  const pool = rows.filter(r => r.best.status === "fit");
  const rankBy = (list, value, name) => {
    const s = [...list].sort((a, b) => value(a) - value(b) || tieOrder(a.site, b.site));
    s.forEach((r, j) => { r[name] = j && value(s[j - 1]) === value(r) ? s[j - 1][name] : j + 1; });
  };
  rankBy(pool, r => r.best.site[0].place, "siteRank");
  const com = pool.filter(r => r.best.community.length);
  const n = Math.min(MAIN_N, Math.max(10, Math.ceil(com.length * 0.05)));
  const use = {key: "community", gates: [], factors: FACTORS.map((f, c) => ({id: f.id, label: f.label,
    u: s => { const [low, high] = s.values[c]; return low === high ? low : null; }}))};
  const ranked = rankUse(com.map(r => ({...r.site, values: r.best.community[0].values})), use, {topN: [n], mainN: n, tiebreak: tieOrder});
  for (const x of ranked.fit) Object.assign(com[x.i], {communityRank: x.rank, communityTied: x.tied, communityShare: [x.worst[0], x.best[0]]});
  rankBy(com, r => Math.max(r.siteRank, r.communityRank) + (r.site.in_reuse === true ? rows.length : 0), "first");
  return {topN: n, ranked: com.length};
}
