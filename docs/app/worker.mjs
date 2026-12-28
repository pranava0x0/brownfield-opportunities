// Ranking off the main thread: one state at a time, or with one factor put first.
// Loads the fact columns once (about 1 MB) and runs the same engine the build runs.
import * as data from "./data.mjs";
import {rankUse, factorOf, tieOrder, TOP_N, MAIN_N} from "../engine/engine.mjs";
import {activeUses} from "../engine/uses.mjs";
import {decode, toSites} from "../engine/columns.mjs";

let loaded = null;
async function load() {
  const m = await data.manifest();
  const [g, f] = await Promise.all([data.bytes("geo.bin"), data.bytes("facts.bin")]);
  const sites = toSites({...decode(g, m.geo.columns, m.sites), ...decode(f, m.facts.columns, m.sites)}, m.sites);
  const has = name => (m.coverage[name] || 0) > 0 || m.geo.columns.some(c => c.name === name);
  return {sites, uses: activeUses(has)};
}
const tiebreak = tieOrder;
const r2 = v => Math.round(v * 100) / 100;
const flags = s => [s.in_reuse && "in use", s.fed && "federal facility", s.landfill && "landfill", s.mine_land && "mine land", s.approx && "location approximate"].filter(Boolean);

self.onmessage = async e => {
  const {job, use, state, first, only, rows = 200} = e.data;
  try {
    const {sites, uses} = await (loaded = loaded || load().catch(err => { loaded = null; throw err; }));
    const u = uses.find(x => x.key === use);
    if (!u) throw new Error(`unknown use ${use}`);
    // "ready" keeps bands 4 and up: an agency has reported the site ready for reuse.
    // "open" drops sites EPA reports in use and federal facilities, which are seldom on the market.
    const keep = only === "ready" ? s => s.band >= 4 : only === "open" ? s => !s.in_reuse && !s.fed : null;
    const pool = state || keep ? sites.filter(s => (!state || s.state === state) && (!keep || keep(s))) : sites;
    const base = {tiebreak, order: first ? [[first]] : null};
    let opts = base;
    if (state || keep) {                          // in a subset the cut-off is 5% of the candidates, between 10 and 50
      const n = Math.min(MAIN_N, Math.max(10, Math.ceil(rankUse(pool, u, {...base, count: 1}).counts.fit * 0.05)));
      opts = {...base, topN: [n], mainN: n};
    }
    const r = rankUse(pool, u, opts);
    const mi = r.topN.indexOf(r.mainN);
    const row = (x, open) => {
      const s = pool[x.i];
      const f = u.factors.map(fc => { const v = factorOf(s, fc), p = v.limiting; return [r2(v.lo), r2(v.hi), p ? (v.parts.length > 1 ? `${p.label}: ${p.text}` : p.text) : ""]; });
      const out = {i: s.i, g: s.program, b: s.band, st: s.state, f, x: flags(s), c: [s.lat, s.lon], a: s.land, h: [r2(x.best[mi])]};
      return open ? {...out, q: u.gates[x.gate]?.missing || "a required fact"} : {...out, r: x.rank, t: x.tied, w: [r2(x.worst[mi])]};
    };
    const verdict = new Uint8Array(sites.length);
    pool.forEach((s, k) => { verdict[s.i] = r.verdict[k] | ((r.blocker[k] < 0 ? 7 : Math.min(6, r.blocker[k])) << 2); });
    r.fit.slice(0, 100).forEach(x => { verdict[pool[x.i].i] |= 0x80; });
    self.postMessage({job, result: {use, state: state || null, first: first || null, n: r.mainN, counts: r.counts, funnel: r.funnel,
      fit: r.fit.slice(0, rows).map(x => row(x, false)), open: r.open.slice(0, Math.round(rows / 2)).map(x => row(x, true)), verdict}}, [verdict.buffer]);
  } catch (err) {
    self.postMessage({job, error: String(err && err.message || err)});
  }
};
