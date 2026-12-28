// node --test tests/test_geo_join.mjs
// Every index primitive is fuzzed against a brute-force answer computed here,
// not with the module's own math.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {ArcGISError, Fetcher} from "../build/fetch.mjs";
import {PointIndex, SegmentIndex, pointInRings} from "../build/geo.mjs";
import {buildRecords, factsFor, loadLayer, loadPoints, polygonFacts, verify} from "../build/join.mjs";
import {LAYERS, OUTPUTS} from "../build/layers.mjs";

const LATITUDES = [25, 40, 48, 64], QUERIES = 2000, R = 3958.7613, RAD = Math.PI / 180;

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

// Great-circle distance by the spherical law of cosines in unit vectors.
const vec = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
function arc(lat1, lon1, lat2, lon2) {
  const a = vec(lat1, lon1), b = vec(lat2, lon2);
  return 2 * R * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));
}
// Closest approach to a segment drawn straight in lat/lon, by ternary search.
function segArc(lat, lon, [aLon, aLat], [bLon, bLat]) {
  if (bLon - aLon > 180) bLon -= 360; else if (bLon - aLon < -180) bLon += 360;
  const at = t => arc(lat, lon, aLat + t * (bLat - aLat), aLon + t * (bLon - aLon));
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (at(a) < at(b)) hi = b; else lo = a; }
  return at((lo + hi) / 2);
}

