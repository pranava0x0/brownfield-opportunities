// Run: node --test tests/node/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {AUDITS, nearest, outcomeAudit} from "../../build/outcome_audit.mjs";
import {digest, snapshot} from "../../build/screening_snapshot.mjs";
import {haversineMi} from "../../build/corpus.mjs";
import {activeUses} from "../../docs/engine/uses.mjs";

const use = {key: "solar", label: "Utility solar", factors: [], gates: [
  {id: "land", label: "Land", fail: "too small", missing: "land area", test: s => s.land == null ? null : s.land >= 35},
  {id: "road", label: "Road", fail: "no road", missing: "road", test: s => s.road <= 10}]};
const plant = {plant_id: 1, kind: "solar", name: "P", state: "PA", lat: 40, lon: -80, mw: 5, year: 2024};
const site = (id, more) => ({id, name: id, state: "PA", program: "brownfield", lat: 40.001, lon: -80, land: 50, road: 1, ...more});
const file = records => ({records, first_year: 2022, through: "2026-08", source: "EIA", source_url: "https://example.org"});

test("each site near a new plant is counted once under today's verdict, with every rule it fails", () => {
  const far = {lat: 41};
  const {audits: [a], sites, rough_points} = outcomeAudit([site("A"), site("B", {land: null}), site("C", {land: 1}), site("D", {land: 1, road: 50}),
    site("E", far), site("F", {...far, land: 1}), site("G", {approx: true})], [use], file([plant, {...plant, plant_id: 2, lat: 40.0015}]));
  assert.deepEqual([sites, rough_points], [6, 1], "a rough point has no meaningful neighbor");
  assert.deepEqual(a.groups.map(g => [g.verdict, g.sites, g.near[1]]), [["fit", 2, 1], ["open", 1, 1], ["out", 3, 2]]);
  assert.deepEqual(a.rules.map(r => [r.id, r.failed, r.alone]), [["land", 2, 1], ["road", 1, 0]]);
  assert.deepEqual(a.rows.map(r => r.id), ["A", "B", "C", "D"]);
  assert.deepEqual([a.rows[1].q, a.rows[3].x], [["land area"], ["too small", "no road"]]);
});

test("a plant counts only for its kind and size", () => {
  const counted = plants => outcomeAudit([site("A")], [use], file(plants)).audits[0].plant_count;
  assert.equal(counted([{...plant, mw: 4.9}, {...plant, kind: "battery"}, plant]), 1);
  assert.deepEqual(outcomeAudit([site("A")], [use], file([])).audits[0].groups[0].near, [0, 0, 0]);
  assert.deepEqual(outcomeAudit([], [use], file([plant])).audits[0].groups[0], {verdict: "fit", sites: 0, near: [0, 0, 0], plants: [0, 0, 0]});
  assert.deepEqual(outcomeAudit([site("A")], [], file([plant])).audits, []);
});

test("the grid search agrees with measuring every pair, across cells and at high latitude", () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const lat of [20, 40, 64]) {
    const pts = Array.from({length: 400}, (_, i) => ({plant_id: i, mw: i, lat: lat + rnd() * 0.3, lon: -100 + rnd() * 0.5}));
    const find = nearest(pts, 1);
    for (let i = 0; i < 200; i++) {
      const s = {lat: lat + rnd() * 0.3, lon: -100 + rnd() * 0.5};
      const best = Math.min(...pts.map(p => haversineMi(s.lat, s.lon, p.lat, p.lon)));
      assert.equal(find(s)?.[0] ?? null, best <= 1 ? best : null);
    }
  }
});

test("sites that share a plant are counted beside one plant, and no range is claimed for them", () => {
  const copies = Array.from({length: 20}, (_, k) => site(`A${k}`));
  const [fit] = outcomeAudit([...copies, site("Z", {lat: 41, land: 1})], [use], file([plant])).audits[0].groups;
  assert.deepEqual(fit, {verdict: "fit", sites: 20, near: [20, 20, 20], plants: [1, 1, 1]});
});

test("every audited use exists", () => {
  const keys = activeUses(() => true).map(u => u.key);
  for (const a of AUDITS) assert.ok(keys.includes(a.use), a.use);
});

test("a snapshot stores each open site once and shows when it was edited", () => {
  const body = snapshot(["a", "b", "c", "d"], {x: [1, 3, 2 | 4, 3], y: [3, 3 | 8, 1 | 128, 2]}, {uses: ["x", "y"], window: 1, measure: 2, planned_plant_ids: []});
  assert.deepEqual(body.verdicts, {13: ["a"], 21: ["c"], 32: ["d"]});
  assert.equal(body.sites, 4);
  assert.equal(digest(body), body.sha256);
  body.verdicts[13] = [];
  assert.notEqual(digest(body), body.sha256);
});

test("the published snapshot is unchanged since it was frozen", {skip: !fs.existsSync(new URL("../../docs/data/screening-snapshot.json", import.meta.url))}, () => {
  const body = JSON.parse(fs.readFileSync(new URL("../../docs/data/screening-snapshot.json", import.meta.url), "utf8"));
  assert.equal(digest(body), body.sha256);
  assert.ok(body.frozen_at < body.window.from, "frozen before the window opens");
});
