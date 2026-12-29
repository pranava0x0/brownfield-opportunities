// Run: node --test tests/node/
import test from "node:test";
import assert from "node:assert/strict";
import {rankUse, evaluate, valueOf, weightings, factorOf, usesForSite, factsUsed, missingRequirements, FAR, WEIGHTINGS} from "../../docs/engine/engine.mjs";
import {USES, USE_BY_KEY, GROUPS, activeUses, fmt} from "../../docs/engine/uses.mjs";
import {SRC} from "../../docs/engine/sources.mjs";
import {SUBSETS} from "../../docs/engine/subsets.mjs";

const use3 = {
  key: "t", label: "Test", gates: [{id: "g", label: "Gate", test: s => s.ok == null ? null : s.ok}],
  factors: [
    {id: "a", label: "A", zero: 0, full: 1, value: s => s.a},
    {id: "b", label: "B", zero: 0, full: 1, value: s => s.b},
    {id: "c", label: "C", zero: 0, full: 1, value: s => s.c},
  ],
};
const mk = (id, a, b, c, ok = true) => ({id, a, b, c, ok});
const rand = seed => { let t = seed; return () => { t = (t * 1664525 + 1013904223) >>> 0; return t / 4294967296; }; };
function randomSites(n, seed, missing = 0.15) {
  const r = rand(seed);
  const v = () => r() < missing ? null : Math.round(r() * 20) / 20;
  return Array.from({length: n}, (_, i) => mk("s" + String(i).padStart(4, "0"), v(), v(), v(), r() < 0.1 ? false : r() < 0.1 ? null : true));
}

test("valueOf: linear, reversed, log, clamped, missing", () => {
  assert.equal(valueOf(5, {zero: 0, full: 10}), 0.5);
  assert.equal(valueOf(2.5, {zero: 10, full: 0}), 0.75);
  assert.equal(valueOf(-3, {zero: 0, full: 10}), 0);
  assert.equal(valueOf(99, {zero: 0, full: 10}), 1);
  assert.equal(valueOf(null, {zero: 0, full: 10}), null);
  assert.equal(valueOf(NaN, {zero: 0, full: 10}), null);
  assert.equal(valueOf(FAR, {zero: 10, full: 1, scale: "log"}), 0);
  const mid = valueOf(1, {zero: 10, full: 0.1, scale: "log", eps: 0});
  assert.ok(Math.abs(mid - 0.5) < 1e-9, "1 mile is halfway between 0.1 and 10 on a log scale");
});

test("weightings: each sums to one, same call gives the same numbers, order is honoured", () => {
  const W = weightings(4);
  assert.equal(W.length, WEIGHTINGS * 4);
  for (let t = 0; t < WEIGHTINGS; t++) {
    let s = 0;
    for (let j = 0; j < 4; j++) { assert.ok(W[t * 4 + j] >= 0); s += W[t * 4 + j]; }
    assert.ok(Math.abs(s - 1) < 1e-9);
  }
  // Written out, because the function caches by its arguments and a comparison of two calls cannot fail.
  const first = Array.from(weightings(4, {seed: 5}).slice(0, 4)).map(w => +w.toFixed(6));
  assert.deepEqual(first, [0.465902, 0.088575, 0.255162, 0.190362]);
  const O = weightings(3, {order: [[2], [0]]});
  for (let t = 0; t < WEIGHTINGS; t++) {
    assert.ok(O[t * 3 + 2] >= O[t * 3] && O[t * 3] >= O[t * 3 + 1], "factor 2 first, then 0, unnamed factor 1 last");
  }
  // Uniform on the simplex: each factor's mean weight is 1/k.
  let m0 = 0; for (let t = 0; t < WEIGHTINGS; t++) m0 += W[t * 4];
  assert.ok(Math.abs(m0 / WEIGHTINGS - 0.25) < 0.02);
});