// lonAt 179.5 makes the features and queries straddle the antimeridian.
for (const [lat0, lon0] of [...LATITUDES.map(l => [l, -95]), [52, 179.5]]) {
  const norm = lon => (lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon);

  test(`nearest line matches brute force at ${lat0}N ${lon0}`, () => {
    const rand = rng(lat0 * 7 + 1), index = new SegmentIndex(), segs = [];
    for (let f = 0; f < 60; f++) {
      let p = [lon0 + (rand() - 0.5) * 8, lat0 + (rand() - 0.5) * 6];
      const line = [p.slice()];
      for (let k = 0; k < 4; k++) { p = [p[0] + (rand() - 0.5) * 0.9, p[1] + (rand() - 0.5) * 0.6]; line.push(p); }
      const shown = line.map(([x, y]) => [norm(x), y]);
      index.addPath(shown, f);
      for (let k = 0; k < 4; k++) segs.push({f, a: shown[k], b: shown[k + 1]});
    }
    index.build();
    let hits = 0, misses = 0;
    for (let q = 0; q < QUERIES; q++) {
      const lat = lat0 + (rand() - 0.5) * 9, lon = norm(lon0 + (rand() - 0.5) * 14);
      const accept = q % 2 ? f => f % 5 === 0 : null, maxMi = [5, 40, 100][q % 3];
      let best = Infinity;
      for (const s of segs) if (!accept || accept(s.f)) best = Math.min(best, segArc(lat, lon, s.a, s.b));
      const got = index.nearest(lat, lon, {maxMi, accept});
      if (Math.abs(best - maxMi) < 0.05) continue;
      if (best > maxMi) { misses++; assert.equal(got, null); continue; }
      hits++;
      const tol = 0.01 + best * 4e-4; // under half the 0.1 mi output rounding, even at 100 mi
      assert.ok(got, `missed a line ${best} mi away at ${lat}, ${lon}`);
      assert.ok(Math.abs(got.mi - best) < tol, `${got.mi} vs ${best} at ${lat}, ${lon}`);
      if (accept) assert.equal(got.feat % 5, 0);
      assert.ok(Math.min(...segs.filter(s => s.f === got.feat).map(s => segArc(lat, lon, s.a, s.b))) - best < tol, "named the wrong feature");
    }
    assert.ok(hits > 500 && misses > 100, `weak fuzz: ${hits} hits, ${misses} misses`);
  });

  test(`nearest point and radius sum match brute force at ${lat0}N ${lon0}`, () => {
    const rand = rng(lat0 * 13 + 5), pts = [];
    for (let i = 0; i < 400; i++) pts.push([lat0 + (rand() - 0.5) * 6, norm(lon0 + (rand() - 0.5) * 8), Math.floor(rand() * 5000)]);
    const index = new PointIndex(pts.map(p => p[0]), pts.map(p => p[1])), weights = pts.map(p => p[2]);
    let far = 0, nonzero = 0;
    for (let q = 0; q < QUERIES; q++) {
      const spread = q % 4 === 0 ? 40 : 9, lat = Math.min(89, lat0 + (rand() - 0.5) * spread), lon = norm(lon0 + (rand() - 0.5) * spread);
      const accept = q % 2 ? i => i % 7 === 0 : null;
      let best = Infinity, sum = 0;
      pts.forEach((p, i) => { const d = arc(lat, lon, p[0], p[1]); if (!accept || accept(i)) best = Math.min(best, d); if (d <= 25) sum += p[2]; });
      const got = index.nearest(lat, lon, {accept});
      assert.ok(Math.abs(got.mi - best) < 1e-6, `${got.mi} vs ${best}`);
      if (accept) assert.equal(got.feat % 7, 0);
      if (best > 100) far++;
      assert.equal(index.nearest(lat, lon, {accept, maxMi: best * 0.99}), null);
      assert.equal(index.sumWithin(lat, lon, 25, weights), sum);
      if (sum) nonzero++;
    }
    assert.ok(far > 50 && nonzero > 200, `weak fuzz: ${far} far, ${nonzero} sums`);
  });

  test(`containment matches a winding-angle answer at ${lat0}N ${lon0}`, () => {
    const rand = rng(lat0 * 17 + 3);
    const ring = (cx, cy, r) => { const p = Array.from({length: 14}, (_, i) => { const a = i / 14 * 2 * Math.PI, k = r * (0.6 + 0.4 * rand()); return [cx + k * Math.cos(a), cy + k * Math.sin(a)]; }); return [...p, p[0]]; };
    // Two separate parts, each with a hole, and an island inside the first hole.
    const parts = [
      {outer: ring(-95, lat0, 1), hole: ring(-95, lat0, 0.5), island: ring(-95, lat0, 0.2)},
      {outer: ring(-92, lat0 + 1, 0.8), hole: ring(-92, lat0 + 1, 0.4), island: null},
    ];
    const rings = parts.flatMap(p => [p.outer, p.hole, p.island].filter(Boolean));
    const within = (x, y, r) => {
      let turn = 0;
      for (let i = 1; i < r.length; i++) { let d = Math.atan2(r[i][1] - y, r[i][0] - x) - Math.atan2(r[i - 1][1] - y, r[i - 1][0] - x); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; turn += d; }
      return Math.abs(turn) > Math.PI;
    };
    const seen = {in: 0, hole: 0, island: 0, out: 0, second: 0};
    for (let q = 0; q < QUERIES; q++) {
      const x = -96.2 + rand() * 5.2, y = lat0 - 1.2 + rand() * 3.2;
      let want = false;
      parts.forEach((p, n) => {
        if (!within(x, y, p.outer)) return;
        if (!within(x, y, p.hole)) { want = true; seen.in++; if (n) seen.second++; } else if (p.island && within(x, y, p.island)) { want = true; seen.island++; } else seen.hole++;
      });
      if (!want) seen.out++;
      assert.equal(pointInRings(x, y, rings), want, `${x}, ${y}`);
    }
    for (const [k, n] of Object.entries(seen)) assert.ok(n > 5, `weak fuzz: ${k} ${n}`);
  });
}

// ---- fetching ----

const reply = (body, status = 200, headers = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), {status, headers});
function stub(responses, extra = {}) {
  const calls = [], waits = [], cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "geo-join-"));
  const f = new Fetcher({cacheDir, sleep: async ms => { waits.push(ms); }, fetchImpl: async (url, init) => { const params = Object.fromEntries(new URLSearchParams(init.body || "")); calls.push({url, params}); return typeof responses === "function" ? responses(url, params) : responses[Math.min(calls.length, responses.length) - 1](); }, ...extra});
  return {f, calls, waits, cacheDir};
}

test("an ArcGIS error sent with HTTP 200 fails and is not cached", async () => {
  const {f, calls} = stub([() => reply({error: {code: 400, message: "Invalid field", details: []}}), () => reply({features: []})]);
  await assert.rejects(f.arcgis("https://x.test/q", {}), ArcGISError);
  assert.equal(calls.length, 1, "a bad query must not be retried");
  assert.deepEqual((await f.arcgis("https://x.test/q", {})).data, {features: []});
});

