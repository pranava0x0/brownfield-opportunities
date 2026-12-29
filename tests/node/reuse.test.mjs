// Run: node --test tests/node/reuse.test.mjs   (needs docs/a)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {PROFILES, FACTORS, communityValues, communityView, siteView, placeOf, bestReuse, prioritize, findingsFor} from "../../docs/engine/reuse.mjs";
import {activeUses, USES, USE_BY_KEY} from "../../docs/engine/uses.mjs";
import {usesForSite} from "../../docs/engine/engine.mjs";
import {buildPlace} from "../../build/places.mjs";
import {toCsv} from "../../docs/app/place-csv.mjs";
import {choose} from "../../docs/app/place-pick.mjs";

const read = f => JSON.parse(fs.readFileSync(new URL(`../../docs/${f}`, import.meta.url), "utf8"));
const va = read("a/place/VA.json"), m = read("a/manifest.json");
const place = {state: "VA", fips: "51770", land: 5, jobless: 4, rent_burden: 0.5, median_income: 60000, homes_near: 400, homes_mile: 2000, sfha: false};
const at = (site, use, id) => communityValues(site, use)[FACTORS.findIndex(f => f.id === id)];
const ev = (use, verdict, missing = []) => ({use, verdict, gates: missing.map(x => ({status: "unknown", missing: x})), blocker: verdict === "out" ? {fail: "under 50 acres"} : null});
const finding = (over = {}) => ({id: "VA-x", state: "VA", places: [], uses: ["dc"], effect: "bars", ...over});

test("every use has a community profile and no profile is left over", () => {
  assert.deepEqual(Object.keys(PROFILES).sort(), USES.map(u => u.key).sort());
  assert.throws(() => communityValues(place, "nothing"), /no community profile/);
});

test("every community measure cites a source and says it is the atlas's own", () => {
  for (const f of FACTORS) { assert.equal(f.kind, "ours"); assert.match(f.source.url, /^https:/); assert.ok(f.why && f.zero && f.full); }
});

test("a missing fact widens the answer, and only for uses that depend on it", () => {
  assert.deepEqual(at({...place, jobless: null}, "mfg", "jobs"), [0, 1]);
  assert.deepEqual(at({...place, jobless: null}, "park", "jobs"), [0, 0]);
  assert.deepEqual(at({...place, homes_near: null}, "dc", "neighbors"), [0, 1]);
  assert.deepEqual(at({...place, homes_near: null}, "housing", "neighbors"), [1, 1]);
  assert.deepEqual(at({...place, homes_mile: null, sfha: null}, "park", "green"), [0, 1]);
  assert.deepEqual(at({...place, homes_mile: null, sfha: true}, "park", "green"), [1, 1]);
});

test("homes nearby count against a noisy use, and large land is measured to a mile", () => {
  assert.ok(at({...place, homes_near: 5}, "dc", "neighbors")[0] > at({...place, homes_near: 900}, "dc", "neighbors")[0]);
  assert.ok(at({...place, homes_near: 300}, "dc", "neighbors")[0] < at({...place, homes_near: 300}, "lightind", "neighbors")[0]);
  assert.equal(at({...place, land: 400, homes_near: 0, homes_mile: 5000}, "dc", "neighbors")[0], 0);
  assert.equal(at({...place, land: 125, homes_near: 0, homes_mile: 5000}, "dc", "neighbors")[0], 1);
});

test("the community view follows the need of the place", () => {
  const poor = {...place, rent_burden: 0.6, jobless: 2, median_income: 120000, homes_mile: 50}, idle = {...place, rent_burden: 0.3, jobless: 7, median_income: 45000, homes_near: 0, homes_mile: 0};
  assert.equal(communityView(poor, ["housing", "mfg", "park"])[0].use, "housing");
  assert.equal(communityView(idle, ["housing", "mfg", "park"])[0].use, "mfg");
});

