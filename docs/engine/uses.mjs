// What a site could become. Each use lists gates (conditions that rule a site
// out) and factors (measurements that make a passing site better or worse).
//
// kind "rule" marks a level stated by an agency or standards body, with the
// source. kind "ours" marks this project's judgment; the note says why.
// A use never reads cleanup status or incentives: those are shown beside the
// result, because a buyer can wait for a cleanup but cannot move a rail line.
import {isNum, FAR, valueOf} from "./engine.mjs";
import {SRC} from "./sources.mjs";

// ---- formatting --------------------------------------------------------------
const n0 = v => Math.round(v).toLocaleString("en-US");
export const fmt = {
  mi: v => !isNum(v) ? "not on record" : v >= FAR ? "none in range" : v < 0.05 ? "adjacent" : v < 10 ? `${v.toFixed(1)} mi` : `${n0(v)} mi`,
  ac: v => !isNum(v) ? "not on record" : v < 10 ? `${(Math.round(v * 10) / 10).toString()} acres` : `${n0(v)} acres`,
  int: v => isNum(v) ? n0(v) : "not on record",
  big: v => !isNum(v) ? "not on record" : v >= 1e6 ? `${(v / 1e6).toFixed(1)} million` : v >= 1e4 ? `${n0(v / 1000)},000` : n0(v),
  kv: v => isNum(v) ? `${n0(v)} kV` : "voltage not reported",
  mw: v => isNum(v) ? `${n0(v)} MW` : "",
};

const tri = v => v === true ? true : v === false ? false : null;

// A much closer high-voltage substation can stand in where mapped lines may have a gap.
function lineBasis(s, kv) {
  const mapped = isNum(s[`line${kv}_mi`]) ? s[`line${kv}_mi`] : (isNum(s.line_kv) && s.line_kv >= kv && isNum(s.line_mi) ? s.line_mi : null);
  const proxy = isNum(s.sub_mi) && s.sub_mi < FAR && isNum(s.sub_kv) && s.sub_kv >= kv && (mapped === null || mapped - s.sub_mi > 2)
    ? s.sub_mi : null;
  return {mapped, proxy};
}
function lineTest(s, kv, mi) {
  const {mapped, proxy} = lineBasis(s, kv);
  const d = proxy ?? mapped;
  if (isNum(d) && d <= mi) return true;
  if (isNum(s.line_unk_mi) && s.line_unk_mi <= mi) return null;      // a line of unreported voltage is inside the radius
  return isNum(d) ? false : (isNum(s.line_mi) && s.line_mi > mi ? false : null);
}
function lineShow(s, kv, cutoff) {
  const {mapped, proxy} = lineBasis(s, kv);
  const mappedText = mapped === null ? "qualifying line distance not on record"
    : mapped >= FAR ? "no qualifying line mapped within range" : `${fmt.mi(mapped)} to a mapped ${kv} kV or higher line`;
  // The gate prefers direct evidence when it already satisfies the cutoff.
  if (proxy !== null && !(mapped !== null && mapped <= cutoff)) {
    return `${fmt.mi(proxy)} to a ${fmt.kv(s.sub_kv)} substation proxy (${mappedText})`;
  }
  return mappedText;
}

const waterShow = (s, k) => { const d = s[k + "_mi"];
  if (!isNum(d)) return "not on record"; if (d >= FAR) return "none within 50 mi";
  return `${s[k + "_name"] || {lake: "a lake", reservoir: "a reservoir", river: "a river", canal: "a canal", coast: "tidal water"}[s[k + "_kind"]] || "water"}, ${fmt.mi(d)}`; };

