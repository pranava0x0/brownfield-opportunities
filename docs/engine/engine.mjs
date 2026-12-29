// Reuse engine: which sites fit a use, and which uses fit a site.
//
// A use has gates and factors.
//   Gate    a condition that rules a site out. Each gate answers true (met),
//           false (not met) or null (the fact is not on record). One false
//           removes the site and records the reason. A null with no false
//           puts the site on the open list, never on the ranked list.
//   Factor  something that makes a passing site better or worse. A factor has
//           one or more measured parts. Each part maps to 0..1 between a
//           "zero" level (worth nothing) and a "full" level (no better beyond
//           this). Parts that only work together combine by the smaller
//           value (a line is no use without a substation); parts that
//           substitute for each other combine by the larger.
//
// There is no fixed weight for a factor. The ranking tries 1,000 different
// weightings and asks, for each site, in what share of them it finishes in
// the top N. A missing part gives two answers: the share if the missing value
// turns out as bad as possible while every other site's turn out as good as
// possible ("at least"), and the reverse ("at most").
//
// The same file runs in node (build, command line, tests) and in the browser.

export const VERSION = "engine-4";
export const WEIGHTINGS = 1000;
export const TOP_N = [25, 50, 100];
export const MAIN_N = 50;
export const SEED = 20261227;
export const FAR = 9999;           // "searched, nothing within range" for a distance fact

export const isNum = v => typeof v === "number" && Number.isFinite(v);

// Order inside a tie: cleanup status first, then sites not already in use, then a fixed
// scatter of the site index.
// Sites are stored in map order, so plain index order would fill the top of a large
// tie with one corner of the country.
const scatter = i => Math.imul(i + 1, 2654435761) >>> 0;
export const tieOrder = (a, b) => ((b.band ?? 0) - (a.band ?? 0)) || ((a.in_reuse ? 1 : 0) - (b.in_reuse ? 1 : 0))
  || (scatter(a.i) - scatter(b.i)) || (a.i - b.i);