test("factorOf: needs-both takes the smaller part, either-works the larger, missing parts widen the pair", () => {
  const both = {id: "x", label: "X", combine: "min", parts: [{id: "p", label: "P", zero: 0, full: 1, value: s => s.p}, {id: "q", label: "Q", zero: 0, full: 1, value: s => s.q}]};
  const either = {...both, combine: "max"};
  assert.deepEqual([factorOf({p: 0.8, q: 0.3}, both).lo, factorOf({p: 0.8, q: 0.3}, both).hi], [0.3, 0.3]);
  assert.deepEqual([factorOf({p: 0.8, q: null}, both).lo, factorOf({p: 0.8, q: null}, both).hi], [0, 0.8]);
  assert.deepEqual([factorOf({p: 0.8, q: null}, either).lo, factorOf({p: 0.8, q: null}, either).hi], [0.8, 1]);
  assert.equal(factorOf({p: 0.8, q: 0.3}, both).limiting.id, "q");
  assert.equal(factorOf({p: 0.8, q: 0.3}, either).limiting.id, "p");
  assert.deepEqual(factorOf({p: null, q: null}, both).missing, ["P", "Q"]);
});

test("gates: a fail removes the site, an unknown sends it to the open list, never to the ranked list", () => {
  const sites = [mk("a", 1, 1, 1, true), mk("b", 1, 1, 1, false), mk("c", 1, 1, 1, null)];
  const r = rankUse(sites, use3);
  assert.deepEqual(r.counts, {scope: 3, fit: 1, open: 1, out: 1});
  assert.deepEqual(r.fit.map(x => sites[x.i].id), ["a"]);
  assert.deepEqual(r.open.map(x => sites[x.i].id), ["c"]);
  assert.deepEqual(Array.from(r.verdict), [1, 3, 2]);
  assert.equal(r.funnel[1].failed, 1);
  assert.equal(r.funnel[1].unknown, 1);
});

test("the spec's worked example: A and C split on the weighting, D is one fact from the top, E can never pass B", () => {
  const sites = [mk("A", 1.0, 0.2, 0.6), mk("B", 0.6, 0.6, 0.6), mk("C", 0.3, 1.0, 0.5), mk("D", 0.9, 0.5, null), mk("E", 0.5, 0.5, 0.5)];
  const r = rankUse(sites, use3, {topN: [2], mainN: 2, count: 4000});
  const by = Object.fromEntries(r.fit.map(x => [sites[x.i].id, x]));
  assert.equal(by.E.worst[0], 0); assert.equal(by.E.best[0], 0);
  // D at worst (road = 0) still beats all but one of A, B, C, E under a quarter of weightings: 0.249 by brute force.
  assert.ok(Math.abs(by.D.worst[0] - 0.25) < 0.03 && by.D.best[0] > 0.9, `D ${by.D.worst[0]}..${by.D.best[0]}`);
  assert.ok(Math.abs(by.A.worst[0] - 0.49) < 0.05, `A worst ${by.A.worst[0]}`);
  assert.ok(Math.abs(by.C.worst[0] - 0.45) < 0.05, `C worst ${by.C.worst[0]}`);
  assert.ok(by.B.worst[0] < 0.2 && by.B.best[0] > 0.6, `B ${by.B.worst[0]}..${by.B.best[0]}`);
});

test("invariants on random data: at-least never exceeds at-most, and a site no worse on every factor never ranks below", () => {
  const sites = randomSites(600, 11);
  const r = rankUse(sites, use3, {topN: [10, 25], mainN: 25});
  for (const x of r.fit) for (let q = 0; q < 2; q++) assert.ok(x.worst[q] <= x.best[q] + 1e-12);
  let checked = 0;
  for (const a of r.fit) for (const b of r.fit) {
    if (a === b) continue;
    if (a.lo.every((v, c) => v >= b.lo[c]) && a.hi.every((v, c) => v >= b.hi[c])) {
      checked++;
      for (let q = 0; q < 2; q++) { assert.ok(a.worst[q] >= b.worst[q]); assert.ok(a.best[q] >= b.best[q]); }
    }
  }
  assert.ok(checked > 1000, `only ${checked} dominating pairs checked`);
});

