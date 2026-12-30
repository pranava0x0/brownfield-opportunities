import test from "node:test";
import assert from "node:assert/strict";
import {acreageQueue} from "../../scripts/acreage_queue.mjs";

function fixture() {
  const site = (i, id, extra) => ({
    i, id, name: `Site ${id}`, city: "", state: "VA", program: "brownfield", approx: null,
    acres: null, land: null, road: true, ...extra,
  });
  const sites = [
    site(0, "b", {approx: true}),
    site(1, "a"),
    site(2, "c", {acres: 1}),
    site(3, "d", {road: null}),
    site(4, "e", {road: false}),
    site(5, "f", {state: "MD"}),
    site(6, "g", {acres: 10, land: 10}),
    site(7, "h"),
  ];
  const landGate = (field, minimum) => ({id: "land", label: `At least ${minimum} acres`,
    test: s => s[field] == null ? null : s[field] >= minimum});
  const roadGate = {id: "road", test: s => s.road};
  const uses = [
    {key: "large", label: "Large site", gates: [landGate("land", 10), roadGate]},
    {key: "small", label: "Small site", gates: [landGate("acres", 1), roadGate]},
    {key: "other", label: "Other use", gates: [roadGate]},
  ];
  const verdicts = {
    large: Uint8Array.of(2, 2, 2, 2, 7, 2, 129, 28),
    small: Uint8Array.of(2, 2, 1, 2, 7, 2, 1, 28),
  };
  return {sites, uses, readVerdicts: key => verdicts[key]};
}

test("queues only open screens with one missing acreage requirement", () => {
  const {sites, uses, readVerdicts} = fixture();
  const report = acreageQueue(sites, uses, readVerdicts, {state: "VA", limit: 10});
  assert.equal(report.sitesChecked, 7);
  assert.equal(report.candidateSites, 3);
  assert.equal(report.screens, 5);
  assert.deepEqual(report.byUse, [
    {use: "large", label: "Large site", fit: 1, needsEvidence: 4, onlyAcreage: 3},
    {use: "small", label: "Small site", fit: 2, needsEvidence: 3, onlyAcreage: 2},
  ]);
  assert.deepEqual(report.queue.map(row => [row.id, row.screens, row.approximateLocation]), [
    ["a", 2, null], ["b", 2, true], ["c", 1, null],
  ]);
  assert.deepEqual(report.queue[2].requirements, [{use: "large", minimum: "At least 10 acres"}]);
});

test("limits rows without limiting counts and handles an empty selection", () => {
  const {sites, uses, readVerdicts} = fixture();
  const report = acreageQueue(sites, uses, readVerdicts, {limit: 0});
  assert.equal(report.candidateSites, 4);
  assert.equal(report.screens, 7);
  assert.deepEqual(report.queue, []);
  const empty = acreageQueue(sites, uses, readVerdicts, {state: "OH", limit: 10});
  assert.equal(empty.sitesChecked, 0);
  assert.equal(empty.candidateSites, 0);
  assert.deepEqual(empty.queue, []);
  assert.equal(empty.screens, 0);
});

test("rejects verdict columns that cannot align with the site index", () => {
  const {sites, uses} = fixture();
  assert.throws(() => acreageQueue(sites, uses, () => Uint8Array.of(2), {limit: 1}), /Site and verdict counts differ/);
});