// ---- gates ---------------------------------------------------------------------
const G = {
  land: (min, src, kind = "ours", note) => ({id: "land", label: `At least ${min} acres`, kind, source: src, note,
    test: s => isNum(s.land) ? s.land >= min : null, show: s => landShow(s),
    fail: `under ${min} acres`, missing: "land area"}),
  flood: {id: "flood", label: "Outside the mapped special flood hazard area", kind: "ours", source: SRC.fema,
    note: "The atlas screens at the recorded site point using FEMA's Special Flood Hazard Area. A project assessment considers the whole parcel.",
    test: s => { const v = tri(s.sfha); return v === null ? null : !v; },
    show: s => s.sfha === true ? `in flood zone${s.fz ? " " + s.fz : ""}` : s.sfha === false ? (s.fz ? `zone ${s.fz}` : "") : /^D$/i.test(s.fz || "") ? "zone D: FEMA has not determined the hazard" : s.fz ? `FEMA maps this point as ${s.fz.toLowerCase()}` : "flood map not on record",
    fail: "inside the FEMA flood zone", missing: "flood zone"},
  open: {id: "protected", label: "Outside mapped conservation land", kind: "ours", source: SRC.padus, needs: ["protected"],
    note: "This gate checks the recorded site point against PAD-US GAP status 1 and 2.",
    test: s => { const v = tri(s.protected); return v === null ? null : !v; },
    show: s => s.protected === true ? (s.protected_name || "inside a mapped protected area")
      : s.protected === false ? "outside mapped GAP 1 or 2 at the recorded point" : "not checked",
    fail: "inside mapped conservation land", missing: "conservation status"},
  conservation: {id: "conservation", label: "No documented DOE conservation designation", kind: "ours", source: SRC.doeSites,
    note: "The atlas excludes documented DOE conservation land units from development screens. See site notes for the designation.",
    needs: ["conservation_designation"], test: s => s.conservation_designation !== true,
    show: s => s.conservation_designation === true ? "DOE land unit designated for conservation" : "",
    fail: "the DOE land unit is designated for conservation", missing: "DOE land designation"},
  plan: fact => ({id: "plan", label: "No DOE parcel assessment ruling out this use", kind: "ours", source: SRC.doeSites,
    note: "A documented parcel assessment can rule out this project type. A missing assessment gives no assurance of availability. See the site notes for the project-specific evidence.",
    needs: [fact], test: s => s[fact] !== true, show: s => s[fact] === true ? "Ruled out in the parcel assessment. See the site notes." : "",
    fail: "the DOE parcel assessment rules out this use", missing: "DOE parcel assessment"}),
  within: (fact, max, label, src, kind = "ours", note, extra = {}) => ({id: fact, label, kind, source: src, note,
    test: s => isNum(s[fact]) ? s[fact] <= max : null, show: s => fmt.mi(s[fact]),
    fail: `more than ${max} mi away`, missing: label.toLowerCase(), ...extra}),
  line: (kv, mi, src, note) => ({id: "line", label: `${kv} kV or higher line or substation proxy within ${mi} mi`, kind: "ours", source: src,
    note: [note, "The atlas can use a qualifying substation where no qualifying line is mapped or the line is more than 2 miles farther away."].filter(Boolean).join(" "),
    test: s => lineTest(s, kv, mi), show: s => lineShow(s, kv, mi),
    fail: `no qualifying ${kv} kV line or substation proxy within ${mi} mi`, missing: `distance to a ${kv} kV line or substation proxy`}),
};
const landShow = s => !isNum(s.land) ? "area not on record" : s.land_basis === "open" ? `${fmt.ac(s.land)} open (of ${fmt.ac(s.acres)} recorded)`
  : s.land_basis === "paved" ? `${fmt.ac(s.land)} not under water (of ${fmt.ac(s.acres)} recorded)` : `${fmt.ac(s.land)} recorded`;

