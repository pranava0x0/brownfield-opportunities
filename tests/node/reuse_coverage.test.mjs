import test from "node:test";
import assert from "node:assert/strict";
import {audit} from "../../scripts/reuse_coverage.mjs";

const source = sites => ({generated_at: "2026-01-01", sites});
const fixture = () => ({
  index: {id: ["a", "b", "c", "d"]},
  infra: source([{id: "a"}, {id: "b"}, {id: "off-atlas"}]),
  acres: source([{id: "a"}, {id: "c"}]),
  cleanup: source([{id: "a", cleanup_complete_date: "2025-08-01"}, {id: "orphan"}]),
  redev: source([
    {id: "a", rau_status: "Meets the Measure", in_reuse: "Yes"},
    {id: "b", rau_status: "Does Not Meet the Measure (Retracted)", in_reuse: "Yes"},
    {id: "outside", rau_status: "Meets the Measure (Formerly Retracted)", in_reuse: "No"},
    {id: "c", rau_status: "Does Not Meet the Measure", in_reuse: null},
  ]),
  awards: {rows: [{id: "a"}, {id: "b"}, {id: "c"}, {id: "d"}, {id: "absent"}]},
  solarBytes: Uint8Array.of(129, 6, 15, 12),
  readSite: id => ({a: {land: 60}, b: {}, c: {road_mi: 16.9}}[id]),
});

test("the audit reports source, atlas, and infrastructure intersections", () => {
  const result = audit(fixture());
  assert.equal(result.atlasRows, 4);
  assert.equal(result.infrastructure.rows, 3);
  assert.equal(result.infrastructure.atlas, 2);
  assert.equal(result.acres.atlasAndInfrastructure, 1);
  assert.equal(result.acresCleanup.matchingAcres, 1);
  assert.equal(result.acresCleanup.datedCompletion, 1);
});

test("the reuse table tracks missing records and keeps retractions separate", () => {
  const {epaRedevelopment} = audit(fixture());
  assert.equal(epaRedevelopment.allRows.missing, 1);
  assert.equal(epaRedevelopment.allRows.known, 3);
  assert.equal(epaRedevelopment.atlasRows.known, 2);
  assert.equal(epaRedevelopment.atlasRows.missing, 1);
  assert.deepEqual(epaRedevelopment.allRows.byStatus.map(row => row.rau_status), [
    "Does Not Meet the Measure (Retracted)", "Meets the Measure", "Meets the Measure (Formerly Retracted)",
  ]);
});

test("the screen ignores the upper bits and distinguishes absent hosts", () => {
  const result = audit(fixture());
  assert.deepEqual(result.currentSolarScreen.rows.map(row => row.verdict), [
    "fit", "open", "out", "not in scope", null,
  ]);
  assert.deepEqual(result.currentSolarScreen.rows[1].gate, {
    id: "land", label: "At least 35 acres", status: "unknown",
    value: null, units: "acres", outsideSearchRange: false,
  });
  assert.deepEqual(result.currentSolarScreen.rows[2].gate, {
    id: "road_mi", label: "Primary road within 10 mi", status: "failed",
    value: 16.9, units: "mi", outsideSearchRange: false,
  });
  assert.equal(result.currentSolarScreen.rows[0].gate, null);
  assert.throws(() => audit({...fixture(), solarBytes: Uint8Array.of(1)}), /out of sync/);
});
