// Run: node --test tests/node/
// The run of dated pictures behind a site page and the page of sites through the years.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {photoYears, photoRows} from "../../build/photo_years.mjs";
import {pick, yearsHash} from "../../docs/app/years-pick.mjs";
import {describe} from "../../docs/app/timeline.mjs";

const chip = {d: "2024-06-01", d0: "2011-07-01", m: 900};
const shot = (y, s = "x") => ({y, l: String(y), s});

test("a site's own photographs join its archive pictures in order, and win a shared year", () => {
  const got = photoYears({sites: {"A/1": chip}}, {sites: {"A/1": {near: [shot(2011), shot(1938)]}}})["A/1"];
  assert.deepEqual(got.near.map(s => [s.y, s.s, s.f]), [[1938, "x", "img/h/A_1.1938.avif"], [2011, "naip", "img/s/A_1.0.avif"], [2024, "naip", "img/s/A_1.avif"]]);
  assert.equal(got.m, 900);
  assert.equal(got.sat, undefined);
});

test("two pictures are no timeline, and a site without a photograph has none", () => {
  assert.deepEqual(photoYears({sites: {A: chip, B: {none: true}}}, {sites: {B: {near: [shot(1), shot(2), shot(3)]}}}), {});
  assert.deepEqual(photoYears({}, {}), {});
});

test("one archive picture is set against a photograph that has no older one, on the site page only", () => {
  const sites = {A: {d: "2024-06-01", m: 900}}, got = photoYears({sites}, {sites: {A: {near: [shot(1930)]}}});
  assert.deepEqual(got.A, {older: {y: 1930, l: "1930", s: "x", f: "img/h/A.1930.avif"}});
  assert.deepEqual(photoRows(got, [{id: "A", state: "NJ", name: "A", city: null, program: "superfund"}]), []);
  assert.deepEqual(photoYears({sites: {A: chip}}, {sites: {}}), {}, "the site's own two photographs are a slider already");
});

test("satellite pictures alone make a timeline with their own frame width", () => {
  const got = photoYears({sites: {A: {d: "2024-06-01", m: 900}}}, {sites: {A: {w: 8000, sat: [{y: 2020, d: "2020-07-01", s: "landsat"}, {y: 1985, d: "1985-07-01", s: "landsat"}, {y: 1999, d: "1999-07-01", s: "landsat"}]}}}).A;
  assert.equal(got.near, undefined);
  assert.deepEqual([got.w, ...got.sat.map(s => s.y)], [8000, 1985, 1999, 2020]);
});

test("states take turns, each with its longest record first", () => {
  const sites = [["a", "NJ"], ["b", "NJ"], ["c", "OH"], ["d", null]].map(([id, state]) => ({id, state, name: id, city: null, program: "coal"}));
  const run = y => ({near: [shot(y), shot(2000), shot(2024)], m: 900});
  const rows = photoRows({a: run(1950), b: run(1930), c: run(1990)}, sites);
  assert.deepEqual(rows.map(r => r.i), ["b", "c", "a"]);
  assert.deepEqual([rows[0].a, rows[0].z, rows[0].p], [1930, 2024, "NJ"]);
});

test("a site with a rough point has no timeline on its page or on the page of sites", () => {
  const place = {state: "IL", name: "A", city: null, program: "brownfield"}, run = {near: [shot(1938), shot(2000), shot(2024)], m: 900};
  assert.deepEqual(photoRows({A: run}, [{...place, id: "A", approx: true}]), []);
  const history = JSON.parse(fs.readFileSync(new URL("../../docs/img/history.json", import.meta.url), "utf8")).sites;
  const dir = new URL("../../docs/a/detail/", import.meta.url), shown = [];
  for (const f of fs.readdirSync(dir)) shown.push(...Object.values(JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"))).filter(s => s.years));
  assert.ok(Object.keys(history).length && shown.length > 500);
  assert.deepEqual(shown.filter(s => s.approx).map(s => s.id), []);
});

test("filters keep the rows that match all of them, and the address holds only what is set", () => {
  const rows = [{st: "NJ", g: "coal", a: 1930}, {st: "NJ", g: "fuds", a: 1990}, {st: "OH", g: "coal", a: 1984}];
  assert.equal(pick(rows, {}).length, 3);
  assert.equal(pick(rows, {state: "NJ", kind: "coal"}).length, 1);
  assert.equal(pick(rows, {era: "1990"}).length, 2);
  assert.equal(yearsHash({state: "NJ", kind: "", era: null}), "#/years?state=NJ");
  assert.equal(yearsHash({}), "#/years");
});

test("a caption names the date, the width of the frame and false color", () => {
  assert.equal(describe({l: "1980s"}, {infrared: true}, 1609.34), "1980s, 1.0 miles across, false color, growing plants are red");
  assert.equal(describe({l: "1938"}, undefined, null), "1938");
});