test("the order of the input file changes nothing", () => {
  const sites = randomSites(400, 3);
  const a = rankUse(sites, use3);
  const shuffled = sites.slice().reverse();
  const b = rankUse(shuffled, use3);
  assert.deepEqual(a.fit.map(x => [sites[x.i].id, x.rank, x.tied, x.worst, x.best]), b.fit.map(x => [shuffled[x.i].id, x.rank, x.tied, x.worst, x.best]));
  assert.deepEqual(a.open.map(x => sites[x.i].id), b.open.map(x => shuffled[x.i].id));
});

test("adding a site that is worse on everything raises nobody's share", () => {
  const sites = randomSites(300, 9, 0);
  const before = rankUse(sites, use3, {topN: [20], mainN: 20});
  const after = rankUse([...sites, mk("zz-worst", 0, 0, 0)], use3, {topN: [20], mainN: 20});
  const b = Object.fromEntries(before.fit.map(x => [sites[x.i].id, x.worst[0]]));
  for (const x of after.fit) { const id = [...sites, {id: "zz-worst"}][x.i].id; if (id !== "zz-worst") assert.equal(x.worst[0], b[id]); }
});

test("sites equal on every factor share a rank; all sites at the ceiling are joint first", () => {
  const sites = [...Array.from({length: 80}, (_, i) => mk("top" + i, 1, 1, 1)), ...randomSites(200, 5, 0).map(s => ({...s, ok: true, a: s.a * 0.9}))];
  const r = rankUse(sites, use3);
  const tops = r.fit.filter(x => sites[x.i].id.startsWith("top"));
  for (const x of tops) { assert.equal(x.rank, 1); assert.equal(x.tied, 80); assert.equal(x.worst[1], 1); }
});

test("fewer candidates than N: everyone is in the top N", () => {
  const r = rankUse(randomSites(12, 2, 0).map(s => ({...s, ok: true})), use3);
  for (const x of r.fit) assert.equal(x.worst[1], 1);
});

test("empty input and a use with no passing site", () => {
  assert.equal(rankUse([], use3).fit.length, 0);
  const r = rankUse([mk("a", 1, 1, 1, false)], use3);
  assert.deepEqual(r.counts, {scope: 1, fit: 0, open: 0, out: 1});
});

test("reverse lookup: fits first by weakest factor, then open, then ruled out", () => {
  const strong = {...use3, key: "strong", factors: use3.factors.slice(0, 1)};
  const weak = {...use3, key: "weak", factors: use3.factors.slice(1, 2)};
  const blocked = {...use3, key: "blocked", gates: [{id: "g", label: "Never", test: () => false}]};
  const open = {...use3, key: "open", gates: [{id: "g", label: "Unknown", test: () => null}]};
  const out = usesForSite({id: "x", a: 0.9, b: 0.2, c: 0.5, ok: true}, [blocked, open, weak, strong]);
  assert.deepEqual(out.map(o => o.use), ["strong", "weak", "open", "blocked"]);
  assert.equal(out[1].weakest.id, "b");
  assert.equal(out[3].blocker.id, "g");
});

