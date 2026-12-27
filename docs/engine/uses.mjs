// Reuse definitions. Each use lists gates (rule a site out) and graded criteria
// (zero = worth nothing, full = no better beyond this). `kind` says where a
// threshold comes from: "rule" is an agency or standards-body figure, "ours" is
// this project's judgment, with the reasoning in `note`.
//
// Facts are read through get(name); names are documented in fields.mjs.
import {isNum} from "./engine.mjs";
import {SRC} from "./sources.mjs";

// ---- formatting --------------------------------------------------------------
export const fmt = {
  mi: v => !isNum(v) ? "unknown" : v < 0.05 ? "adjacent" : v < 10 ? `${v.toFixed(1)} mi` : `${Math.round(v)} mi`,
  ac: v => !isNum(v) ? "unknown" : v < 10 ? `${v.toFixed(1)} ac` : `${Math.round(v).toLocaleString("en-US")} ac`,
  int: v => isNum(v) ? Math.round(v).toLocaleString("en-US") : "unknown",
  cfs: v => isNum(v) ? `${Math.round(v).toLocaleString("en-US")} cfs` : "unknown",
  pct: v => isNum(v) ? `${Math.round(v * 100)}%` : "unknown",
  cents: v => isNum(v) ? `${v.toFixed(1)}¢/kWh` : "unknown",
  kv: v => isNum(v) ? `${Math.round(v)} kV` : "unknown kV",
};

// ---- gate builders -------------------------------------------------------------
const tri = v => v === true ? true : v === false ? false : null;
const gates = {
  outsideFlood: {id: "flood", label: "Outside the mapped flood zone", kind: "rule", source: SRC.fema,
    test: g => { const v = tri(g("sfha")); return v === null ? null : !v; },
    show: g => g("sfha") === true ? `in flood zone${g("fz") ? " " + g("fz") : ""}` : g("sfha") === false ? "outside" : "not mapped",
    fail: "inside a FEMA Special Flood Hazard Area"},
  notProtected: {id: "protected", label: "Not conservation land", kind: "rule", source: SRC.padus,
    test: g => { const v = tri(g("protected")); return v === null ? null : !v; },
    show: g => g("protected") === true ? (g("protected_name") || "protected area") : g("protected") === false ? "no" : "not checked",
    fail: "inside land managed for conservation"},
  land: (min, source, kind = "ours", note) => ({id: "land", label: `At least ${min >= 10 ? Math.round(min) : min} acres`, kind, source, note,
    test: g => isNum(g("acres")) ? g("acres") >= min : null, show: g => fmt.ac(g("acres")), fail: `smaller than ${min} acres`}),
  landAtMost: (max, source, note) => ({id: "landmax", label: `No more than ${max.toLocaleString("en-US")} acres`, kind: "ours", source, note,
    test: g => isNum(g("acres")) ? g("acres") <= max : null, show: g => fmt.ac(g("acres")), fail: `larger than ${max.toLocaleString("en-US")} acres`}),
  within: (fact, max, label, source, kind = "ours", note) => ({id: fact, label, kind, source, note,
    test: g => isNum(g(fact)) ? g(fact) <= max : null, show: g => fmt.mi(g(fact)), fail: `more than ${max} mi away`}),
  lineWithin: (kv, mi, source, kind = "ours", note) => ({id: "line", label: `${kv} kV or higher line within ${mi} mi`, kind, source, note,
    needs: [`line${kv}_mi`],
    test: g => lineTest(g, kv, mi), show: g => lineShow(g, kv), fail: `no ${kv} kV line within ${mi} mi`}),
};
// The nearest line that meets the voltage, not the voltage of the nearest line.
// A line of unreported voltage inside the radius keeps the answer unknown.
function lineTest(g, kv, mi) {
  const q = g(`line${kv}_mi`);
  if (isNum(q)) { if (q <= mi) return true; }
  const any = g("line_mi");
  if (!isNum(any)) return null;
  if (any > mi) return false;
  if (isNum(g("line_kv")) && g("line_kv") >= kv) return true;
  const unk = g("line_unk_mi");
  if (isNum(unk) && unk <= mi) return null;
  return isNum(q) ? false : null;
}
const lineShow = (g, kv) => isNum(g(`line${kv}_mi`)) ? `${fmt.mi(g(`line${kv}_mi`))}` : isNum(g("line_mi")) ? `${fmt.mi(g("line_mi"))} (${fmt.kv(g("line_kv"))})` : "unknown";