test("shares are of all weightings, a lone use always leads, and an unknown never narrows the range", () => {
  assert.deepEqual(communityView(place, []), []);
  const [only] = communityView(place, ["park"]);
  assert.deepEqual([only.low, only.high], [1, 1]);
  const known = communityView(place, ["housing", "park", "commercial"]);
  assert.ok(Math.abs(known.reduce((t, r) => t + r.low, 0) - 1) < 1e-9);
  for (const r of communityView({...place, rent_burden: null, jobless: null}, ["housing", "park", "commercial"])) assert.ok(r.low <= r.high);
  const share = s => communityView(s, ["housing", "park"]).find(r => r.use === "housing"), open = share({...place, rent_burden: null});
  for (const rent_burden of [0.2, 0.45, 0.7]) { const x = share({...place, rent_burden}); assert.ok(open.low <= x.low && x.high <= open.high); }
  assert.ok(open.low < open.high);
});

test("place: first of many is 0, a tie takes its middle, and the best use is where the site stands highest", () => {
  assert.equal(placeOf([1, 1], 100), 0);
  assert.equal(placeOf([1, 100], 100), 0.495);
  const v = siteView(["storage", "park"], {storage: [900, 1], park: [900, 1]}, {storage: 1000, park: 30000});
  assert.deepEqual(v.map(x => x.use), ["park", "storage"]);
  assert.throws(() => siteView(["park"], {}, {park: 1}), /no published rank/);
});

test("a missing fact is never a pass, and the page names the fact that would settle the most uses", () => {
  const b = bestReuse(place, [ev("dc", "open", ["land area"]), ev("mfg", "open", ["land area"]), ev("edge", "open", ["flood zone"]), ev("port", "out")], {}, {});
  assert.equal(b.status, "open");
  assert.deepEqual(b.gap, {fact: "land area", uses: ["dc", "mfg"]});
  assert.equal(b.site.length + b.community.length, 0);
  const none = bestReuse(place, [ev("dc", "out"), ev("mfg", "out")], {}, {});
  assert.deepEqual([none.status, none.blockers], ["none", ["under 50 acres"]]);
});

test("a use barred in the site's county leaves the community view only, there and while the rule lasts", () => {
  const go = f => bestReuse(place, [ev("dc", "fit"), ev("park", "fit")], {dc: [1, 1], park: [5, 1]}, {dc: 10, park: 10}, [f], "2026-12-29");
  const local = {places: [{fips: "51770", name: "Roanoke"}]};
  assert.deepEqual(go(finding(local)).community.map(x => x.use), ["park"]);
  assert.equal(go(finding(local)).site[0].use, "dc");
  assert.deepEqual(go(finding(local)).barred, [["dc", "VA-x"]]);
  assert.equal(go(finding({places: [{fips: "51059", name: "Fairfax County"}]})).community.length, 2);
  assert.equal(go(finding({...local, until: "2026-12-28"})).community.length, 2);
  assert.equal(go(finding({...local, effect: "limits"})).community.length, 2);
  assert.equal(findingsFor(place, [finding({state: "NC"})], "").length, 0);
});

test("a site leads only when both views rank it high", () => {
  const mk = (id, pl, jobs) => ({site: {id, i: id, band: 0}, best: {status: "fit", site: [{place: pl}], community: [{values: [[jobs, jobs], [0, 0], [0, 0], [1, 1], [0, 0]]}]}});
  const rows = [mk(1, 0, 0), mk(2, 0.1, 0.9), mk(3, 0.9, 1)];
  prioritize(rows);
  assert.deepEqual(rows.map(r => r.siteRank), [1, 2, 3]);
  assert.deepEqual(rows.map(r => r.communityRank), [3, 2, 1]);
  assert.equal(rows[1].first, 1);
  const used = [mk(1, 0, 1), mk(2, 0.5, 0.5)];
  used[0].site.in_reuse = true;
  prioritize(used);
  assert.deepEqual(used.map(r => [r.siteRank, r.first]), [[1, 2], [2, 1]]);
  assert.deepEqual(prioritize([]), {topN: 10, ranked: 0});
});