// ---- factor parts ----------------------------------------------------------------
const P = {
  near: (id, fact, label, zero, full, src, extra = {}) => ({id, label, zero, full, scale: "log", kind: "ours", source: src,
    value: s => s[fact], show: s => fmt.mi(s[fact]), ...extra}),
  line: (kv, zero, full, src, extra = {}) => ({id: "line", label: `${kv} kV or higher line or substation proxy`, zero, full, scale: "log", kind: "ours", source: src,
    value: s => { const {mapped, proxy} = lineBasis(s, kv); return proxy ?? mapped; }, show: s => lineShow(s, kv), ...extra}),
  sub: (zero, full, src, extra = {}) => ({id: "sub", label: "Substation", zero, full, scale: "log", kind: "ours", source: src,
    value: s => s.sub_mi, show: s => isNum(s.sub_mi) && s.sub_mi < FAR && isNum(s.sub_kv) ? `${fmt.mi(s.sub_mi)} (${fmt.kv(s.sub_kv)})` : fmt.mi(s.sub_mi), ...extra}),
};
// ---- factors -----------------------------------------------------------------------
const F = {
  land: (zero, full, src, extra = {}) => ({id: "land", label: "Land", zero, full, scale: "log", kind: "ours", source: src,
    value: s => s.land, show: s => landShow(s), ...extra}),
  grid: (kv, [lz, lf], [sz, sf], extra = {}) => ({id: "grid", label: "Grid connection", combine: "min",
    why: "The score uses the weaker of line and substation proximity. A qualifying substation can substitute for missing or much farther mapped lines.",
    parts: [P.line(kv, lz, lf, SRC.hifldLines), P.sub(sz, sf, SRC.osmSub)], ...extra}),
  near: (id, fact, label, zero, full, src, extra = {}) => ({...P.near(id, fact, label, zero, full, src), ...extra}),
  hazard: (extra = {}) => ({id: "hazard", label: "Natural hazard risk", zero: 95, full: 40, kind: "ours", source: SRC.nri,
    note: "FEMA's county risk percentile. Full value at the 40th percentile or lower; none at the 95th.",
    value: s => s.nri, show: s => isNum(s.nri) ? `riskier than ${n0(s.nri)}% of U.S. counties` : "not on record", ...extra}),
  people: (zero, full, extra = {}) => ({id: "people", label: "People within 10 miles", zero, full, scale: "log", kind: "ours", source: SRC.census, needs: ["pop10"],
    value: s => s.pop10, show: s => fmt.big(s.pop10), ...extra}),
  workers: (zero, full, extra = {}) => ({id: "workers", label: "Manufacturing jobs in the county", zero, full, scale: "log", kind: "ours", source: SRC.qcew, needs: ["mfg_jobs"],
    note: "Private-sector manufacturing employment, a sign that the skills and suppliers are already nearby.",
    value: s => s.mfg_jobs, show: s => fmt.int(s.mfg_jobs), ...extra}),
  // Workers in the trade itself, or a large manufacturing base: whichever is stronger.
  // BLS withholds a county's count when it would reveal a single employer, so a
  // missing trade count is unknown, not zero.
  trade: (label, trades, extra = {}) => ({id: "workers", label, combine: "max",
    why: "People already doing this work in the county, or a large manufacturing workforce to hire from. The stronger of the two counts.",
    parts: [...trades.map(([fact, name, full = 5000]) => ({id: fact, label: name, zero: 100, full, scale: "log", kind: "ours", source: SRC.qcew, needs: [fact],
      value: s => s[fact], show: s => isNum(s[fact]) ? `${n0(s[fact])} jobs` : "not published"})),
      {id: "mfg", label: "All manufacturing", zero: 1000, full: 25000, scale: "log", kind: "ours", source: SRC.qcew, needs: ["mfg_jobs"],
        value: s => s.mfg_jobs, show: s => isNum(s.mfg_jobs) ? `${n0(s.mfg_jobs)} jobs` : "not on record"}], ...extra}),
  sun: (extra = {}) => ({id: "sun", label: "Sunlight", zero: 3.5, full: 5.5, kind: "ours", source: SRC.nsrdb, needs: ["ghi"],
    note: "Average daily global horizontal irradiance. 3.5 kWh/m² is the Pacific Northwest coast; 5.5 is the desert Southwest.",
    value: s => s.ghi, show: s => isNum(s.ghi) ? `${s.ghi.toFixed(1)} kWh/m² a day` : "not on record", ...extra}),
};

// A retired or retiring power plant close by leaves a grid connection sized
// for its output. 0..1 from distance (full within 1 mile, half to 3) and size.
const plantValue = p => (p[0] <= 1 ? 1 : 0.5) * Math.min(1, p[1] / 500);
function plantNearby(s, within = 3) {
  const list = [[s.ret_mi, s.ret_mw, "retired", s.ret_name, s.ret_year], [s.pret_mi, s.pret_mw, "retiring", s.pret_name, s.pret_year]]
    .filter(x => isNum(x[0]) && x[0] <= within && isNum(x[1]));
  // The one worth most, not the nearest: a 540 MW unit still running beats a 120 MW unit closed in 2010.
  list.sort((a, b) => plantValue(b) - plantValue(a) || b[1] - a[1] || a[0] - b[0]);
  return list[0] || null;
}
const inheritPart = {id: "inherit", label: "Retired plant's connection", zero: 0, full: 1, kind: "ours", source: SRC.ferc2023,
  note: "FERC lets a new project reuse a retiring generator's interconnection. Full value for a plant of 500 MW or more within a mile.",
  u: s => { const p = plantNearby(s); if (p) return plantValue(p); return s.plants_checked ? 0 : null; },
  show: s => { const p = plantNearby(s); return p ? `${fmt.mw(p[1])} ${p[2]} plant ${fmt.mi(p[0])} away` : s.plants_checked ? "none within 3 mi" : "not fully searched"; }};

export const GROUPS = [
  {key: "energy", label: "Energy"},
  {key: "data", label: "Data"},
  {key: "industry", label: "Industry and freight"},
  {key: "community", label: "Community"},
];

const POWER_NOTE = "Grid proximity uses mapped lines and substations. Available capacity and connection rights require utility confirmation.";
export const USES = [];
const define = ({plan, ...u}) => {
  const landGates = u.key === "park" ? [] : [G.conservation];
  if (plan) landGates.push(G.plan(plan));
  USES.push({...u, gates: [...landGates, ...u.gates]});
};