// ---- the shipped use definitions -------------------------------------------------
test("every use: unique key, known group, at most five factors, sourced levels", () => {
  const keys = new Set();
  for (const u of USES) {
    assert.ok(!keys.has(u.key), u.key); keys.add(u.key);
    assert.ok(GROUPS.some(g => g.key === u.group), u.key);
    assert.ok(u.factors.length >= 1 && u.factors.length <= 5, `${u.key} has ${u.factors.length} factors`);
    assert.ok(u.blurb && u.blurb.length > 40);
    for (const g of u.gates) {
      assert.ok(["rule", "ours"].includes(g.kind), `${u.key}/${g.id} kind`);
      assert.ok(g.source && g.source.url && g.source.title, `${u.key}/${g.id} source`);
      assert.ok(typeof g.fail === "string" && typeof g.missing === "string", `${u.key}/${g.id} wording`);
    }
    for (const f of u.factors) for (const p of f.parts || [f]) {
      assert.ok(["rule", "ours"].includes(p.kind), `${u.key}/${f.id}/${p.id} kind`);
      assert.ok(p.source && p.source.url, `${u.key}/${f.id}/${p.id} source`);
      assert.ok(typeof p.zero === "number" && typeof p.full === "number" && p.zero !== p.full, `${u.key}/${p.id} levels`);
      if (p.scale === "log") assert.ok(p.zero > 0 && p.full > 0, `${u.key}/${p.id} log levels must be positive`);
    }
  }
  for (const s of Object.values(SRC)) assert.ok(/^https:\/\//.test(s.url), s.url);
});

test("a use never reads cleanup status or incentives", () => {
  const banned = ["band", "band_label", "ready", "controls", "oz", "oz2", "ec", "ec_type", "in_reuse", "npl", "rau"];
  for (const u of USES) for (const f of factsUsed(u)) assert.ok(!banned.includes(f), `${u.key} reads ${f}`);
});

test("activeUses drops gates and parts whose facts are nowhere in the corpus and says so", () => {
  const none = activeUses(() => false);
  const dc = none.find(u => u.key === "dc");
  assert.ok(!dc.gates.some(g => g.id === "protected"));
  assert.ok(!dc.factors.some(f => f.id === "network"));
  assert.ok(dc.unassessed.includes("outside mapped conservation land") && dc.unassessed.includes("internet exchange"));
  const all = activeUses(() => true).find(u => u.key === "dc");
  assert.equal(all.gates.length, USE_BY_KEY.dc.gates.length);
  const logistics = none.find(u => u.key === "logistics");
  assert.equal(logistics.factors.find(f => f.id === "rail").parts.length, 1, "the rail factor keeps its measured part");
});

test("line gate: the nearest qualifying line counts, not the voltage of the nearest line", () => {
  const dc = USE_BY_KEY.dc, gate = dc.gates.find(g => g.id === "line");
  assert.equal(gate.test({line_mi: 0.4, line_kv: 69, line115_mi: 3.1}), true);
  assert.equal(gate.test({line_mi: 0.4, line_kv: 69, line115_mi: 12}), false);
  assert.equal(gate.test({line_mi: 0.4, line_kv: 69, line115_mi: 12, line_unk_mi: 2}), null, "an unreported-voltage line inside the radius keeps it open");
  assert.equal(gate.test({line_mi: FAR, line115_mi: FAR}), false);
  assert.equal(gate.test({}), null);
  const proxy = {line_mi: 30, line115_mi: 30, sub_mi: 1, sub_kv: 138};
  assert.equal(gate.test(proxy), true, "the screen accepts a qualifying substation proxy");
  assert.match(gate.show(proxy), /substation proxy/i);
  assert.match(gate.show(proxy), /30 mi.*mapped/i);
  const measured = {...proxy, line115_mi: 4};
  assert.doesNotMatch(gate.show(measured), /proxy/i);
  assert.match(gate.show(measured), /4\.0 mi/);
  assert.equal(gate.test({line_mi: 30, line115_mi: 30, sub_mi: 1, sub_kv: 34.5}), false, "a distribution substation does not");
});

test("DOE parcel restrictions apply only to the assessed project type", () => {
  const site = {doe_no_smr: true, land: 510, sfha: false, protected: false, popd: 50, line115_mi: 1};
  assert.equal(evaluate(site, USE_BY_KEY.nuclear).verdict, "out");
  assert.equal(evaluate(site, USE_BY_KEY.dc).verdict, "fit");
  assert.equal(evaluate({...site, doe_no_smr: false, doe_no_dc: true}, USE_BY_KEY.dc).verdict, "out");
  assert.equal(evaluate({...site, doe_no_smr: false, doe_no_dc: true, land: 25, ix_mi: 10}, USE_BY_KEY.edge).verdict, "out");
  assert.equal(evaluate({...site, doe_no_dc: true, acres: 510}, USE_BY_KEY.park).verdict, "fit");
});

test("a documented DOE conservation designation rules out development across uses", () => {
  const reserve = {conservation_designation: true, protected: false, acres: 300, land: 300};
  for (const use of USES.filter(u => !u.scope)) {          // a scoped use is never asked of DOE land
    const e = evaluate(reserve, use);
    assert.equal(e.verdict, use.key === "park" ? "fit" : "out", use.key);
    if (use.key !== "park") assert.equal(e.blocker.id, "conservation", use.key);
  }
});

test("a card can name all missing required facts without including a passed gate or a factor", () => {
  const site = {sfha: false, protected: false};
  assert.deepEqual(missingRequirements(site, USE_BY_KEY.dc), ["land area", "distance to a 115 kV line or substation proxy"]);
});

test("housing treats road and rail as noise: farther is better", () => {
  const quiet = USE_BY_KEY.housing.factors.find(f => f.id === "quiet");
  assert.ok(factorOf({road_mi: 1, rail_mi: 2}, quiet).lo > factorOf({road_mi: 0, rail_mi: 0.1}, quiet).lo);
});

test("formatting: no bare numbers, FAR reads as none in range", () => {
  assert.equal(fmt.mi(FAR), "none in range");
  assert.equal(fmt.mi(0.01), "adjacent");
  assert.equal(fmt.mi(null), "not on record");
  assert.equal(fmt.ac(1234.4), "1,234 acres");
});

test("tieOrder: cleanup status leads, then a fixed scatter that does not follow map order", async () => {
  const {tieOrder} = await import("../../docs/engine/engine.mjs");
  const rows = Array.from({length: 200}, (_, i) => ({i, band: i === 150 ? 6 : 3, in_reuse: i === 7}));
  const sorted = [...rows].sort(tieOrder);
  assert.equal(sorted[0].i, 150, "the best cleanup status comes first");
  assert.equal(sorted[199].i, 7, "a site already in use comes after the others at the same status");
  assert.deepEqual(sorted.map(r => r.i), [...rows].reverse().sort(tieOrder).map(r => r.i), "the order does not depend on input order");
  const firstTen = sorted.slice(1, 11).map(r => r.i);
  assert.ok(Math.max(...firstTen) - Math.min(...firstTen) > 60, "the head of a tie is spread across the index range");
});

test("at worst a site is compared with the other sites, never with its own best case", () => {
  const use = {key: "t", label: "t", gates: [], factors: [
    {id: "a", label: "a", zero: 0, full: 1, kind: "ours", value: s => s.a},
    {id: "b", label: "b", zero: 0, full: 1, kind: "ours", value: s => s.b}]};
  const r = rankUse([{id: "A", i: 0, a: 1, b: null}, {id: "B", i: 1, a: 0, b: 0}], use, {topN: [1], mainN: 1, count: 50});
  const A = r.fit.find(x => x.i === 0), B = r.fit.find(x => x.i === 1);
  assert.equal(A.worst[0], 1, "B can never beat A, whatever A's missing fact turns out to be");
  assert.equal(B.best[0], 0);
  assert.ok(A.worst[0] <= A.best[0]);
});

test("the nearby plant that counts is the one worth most, and the 1-mile requirement looks at every plant", async () => {
  const {USES} = await import("../../docs/engine/uses.mjs");
  const firm = USES.find(u => u.key === "firm"), gate = firm.gates.find(g => g.id === "plant");
  const size = firm.factors.find(f => f.id === "size");
  const both = {ret_mi: 0.28, ret_mw: 120, ret_year: 2010, pret_mi: 0.28, pret_mw: 540, pret_year: 2028, plants_checked: true};
  assert.equal(size.value(both), 540);
  assert.equal(gate.test({ret_mi: 0.2, ret_mw: 20, pret_mi: 0.5, pret_mw: 800, plants_checked: true}), true, "the nearer plant is too small, the other qualifies");
  assert.equal(gate.test({ret_mi: 2.5, ret_mw: 800, plants_checked: null}), null, "a plant 2.5 mi off and no full search: unknown, not a fail");
  assert.equal(gate.test({plants_checked: true}), false);
});

test("FEMA zone D and open water are not a pass on the flood requirement", async () => {
  const {USES} = await import("../../docs/engine/uses.mjs");
  const flood = USES.find(u => u.key === "dc").gates.find(g => g.id === "flood");
  assert.equal(flood.test({sfha: null, fz: "D"}), null);
  assert.match(flood.show({sfha: null, fz: "D"}), /not determined/);
  assert.equal(flood.test({sfha: false, fz: "X"}), true);
});

test("a plant search that never covered the site says so, and does not read as none nearby", async () => {
  const {USES} = await import("../../docs/engine/uses.mjs");
  const gate = USES.find(u => u.key === "firm").gates.find(g => g.id === "plant");
  assert.equal(gate.test({plants_checked: null}), null);
  assert.equal(gate.show({plants_checked: null}), "not fully searched");
  assert.equal(gate.test({plants_checked: true}), false);
  assert.equal(gate.show({plants_checked: true}), "none within 3 mi");
});

test("a subset keeps a site only on a report: no report is not available, and not ready", () => {
  const {open, ready} = SUBSETS;
  assert.equal(open.keep({in_reuse: false, fed: false}), true);
  for (const s of [{in_reuse: null, fed: false}, {in_reuse: false, fed: null}, {in_reuse: true, fed: false}, {in_reuse: false, fed: true}, {}])
    assert.equal(open.keep(s), false, JSON.stringify(s));
  assert.equal(ready.keep({band: 4}), true);
  for (const s of [{band: 3}, {band: null}, {}]) assert.equal(ready.keep(s), false, JSON.stringify(s));
});

test("grid text distinguishes a measured line, proxy, searched no-hit and unknown", () => {
  const solar = USE_BY_KEY.solar, gate = solar.gates.find(g => g.id === "line");
  const part = solar.factors.find(f => f.id === "grid").parts.find(p => p.id === "line");
  const line = {line69_mi: 1.2, sub_mi: 0.9, sub_kv: 138};
  for (const show of [gate.show, part.show]) {
    assert.match(show(line), /1\.2 mi.*mapped.*69 kV/);
    assert.doesNotMatch(show(line), /substation proxy/);
    const standIn = {line69_mi: 12, sub_mi: 0.4, sub_kv: 138};
    assert.match(show(standIn), /0\.4 mi.*138 kV.*substation proxy/);
    assert.match(show(standIn), /12 mi.*mapped/);
    assert.match(show({line69_mi: FAR}), /no qualifying line mapped within range/);
    assert.match(show({}), /distance not on record/);
  }
  assert.equal(gate.test({line69_mi: 12, sub_mi: 0.4, sub_kv: 138}), true);
});

// ---- nuclear by size, critical materials, coal ------------------------------------------------
test("nuclear is its own group with three reactor sizes, and critical materials is its own group", () => {
  const keys = g => USES.filter(u => u.group === g).map(u => u.key).sort();
  assert.deepEqual(keys("nuclear"), ["large", "micro", "nuclear"]);
  assert.deepEqual(keys("materials"), ["minerals", "nickel"]);
  assert.equal(GROUPS[0].key, "nuclear");
  assert.ok(GROUPS.find(g => g.key === "nuclear").topic && GROUPS.find(g => g.key === "materials").topic);
});

test("the three reactor sizes split on land, line voltage, city distance and water", () => {
  const verdicts = s => ["micro", "nuclear", "large"].map(k => evaluate(s, USE_BY_KEY[k]).verdict).join(" ");
  const big = {land: 900, sfha: false, protected: false, popd: 40, town_mi: 25, line_mi: 1, line69_mi: 1, line115_mi: 1, line230_mi: 1, bigriver_mi: 4, bigriver_cfs: 9000, water_mi: 30, water_kind: "lake"};
  assert.equal(verdicts(big), "fit fit fit");
  assert.equal(verdicts({...big, land: 200}), "fit fit out");
  assert.equal(verdicts({...big, land: 10}), "fit out out");
  assert.equal(verdicts({...big, land: 4}), "out out out");
  assert.equal(verdicts({...big, line230_mi: 30}), "fit fit out");
  assert.equal(verdicts({...big, line230_mi: 30, line115_mi: 30}), "fit out out");
  assert.equal(verdicts({...big, town_mi: 10}), "fit fit out", "ten miles exactly is not more than ten");
  assert.equal(verdicts({...big, popd: 900}), "fit out out", "a dense area lowers a microreactor and rules out the larger ones");
  assert.equal(verdicts({...big, doe_no_lwr: true}), "fit fit out");
  assert.equal(verdicts({...big, doe_no_micro: true}), "out fit fit");
});

test("a large reactor needs a measured river or tidal water; an unmeasured lake leaves it open", () => {
  const gate = USE_BY_KEY.large.gates.find(g => g.id === "supply");
  assert.equal(gate.test({bigriver_mi: 20, water_mi: FAR}), true);
  assert.equal(gate.test({bigriver_mi: FAR, water_mi: 6, water_kind: "coast"}), true);
  assert.equal(gate.test({bigriver_mi: FAR, water_mi: 6, water_kind: "lake"}), null);
  assert.equal(gate.test({bigriver_mi: 20.1, water_mi: 20.1, water_kind: "coast"}), false);
  assert.equal(gate.test({bigriver_mi: null, water_mi: FAR}), null, "no gage search is not a miss");
  assert.equal(gate.test({}), null);
});

test("recorded ground motion rules a reactor out above its limit; no record claims nothing and says so", () => {
  const quake = k => USE_BY_KEY[k].gates.find(g => g.id === "quake");
  assert.equal(quake("large").test({pgam: 0.3}), true);
  assert.equal(quake("large").test({pgam: Math.fround(0.3)}), true, "the stored value of 0.30 is a hair above it");
  assert.equal(quake("large").test({pgam: 0.37}), false);
  assert.equal(quake("nuclear").test({pgam: 0.37}), true);
  assert.equal(quake("nuclear").test({pgam: 0.59}), false);
  assert.match(quake("large").show({}), /unchecked/);
  for (const k of ["micro", "nuclear", "large"]) assert.ok(USE_BY_KEY[k].unassessed.some(x => /earthquake/.test(x)), k);
});

test("a use never reads what the Army or the NRC decided", () => {
  for (const u of USES) for (const f of factsUsed(u)) assert.ok(!["janus", "license", "reactor", "reactor_policy"].includes(f), `${u.key} reads ${f}`);
});

test("coal plant reuse: a plant running on the same ground under another EIA number rules the site out", () => {
  // Chalk Point: 728 MW of coal retired, no other unit under its number, and 1,614 MW of gas running at the same point.
  const coal = USE_BY_KEY.coal, plant = {program: "coal", plant_status: "retired", retire_year: 2021, own_mw: 728, other_mw: 0, line230_mi: 0.2, land: null};
  const verdict = more => evaluate({...plant, ...more}, coal).verdict;
  assert.equal(verdict({plant_mi: 0, plant_mw: 1614.3, plant_fuel: "natural gas"}), "out");
  assert.equal(verdict({plant_mi: 0.1, plant_mw: 58, plant_fuel: "natural gas"}), "out");
  assert.equal(verdict({plant_mi: 0.1, plant_mw: 49, plant_fuel: "solar"}), "fit");
  assert.equal(verdict({plant_mi: 0.2, plant_mw: 900, plant_fuel: "natural gas"}), "fit");
  // A coal entry at the same point may be the closed plant's own stale record.
  assert.equal(verdict({plant_mi: 0, plant_mw: 728, plant_fuel: "coal"}), "fit");
  // Unknown is never a pass.
  assert.equal(verdict({}), "open");
  assert.equal(verdict({plant_mi: 0, plant_fuel: "natural gas"}), "open");
  assert.equal(verdict({plant_mi: 9999}), "fit");
});

test("coal plant reuse is asked of coal plants only, and needs no acreage", () => {
  const coal = USE_BY_KEY.coal, plant = {program: "coal", plant_status: "retired", retire_year: 2020, own_mw: 900, other_mw: 0, plant_mi: 4, line230_mi: 0.2, land: null};
  assert.equal(evaluate(plant, coal).verdict, "fit");
  assert.equal(evaluate({...plant, plant_status: "retiring"}, coal).verdict, "out");
  assert.equal(evaluate({...plant, other_mw: 50}, coal).verdict, "out");
  assert.equal(evaluate({...plant, other_mw: null}, coal).verdict, "open");
  assert.equal(evaluate({...plant, line230_mi: 3}, coal).verdict, "out");
  assert.deepEqual(usesForSite({program: "superfund"}, [coal]), []);
});

test("the plant uses keep off the flood zone, and a transformer plant needs a 230 kV line", () => {
  const lot = {land: 300, sfha: false, protected: false, line_mi: 1, line115_mi: 1, line230_mi: 1};
  for (const k of ["mfg", "transformer", "turbine", "robotics"]) {
    assert.equal(evaluate(lot, USE_BY_KEY[k]).verdict, "fit", k);
    assert.equal(evaluate({...lot, sfha: true}, USE_BY_KEY[k]).verdict, "out", k);
    assert.equal(evaluate({...lot, sfha: null}, USE_BY_KEY[k]).verdict, "open", k);
    assert.equal(evaluate({...lot, line230_mi: 9}, USE_BY_KEY[k]).verdict, k === "transformer" ? "out" : "fit", k);
  }
});

test("large reactor: a nearer lake or river leaves the distance to tidal water unknown", () => {
  const water = USE_BY_KEY.large.factors.find(f => f.id === "water"), coast = water.parts.find(p => p.id === "coast");
  assert.equal(coast.value({water_kind: "lake", water_mi: 5}), null);
  assert.equal(coast.show({water_kind: "lake", water_mi: 5}), "distance to tidal water not on record");
  assert.equal(coast.value({water_kind: "river", water_mi: 19.9}), null);
  assert.equal(coast.value({water_kind: "lake", water_mi: 20}), FAR);
  assert.equal(coast.value({water_kind: "lake", water_mi: 25}), FAR);
  assert.equal(coast.value({water_kind: "coast", water_mi: 3}), 3);
  assert.equal(coast.value({water_kind: null, water_mi: FAR}), FAR, "searched, no large water in range");
  assert.equal(coast.value({}), null);
});

test("the microreactor use does not claim an earthquake check it never runs", () => {
  const micro = USE_BY_KEY.micro;
  assert.ok(!micro.gates.some(g => g.id === "quake"));
  assert.ok(!micro.unassessed.some(x => /except at/.test(x)));
  assert.ok(micro.unassessed.includes("earthquake ground motion, which this use does not test"));
});

test("the substation part says its voltage is not checked", () => {
  for (const k of ["nuclear", "large"]) {
    const sub = USE_BY_KEY[k].factors.find(f => f.id === "grid").parts.find(p => p.id === "sub");
    assert.match(sub.note, /voltage is not checked/, k);
  }
});

test("large reactor: the river part goes when no site has a large-river distance", () => {
  const parts = has => activeUses(has).find(u => u.key === "large").factors.flatMap(f => f.parts || []).map(p => p.id);
  assert.ok(parts(() => true).includes("river"));
  const without = parts(f => f !== "bigriver_mi");
  assert.ok(!without.includes("river"));
  assert.ok(without.includes("coast"), "tidal water still counts");
});