test("429 and 5xx back off from 10 s, doubling, then succeed and cache", async () => {
  const {f, calls, waits} = stub([() => reply("busy", 429), () => reply("down", 503), () => reply({error: {code: 504, message: "Timeout"}}), () => reply({ok: 1})]);
  assert.deepEqual((await f.get("https://x.test/a", {check: d => { if (d.error) throw new ArcGISError(d.error, ""); }})).data, {ok: 1});
  assert.deepEqual(waits.filter(w => w >= 10_000), [10_000, 20_000, 40_000]);
  assert.ok(waits.filter(w => w === 1500).length === 4, "every request is followed by the host gap");
  await f.get("https://x.test/a");
  assert.equal(calls.length, 4, "the second read comes from the cache");
});

test("a 404 fails at once", async () => {
  const {f, calls} = stub([() => reply("gone", 404)]);
  await assert.rejects(f.get("https://x.test/gone"), /HTTP 404/);
  assert.equal(calls.length, 1);
});

const service = ({count, paged, ids = Array.from({length: count}, (_, i) => i + 1)}) => (url, p) => {
  const feature = i => ({attributes: {OID: i, V: i * 10}, geometry: {x: -90 - i / 100, y: 40}});
  if (url.includes("?f=json")) return reply({objectIdField: "OID", maxRecordCount: 3, advancedQueryCapabilities: {supportsPagination: paged}, editingInfo: {dataLastEditDate: 0}});
  if (p.returnCountOnly) return reply({count});
  if (p.returnIdsOnly) return reply({objectIds: ids});
  if (p.objectIds) return reply({features: p.objectIds.split(",").map(i => feature(+i))});
  return reply({features: ids.slice(+p.resultOffset, +p.resultOffset + +p.resultRecordCount).map(feature)});
};
const LAYER = {title: "t", kind: "point", url: "https://x.test/L/0", outFields: ["V"], attrs: a => ({v: a.V}), facts: [{maxMi: 50, write: (mi, a) => ({port_mi: mi, port_name: String(a.v)})}]};

test("paged and id-batched layers return every feature", async () => {
  for (const paged of [true, false]) {
    const {f} = stub(service({count: 8, paged}));
    assert.equal((await loadLayer(LAYER, f)).attrs.length, 8);
  }
});

test("a short or repeating inventory is refused", async () => {
  await assert.rejects(loadLayer(LAYER, stub(service({count: 8, paged: true, ids: [1, 2, 3, 4, 5]})).f), /Incomplete layer/);
  await assert.rejects(loadLayer(LAYER, stub(service({count: 6, paged: true, ids: [1, 2, 3, 1, 2, 3]})).f), /Repeated/);
});

// ---- joining ----

test("a site with nothing in range still gets a record, with no null fields", async () => {
  const src = await loadLayer(LAYER, stub(service({count: 3, paged: true})).f);
  const pts = [{id: "A", program: "fuds", lat: 40, lon: -90.01}, {id: "B", program: "brac", lat: 13.4, lon: 144.7}];
  const recs = buildRecords(pts, [p => factsFor(p, LAYER, src), () => ({rail_owner: null, ix_name: ""})]);
  assert.deepEqual(recs, [{id: "A", program: "fuds", port_mi: 0, port_name: "10"}, {id: "B", program: "brac"}]);
});

test("protected land is false only for sites that were checked", async () => {
  const square = (x, y, r) => [[x - r, y - r], [x - r, y + r], [x + r, y + r], [x + r, y - r], [x - r, y - r]];
  const unit = (name, gap, rings) => ({attributes: {Category: "Fee", Unit_Nm: name, GAP_Sts: gap, MngNm_Desc: "Unknown", GIS_Acres: 5}, geometry: {rings}});
  const {f, calls} = stub((url, p) => url.includes("?f=json") ? reply({objectIdField: "OID"}) : p.returnCountOnly ? reply({count: 2})
    : JSON.parse(p.geometry).points.length > 2 ? reply({features: [], exceededTransferLimit: true})
      : reply({features: [unit("Refuge", "2", [square(-90, 40, 1)]), unit("Wilderness", "1", [square(-90, 40, 0.5), square(-90, 40, 0.1)])]}));
  const pts = [["in", 40.3, -90], ["hole", 40, -90], ["out", 45, -90], ["none", null, null]].map(([id, lat, lon]) => ({id, program: "fuds", lat, lon}));
  const {facts} = await polygonFacts(pts, LAYERS["protected-land"], f);
  assert.deepEqual(buildRecords(pts, [p => facts.get(p.id)]), [
    {id: "in", program: "fuds", in_protected_area: true, protected_area_name: "Wilderness"},
    {id: "hole", program: "fuds", in_protected_area: true, protected_area_name: "Refuge"},
    {id: "out", program: "fuds", in_protected_area: false},
    {id: "none", program: "fuds"},
  ]);
  assert.ok(calls.length >= 5, "an over-limit batch is split");
});