// ============================== Energy =============================================
define({key: "solar", label: "Utility solar", group: "energy", fullAcres: 420,
  blurb: "Ground-mounted solar of 5 MW and up. Landfill caps and tailings suit it: panels sit on ballast and need no deep foundations.",
  gates: [
    G.land(35, SRC.repower, "ours", "The atlas uses EPA's preliminary 35-acre screening threshold."),
    G.line(69, 10, SRC.repower),
    G.within("road_mi", 10, "Primary road within 10 mi", SRC.repower, "ours", "The atlas uses Census primary roads as a proxy for EPA's graded-road screening criterion."),
    G.open,
  ],
  factors: [
    F.land(35, 420, SRC.lbnlLand, {note: "A 100 MW tracking plant takes about 420 acres at 4.2 acres per MW."}),
    F.grid(69, [10, 1], [10, 1], {note: "EPA's landfill guide treats one mile as the practical limit for an affordable tie line."}),
    F.sun(),
  ],
  unassessed: ["slope", "state siting rules", POWER_NOTE]});

define({key: "csolar", label: "Community solar", group: "energy", fullAcres: 21,
  blurb: "Solar of up to about 5 MW that connects to the local distribution grid and sells to subscribers. It fits the small sites that make up most of the inventory.",
  gates: [G.land(5, SRC.lbnlLand, "ours", "About 1 MW at the low end of land use."), G.open],
  factors: [
    F.land(5, 21, SRC.njCsep, {note: "5 MW, a common program cap, takes 14 to 21 acres."}),
    {...P.sub(5, 1, SRC.osmSub), id: "grid", label: "Substation"},
    F.sun(),
  ],
  unassessed: ["whether the state has an open community solar program", "feeder hosting capacity", POWER_NOTE]});

define({key: "storage", label: "Battery storage", group: "energy", fullAcres: 10,
  blurb: "Grid batteries need a few acres beside a substation and can sit on a slab without digging into a capped site.",
  gates: [G.land(1, SRC.epaBess), G.flood, G.open],
  factors: [
    F.grid(69, [3, 0.5], [3, 0.25]),
    F.land(1, 10, SRC.epaBess, {note: "Published land use runs from 0.03 to 1.5 acres per MW, so megawatts are not inferred from acres."}),
    F.hazard(),
  ],
  unassessed: ["distance to occupied buildings (EPA advises a 330 ft isolation zone in an incident)", "local battery moratoria", POWER_NOTE]});

define({key: "firm", label: "Firm power near a retired or retiring plant", group: "energy", fullAcres: 200,
  blurb: "Land near a retired or retiring plant for gas, storage or other firm power. Reuse of grid infrastructure depends on the utility, the agreement and the status of the old connection.",
  gates: [
    {id: "plant", label: "Retired or retiring plant of 100 MW or more within 1 mile", kind: "ours", source: SRC.ferc2023,
      note: "Past a mile the project needs its own line to the old connection point.",
      test: s => { const p = plantNearby(s, 1); if (p && p[1] >= 100) return true; return s.plants_checked ? false : null; },
      show: s => inheritPart.show(s), fail: "no retired or retiring plant within a mile", missing: "retired plant search"},
    G.land(10, SRC.eia860m),
  ],
  factors: [
    {id: "size", label: "Size of the old plant", zero: 100, full: 1000, scale: "log", kind: "ours", source: SRC.eia860m,
      value: s => { const p = plantNearby(s, 1); return p ? p[1] : null; }, show: s => { const p = plantNearby(s, 1); return p ? `${fmt.mw(p[1])} ${p[2]}${p[4] ? " " + p[4] : ""}` : "not on record"; }},
    {id: "recent", label: "How recently it closed", zero: 2005, full: 2020, kind: "ours", source: SRC.eia860m,
      note: "Connection rights lapse and switchyards get removed. A plant that is still retiring counts as full.",
      value: s => { const p = plantNearby(s, 1); return p ? (p[2] === "retiring" ? 2030 : p[4]) : null; },
      show: s => { const p = plantNearby(s, 1); return p ? (p[2] === "retiring" ? `retiring ${p[4] || ""}`.trim() : `retired ${p[4] || "(year not on record)"}`) : "not on record"; }},
    F.near("gas", "gas_mi", "Gas pipeline", 10, 1, SRC.hifldGas),
    F.land(10, 200, SRC.eia860m),
  ],
  unassessed: ["whether the connection right is still held and by whom", "air permit"]});