// ---- criterion builders ----------------------------------------------------------
const C = {
  near: (id, fact, label, zero, full, source, extra = {}) => ({id, label, zero, full, scale: "log", kind: "ours", source,
    value: g => g(fact), show: g => fmt.mi(g(fact)), ...extra}),
  line: (kv, zero, full, source, extra = {}) => ({id: "line", label: `Distance to a ${kv} kV+ line`, zero, full, scale: "log", kind: "ours", source,
    value: g => isNum(g(`line${kv}_mi`)) ? g(`line${kv}_mi`) : (isNum(g("line_kv")) && g("line_kv") >= kv ? g("line_mi") : null),
    show: g => lineShow(g, kv), needs: [`line${kv}_mi`], ...extra}),
  land: (zero, full, source, extra = {}) => ({id: "land", label: "Land area", zero, full, scale: "log", kind: "ours", source,
    value: g => g("acres"), show: g => fmt.ac(g("acres")), ...extra}),
  substation: (zero, full, source, extra = {}) => ({id: "sub", label: "Distance to a substation", zero, full, scale: "log", kind: "ours", source,
    value: g => g("sub_mi"), show: g => isNum(g("sub_mi")) ? `${fmt.mi(g("sub_mi"))}${isNum(g("sub_kv")) ? ` · ${fmt.kv(g("sub_kv"))}` : ""}` : "unknown", ...extra}),
  hazard: (source, extra = {}) => ({id: "hazard", label: "Natural-hazard risk (county)", zero: 95, full: 40, kind: "ours", source,
    value: g => g("nri"), show: g => isNum(g("nri")) ? `${Math.round(g("nri"))} of 100` : "unknown", ...extra}),
};

// A retired or retiring power plant within three miles leaves a grid
// connection sized for its output; 0..1 by distance and plant size.
function gridInheritance(g) {
  const cand = [[g("ret_mi"), g("ret_mw")], [g("pret_mi"), g("pret_mw")]].filter(([d, mw]) => isNum(d) && isNum(mw) && d <= 3);
  if (!cand.length) return isNum(g("line_mi")) ? 0 : null;       // joined and nothing nearby: a real zero
  return Math.max(...cand.map(([d, mw]) => (d <= 1 ? 1 : 0.5) * Math.min(1, mw / 500)));
}
const inheritShow = g => {
  const d = [["ret", "retired"], ["pret", "retiring"]].map(([p, w]) => [g(`${p}_mi`), g(`${p}_mw`), w, g(`${p}_name`)])
    .filter(x => isNum(x[0]) && x[0] <= 3).sort((a, b) => a[0] - b[0])[0];
  return d ? `${Math.round(d[1])} MW ${d[2]} plant, ${fmt.mi(d[0])}` : "none within 3 mi";
};
const inheritance = (source, extra = {}) => ({id: "inherit", label: "Retired power plant connection nearby", zero: 0, full: 1, kind: "ours", source,
  value: gridInheritance, show: inheritShow, needs: ["ret_mi", "ret_mw", "pret_mi", "pret_mw"], ...extra});

export const GROUPS = [
  {key: "energy", label: "Energy"},
  {key: "digital", label: "Data"},
  {key: "industry", label: "Industry and freight"},
  {key: "community", label: "Community"},
];

export const USES = [];
const define = u => { USES.push(Object.freeze(u)); };

define({
  key: "solar", label: "Utility solar", group: "energy",
  blurb: "Ground-mounted solar of 5 MW and up. Landfill caps and tailings areas suit it because panels sit on ballast and need no deep foundations.",
  gates: [
    gates.land(35, SRC.repower, "rule"),
    gates.lineWithin(69, 10, SRC.repower, "rule"),
    gates.within("road_mi", 10, "Primary road within 10 mi", SRC.repower, "rule"),
    gates.notProtected,
    gates.outsideFlood,
  ],
  criteria: [
    C.land(35, 400, SRC.nrelLand, {note: "About 5 to 7 acres per MW of fixed-tilt or tracking solar; 400 acres holds roughly 60 MW."}),
    C.line(69, 10, 0.5, SRC.repower),
    C.substation(10, 1, SRC.lbnlQueue),
    {id: "sun", label: "Solar resource", zero: 3.5, full: 5.5, kind: "ours", source: SRC.nsrdb,
      value: g => g("ghi"), show: g => isNum(g("ghi")) ? `${g("ghi").toFixed(1)} kWh/m²/day` : "unknown"},
  ],
  priority: [["land", "line"], ["sub", "sun"]],
});

