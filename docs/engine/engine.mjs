// Reuse engine: which sites fit a use, and which uses fit a site.
//
// A use has gates (conditions that rule a site out) and graded criteria
// (measured values mapped to 0..1 between a "zero" level and a "full" level).
// There is no fixed weight vector. The ranking runs many trials; each trial
//   1. draws one set of criterion weights from every weighting consistent with
//      the use's stated priority order (uniform on that part of the simplex),
//   2. fills each unknown value with a value drawn from the measured values of
//      sites in the same inventory (so an unknown is neither a pass nor a fail),
//   3. applies the gates, scores the sites that pass, and ranks them.
// A site's result is its mean rank over the trials, the share of trials in
// which it qualifies, the share in which it lands in the top N, and the
// 5th to 95th percentile of its rank.
//
// Runs unchanged in node (build, CLI, tests) and in the browser.

export const VERSION = "engine-2";

export const isNum = v => typeof v === "number" && Number.isFinite(v);

// ---- value functions -------------------------------------------------------
// zero: the value worth nothing; full: the value beyond which more is no
// better. zero > full means lower is better. scale "log" spreads distances the
// way they matter (0.1 mi to 1 mi counts like 1 mi to 10 mi).
export function utility(x, c) {
  if (!isNum(x)) return NaN;
  let a = c.zero, b = c.full, v = x;
  if (c.scale === "log") {
    const e = c.eps ?? 0.05;
    a = Math.log(a + e); b = Math.log(b + e); v = Math.log(Math.max(0, x) + e);
  }
  const t = (v - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

// ---- deterministic randomness ----------------------------------------------
function hash32(a, b, c) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return h >>> 0;
}
export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Weights uniform on the simplex, then arranged so that criteria in an earlier
// priority tier never weigh less than criteria in a later one. With no tiers
// this is the plain uniform simplex.
export function drawWeights(criteria, tiers, rnd) {
  const k = criteria.length;
  const w = new Float64Array(k);
  let sum = 0;
  for (let i = 0; i < k; i++) { w[i] = -Math.log(1 - rnd()); sum += w[i]; }
  for (let i = 0; i < k; i++) w[i] /= sum;
  if (!tiers || !tiers.length) return w;
  const sorted = Array.from(w).sort((x, y) => y - x);
  const out = new Float64Array(k);
  const placed = new Set();
  let next = 0;
  const place = ids => {
    const idx = ids.map(id => criteria.findIndex(c => c.id === id)).filter(i => i >= 0 && !placed.has(i));
    for (let i = idx.length - 1; i > 0; i--) {        // shuffle within the tier
      const j = Math.floor(rnd() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    for (const i of idx) { out[i] = sorted[next++]; placed.add(i); }
  };
  for (const tier of tiers) place(tier);
  place(criteria.map(c => c.id));                    // criteria not named in any tier come last
  return out;
}

// ---- single-site evaluation (no randomness) ---------------------------------
// Gate tests and criterion values read facts through `get(name)`.
export function evaluate(site, use) {
  const get = name => site[name];
  const gates = use.gates.map(g => {
    const r = g.test(get);
    return {id: g.id, label: g.label, status: r === true ? "pass" : r === false ? "fail" : "unknown",
      value: g.show ? g.show(get) : "", needs: g.needs || []};
  });
  const criteria = use.criteria.map(c => {
    const x = c.value(get);
    const u = utility(x, c);
    return {id: c.id, label: c.label, raw: isNum(x) ? x : null, u: Number.isNaN(u) ? null : u,
      value: c.show ? c.show(get) : (isNum(x) ? String(x) : "unknown")};
  });
  const failed = gates.filter(g => g.status === "fail");
  const unknownGates = gates.filter(g => g.status === "unknown");
  const unknownCriteria = criteria.filter(c => c.u === null);
  const verdict = failed.length ? "out" : unknownGates.length ? "open" : "fit";
  return {use: use.key, verdict, blocker: failed[0] || null, gates, criteria,
    unknown: [...unknownGates.map(g => g.label), ...unknownCriteria.map(c => c.label)]};
}

// ---- ranking ----------------------------------------------------------------
// sites: array of fact objects. Each needs `_pool` (inventory key used to pick
// the reference pool for unknown values). Returns per-site statistics aligned
// with `sites`, plus the funnel.
export function rankUse(sites, use, opts = {}) {
  const trials = opts.trials ?? 300;
  const seed = opts.seed ?? 20261227;
  const topN = opts.topN ?? [25, 100];
  const n = sites.length;
  const inScope = new Uint8Array(n);
  for (let i = 0; i < n; i++) inScope[i] = !use.scope || use.scope(name => sites[i][name]) ? 1 : 0;

  // Facts the use reads, discovered by running every test once with a recorder.
  const facts = factsUsed(use);
  const col = {};                 // numeric or boolean fact -> Float64Array (NaN = unknown)
  const kind = {};                // fact -> "num" | "bool" | "text"
  const pools = {};               // fact -> {poolKey -> Float64Array of known values}
  for (const f of facts) {
    kind[f] = "num";
    for (let i = 0; i < n; i++) {
      const v = sites[i][f];
      if (v == null) continue;
      kind[f] = typeof v === "boolean" ? "bool" : typeof v === "number" ? "num" : "text";
      break;
    }
    if (kind[f] === "text") continue;          // text facts are read as they are, never filled in
    const a = new Float64Array(n);
    const byPool = {};
    for (let i = 0; i < n; i++) {
      const v = toNumber(sites[i][f]);
      a[i] = v;
      if (!Number.isNaN(v)) (byPool[sites[i]._pool] = byPool[sites[i]._pool] || []).push(v);
    }
    const all = [].concat(...Object.values(byPool));
    pools[f] = {};
    for (const [k, vals] of Object.entries(byPool)) pools[f][k] = vals.length >= 30 ? Float64Array.from(vals) : null;
    pools[f]["*"] = all.length ? Float64Array.from(all) : null;
    col[f] = a;
  }
  const factIndex = Object.fromEntries(facts.map((f, i) => [f, i]));

  // Deterministic pass: known gate failures leave for good, with the reason.
  const funnel = [{id: "scope", label: use.scopeLabel || "All sites", left: 0}];
  const alive = new Uint8Array(n);
  let left = 0;
  for (let i = 0; i < n; i++) if (inScope[i]) { alive[i] = 1; left++; }
  funnel[0].left = left;
  const blocker = new Int8Array(n).fill(-1);
  use.gates.forEach((g, gi) => {
    let failed = 0, unknown = 0;
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const r = g.test(name => sites[i][name]);
      if (r === false) { alive[i] = 0; blocker[i] = gi; failed++; left--; } else if (r !== true) unknown++;
    }
    funnel.push({id: g.id, label: g.label, failed, unknown, left});
  });

  const cand = [];
  for (let i = 0; i < n; i++) if (alive[i]) cand.push(i);
  const m = cand.length;
  const k = use.criteria.length;
  const rnd = mulberry32(seed);
  const sumRank = new Float64Array(m), qualify = new Uint32Array(m);
  const top = topN.map(() => new Uint32Array(m));
  const ranks = m * trials <= 4e7 ? new Uint32Array(m * trials) : null;
  const score = new Float64Array(m);
  const order = new Uint32Array(m);
  const tie = new Uint32Array(m);
  const meanW = new Float64Array(k);
  let cur = 0, trial = 0;
  const poolOf = (f, i) => pools[f][sites[i]._pool] || pools[f]["*"];
  const get = name => {
    const kd = kind[name];
    if (kd === undefined || kd === "text") return sites[cur][name];
    let v = col[name][cur];
    if (Number.isNaN(v)) {
      const pool = poolOf(name, cur);
      if (!pool) return null;
      v = pool[hash32(cur, factIndex[name], trial + seed) % pool.length];
    }
    return kd === "bool" ? v === 1 : v;
  };

  for (trial = 0; trial < trials; trial++) {
    const w = drawWeights(use.criteria, use.priority, rnd);
    for (let c = 0; c < k; c++) meanW[c] += w[c] / trials;
    let q = 0;
    for (let j = 0; j < m; j++) {
      cur = cand[j];
      let ok = true;
      for (const g of use.gates) if (g.test(get) === false) { ok = false; break; }
      if (!ok) { score[j] = -1; continue; }
      let s = 0;
      for (let c = 0; c < k; c++) {
        const u = utility(use.criteria[c].value(get), use.criteria[c]);
        s += w[c] * (Number.isNaN(u) ? 0 : u);
      }
      score[j] = s;
      order[q++] = j;
    }
    const view = order.subarray(0, q), view0 = view;
    // Equal scores (several sites at the ceiling on every criterion) take a
    // different order each trial, so a tie shows up as a shared mean rank
    // and a wide interval instead of an order set by position in the file.
    for (let r = 0; r < q; r++) tie[view0[r]] = hash32(cand[view0[r]], trial, seed ^ 0x51ed);
    view.sort((a, b) => score[b] - score[a] || tie[a] - tie[b]);
    for (let r = 0; r < q; r++) {
      const j = view[r];
      sumRank[j] += r + 1; qualify[j]++;
      topN.forEach((N, t) => { if (r < N) top[t][j]++; });
      if (ranks) ranks[j * trials + trial] = r + 1;
    }
    for (let j = 0; j < m; j++) if (score[j] < 0) { sumRank[j] += m + 1; if (ranks) ranks[j * trials + trial] = m + 1; }
  }

  const rows = cand.map((i, j) => {
    let lo = null, hi = null;
    if (ranks) {
      const r = Array.from(ranks.subarray(j * trials, (j + 1) * trials)).sort((a, b) => a - b);
      lo = r[Math.floor(0.05 * (trials - 1))]; hi = r[Math.ceil(0.95 * (trials - 1))];
    }
    return {i, mean: sumRank[j] / trials, q: qualify[j] / trials, top: topN.map((_, t) => top[t][j] / trials), lo, hi};
  });
  rows.sort((a, b) => a.mean - b.mean || b.q - a.q || a.i - b.i);
  rows.forEach((r, idx) => { r.rank = idx + 1; });
  return {use: use.key, trials, seed, topN, candidates: m, funnel, rows, blocker,
    weights: Object.fromEntries(use.criteria.map((c, i) => [c.id, meanW[i]])), facts};
}

function toNumber(v) {
  if (v === true) return 1;
  if (v === false) return 0;
  return isNum(v) ? v : NaN;
}

// Which facts a use reads. Each test runs against probes that record the
// names asked for; a few different probe values reach both sides of branches.
export function factsUsed(use) {
  const seen = new Set();
  for (const probe of [0, 1, 1e9, null]) {
    const get = name => { seen.add(name); return probe; };
    try { if (use.scope) use.scope(get); } catch { /* probe values can be nonsense */ }
    for (const g of use.gates) { try { g.test(get); if (g.show) g.show(get); } catch { /* same */ } }
    for (const c of use.criteria) { try { c.value(get); } catch { /* same */ } }
  }
  for (const g of use.gates) for (const f of g.needs || []) seen.add(f);
  for (const c of use.criteria) for (const f of c.needs || []) seen.add(f);
  return [...seen].filter(f => !f.startsWith("_"));
}

// Every use for one site, best first: fits (by standing), then open, then
// ruled out. `standing` maps use key -> {rank, of, q, top} when precomputed.
export function usesForSite(site, uses, standing = {}) {
  const out = [];
  for (const use of uses) {
    if (use.scope && !use.scope(name => site[name])) continue;
    const ev = evaluate(site, use);
    const st = standing[use.key] || null;
    out.push({...ev, label: use.label, standing: st});
  }
  const tier = v => v === "fit" ? 0 : v === "open" ? 1 : 2;
  out.sort((a, b) => tier(a.verdict) - tier(b.verdict)
    || ((a.standing ? a.standing.rank / a.standing.of : 1) - (b.standing ? b.standing.rank / b.standing.of : 1)));
  return out;
}