define({key: "nuclear", label: "Small modular reactor", group: "energy", plan: "doe_no_smr", fullAcres: 500,
  blurb: "A reactor of up to about 300 MW per unit. The Department of Energy's coal-to-nuclear study found most retired coal sites could host one and reuse the grid connection, cooling water and workforce.",
  gates: [
    G.land(50, SRC.inlC2N),
    G.flood,
    {id: "density", label: "At most 500 people per square mile within 10 mi", kind: "ours", source: SRC.rg47, needs: ["popd"],
      note: "This 10-mile screen is adapted from NRC guidance, which considers density averaged over any radial distance out to 20 miles.",
      test: s => isNum(s.popd) ? s.popd <= 500 : null, show: s => isNum(s.popd) ? `${n0(s.popd)} per sq mi` : "not on record",
      fail: "more than 500 people per square mile nearby", missing: "population density"},
    G.open,
  ],
  factors: [
    {id: "water", label: "Cooling water", combine: "max",
      why: "A large river, a large lake or reservoir, or tidal water. The first U.S. AP1000s take about 1% of their river's average flow.",
      parts: [
        {id: "river", label: "River", zero: 0, full: 1, kind: "ours", source: SRC.usgs,
          note: "The weaker of distance to a gage with 100 cfs or more (none at 20 mi, full at 1 mi) and its mean flow (none at 100 cfs, full at 3,000 cfs). A withdrawal permit is written against low flow, which the site page shows where USGS publishes it.",
          value: s => { const d = valueOf(s.river_mi, {zero: 20, full: 1, scale: "log"}), q = valueOf(s.river_cfs, {zero: 100, full: 3000, scale: "log"});
            return d === null ? null : d === 0 ? 0 : q === null ? null : Math.min(d, q); },
          show: s => !isNum(s.river_mi) ? "not on record" : s.river_mi >= FAR ? "none in range" : `gage ${fmt.mi(s.river_mi)}${isNum(s.river_cfs) ? `, mean flow ${n0(s.river_cfs)} cfs` : ""}`},
        P.near("lake", "water_mi", "Large lake, wide river or tidal water", 10, 0.5, SRC.nhd, {show: s => waterShow(s, "water")}),
      ]},
    F.grid(230, [10, 0.5], [10, 0.5]),
    inheritPart,
    F.land(50, 500, SRC.inlC2N),
  ],
  unassessed: ["earthquake ground motion", "NRC licensing", "water rights and low flow, which decide whether a withdrawal is permitted", POWER_NOTE]});

// ============================== Data ================================================
define({key: "dc", label: "Data center campus", group: "data", plan: "doe_no_dc", fullAcres: 500,
  blurb: "A campus of 100 MW or more. Power decides it: a high-voltage line, a substation, and ideally a closed power plant's connection or gas for on-site generation.",
  gates: [
    G.land(50, SRC.afLease, "ours", "The Air Force's data-center lease parcels run from 73 to 560 acres."),
    G.flood,
    G.line(115, 5, SRC.hifldLines, "Large loads can require transmission service."),
    G.open,
  ],
  factors: [
    F.grid(230, [5, 0.5], [5, 0.5]),
    F.land(50, 500, SRC.afLease),
    {id: "onsite", label: "Power beyond the grid", combine: "max",
      why: "Either a retired plant's connection or a gas pipeline for on-site generation shortens the wait for utility power.",
      parts: [inheritPart, P.near("gas", "gas_mi", "Gas pipeline", 10, 1, SRC.hifldGas)]},
    F.near("network", "ix_mi", "Internet exchange", 250, 25, SRC.peeringdb, {needs: ["ix_mi"],
      note: "A stand-in for long-haul fiber, which no public source maps."}),
    F.hazard(),
  ],
  unassessed: ["fiber routes", "cooling water", "local data-center moratoria and zoning", POWER_NOTE]});

define({key: "edge", label: "Edge data center", group: "data", plan: "doe_no_dc", fullAcres: 20,
  blurb: "A building of a few megawatts close to the people it serves. It needs a small lot, a substation and a short fiber run to an exchange.",
  gates: [G.land(2, SRC.peeringdb), G.flood,
    G.within("ix_mi", 60, "Internet exchange within 60 mi", SRC.peeringdb, "ours", "Edge sites trade on latency to a metro exchange.", {needs: ["ix_mi"]})],
  factors: [
    {...P.sub(3, 0.25, SRC.osmSub), id: "grid", label: "Substation"},
    F.near("network", "ix_mi", "Internet exchange", 60, 5, SRC.peeringdb, {needs: ["ix_mi"]}),
    F.people(100000, 1500000),
    F.land(2, 20, SRC.peeringdb),
  ],
  unassessed: ["fiber routes", "zoning", POWER_NOTE]});

