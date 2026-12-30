import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {evaluate, outcomeLabel, rank} from "../../docs/engine/replay.mjs";

const readBytes = name => readFileSync(new URL(`../../docs/data/reuse-${name}.json`, import.meta.url));
const read = name => JSON.parse(readBytes(name).toString("utf8"));

test("frozen manifest digests match the research checkpoint", () => {
  const checkpoint = readFileSync(new URL("../../research/reuse-pilot.md", import.meta.url), "utf8");
  for (const name of ["Awards", "Outcomes"]) {
    const matches = checkpoint.split("\n").filter(line => line.startsWith(`| ${name} |`));
    assert.equal(matches.length, 1, `One digest row required for ${name}`);
    const digest = matches[0].match(/`([0-9a-f]{64})`/)?.[1];
    assert.equal(createHash("sha256").update(readBytes(name.toLowerCase())).digest("hex"), digest, name);
  }
});

test("replay ranks all six awards and scores the fixed top three", () => {
  const awards = read("awards");
  const outcomes = read("outcomes");
  const result = evaluate(awards, outcomes);
  assert.deepEqual(result.coalMW.ids, ["EIA-889", "EIA-876", "EIA-861"]);
  assert.equal(result.total, 6);
  assert.equal(result.labeled, 6);
  assert.equal(result.positives, 2);
  assert.equal(result.coalMW.precision, 2 / 3);
  assert.equal(result.coalMW.recall, 1);
  assert.equal(result.activeHost.precision, 1 / 3);
  assert.equal(result.proximity.precision, 1 / 3);
  assert.equal(result.proximity.recall, 1 / 2);
  const shuffled = {...awards, rows: [...awards.rows].reverse()};
  assert.deepEqual(evaluate(shuffled, outcomes), result);
  assert.notDeepEqual(awards.rows, rank(awards));
});

test("missing and stalled outcomes leave precision and recall unresolved", () => {
  const awards = read("awards");
  const outcomes = read("outcomes");
  outcomes.rows = outcomes.rows.filter(row => row.id !== "EIA-889");
  const stalled = outcomes.rows.find(row => row.id === "EIA-876");
  stalled.status = "stalled";
  const result = evaluate(awards, outcomes);
  assert.equal(result.labeled, 4);
  assert.equal(result.coalMW.precision, null);
  assert.equal(result.coalMW.recall, null);
  assert.deepEqual(result.coalMW.precisionBounds, [1 / 3, 1]);
  assert.equal(result.proximity.precision, null);
  assert.deepEqual(result.proximity.precisionBounds, [1 / 6, 1 / 2]);
});

test("the operation deadline includes its last day at all reported precisions", () => {
  for (const operating of ["2025", "2025-12", "2025-12-31"]) {
    assert.equal(outcomeLabel({status: "operating", operating}), true);
  }
  for (const operating of ["2026", "2026-01", "2026-01-01"]) {
    assert.equal(outcomeLabel({status: "operating", operating}), false);
  }
  assert.equal(outcomeLabel({status: "operating", operating: "2025-02-29"}), null);
  assert.equal(outcomeLabel({status: "unknown", operating: null}), null);
  assert.equal(outcomeLabel({status: "terminated", operating: null}), false);
});

test("the replay rejects future feature publications and invalid joins", () => {
  const awards = read("awards");
  const outcomes = read("outcomes");
  awards.sources.icc2022.published = "2023-01-01";
  assert.throws(() => rank(awards), /publication window/);
  outcomes.rows.push(outcomes.rows[0]);
  assert.throws(() => evaluate(read("awards"), outcomes), /duplicate outcome ID/);
  outcomes.rows.pop();
  outcomes.rows[0].id = "EIA-1";
  assert.throws(() => evaluate(read("awards"), outcomes), /outside award cohort/);
});

test("the replay rejects outcome records past the evidence cutoff and unsupported dates", () => {
  const awards = read("awards");
  const outcomes = read("outcomes");
  const newton = outcomes.rows.find(row => row.id === "EIA-6017");
  newton.operating = "2027";
  assert.throws(() => evaluate(awards, outcomes), /Invalid outcome facts/);
  newton.operating = "2026-03";
  outcomes.sources.latest.published = "2026-12-31";
  assert.throws(() => evaluate(awards, outcomes), /publication window/);
});

test("the replay only joins solar outcomes and requires unique positive plant IDs when supplied", () => {
  const awards = read("awards");
  const outcomes = read("outcomes");
  const [first, second] = outcomes.rows;
  first.event = "battery";
  assert.throws(() => evaluate(awards, outcomes), /Invalid outcome event/);
  first.event = "solar";
  first.eiaSolarId = second.eiaSolarId;
  assert.throws(() => evaluate(awards, outcomes), /duplicate solar plant ID/);
  for (const invalid of [0, -1, 1.5, "68148"]) {
    first.eiaSolarId = invalid;
    assert.throws(() => evaluate(awards, outcomes), /Invalid or duplicate solar plant ID/);
  }
  delete first.eiaSolarId;
  assert.equal(evaluate(awards, outcomes).positives, 2);
});

test("the replay rejects malformed, non-HTTPS and credentialed source URLs", () => {
  const awards = read("awards");
  for (const url of ["https://[", "https:///example.org", "http://example.org", "https://user@example.org", "https://ex ample.org"]) {
    awards.sources.icc2022.source_url = url;
    assert.throws(() => rank(awards), /Invalid source/);
  }
});

test("empty manifests leave metrics undefined", () => {
  const empty = {sources: {}, rows: []};
  const result = evaluate(empty, empty);
  assert.equal(result.total, 0);
  assert.equal(result.coalMW.precision, null);
  assert.equal(result.activeHost.recall, null);
  assert.equal(result.proximity.precisionBounds, null);
});