// ---- value of one measurement ------------------------------------------------
// zero > full means smaller is better. scale "log" spreads a distance or an
// area the way it matters: 0.1 to 1 mile counts like 1 to 10 miles.
export function valueOf(x, c) {
  if (!isNum(x)) return null;
  let a = c.zero, b = c.full, v = x;
  if (c.scale === "log") {
    const e = c.eps ?? 0.05;
    a = Math.log(a + e); b = Math.log(b + e); v = Math.log(Math.max(0, x) + e);
  }
  const t = (v - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

// ---- deterministic randomness --------------------------------------------------
export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// `count` weightings of k factors, uniform over every weighting that sums to
// one. `order` is an optional list of tiers of factor indexes, most important
// first: each weighting is then rearranged so no factor in an earlier tier
// weighs less than a factor in a later one. The same arguments always give
// the same weightings, in node and in the browser.
const weightCache = new Map();
export function weightings(k, {count = WEIGHTINGS, seed = SEED, order = null} = {}) {
  const key = `${k}|${count}|${seed}|${order ? JSON.stringify(order) : ""}`;
  if (weightCache.has(key)) return weightCache.get(key);
  const rnd = mulberry32(seed + k * 7919);
  const out = new Float64Array(count * k);
  const tmp = new Float64Array(k);
  for (let t = 0; t < count; t++) {
    let sum = 0;
    for (let j = 0; j < k; j++) { tmp[j] = -Math.log(1 - rnd()); sum += tmp[j]; }
    for (let j = 0; j < k; j++) tmp[j] /= sum;
    if (order && order.length) {
      const sorted = Array.from(tmp).sort((x, y) => y - x);
      const placed = new Set();
      let next = 0;
      const place = idx => {
        const mine = idx.filter(j => j >= 0 && j < k && !placed.has(j));
        for (let i = mine.length - 1; i > 0; i--) {           // random order inside a tier
          const r = Math.floor(rnd() * (i + 1));
          [mine[i], mine[r]] = [mine[r], mine[i]];
        }
        for (const j of mine) { tmp[j] = sorted[next++]; placed.add(j); }
      };
      for (const tier of order) place(tier);
      place(Array.from({length: k}, (_, j) => j));            // factors not named come last
    }
    out.set(tmp, t * k);
  }
  weightCache.set(key, out);
  return out;
}

// ---- one site, one use ----------------------------------------------------------
function partOf(site, p) {
  const u = p.u ? p.u(site) : valueOf(p.value(site), p);
  return {id: p.id, label: p.label, u: isNum(u) ? u : null, text: p.show ? p.show(site) : ""};
}

// A factor's value as a pair: lo counts every missing part as 0, hi as 1.
export function factorOf(site, f) {
  const parts = (f.parts || [f]).map(p => partOf(site, p));
  const any = f.combine === "max";
  let lo = any ? 0 : 1, hi = any ? 0 : 1, limiting = null, known = 0;
  for (const p of parts) {
    const l = p.u ?? 0, h = p.u ?? 1;
    if (p.u !== null) known++;
    if (any) {
      if (limiting === null || (p.u !== null && p.u > (limiting.u ?? -1))) limiting = p;   // the best part speaks for the factor
      lo = Math.max(lo, l); hi = Math.max(hi, h);
    } else {
      if (limiting === null || (p.u ?? -1) < (limiting.u ?? -1)) limiting = p;             // the weakest part does
      lo = Math.min(lo, l); hi = Math.min(hi, h);
    }
  }
  return {id: f.id, label: f.label, lo, hi, known: known === parts.length, parts, limiting,
    missing: parts.filter(p => p.u === null).map(p => p.label)};
}

export function missingRequirements(site, use) {
  return use.gates.filter(g => {
    const result = g.test(site);
    return result !== true && result !== false;
  }).map(g => g.missing || g.label);
}

export function evaluate(site, use) {
  const gates = use.gates.map(g => {
    const r = g.test(site);
    return {id: g.id, label: g.label, status: r === true ? "pass" : r === false ? "fail" : "unknown",
      text: g.show ? g.show(site) : "", fail: g.fail || g.label, kind: g.kind, missing: g.missing || g.label};
  });
  const failed = gates.filter(g => g.status === "fail");
  const unknownGates = gates.filter(g => g.status === "unknown");
  const factors = use.factors.map(f => factorOf(site, f));
  const verdict = failed.length ? "out" : unknownGates.length ? "open" : "fit";
  let weakest = null, sum = 0;
  for (const f of factors) { sum += f.lo; if (!weakest || f.lo < weakest.lo) weakest = f; }
  return {use: use.key, label: use.label, verdict, blocker: failed[0] || null, gates, factors,
    weakest, floor: weakest ? weakest.lo : 0, mean: factors.length ? sum / factors.length : 0,
    missing: [...unknownGates.map(g => g.missing), ...factors.flatMap(f => f.missing)]};
}

// ---- ranking ------------------------------------------------------------------
// The N-th largest value of `score` for each N in ns (ascending), found by
// keeping the largest max(ns) values seen so far in a sorted buffer.
function thresholds(score, m, ns, buf) {
  const cap = Math.min(ns[ns.length - 1], m);
  let len = 0;
  for (let j = 0; j < m; j++) {
    const s = score[j];
    if (len === cap && s <= buf[len - 1]) continue;
    let p = len < cap ? len++ : len - 1;
    while (p > 0 && buf[p - 1] < s) { buf[p] = buf[p - 1]; p--; }
    buf[p] = s;
  }
  return ns.map(N => m >= N ? buf[N - 1] : -Infinity);     // fewer than N candidates: everyone is in the top N
}

// sites: array of fact objects. opts.order: tiers of factor ids, most important
// first. opts.tiebreak(a, b): order inside a tie (site objects). Returns the
// funnel, the ranked list of sites that pass every gate, and the open list.
export function rankUse(sites, use, opts = {}) {
  const ns = opts.topN ?? TOP_N;
  const mainN = opts.mainN ?? MAIN_N;
  const mainIdx = Math.max(0, ns.indexOf(mainN));
  const count = opts.count ?? WEIGHTINGS;
  const k = use.factors.length;
  const n = sites.length;
  const EPS = 1e-12;

  // Gates, in the order written. `verdict`: 0 not in scope, 1 fit, 2 open, 3 out.
  const verdict = new Uint8Array(n);
  const blocker = new Int8Array(n).fill(-1);
  const funnel = [{id: "scope", label: use.scopeLabel || "Sites in the atlas", left: 0}];
  let left = 0;
  for (let i = 0; i < n; i++) if (!use.scope || use.scope(sites[i])) { verdict[i] = 1; left++; }
  funnel[0].left = left;
  use.gates.forEach((g, gi) => {
    let failed = 0, unknown = 0;
    for (let i = 0; i < n; i++) {
      if (verdict[i] === 0 || verdict[i] === 3) continue;
      const r = g.test(sites[i]);
      if (r === false) { verdict[i] = 3; blocker[i] = gi; failed++; left--; }
      else if (r !== true) { unknown++; if (verdict[i] === 1) { verdict[i] = 2; blocker[i] = gi; } }
    }
    funnel.push({id: g.id, label: g.label, failed, unknown, left});
  });
  // A site that passed an early gate as unknown and failed a later one is out.
  const fitIdx = [], openIdx = [];
  for (let i = 0; i < n; i++) { if (verdict[i] === 1) fitIdx.push(i); else if (verdict[i] === 2) openIdx.push(i); }
  const m = fitIdx.length, mo = openIdx.length;

  // Factor values: L counts a missing part as 0, H as 1.
  const L = new Float64Array(m * k), H = new Float64Array(m * k);
  const OH = new Float64Array(mo * k), OL = new Float64Array(mo * k);
  const fill = (idx, lo, hi) => idx.forEach((i, j) => use.factors.forEach((f, c) => {
    const v = factorOf(sites[i], f);
    lo[j * k + c] = v.lo; hi[j * k + c] = v.hi;
  }));
  fill(fitIdx, L, H); fill(openIdx, OL, OH);

  const order = opts.order ? opts.order.map(t => t.map(id => use.factors.findIndex(f => f.id === id))) : null;
  const W = weightings(k, {count, seed: opts.seed ?? SEED, order});
  const worst = ns.map(() => new Uint32Array(m)), best = ns.map(() => new Uint32Array(m));
  const obest = ns.map(() => new Uint32Array(mo));
  const sL = new Float64Array(m), sH = new Float64Array(m), sO = new Float64Array(mo);
  const meanW = new Float64Array(k);
  const ns1 = ns.map(N => N + 1);
  const buf = new Float64Array(ns1[ns1.length - 1]);
  for (let t = 0; t < count; t++) {
    const w = W.subarray(t * k, t * k + k);
    for (let c = 0; c < k; c++) meanW[c] += w[c] / count;
    for (let j = 0; j < m; j++) {
      let a = 0, b = 0;
      for (let c = 0, o = j * k; c < k; c++, o++) { a += w[c] * L[o]; b += w[c] * H[o]; }
      sL[j] = a; sH[j] = b;
    }
    const tL = thresholds(sL, m, ns, buf).slice(), tH = thresholds(sH, m, ns, buf).slice();
    const tH1 = thresholds(sH, m, ns1, buf).slice();      // the (N+1)-th best high score
    for (let j = 0; j < m; j++) for (let q = 0; q < ns.length; q++) {
      // At worst a site meets every OTHER site at its best. When its own high score is among the
      // N best, the N-th best of the others is the (N+1)-th best overall.
      if (sL[j] >= (sH[j] >= tH[q] ? tH1[q] : tH[q]) - EPS) worst[q][j]++;
      if (sH[j] >= tL[q] - EPS) best[q][j]++;
    }
    for (let j = 0; j < mo; j++) {
      let b = 0;
      for (let c = 0, o = j * k; c < k; c++, o++) b += w[c] * OH[o];
      sO[j] = b;
      for (let q = 0; q < ns.length; q++) if (b >= tL[q] - EPS) obest[q][j]++;
    }
  }

  const dot = (M, j) => { let s = 0; for (let c = 0; c < k; c++) s += meanW[c] * M[j * k + c]; return s; };
  const round = v => Math.round(v * 1e6) / 1e6;
  const tiebreak = opts.tiebreak || ((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const fit = fitIdx.map((i, j) => ({i,
    worst: ns.map((_, q) => worst[q][j] / count), best: ns.map((_, q) => best[q][j] / count),
    score: round(dot(L, j)), scoreHi: round(dot(H, j)),
    lo: Array.from(L.subarray(j * k, j * k + k)), hi: Array.from(H.subarray(j * k, j * k + k))}));
  const same = (a, b) => a.worst[mainIdx] === b.worst[mainIdx] && a.best[mainIdx] === b.best[mainIdx] && a.score === b.score;
  fit.sort((a, b) => b.worst[mainIdx] - a.worst[mainIdx] || b.best[mainIdx] - a.best[mainIdx] || b.score - a.score
    || tiebreak(sites[a.i], sites[b.i]));
  for (let j = 0; j < fit.length;) {            // sites equal on all three share a rank
    let e = j + 1;
    while (e < fit.length && same(fit[j], fit[e])) e++;
    for (let x = j; x < e; x++) { fit[x].rank = j + 1; fit[x].tied = e - j; }
    j = e;
  }
  const open = openIdx.map((i, j) => ({i, best: ns.map((_, q) => obest[q][j] / count), scoreHi: round(dot(OH, j)),
    lo: Array.from(OL.subarray(j * k, j * k + k)), hi: Array.from(OH.subarray(j * k, j * k + k)), gate: blocker[i]}));
  open.sort((a, b) => b.best[mainIdx] - a.best[mainIdx] || b.scoreHi - a.scoreHi || tiebreak(sites[a.i], sites[b.i]));

  return {use: use.key, version: VERSION, weightings: count, topN: ns, mainN, counts: {scope: funnel[0].left, fit: m, open: mo, out: funnel[0].left - m - mo},
    funnel, fit, open, verdict, blocker, factors: use.factors.map(f => f.id)};
}

// Which facts a use reads, found by running every test against a recorder.
export function factsUsed(use) {
  const seen = new Set();
  for (const probe of [0, 1, 1e9, null, true, false, "x"]) {
    const site = new Proxy({}, {get: (_, name) => { if (typeof name === "string") seen.add(name); return probe; }});
    const run = fn => { try { fn(site); } catch { /* a probe value can be nonsense for a test */ } };
    if (use.scope) run(use.scope);
    for (const g of use.gates) { run(g.test); if (g.show) run(g.show); }
    for (const f of use.factors) for (const p of f.parts || [f]) { if (p.value) run(p.value); if (p.u) run(p.u); if (p.show) run(p.show); }
  }
  return [...seen].filter(f => !f.startsWith("_")).sort();
}

// Every use for one site: fits first, ordered by their weakest factor (how far
// the site falls short of "full" on its worst point), then open, then ruled
// out. Weakest-factor values within 0.05 count as equal and fall back to the
// mean. `standing` maps use key -> precomputed rank facts, attached as given.
export function usesForSite(site, uses, standing = {}) {
  const out = [];
  for (const use of uses) {
    if (use.scope && !use.scope(site)) continue;
    out.push({...evaluate(site, use), group: use.group, standing: standing[use.key] || null});
  }
  const tier = v => v === "fit" ? 0 : v === "open" ? 1 : 2;
  const band = v => Math.round(v / 0.05);
  out.sort((a, b) => tier(a.verdict) - tier(b.verdict) || band(b.floor) - band(a.floor) || b.mean - a.mean
    || (a.use < b.use ? -1 : 1));
  return out;
}