// ============================== Industry and freight ==================================
define({key: "logistics", label: "Logistics and distribution", group: "industry", fullAcres: 150,
  blurb: "Warehouses, cross-docks and container yards. Flat land near an interstate, with rail or an intermodal terminal for long-haul freight.",
  gates: [G.land(20, SRC.nhfn), G.flood],
  factors: [
    F.land(20, 150, SRC.nhfn, {note: "A one-million-square-foot building with trailer yards takes 60 to 100 acres."}),
    F.near("road", "hwy_mi", "Interstate highway", 5, 0.5, SRC.nhfn),
    {id: "rail", label: "Rail", combine: "max", why: "A siding on the property or a container terminal within a short dray both put freight on rail.",
      parts: [P.near("track", "rail_mi", "Rail line", 2, 0.25, SRC.narn), P.near("ramp", "ramp_mi", "Rail-truck terminal", 50, 10, SRC.intermodal, {needs: ["ramp_mi"]})]},
    F.people(250000, 3000000, {label: "Customers within 10 miles", id: "people"}),
  ],
  unassessed: ["zoning", "truck route restrictions", "whether the railroad will grant a siding"]});

const factory = (key, label, floor, blurb, sector, extra = {}) => define({key, label, group: "industry", fullAcres: floor * 4, blurb,
  gates: [G.land(floor, SRC.mfgMemo, "ours", "The smallest recent plant of this kind in our catalog of announced projects."),
    G.line(115, 5, SRC.hifldLines, "Large process loads can require transmission service.")],
  factors: [
    F.land(floor, floor * 4, SRC.mfgMemo),
    F.grid(115, [5, 0.5], [5, 0.5]),
    F.near("rail", "rail_mi", "Rail line", 5, 0.25, SRC.narn),
    extra.trade ? F.trade(extra.trade[0], extra.trade[1]) : F.workers(1000, 25000),
    sector
      ? F.near("cluster", `near_${sector}_mi`, "Nearest plant of the same kind", 150, 25, SRC.mfgMemo, {needs: [`near_${sector}_mi`],
          note: "Announced and operating plants in our catalog. A plant nearby means suppliers and trained people."})
      : F.near("road", "road_mi", "Primary highway", 10, 1, SRC.tiger),
  ],
  unassessed: ["zoning", "water and sewer capacity", "state incentives", POWER_NOTE], ...extra, trade: undefined});

factory("mfg", "Advanced manufacturing", 40, "A plant of 500,000 square feet or more: batteries, semiconductors, vehicles, machinery. Transmission power, rail, and a county that already makes things.", null);
factory("transformer", "Transformer and grid equipment plant", 40, "Power transformers and switchgear, in short supply nationwide. Heavy units leave by rail.", "transformer",
  {trade: ["Electrical equipment workers", [["electrical_jobs", "Electrical equipment makers", 3000]]]});
factory("turbine", "Gas turbine and generator plant", 50, "Turbines, generators and their large castings. Needs heavy rail or water access for finished units.", "turbine",
  {trade: ["Machinery workers", [["machinery_jobs", "Machinery makers"]]]});
factory("robotics", "Robotics and automation plant", 20, "Assembly of robots, drones and automated equipment: lighter loads and a smaller lot than process industry.", "robotics",
  {trade: ["Machinery and electronics workers", [["machinery_jobs", "Machinery makers"], ["electronics_jobs", "Electronics makers"]]]});

define({key: "minerals", label: "Critical minerals processing", group: "industry", fullAcres: 400,
  blurb: "Refining, separation and battery-material plants. Process water, rail for bulk feed and reagents, and transmission power.",
  gates: [G.land(100, SRC.mfgMemo), G.flood, G.line(115, 5, SRC.hifldLines)],
  factors: [
    {id: "water", label: "Process water", combine: "max", why: "Either a river gage reporting 100 cfs or more, or a large lake or wide river nearby.",
      parts: [P.near("river", "river_mi", "River gage with 100 cfs or more", 10, 1, SRC.usgs,
          {note: "Distance to the gage, so a riverside site can read a few miles out. Mean flow; low flow is on the site page where USGS publishes it."}),
        P.near("lake", "fresh_mi", "Large lake or wide river", 5, 0.5, SRC.nhd, {show: s => waterShow(s, "fresh")})]},
    F.near("rail", "rail_mi", "Rail line", 5, 0.25, SRC.narn),
    F.grid(115, [5, 0.5], [5, 0.5]),
    F.land(100, 400, SRC.mfgMemo),
    F.near("cluster", "near_minerals_mi", "Nearest minerals plant", 150, 25, SRC.mfgMemo, {needs: ["near_minerals_mi"]}),
  ],
  unassessed: ["air and wastewater permits", "water rights and low flow, which decide whether a withdrawal is permitted", POWER_NOTE]});