test("a polygon layer whose query matches nothing fails, and does not write a no for every site", async () => {
  const {f} = stub((url, p) => url.includes("?f=json") ? reply({objectIdField: "OID"}) : p.returnCountOnly ? reply({count: 0}) : reply({features: []}));
  await assert.rejects(polygonFacts([{id: "A", program: "fuds", lat: 40, lon: -90}], LAYERS["protected-land"], f), /no features match/);
});

test("verify names a fact whose stored distance disagrees with a brute-force measure", async () => {
  const src = await loadLayer(LAYER, stub(service({count: 3, paged: true})).f);
  const pts = [{id: "A", program: "fuds", lat: 40, lon: -90.01}];
  const good = buildRecords(pts, [p => factsFor(p, LAYER, src)]);
  assert.deepEqual(verify(pts, good, LAYER, src, 5), []);
  assert.deepEqual(verify(pts, [{...good[0], port_mi: good[0].port_mi + 3}], LAYER, src, 5), ["port_mi"]);
  assert.deepEqual(verify(pts, [{id: "A", program: "fuds"}], LAYER, src, 5), ["port_mi"], "a dropped value is a mismatch");
});

test("rail: a Class I with trackage rights counts, and its subsidiaries map to it", () => {
  const {attrs} = LAYERS["rail-net"];
  assert.deepEqual(attrs({RROWNER1: "XXXX", RROWNER2: "PNWR", TRKRGHTS1: "AMTK", TRKRGHTS2: "UP"}), {owner: "PNWR", class1: "UP"});
  assert.deepEqual(attrs({RROWNER1: "WC"}), {owner: "WC", class1: "CN"});
  assert.deepEqual(attrs({RROWNER1: "MBTA", TRKRGHTS1: "AMTK"}), {owner: "MBTA", class1: null});
});

test("lines: a sentinel voltage is unknown, never low", () => {
  const {attrs} = LAYERS.transmission;
  assert.deepEqual([-999999, 0, null, 138].map(VOLTAGE => attrs({VOLTAGE}).kv), [null, null, null, 138]);
});

test("a coal plant is not its own nearest power plant", () => {
  const layer = LAYERS["power-plant"], attrs = [{code: 7, name: "Self", mw: 900, fuel: "coal"}, {code: 8, name: "Next", mw: 50, fuel: "natural gas"}];
  const src = {attrs, index: new PointIndex([40, 40.1], [-90, -90])};
  const at = extra => factsFor({lat: 40, lon: -90, ...extra}, layer, src);
  assert.equal(at({eia_plant_id: 7}).power_plant_fuel, "natural gas");
  assert.equal(at({name: "Self"}).power_plant_fuel, "natural gas");
  assert.equal(at({name: "Other"}).power_plant_mi, 0);
});

test("every output names registered layers, and no two layers write one field", () => {
  for (const [key, {layers}] of Object.entries(OUTPUTS)) for (const l of layers) assert.ok(LAYERS[l], `${key}: ${l}`);
  assert.equal(new Set(OUTPUTS["overlay-facts"].layers).size, OUTPUTS["overlay-facts"].layers.length);
});

test("terminal names do not repeat their city or state", async () => {
  const {terminalName} = await import("../build/layers.mjs");
  assert.equal(terminalName("Ayer, MA", "Ayer", "MA"), "Ayer, MA");
  assert.equal(terminalName("West Terminal", "Panama City", "FL"), "West Terminal, Panama City, FL");
  assert.equal(terminalName("Detroit Livernois", "Detroit", "MI"), "Detroit Livernois, MI");
});

