// Run: node --test tests/node/
// The map layers, the small drawn maps, the points behind them and the list of sites to photograph.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {LAYERS, cellsFor, cellUrl, readAnswer, mergeCells, boundaryUrl, minKv} from "../../docs/app/layers.mjs";
import {project, locatorShape} from "../../docs/app/projection.mjs";
import {aerialSource, aerialUrl} from "../../docs/app/data.mjs";
import {buildMapPoints} from "../../build/map_points.mjs";
import {photoIds, photoLines} from "../../build/photo_sites.mjs";

const root = new URL("../../", import.meta.url);
const read = f => JSON.parse(fs.readFileSync(new URL(f, root), "utf8"));
const css = fs.readFileSync(new URL("docs/app.css", root), "utf8");
const states = read("docs/data/us-states.json");
const layer = key => LAYERS.find(l => l.key === key);

test("cells cover a view, stop at the finest size a layer asks for, and stay on the grid", () => {
  const city = [-90.5, 38.4, -89.8, 39.0];
  const c = cellsFor(city, 9.7, 13);
  assert.ok(c.length >= 1 && c.every(x => x.z === 9));
  assert.equal(cellsFor(city, 15, 9)[0].z, 9);
  const world = cellsFor([-400, -89, 400, 89], 2, 9);
  assert.equal(world.length, 16);
  assert.ok(world.every(x => x.x >= 0 && x.x < 4 && x.y >= 0 && x.y < 4));
  // A cell's own middle falls in that cell.
  const box = new URL(cellUrl(layer("power").parts[0], c[0])).searchParams.get("geometry").split(",").map(Number);
  assert.deepEqual(cellsFor([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2], 9, 9), [c[0]]);
});

test("a wide view asks only for the highest voltages, and a close one for every line", () => {
  assert.deepEqual([3, 5, 6, 7, 12].map(minKv), [500, 345, 230, 0, 0]);
  const where = z => new URL(cellUrl(layer("power").parts[0], {z, x: 0, y: 0})).searchParams.get("where");
  assert.equal(where(4), "VOLTAGE>=500");
  assert.equal(where(9), "1=1");
});

test("an answer that failed with status 200 is an error, and a cut-off one says so", () => {
  const part = layer("power").parts[0];
  assert.throws(() => readAnswer({error: {code: 400, message: "Invalid query"}}, part), /Invalid query/);
  assert.throws(() => readAnswer({}, part));
  assert.throws(() => readAnswer(null, part));
  assert.equal(readAnswer({features: [], properties: {exceededTransferLimit: true}}, part).partial, true);
  assert.equal(readAnswer({features: []}, part).partial, false);
});

test("a line in two cells is drawn once, and an unknown voltage never reads as a number", () => {
  const part = layer("power").parts[0];
  const f = (v, at, id) => ({type: "Feature", id, geometry: {type: "LineString", coordinates: at}, properties: {VOLTAGE: v, OWNER: "NOT AVAILABLE"}});
  const a = readAnswer({features: [f(345, [[0, 0], [1, 1]]), f(-999999, [[5, 5], [6, 6]]), {type: "Feature", geometry: null, properties: {}}]}, part);
  const b = readAnswer({features: [f(345, [[0, 0], [1, 1]]), f(138, [[2, 2], [3, 3]])]}, part);
  const all = mergeCells([a, b]);
  assert.equal(all.length, 3);
  assert.deepEqual(all.map(x => x.properties.t), ["345 kV power line", "Voltage not on record power line", "138 kV power line"]);
  assert.deepEqual(all.map(x => x.properties.VOLTAGE), [345, 0, 138]);
  assert.ok(all.every(x => x.properties.d === ""));
  assert.equal(mergeCells([readAnswer({features: [f(1, [[0, 0], [1, 1]], 7)]}, part), readAnswer({features: [f(1, [[0, 0], [2, 2]], 7)]}, part)]).length, 1);
});

test("every layer has a color in both themes, a credit when an agency publishes it, and a readable name for empty fields", () => {
  const [light, dark] = css.split('[data-theme="dark"]');
  for (const l of LAYERS) {
    assert.ok(light.includes(`${l.tone}:`) && dark.includes(`${l.tone}:`), `${l.tone} is missing from a theme`);
    if (l.parts) {
      assert.ok(l.credit, l.key);
      assert.ok(l.from <= l.cap, l.key);
      for (const p of l.parts) assert.ok(p.name({})[0] || l.key === "bounds", `${l.key} has no name for an empty record`);
    }
  }
});

test("a boundary is asked for by id, only for programs that publish one", () => {
  const where = (id, program) => new URL(boundaryUrl(id, program)).searchParams.get("where");
  assert.equal(where("OHD980794630", "superfund"), "EPA_ID='OHD980794630'");
  assert.equal(where("FUDS-C03VA0027", "fuds"), "DODFUDSPROPERTYIDPK='C03VA0027'");
  assert.equal(where("BRAC-130", "brac"), "OBJECTID=130");
  for (const [id, p] of [["ACRES-1", "brownfield"], ["X' OR 1=1", "superfund"], ["BRAC-1 OR 1=1", "brac"], ["EIA-3", "coal"]]) assert.equal(boundaryUrl(id, p), null);
});