define({key: "nickel", label: "Nickel refinery", group: "industry", fullAcres: 600,
  blurb: "A hydrometallurgical refinery making battery-grade nickel sulfate from imported intermediates, domestic concentrate or recycled battery material.",
  gates: [G.land(300, SRC.nickelMemo, "ours", "The former Port Nickel refinery's core tract is 387 acres."), G.flood, G.line(115, 5, SRC.hifldLines)],
  factors: [
    {id: "water", label: "Process water", combine: "max", why: "Either a river gage reporting 100 cfs or more, or a large lake or wide river nearby.",
      parts: [P.near("river", "river_mi", "River gage with 100 cfs or more", 10, 1, SRC.usgs,
          {note: "Distance to the gage, so a riverside site can read a few miles out. Mean flow; low flow is on the site page where USGS publishes it."}),
        P.near("lake", "fresh_mi", "Large lake or wide river", 5, 0.5, SRC.nhd, {show: s => waterShow(s, "fresh")})]},
    {id: "feed", label: "Feedstock", combine: "max", why: "Feed arrives by ship at a deep-water port or by rail from a domestic mine or recycler.",
      parts: [P.near("port", "deep_mi", "Dock with 30 ft or more of water", 50, 5, SRC.docks), P.near("source", "feed_mi", "Domestic feed source", 300, 50, SRC.nickelMemo)]},
    F.near("rail", "rail_mi", "Rail line", 5, 0.25, SRC.narn),
    F.grid(115, [5, 0.5], [5, 0.5]),
    F.trade("Chemical and metals workers", [["chem_jobs", "Chemical plants"], ["metal_jobs", "Primary metals"]],
      {note: "Electra names a workforce in established chemical processing regions as a siting criterion."}),
  ],
  unassessed: ["sulfuric acid supply: large plants burn sulfur on site, so distance to a merchant acid plant is a cost, not a siting test",
    "air and wastewater permits", "water rights and low flow, which decide whether a withdrawal is permitted",
    "smelting: no nickel smelter operates in the United States, none has a published site footprint to set a land test from, and a furnace pairs with a captive mine and its own power",
    POWER_NOTE]});

define({key: "port", label: "Port and marine industry", group: "industry", fullAcres: 200,
  blurb: "Fabrication yards, offshore-energy staging, shipbuilding suppliers and bulk terminals on land near a working port.",
  gates: [G.within("dock_mi", 5, "Cargo dock within 5 mi", SRC.docks, "ours", "Measured to the nearest dock that handles freight. Marinas, ferry and cruise berths are left out."), G.land(20, SRC.ports)],
  factors: [
    F.near("dock", "dock_mi", "Cargo dock", 5, 0.25, SRC.docks),
    F.near("deep", "deep_mi", "Dock with 30 ft or more of water", 25, 1, SRC.docks, {note: "The deepest surveyed berth at the dock. Most cargo docks are barge docks; seagoing ships need about 30 feet."}),
    F.land(20, 200, SRC.ports),
    F.near("rail", "rail_mi", "Rail line", 5, 0.25, SRC.narn),
    {...P.line(115, 5, 0.5, SRC.hifldLines), id: "grid"},
  ],
  unassessed: ["whether the nearest dock is open, public or for hire: many dock records date from the 1990s", "channel depth today", "storm surge"]});

define({key: "truck", label: "Truck parking and fleet charging", group: "industry", fullAcres: 10,
  blurb: "Overnight truck parking and charging for electric fleets beside a freight highway. Paving is also a cap, which suits sites that cannot be dug.",
  gates: [G.land(5, SRC.fhwaTruck, "ours", "The atlas uses five acres, a working minimum cited for some state programs in FHWA's handbook."),
    G.within("hwy_mi", 1, "Interstate highway within 1 mi", SRC.fhwaTruck)],
  factors: [
    F.near("road", "hwy_mi", "Interstate highway", 1, 0.25, SRC.fhwaTruck),
    F.land(5, 10, SRC.fhwaTruck, {note: "Ten acres holds about 200 spaces."}),
    {...P.sub(5, 1, SRC.osmSub), id: "grid", label: "Substation"},
  ],
  unassessed: ["distance to the interchange (we measure to the road)", "local truck-route rules"]});

define({key: "lightind", label: "Light industrial and small-bay", group: "industry", fullAcres: 20,
  blurb: "Flex space, contractor yards and small manufacturers: the most common productive reuse of a small urban brownfield.",
  gates: [G.land(2, SRC.epaReuse)],
  factors: [
    F.land(2, 20, SRC.epaReuse),
    F.near("road", "road_mi", "Primary highway", 10, 1, SRC.tiger),
    {id: "labor", label: "Labor force in the county", zero: 20000, full: 250000, scale: "log", kind: "ours", source: SRC.qcew, needs: ["labor"],
      value: s => s.labor, show: s => fmt.big(s.labor)},
    F.people(50000, 1000000),
  ],
  unassessed: ["zoning", "public water and sewer"]});