test("the Virginia page holds every Virginia site once, and its counts add up", () => {
  const ix = read("a/index.json"), programs = va.by_program;
  assert.equal(new Set(va.sites.map(s => s.id)).size, va.sites.length);
  assert.equal(va.sites.length, m.land_known.VA[1]);
  assert.equal(Object.values(programs).reduce((a, b) => a + b), va.sites.length);
  assert.equal(va.counts.fit + va.counts.open + va.counts.none, va.sites.length);
  for (const s of va.sites) {
    assert.equal(ix.id[s.i], s.id);
    if (s.k === "fit") assert.ok((s.s && s.o || s.bar?.length) && !s.q, s.id);      // an open use must not match a ranked site in the filter
    if (s.k === "open") assert.ok(s.q[0] && s.q[1].length && !s.s, s.id);
    if (s.k === "none") assert.ok(s.no.length, s.id);
  }
});

test("the page names a use only where the published ranking says it fits", () => {
  const byUse = {};
  for (const s of va.sites) for (const u of [s.s?.u, s.m?.u].filter(Boolean)) (byUse[u] ||= []).push(s);
  const rank = Object.fromEntries(Object.keys(byUse).map(u => [u, read(`a/rank/${u}.json`).by_state.VA[0]]));
  for (const [u, list] of Object.entries(byUse)) assert.ok(new Set(list.map(s => s.id)).size <= rank[u], u);
});

test("findings name real uses and link to the sites they touch", () => {
  assert.ok(va.findings.length >= 20);
  for (const f of va.findings) for (const u of f.uses) assert.ok(USE_BY_KEY[u], `${f.id}: ${u}`);
  const statewide = va.findings.filter(f => !f.places.length);
  assert.ok(statewide.length && statewide.every(f => f.sites === va.sites.length));
});

test("another state builds from the same code, with or without local facts", () => {
  const uses = activeUses(f => (m.coverage[f] || 0) > 0 || m.geo.columns.some(c => c.name === f));
  const rec = Object.values(read("a/detail/000.json")).filter(r => r.st && Object.values(r.st).some(x => x[0])).slice(0, 3).map(r => ({...r, state: "OH"}));
  const p = buildPlace("OH", rec, uses, Object.fromEntries(m.uses.map(u => [u.key, u.counts.fit])), [], "2026-12-29");
  assert.equal(p.counts.sites, 3);
  assert.ok(p.sites.filter(s => s.k === "fit").every(s => s.m.w[0] <= s.m.w[1]));
  assert.ok(usesForSite(rec[0], uses).length);
});

test("filters and order: missing ranks go last, and a use matches either view", () => {
  const s = [{id: "a", k: "fit", g: "fuds", y: "Wise", x: ["in use"], n: "B", s: {u: "dc", rk: 2}, m: {u: "park", rk: 1}, o: 2}, {id: "b", k: "fit", g: "brownfield", y: "Wise", x: [], n: "A", s: {u: "park", rk: 1}, o: undefined},
    {id: "c", k: "open", g: "fuds", x: [], n: "C", q: ["land area", ["dc"]]}];
  const ids = v => choose([...s], {tab: "fit", sort: "first", ...v}).map(x => x.id);
  assert.deepEqual(ids({}), ["a", "b"]);
  assert.deepEqual(ids({sort: "name"}), ["b", "a"]);
  assert.deepEqual(ids({use: "park", sort: "land"}), ["b", "a"]);
  assert.deepEqual(ids({idle: 1}), ["b"]);
  assert.deepEqual(ids({tab: "open", use: "dc"}), ["c"]);
  assert.deepEqual(ids({county: "Pulaski"}), []);
});

test("the CSV has one line per site and leaves a missing value empty", () => {
  const lines = toCsv(va, m, id => `x/${id}`).trimEnd().split("\r\n");
  assert.equal(lines.length, va.sites.length + 1);
  assert.doesNotMatch(lines.join("\n"), /undefined|NaN/);
});
