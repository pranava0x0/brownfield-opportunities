// Run: node --test tests/node/
// The finder's CSV download and the filters that shape it.
import test from "node:test";
import assert from "node:assert/strict";
import {toCsv} from "../../docs/app/csv.mjs";
import {narrow, MIN_ACRES} from "../../docs/engine/subsets.mjs";

const ctx = {use: {factors: [{label: "Land"}]}, topN: 50, programs: {brownfield: "Brownfield grant property"}, bands: ["Status not reported"], siteUrl: id => `https://x.test/#/site/${id}`};
const row = {i: 1, id: "ACRES-1", n: "Mill", town: "Erie", st: "PA", g: "brownfield", b: 0, a: 12.5, c: [42.1, -80.1], x: ["landfill", "in use"], f: [[0.5, 0.75, "12.5 acres"]], h: [0.9], w: [0.4], r: 3, t: 2, q: "flood zone"};
const parse = text => text.trim().split("\r\n").map(l => [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].slice(0, -1).map(m => m[1].replace(/^"|"$/g, "").replace(/""/g, '"')));

test("csv: one header and one line per site, with numbers left as numbers", () => {
  const [head, line] = parse(toCsv([row], ctx));
  const at = Object.fromEntries(head.map((h, i) => [h, line[i]]));
  assert.equal(at.Rank, "3"); assert.equal(at["Acres used"], "12.5"); assert.equal(at.Longitude, "-80.1");
  assert.equal(at["Share of weightings in the top 50: low"], "0.4"); assert.equal(at["Land: measured"], "12.5 acres");
  assert.equal(at.Notes, "landfill; in use"); assert.equal(at.Page, "https://x.test/#/site/ACRES-1");
  assert.ok(!head.includes("Missing evidence"));
});

test("csv: the needs-evidence list names what is missing and has no rank", () => {
  const [head, line] = parse(toCsv([{...row, w: undefined, r: undefined}], {...ctx, open: true}));
  assert.equal(line[head.indexOf("Missing evidence")], "flood zone");
  assert.ok(!head.includes("Rank"));
});

test("csv: quotes, commas and line breaks survive; a name cannot run as a formula; a missing value is empty", () => {
  const text = toCsv([{...row, n: '=HYPERLINK("http://x")', town: 'A, "B"', a: null}], ctx);
  assert.match(text, /"'=HYPERLINK\(""http:\/\/x""\)"/);
  assert.match(text, /"A, ""B"""/);
  const [head, line] = parse(text);
  assert.equal(line[head.indexOf("Acres used")], "");
  assert.equal(line.length, head.length);
  assert.equal(parse(toCsv([], ctx)).length, 1, "an empty list is a header");
});

test("filters combine, and a site with no acreage is never counted as large enough", () => {
  assert.equal(narrow({}), null); assert.equal(narrow(), null);
  assert.equal(narrow({only: "constructor"}), null);
  const keep = narrow({acres: 100, kind: "superfund", state: "OH"});
  const site = {land: 100, program: "superfund", state: "OH"};
  assert.equal(keep(site), true);
  for (const x of [{land: 99.9}, {land: null}, {program: "fuds"}, {state: "PA"}]) assert.equal(keep({...site, ...x}), false, JSON.stringify(x));
  assert.equal(narrow({only: "ready", acres: 5})({band: 4, land: 5}), true);
  assert.deepEqual(MIN_ACRES, [...MIN_ACRES].sort((a, b) => a - b));
});