test("cargo docks: freight stays; marinas, mooring, seafood, ferries and unused docks go", async () => {
  const {isCargoDock} = await import("../build/layers.mjs");
  const dock = (PURPOSE, COMMODITIES = null, FAC_TYPE = "Dock") => isCargoDock({FAC_TYPE, PURPOSE, COMMODITIES});
  const COAL = "Coal,Lignite & Coal Coke", SAND = "Sand, Gravel, Stone, Rock, Limestone, Soil, Dredged Material";
  for (const [p, c] of [["Receipt of alumina."], ["Occasional ship- ment of steel."], ["Mooring barges; and shipment of coal."],
    ["Receipt of seafood; shipment of grain."], [null, COAL], [null, `${SAND} | ${COAL}`], ["Bulk ferro alloys, scrap metal", COAL], ["Container Terminal."]]) assert.equal(dock(p, c), true, p || c);
  for (const [p, c] of [["Not used.", COAL], ["Not used; formerly receipt of coal.", COAL], ["Mooring vessels for repair.", COAL], ["Receipt of seafood; and mooring fishing vessels."], ["Landing for passenger-and-vehicular ferry.", COAL],
    ["Handling supplies for fishing vessels."], ["Bulk ferro alloys, scrap metal"], [null, SAND], [null, "Fish | Unknown or Not Elsewhere Classified"], [null, null]]) assert.equal(dock(p, c), false, p || c);
  assert.equal(dock("Receipt of coal.", COAL, "Marina"), false);
});

test("cargo docks: a parent record is not counted on top of its berths", async () => {
  const {cargoDocks} = await import("../build/layers.mjs");
  const rec = (id, LOC_DOCK, PARENT_OR_CHILD, PURPOSE) => ({id, LOC_DOCK, PARENT_OR_CHILD, PURPOSE, FAC_TYPE: "Dock", COMMODITIES: "Corn"});
  const ids = cargoDocks([rec(1, "a", "Parent"), rec(2, "a", "Child", "Shipment of grain."), rec(3, "b", "Parent"), rec(4, "b", "Child", "Not used."), rec(5, "c", "Parent"), rec(6, "a", null)]).map(r => r.id);
  assert.deepEqual(ids, [2, 5, 6]);
});

test("a nuclear plant is not its own nearest power plant, but its neighbours count", async () => {
  const {LAYERS} = await import("../build/layers.mjs");
  const {skip} = LAYERS["power-plant"].facts[0];
  const site = name => ({program: "nuclear", name}), plant = (name, fuel = "nuclear") => ({name, fuel});
  assert.ok(skip(plant("Donald C Cook"), site("Donald C. Cook"), () => 2));
  assert.ok(skip(plant("Crane Clean Energy Center"), site("Three Mile Island Unit 1"), () => 0.24));
  assert.ok(!skip(plant("TalenEnergy Susquehanna"), site("Bell Bend"), () => 1));
  assert.ok(!skip(plant("Turkey Point", "natural gas"), site("Turkey Point Units 6 & 7"), () => 0.1));
  assert.ok(!skip(plant("Columbia Generating Station"), {program: "doe", name: "Columbia corridor"}, () => 1));
});

test("overlay points: ids unique, curated sets carry their prefix", () => {
  const n = {}; // loadPoints itself throws on a repeated id
  for (const p of loadPoints("all")) n[p.program] = (n[p.program] || 0) + 1;
  assert.ok(n.military >= 14 && n.nuclear >= 60 && n.doe >= 26, JSON.stringify(n));
  for (const p of loadPoints("overlays")) assert.equal(p.id.slice(0, 4), {coal: "EIA-", industry: "GHGR", military: "MIL-", nuclear: "NPP-", doe: "DOE-"}[p.program], p.id);
});

test("the deep dock is the nearest one of 30 ft or more, not the nearest dock", async () => {
  const at = (lon, name, depth) => ({lat: 40, lon, attrs: {name, depth}});
  const layer = {...LAYERS["cargo-dock"], load: async () => ({retrievedAt: "x", features: [at(-90.01, "barge", 12), at(-90.02, "unknown", null), at(-90.1, "ship", 30), at(-90.2, "far", 45)]})};
  const got = factsFor({id: "s", lat: 40, lon: -90}, layer, await loadLayer(layer, null));
  assert.equal(got.dock_name, "barge");
  assert.deepEqual([got.deep_dock_name, got.deep_dock_depth_ft, got.deep_dock_mi], ["ship", 30, 5.3]);
});
