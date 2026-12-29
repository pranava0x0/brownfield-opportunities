// Run: node --test tests/node/
// The files in docs/a, read the way the browser reads them. They are built, not
// committed: run `node build/atlas.mjs` first (scripts/check.sh does).
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs from "node:fs";
import {fileURLToPath} from "node:url";
import zlib from "node:zlib";
import {rankUse, evaluate, TOP_N, WEIGHTINGS, tieOrder} from "../../docs/engine/engine.mjs";
import {activeUses, GROUPS} from "../../docs/engine/uses.mjs";
import {totalMw, listOrder} from "../../build/atlas.mjs";
import {LICENSE_STAGE} from "../../build/topics.mjs";
import {decode, encode, toSites, shardOf} from "../../docs/engine/columns.mjs";
import {FAR} from "../../docs/engine/engine.mjs";

const A = new URL("../../docs/a/", import.meta.url);
const json = f => JSON.parse(fs.readFileSync(new URL(f, A), "utf8"));
const bin = f => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(f, A))));
const m = json("manifest.json"), index = json("index.json"), n = m.sites;
const sites = toSites({...decode(bin("geo.bin"), m.geo.columns, n), ...decode(bin("facts.bin"), m.facts.columns, n)}, n);
const uses = activeUses(f => (m.coverage[f] || 0) > 0 || m.geo.columns.some(c => c.name === f));
const ranks = Object.fromEntries(m.uses.map(u => [u.key, json(`rank/${u.key}.json`)]));