test("the drawn map places each region on the sheet and leaves out the Pacific", () => {
  const on = (lon, lat) => { const p = project(lon, lat); return p && p[0] > 0 && p[0] < 960 && p[1] > 0 && p[1] < 600; };
  for (const [name, lon, lat] of [["Seattle", -122.3, 47.6], ["Miami", -80.2, 25.8], ["Eastport", -67, 44.9], ["San Diego", -117.2, 32.7], ["Fairbanks", -147.7, 64.8], ["Honolulu", -157.9, 21.3], ["San Juan", -66.1, 18.4]]) assert.ok(on(lon, lat), name);
  assert.equal(project(144.8, 13.5), null);
  assert.ok(project(-122.3, 47.6)[0] < project(-80.2, 25.8)[0]);
  assert.ok(project(-122.3, 47.6)[1] < project(-80.2, 25.8)[1]);
});

test("the locator fits a state in its box, Alaska across the date line included", () => {
  for (const [name, lon, lat] of [["Ohio", -81.5, 40], ["Alaska", -147.6, 64.8], ["Alaska", 178.5, 51.5], ["Hawaii", -157.9, 21.3]]) {
    const s = locatorShape(states, name, lon, lat);
    const xy = s.d.match(/-?\d+\.\d/g).map(Number);
    assert.ok(Math.min(...xy) >= 5.9 && Math.max(...xy) <= 90.1, `${name} spills out`);
    assert.ok(s.dot.every(v => v > 0 && v < 96), `${name} dot ${s.dot}`);
  }
  assert.equal(locatorShape(states, "Guam", 144.8, 13.5), null);
});

test("Alaska, Guam and the Northern Marianas use USGS imagery, and the wide frame is wider", () => {
  assert.deepEqual(["OH", "AK", "GU", "MP", "AS", "PR"].map(aerialSource), ["naip", "usgs", "usgs", "usgs", null, "naip"]);
  const width = u => { const [a, , b] = new URL(u).searchParams.get("bbox").split(",").map(Number); return b - a; };
  const at = {lat: 40, lon: -81, state: "OH", acres: 100};
  assert.ok(Math.abs(width(aerialUrl(at, {wider: 4})) / width(aerialUrl(at)) - 4) < 0.01);
  assert.match(aerialUrl({...at, state: "AK"}), /basemap\.nationalmap\.gov/);
});

test("every point on a reference map is a row of the table it sits above", () => {
  const {points} = read("docs/a/points.json"), ids = new Set(read("docs/a/index.json").id), topics = {};
  assert.ok(points.length > 200);
  for (const p of points) {
    topics[p.g] ??= read(`docs/a/topic/${p.g}.json`);
    const s = topics[p.g].sections.find(x => x.id === p.s);
    assert.ok(s, `${p.g} has no table ${p.s}`);
    assert.ok(s.rows.some(r => (r[0].t ?? r[0]) === p.t), `${p.t} is not in ${p.g}/${p.s}`);
    assert.ok(!p.site || ids.has(p.site), `${p.site} is not in the atlas`);
    assert.ok(!p.k || layer(p.k), `no map layer ${p.k}`);
  }
  assert.equal(points.find(p => p.site === "NPP-calvert-cliffs-md").d, "MD, License application withdrawn");
  for (const l of LAYERS.filter(x => ["plants", "nickel", "projects"].includes(x.key))) assert.ok(points.some(p => p.k === l.key), `${l.key} is empty`);
});

test("a row with no coordinates is left off the map, and zero is a coordinate", () => {
  const rows = [{lat: null, lon: -80, n: "a"}, {lat: 40, lon: undefined, n: "b"}, {latitude: 0, longitude: 0, n: "c"}, {lat: 40.123456, lon: -80, n: "d"}];
  const {points} = buildMapPoints([{g: "x", s: "y", file: "f", rows: d => d, row: r => ({t: r.n})}, {g: "x", s: "z", file: "gone", rows: d => d, row: r => r}], () => rows, f => f === "f");
  assert.deepEqual(points.map(p => [p.t, ...p.at]), [["c", 0, 0], ["d", -80, 40.1235]]);
});

test("the photograph list takes leaders, whole kinds and a few per state, once each", () => {
  const sites = [{id: "A", program: "coal", lat: 1, lon: 2, land: 5}, {id: "B", program: "nuclear", lat: 1, lon: 2, land: null}, {id: "C", program: "fuds", lat: null, lon: 2}, {id: "D", program: "fuds", lat: 3, lon: 4, land: 0}];
  const ranks = {dc: {fit: [{id: "D", state: "OH"}, {id: "A", state: "OH"}, {id: "C", state: "PA"}]}, mfg: {fit: [{id: "A", state: "OH"}]}};
  assert.deepEqual(photoIds(sites, ranks, {lead: 1}), ["D", "A"]);
  assert.deepEqual(photoIds(sites, ranks, {kinds: ["nuclear"], perState: 1, uses: ["dc"]}), ["B", "D", "C"]);
  assert.deepEqual(photoIds(sites, ranks), []);
  assert.deepEqual(photoLines([{id: "MIL-fort-hood-tx", program: "military", lat: 31, lon: -97.7, land: 1}], ["MIL-fort-hood-tx"], {}), []);      // its point is off the base
  assert.deepEqual(photoLines(sites, ["A", "B", "C", "D", "gone"], {A: {none: true}}), ["B\t500\t1\t2", "D\t0\t3\t4"]);
});

test("the photograph list names a use it does not know and writes nothing", () => {
  const out = path.join(os.tmpdir(), `photo-sites-${process.pid}.tsv`);
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("build/photo_sites.mjs", root)), "--output", out, "--per-state", "1", "--uses", "dc,nosuch"], {encoding: "utf8"});
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^no use named nosuch\./);
  assert.equal(fs.existsSync(out), false);
});