define({
  key: "storage", label: "Battery storage", group: "energy",
  blurb: "Grid batteries need a few acres next to a substation. They suit small sites that cannot take a building.",
  gates: [
    gates.land(2, SRC.nfpa855, "ours", "A 20 MW / 80 MWh yard with setbacks and a collector substation takes about two acres."),
    gates.within("sub_mi", 3, "Substation within 3 mi", SRC.lbnlQueue),
    gates.notProtected,
    gates.outsideFlood,
  ],
  criteria: [
    C.substation(3, 0.2, SRC.lbnlQueue),
    {id: "subkv", label: "Substation voltage", zero: 34.5, full: 230, scale: "log", kind: "ours", source: SRC.osmSub,
      value: g => g("sub_kv"), show: g => fmt.kv(g("sub_kv"))},
    inheritance(SRC.ferc2023),
    C.land(2, 20, SRC.nfpa855),
    C.hazard(SRC.nri),
  ],
  priority: [["sub"], ["subkv", "inherit"], ["land", "hazard"]],
});

define({
  key: "dc", label: "Data center campus", group: "digital",
  blurb: "A 100 MW or larger campus. Power is the binding constraint: a high-voltage line, a substation, and ideally a retired plant's connection.",
  gates: [
    gates.land(50, SRC.afLease, "ours", "Air Force AI data-center lease parcels ran 73 to 560 acres."),
    gates.lineWithin(115, 5, SRC.hifldLines, "ours", "Loads above 100 MW are normally served at transmission voltage."),
    gates.notProtected,
    gates.outsideFlood,
  ],
  criteria: [
    C.line(230, 10, 0.5, SRC.hifldLines),
    C.substation(8, 0.5, SRC.lbnlQueue),
    inheritance(SRC.ferc2023),
    C.land(50, 500, SRC.afLease),
    C.near("ix", "ix_mi", "Distance to an internet exchange", 300, 25, SRC.peeringdb,
      {note: "A stand-in for long-haul fiber, which no public source maps."}),
    C.hazard(SRC.nri),
    {id: "price", label: "Industrial power price (state)", zero: 14, full: 6, kind: "ours", source: SRC.eiaPrice,
      value: g => g("power_c"), show: g => fmt.cents(g("power_c"))},
  ],
  priority: [["line", "sub", "inherit"], ["land"], ["ix", "hazard", "price"]],
});

define({
  key: "heavy", label: "Heavy manufacturing", group: "industry",
  blurb: "Process plants, metals, large fabrication. Rail on site, transmission-voltage power, gas, and a manufacturing workforce in the county.",
  gates: [
    gates.land(50, SRC.mfgMemo),
    gates.within("rail_mi", 2, "Rail within 2 mi", SRC.narn),
    gates.lineWithin(115, 5, SRC.hifldLines),
    gates.notProtected,
    gates.outsideFlood,
  ],
  criteria: [
    C.near("rail", "rail_mi", "Distance to rail", 2, 0.1, SRC.narn),
    C.line(115, 5, 0.5, SRC.hifldLines),
    C.near("gas", "gas_mi", "Distance to a gas pipeline", 10, 0.5, SRC.hifldGas),
    C.land(50, 500, SRC.mfgMemo),
    {id: "workers", label: "Manufacturing jobs in the county", zero: 1000, full: 25000, scale: "log", kind: "ours", source: SRC.qcew,
      value: g => g("mfg_jobs"), show: g => fmt.int(g("mfg_jobs"))},
    C.near("road", "road_mi", "Distance to a primary highway", 10, 0.5, SRC.tiger),
  ],
  priority: [["rail", "line"], ["land", "gas", "workers"], ["road"]],
});

define({
  key: "housing", label: "Housing and mixed use", group: "community",
  blurb: "Small and mid-size parcels inside towns, where cleanup to a residential standard is finished or within reach.",
  gates: [
    gates.landAtMost(200, SRC.hudBrownfields, "Larger tracts are master-planned districts, a different exercise."),
    gates.notProtected,
    gates.outsideFlood,
    {id: "people", label: "At least 500 people per square mile nearby", kind: "ours", source: SRC.census,
      note: "The Census Bureau's threshold for urban block density.",
      test: g => isNum(g("popd")) ? g("popd") >= 500 : null, show: g => isNum(g("popd")) ? `${fmt.int(g("popd"))} per sq mi` : "unknown",
      fail: "fewer than 500 people per square mile within 10 mi"},
  ],
  criteria: [
    {id: "people", label: "People living within 10 mi", zero: 500, full: 4000, scale: "log", kind: "ours", source: SRC.census,
      value: g => g("popd"), show: g => isNum(g("popd")) ? `${fmt.int(g("popd"))} per sq mi` : "unknown"},
    {id: "ready", label: "Cleanup stage", zero: 0, full: 3, kind: "ours", source: SRC.epaReuse,
      value: g => g("ready"), show: g => g("ready_label") || "not published"},
    C.near("road", "road_mi", "Distance to a primary highway", 15, 1, SRC.tiger),
    C.hazard(SRC.nri),
  ],
  priority: [["people", "ready"], ["road", "hazard"]],
});

export const USE_BY_KEY = Object.fromEntries(USES.map(u => [u.key, u]));