test("atlas CLI rejects invalid input instead of exiting without checking", () => {
  const cli = fileURLToPath(new URL("../../build/atlas.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [cli, "--check"], {
    encoding: "utf8",
    env: {...process.env, ATLAS_DATA_DIR: cli},
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /sites\.json/);
});

test("columns: every kind survives a round trip, and none-in-range stays apart from not-on-record", () => {
  const rows = [{x_mi: 0.4, y_kv: 34.5, z_mw: 12, pop10: 7e6, lat: 64.12345, r: 1.5, ok: true, st: "OH"},
    {x_mi: FAR, y_kv: 0, z_mw: 0, pop10: 0, lat: -14.3, r: 0, ok: false, st: "PA"},
    {x_mi: null, y_kv: null, z_mw: null, pop10: null, lat: null, r: null, ok: null, st: null}];
  const cols = [["x_mi", "d10"], ["y_kv", "n10"], ["z_mw", "u16"], ["pop10", "u32"], ["lat", "i32"], ["r", "f32"], ["ok", "b8"]].map(([name, kind]) => ({name, kind}));
  const e = encode(rows, [...cols, {name: "st", kind: "e8", values: ["OH", "PA"]}]);
  assert.deepEqual(toSites(decode(e.bytes, e.columns, 3), 3).map(({i, ...s}) => s), rows);
});

test("every site has an index row, a unique id and a detail record that agrees with its columns", () => {
  assert.ok(n > 40000);
  for (const k of ["id", "n", "c"]) assert.equal(index[k].length, n);
  assert.equal(new Set(index.id).size, n);
  for (let i = 0; i < n; i += 997) {
    const rec = json(`detail/${shardOf(index.id[i])}.json`)[index.id[i]];
    assert.ok(rec, index.id[i]);
    for (const c of [...m.geo.columns, ...m.facts.columns]) {
      const v = sites[i][c.name];
      assert.deepEqual(rec[c.name] || rec[c.name] === 0 ? rec[c.name] : null, v === false ? null : v, `${index.id[i]} ${c.name}`);   // the record may leave a "no" out
    }
  }
});

test("the published funnel accounts for sites ruled out at each gate", () => {
  for (const [key, r] of Object.entries(ranks)) {
    const c = r.counts;
    assert.equal(c.fit + c.open + c.out, c.scope, key);
    let left = c.scope;
    for (const g of r.funnel.slice(1)) {
      left -= g.failed;
      assert.equal(g.left, left, `${key}/${g.id}`);
    }
    assert.equal(left, c.fit + c.open, key);
  }
});

test("at-least never exceeds at-most, and listed sites were not ruled out", () => {
  for (const [key, r] of Object.entries(ranks)) {
    const verdict = bin(`rank/${key}.bin`);
    assert.equal(verdict.length, n);
    for (const x of r.fit) { x.w.forEach((w, q) => assert.ok(w <= x.h[q], `${key} ${x.id}`)); assert.equal(verdict[x.i] & 3, 1); }
    for (const x of r.open) assert.equal(verdict[x.i] & 3, 2, `${key} ${x.id}`);
  }
});

test("downloaded columns, rankings and site details agree on every national top 50", () => {
  assert.equal(uses.length, m.uses.length);
  assert.deepEqual([m.engine.weightings, m.engine.top_n], [WEIGHTINGS, TOP_N]);
  const tiebreak = tieOrder;      // the same order the build and the browser worker use
  for (const use of uses) {
    const key = use.key, want = ranks[key];
    const got = rankUse(sites, use, {tiebreak});
    const top = want.fit.slice(0, want.mainN);
    const score = want.topN.indexOf(want.mainN);
    assert.equal(top.length, Math.min(want.mainN, want.counts.fit), key);
    assert.equal(new Set(top.map(x => x.id)).size, top.length, key);
    assert.deepEqual(got.counts, want.counts, key);
    assert.deepEqual(got.fit.slice(0, top.length).map(x => [index.id[x.i], x.rank]), top.map(x => [x.id, x.r]), key);
    for (const row of top) {
      const detail = json(`detail/${shardOf(row.id)}.json`)[row.id];
      assert.equal(evaluate(detail, use).verdict, "fit", `${key}/${row.id}`);
      assert.deepEqual(detail.st[key], [row.r, row.t, row.w[score], row.h[score]], `${key}/${row.id}`);
    }
    for (const row of want.open) {
      const facts = evaluate(sites[row.i], use).gates.filter(g => g.status === "unknown").map(g => g.missing);
      assert.equal(row.q, facts.join(", "), `${key}/${row.id}`);
    }
  }
});

test("published verdicts honor DOE conservation designations and use-specific preclusions", () => {
  const DATA = new URL("../../docs/data/", import.meta.url);
  const TYPE = {micro: "microreactor", nuclear: "smr", large: "lwr_pwr", dc: "data_center", edge: "data_center"};
  const parcels = new Map();
  for (const f of fs.readdirSync(DATA).filter(f => f.endsWith("-e2e.json"))) {
    for (const p of JSON.parse(fs.readFileSync(new URL(f, DATA), "utf8")).parcels) parcels.set(`DOE-${p.id}`, p);
  }
  for (const key of Object.keys(ranks)) {
    if (key === "park" || key === "coal") continue;      // coal is asked of coal plants only
    const verdict = bin(`rank/${key}.bin`);
    index.id.forEach((id, i) => {
      const p = parcels.get(id);
      if (p && (p.kind === "conservation" || p.facility_fit?.some(c => c.type === TYPE[key] && c.fit === "precluded"))) {
        assert.equal(verdict[i] & 3, 3, `${key}/${id}`);
      }
    });
  }
});

test("uses are listed by group, then by estimated megawatts in energy and by fitting sites elsewhere", () => {
  const at = Object.fromEntries(m.groups.map((g, i) => [g.key, i]));
  for (let i = 1; i < m.uses.length; i++) {
    const a = m.uses[i - 1], b = m.uses[i];
    assert.ok(at[a.group] <= at[b.group], `${a.key} before ${b.key}`);
    if (a.group !== b.group || Boolean(a.list_last) !== Boolean(b.list_last)) continue;
    const size = u => m.groups[at[u.group]].order === "mw" ? u.mw : u.counts.fit;
    assert.ok(size(a) >= size(b), `${a.key} before ${b.key}`);
  }
  for (const u of m.uses.filter(u => u.group === "energy")) assert.ok(u.mw > 0 && u.mw_basis, u.key);
  const rows = [["a", 1, false], ["b", 9, true], ["c", 5, false]].map(([key, mw, list_last]) => ({key, group: "g", mw, list_last, counts: {fit: 0}}));
  assert.deepEqual(listOrder(rows, [{key: "g", order: "mw"}]).map(u => u.key), ["c", "a", "b"]);
});

test("estimated megawatts count a shared plant once", () => {
  assert.equal(totalMw([{p: "X", v: 500}, {p: "X", v: 500}, {p: null, v: 20}, {p: null, v: 30}], {mw: s => [s.v, s.p]}), 550);
});

test("a group page prints no research note, and no unknown as a known", () => {
  const cells = (g, id) => json(`topic/${g}.json`).sections.find(s => s.id === id).rows.flat().map(c => typeof c === "string" ? {t: c} : c);
  // "Not named on the fetched page" was printed as a federal award program.
  for (const g of ["industry", "materials"]) for (const c of cells(g, "plants")) {
    assert.doesNotMatch(`${c.t} ${c.sub || ""}`, /fetched|not (named|stated)|on (the )?(page|article)/i, JSON.stringify(c));
  }
  // Minnesota repealed part of its program. A missing program name there is unknown, and the page said "None".
  const tax = json("topic/data.json").sections.find(s => s.id === "tax").rows;
  const policy = JSON.parse(fs.readFileSync(new URL("../../docs/data/state-datacenter-policy.json", import.meta.url), "utf8"));
  const none = new Set(["none", "no_state_sales_tax", "pending_legislation", "restrictive"]);
  policy.incentives.forEach((r, i) => {
    if (!r.program) assert.equal(tax[i][1].t, none.has(r.status) ? "None" : "Not on record", r.state);
  });
  assert.ok(policy.incentives.some(r => !r.program && !none.has(r.status)), "the case is still in the data");
  // The intro once said every listed state had a limit in force. Virginia's own note says it has none.
  assert.doesNotMatch(json("topic/data.json").sections.find(s => s.id === "rules").intro, /limit in force/);
  // A licensing stage with no link says so.
  for (const r of json("topic/nuclear.json").sections.find(s => s.id === "licensed").rows) {
    assert.ok((r[1].links || []).length || r[1].sub === "source link not on record", JSON.stringify(r[0]));
  }
});

test("counts by site type add up to the totals", () => {
  for (const [key, r] of Object.entries(ranks)) {
    const sum = k => Object.values(r.by_program).reduce((s, v) => s + v[k], 0);
    assert.deepEqual([sum(0), sum(1), sum(2)], [r.counts.fit, r.counts.open, r.counts.out], key);
  }
});

test("the Energy Department page has every option and permit, and calls nothing signed that is only selected", () => {
  const files = ["hanford", "srs", "portsmouth", "paducah", "wipp"].map(f => JSON.parse(fs.readFileSync(new URL(`../../docs/data/${f}-e2e.json`, import.meta.url), "utf8")));
  const t = json("topic/doe.json"), rows = id => t.sections.find(s => s.id === id).rows;
  assert.equal(rows("options").length, files.flatMap(d => d.parcels.flatMap(p => p.opportunities || [])).length);
  assert.equal(rows("permits").length, files.flatMap(d => d.permitting_pathways).length);
  const standing = (id, use) => rows("options").find(r => r[0].site === id && r[1] === use)[2].t;
  assert.match(standing("DOE-paducah-ai-campus", "Data center"), /nothing signed/);
  assert.match(standing("DOE-hanford-clean-energy-reservation", "Solar and storage"), /nothing signed/);
  assert.match(standing("DOE-ports-technology-campus", "Data center"), /^Signed/);
  for (const p of m.pages) for (const g of p.groups) assert.ok(m.groups.some(x => x.key === g), g);
});

test("each group page has filled tables whose site links open a site", () => {
  const ids = new Set(index.id);
  for (const g of [...GROUPS.filter(g => g.topic), ...m.pages]) {
    const t = json(`topic/${g.key}.json`);
    assert.ok(t.title && t.lede && t.sections.length >= 3, g.key);
    for (const s of t.sections) {
      assert.ok(s.rows.length, `${g.key}/${s.id}`);
      for (const r of s.rows) {
        assert.equal(r.length, s.head.length, `${g.key}/${s.id}`);
        for (const c of r) {
          const v = typeof c === "string" ? {t: c} : c;
          assert.ok(typeof v.t === "string" && v.t && !/undefined|null|NaN/.test(v.t + (v.sub || "")), `${g.key}/${s.id} ${JSON.stringify(c)}`);
          if (v.site) assert.ok(ids.has(v.site), v.site);
          for (const l of v.links || []) assert.match(l.u, /^https?:/);
        }
      }
    }
  }
  // Every catalog row is on a page: the rebuild once left 43 plants and 34 statements out.
  const D = f => JSON.parse(fs.readFileSync(new URL(`../../docs/data/${f}`, import.meta.url), "utf8"));
  const rows = (g, id) => json(`topic/${g}.json`).sections.find(s => s.id === id).rows.length;
  const catalog = D("manufacturing-facilities.json"), policy = D("state-datacenter-policy.json");
  assert.equal(rows("industry", "plants") + rows("materials", "plants"), catalog.sites.length);
  assert.equal(rows("industry", "needs") + rows("materials", "needs"), catalog.requirements.length);
  assert.equal(rows("materials", "nickel"), D("nickel-anchors.json").sites.length);
  assert.deepEqual([rows("data", "tax"), rows("data", "rules")], [51, policy.rules.length]);
  const raw = JSON.parse(fs.readFileSync(new URL("../../docs/data/nuclear-civilian-sites.json", import.meta.url), "utf8")).sites;
  for (const s of raw) assert.ok(LICENSE_STAGE.includes(s.status), `${s.status} has no place in the licensing order`);
});