// ============================== Community =============================================
define({key: "housing", label: "Infill housing", group: "community", fullAcres: 3,
  blurb: "A screen for housing on land near an existing population. Verify whether the cleanup remedy, use controls and environmental review allow homes.",
  gates: [
    {id: "land", label: "At least a quarter acre", kind: "ours", source: SRC.hudContam, test: s => isNum(s.acres) ? s.acres >= 0.25 : null,
      show: s => fmt.ac(s.acres), fail: "under a quarter acre", missing: "land area"},
    G.flood,
    {id: "settled", label: "At least 50,000 people within 10 miles", kind: "ours", source: SRC.census, needs: ["pop10"],
      test: s => isNum(s.pop10) ? s.pop10 >= 50000 : null, show: s => fmt.big(s.pop10), fail: "fewer than 50,000 people within 10 miles", missing: "nearby population"},
  ],
  factors: [
    F.people(50000, 1000000),
    {id: "quiet", label: "Distance from highway and rail noise", combine: "min",
      why: "HUD requires a noise review within 1,000 feet of a major road or 3,000 feet of a railroad, so farther is better.",
      parts: [{id: "road", label: "Primary highway", zero: 0, full: 0.2, kind: "ours", source: SRC.hudNoise, value: s => s.road_mi, show: s => fmt.mi(s.road_mi)},
        {id: "rail", label: "Rail line", zero: 0, full: 0.6, kind: "ours", source: SRC.hudNoise, value: s => s.rail_mi, show: s => fmt.mi(s.rail_mi)}]},
    {id: "land", label: "Land", zero: 0.25, full: 3, scale: "log", kind: "ours", source: SRC.hudContam, value: s => s.acres, show: s => fmt.ac(s.acres)},
  ],
  unassessed: ["whether a recorded restriction bars homes", "soil and vapor conditions", "schools, transit and market demand"]});

define({key: "park", label: "Park, habitat or stormwater", group: "community", fullAcres: 10,
  blurb: "Green space, restored wetland or flood storage. The reuse that tolerates the most: a flood zone or a capped area counts for it.",
  gates: [{id: "land", label: "At least a quarter acre", kind: "ours", source: SRC.epaReuse, test: s => isNum(s.acres) ? s.acres >= 0.25 : null,
    show: s => fmt.ac(s.acres), fail: "under a quarter acre", missing: "land area"}],
  factors: [
    F.people(20000, 1000000),
    {id: "land", label: "Land", zero: 0.25, full: 10, scale: "log", kind: "ours", source: SRC.epaReuse, value: s => s.acres, show: s => fmt.ac(s.acres)},
  ],
  unassessed: ["existing parks within a ten-minute walk", "access limits set by the cleanup"]});

define({key: "commercial", label: "Neighborhood commercial", group: "community", fullAcres: 5,
  blurb: "Shops, clinics, small offices and services on a visible lot with traffic and customers nearby.",
  gates: [{id: "land", label: "At least a quarter acre", kind: "ours", source: SRC.epaReuse, test: s => isNum(s.acres) ? s.acres >= 0.25 : null,
    show: s => fmt.ac(s.acres), fail: "under a quarter acre", missing: "land area"}, G.flood],
  factors: [
    F.near("road", "road_mi", "Primary highway", 2, 0.1, SRC.tiger),
    F.people(50000, 1000000),
    {id: "land", label: "Land", zero: 0.25, full: 5, scale: "log", kind: "ours", source: SRC.epaReuse, value: s => s.acres, show: s => fmt.ac(s.acres)},
  ],
  unassessed: ["traffic counts", "zoning", "local market"]});

export const USE_BY_KEY = Object.fromEntries(USES.map(u => [u.key, u]));

// Facts with no value anywhere in the corpus cannot be judged. Drop the gates
// and parts that need them and say so, instead of sending every site to the
// open list. `has(fact)` answers whether any site carries the fact.
export function activeUses(has, uses = USES) {
  return uses.map(u => {
    const off = [];
    const dead = x => (x.needs || []).some(f => !has(f));
    const gates = u.gates.filter(g => { if (dead(g)) { off.push(g.label); return false; } return true; });
    const factors = [];
    for (const f of u.factors) {
      if (f.parts) {
        const parts = f.parts.filter(p => { if (dead(p)) { off.push(p.label); return false; } return true; });
        if (parts.length) factors.push({...f, parts});
      } else if (dead(f)) off.push(f.label); else factors.push(f);
    }
    return {...u, gates, factors, unassessed: [...off.map(l => l.charAt(0).toLowerCase() + l.slice(1)), ...(u.unassessed || [])]};
  });
}
