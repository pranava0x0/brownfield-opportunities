// The facts shown on a site page: label, wording and source for each.
// A row appears only when the site has the fact, except rows marked `always`,
// which say plainly that nothing is on record.
import {isNum, FAR} from "./engine.mjs";
import {fmt} from "./uses.mjs";
// Dock names arrive in capitals.
const title = t => String(t).toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Llc|Inc|Usa|Us|Ii|Iii)\b/g, m => m.toUpperCase());
import {SRC} from "./sources.mjs";

const n0 = v => Math.round(v).toLocaleString("en-US");
const mi = (k, far) => s => !isNum(s[k]) ? null : s[k] >= FAR ? `none within ${far} mi` : fmt.mi(s[k]);
const RATING = ["very low", "relatively low", "moderate", "relatively high", "very high"];
const areaSource = s => s.acres_doc ? {title: s.acres_doc.title, url: s.acres_doc.url} : s.acres_src === "EPA RE-Powering 2022" ? SRC.repowerData : null;

const cap = t => t ? String(t).replace(/_/g, " ").replace(/^./, c => c.toUpperCase()) : null;
const nearest = (key, label) => ({label, source: SRC.mfgCatalog, value: s => isNum(s[`near_${key}_mi`]) ? `${s[`near_${key}_name`] ? `${s[`near_${key}_name`]}, ` : ""}${fmt.mi(s[`near_${key}_mi`])}` : null});
const nickel = (key, label) => ({label, source: SRC.nickelAnchors, value: s => isNum(s[`${key}_mi`]) && s[`${key}_mi`] < FAR ? `${s[`${key}_name`] ? `${s[`${key}_name`]}, ` : ""}${fmt.mi(s[`${key}_mi`])}` : null});
const LICENSE = {not_started: "No application filed", not_applicable: "Not needed: the plant already has a license", issued: "Combined license issued", issued_then_terminated: "Combined license issued, then terminated",
  withdrawn: "Combined license application withdrawn", suspended: "Combined license application suspended", esp_approved: "Early site permit approved", esp_under_review: "Early site permit under review",
  construction_permit_issued: "Construction permit issued", nrc_pre_application: "Talking to the NRC before applying", nrc_design_certified: "Design certified",
  cola_filed_june_2025: "Combined license application filed June 2025", notice_of_intent_filed_jan_2026: "Notice of intent filed January 2026"};
const POLICY = {moratorium: "State law bars new reactors", smr_only: "State law allows only small modular reactors", location_restricted: "State law limits where a reactor can go"};

export const FACT_GROUPS = [
  {id: "plant", label: "The plant", rows: [
    {label: "Coal capacity", source: SRC.eia860m, value: s => isNum(s.own_mw) ? `${fmt.mw(s.own_mw)}, ${s.plant_status || "status not on record"}${isNum(s.retire_year) ? ` ${s.retire_year}` : ""}` : null},
    {label: "Other units still running", source: SRC.eia860m, value: s => s.program === "coal" && isNum(s.other_mw) ? s.other_mw > 0 ? fmt.mw(s.other_mw) : "None" : null},
    {label: "Operator", source: SRC.eia860m, value: s => s.program === "coal" ? s.operator : null},
    {label: "Industry", source: SRC.ghgrp, value: s => s.program === "industrial" ? s.sector : null},
    {label: "Last report to EPA", source: SRC.ghgrp, value: s => isNum(s.last_report) ? `${s.last_report}. ${s.report_status === "valid_reason" ? "EPA accepted the reason for stopping" : "No reason on file for stopping"}, which does not prove the plant closed` : null},
    {label: "Parent company", source: SRC.ghgrp, value: s => s.parent},
    {label: "Cleanup record nearby", value: s => s.tracked_name && isNum(s.tracked_mi) ? `${s.tracked_name}, ${fmt.mi(s.tracked_mi)}` : null},
  ]},
  {id: "reactor", label: "Reactor siting", rows: [
    {label: "Army microreactor program", source: s => s.janus_url ? {title: "Army Janus program", url: s.janus_url} : SRC.armyJanus, value: s => s.janus},
    {label: "NRC licensing", source: s => s.nrc_url ? {title: "Licensing status", url: s.nrc_url} : SRC.nrcNew, value: s => s.license ? LICENSE[s.license] || cap(s.license) : null},
    {label: "Reactor", source: SRC.nuclearSites, value: s => s.reactor ? `${s.reactor}${isNum(s.reactor_mw) ? `, ${isNum(s.reactor_units) ? `${s.reactor_units} × ` : ""}${fmt.mw(s.reactor_mw)}` : ""}` : null},
    {label: "State policy", source: SRC.nuclearSites, value: s => s.reactor_policy ? POLICY[s.reactor_policy] || cap(s.reactor_policy) : null},
    {label: "Room for another unit", source: SRC.nuclearSites, value: s => s.land_limit ? `Land ${String(s.land_limit).replace(/_/g, " ")}` : null},
    {label: "Earthquake ground motion", source: s => s.pgam_url ? {title: SRC.usgsDesign.title, url: s.pgam_url} : SRC.usgsDesign,
      value: s => isNum(s.pgam) ? `${s.pgam.toFixed(2)} g${s.pgam_class ? `, design category ${s.pgam_class}` : ""}. The AP1000 is certified for 0.30 g` : null},
    {label: "Water supply studied", source: s => s.program === "military" ? SRC.ap1000Sites : SRC.nuclearSites, value: s => s.supply_name ? `${s.supply_name}${isNum(s.supply_cfs) ? `, mean flow ${n0(s.supply_cfs)} cfs` : ""}` : null},
  ]},
  {id: "land", label: "Land", rows: [
    {label: "Recorded area", always: true, source: areaSource,
      value: s => isNum(s.acres) ? `${fmt.ac(s.acres)}${s.acres_src ? ` (${s.acres_src})` : ""}${s.acres_doc ? `. ${s.acres_doc.scope}` : ""}`
        : s.acres_flag ? "The recorded boundary is not a parcel, so its area is set aside"
        : s.acres_homes ? `${n0(s.acres_doubt)} acres inside the agency boundary, which takes in about ${n0(s.acres_homes)} homes; not used`
        : s.acres_doubt ? `${n0(s.acres_doubt)} acres on EPA's record, not used because no parcel confirms it` : "Not on record"},
    {label: "Tax parcel at the recorded point", source: null,
      value: s => isNum(s.acres_parcel) ? `${fmt.ac(s.acres_parcel)}${s.parcel_src ? ` (${s.parcel_src})` : ""}. No record shows that this parcel is the whole site, so it is not used as the site's size` : null},
    {label: "Open land estimate", source: SRC.nlcd,
      value: s => isNum(s.open_share) && isNum(s.land) && s.land_basis === "open"
        ? `${fmt.ac(s.land)} (${Math.round(s.open_share * 100)}% is not built on, water or wetland)`
        : isNum(s.land) && s.land_basis === "paved"
        ? `${fmt.ac(s.land)} (few buildings stand here, so pavement counts as land; only water and wetland are left out)` : null},
    {label: "Buildings on the measured footprint", source: SRC.structures,
      value: s => isNum(s.structures) ? `${n0(s.structures)}${isNum(s.homes) && s.homes > 0 ? `, ${n0(s.homes)} of them homes` : ""}` : null},
    {label: "Owner on record", value: s => s.owner ? `${s.owner}${s.owner_src ? ` (${s.owner_src})` : ""}` : null},
    {label: "DOE land designation", source: SRC.doeSites,
      value: s => s.conservation_designation === true ? "Conservation. See the land-use plan in the site notes." : null},
    {label: "DOE parcel assessment", source: SRC.doeSites,
      value: s => [s.doe_no_micro === true ? "Microreactor ruled out" : null, s.doe_no_smr === true ? "Small modular reactor ruled out" : null,
        s.doe_no_lwr === true ? "Large reactor ruled out" : null,
        s.doe_no_dc === true ? "Data center ruled out" : null].filter(Boolean).join(". ") || null},
    {label: "PAD-US conservation coverage at the recorded point", source: SRC.padus,
      value: s => s.protected === true ? (s.protected_name || "Within mapped GAP 1 or 2") : s.protected === false ? "Outside mapped GAP 1 or 2" : null},
    {label: "Tribal land or statistical area", value: s => s.tribal ? "Yes: consultation applies" : null},
  ]},
  {id: "grid", label: "Power", rows: [
    {label: "Nearest transmission line", source: SRC.hifldLines, always: true,
      value: s => !isNum(s.line_mi) ? "Not on record" : s.line_mi >= FAR ? "None within 100 mi" : `${fmt.mi(s.line_mi)} (${fmt.kv(s.line_kv)})`},
    {label: "Nearest 115 kV or higher line", source: SRC.hifldLines, value: mi("line115_mi", 100)},
    {label: "Nearest 230 kV or higher line", source: SRC.hifldLines, value: mi("line230_mi", 100)},
    {label: "Nearest substation", source: SRC.osmSub,
      value: s => !isNum(s.sub_mi) ? null : s.sub_mi >= FAR ? "none within 100 mi"
        : s.sub_basis ? `At the plant: its own switchyard${isNum(s.sub_kv) ? ` (${fmt.kv(s.sub_kv)})` : ""}, not checked against a map`
        : `${fmt.mi(s.sub_mi)}${isNum(s.sub_kv) ? ` (${fmt.kv(s.sub_kv)})` : ""}`},
    {label: "Nearest operating power plant", source: SRC.hifldPlants,
      value: s => isNum(s.plant_mi) && s.plant_mi < FAR ? `${fmt.mi(s.plant_mi)}${isNum(s.plant_mw) ? `, ${n0(s.plant_mw)} MW` : ""}${s.plant_fuel ? ` ${s.plant_fuel}` : ""}` : null},
    {label: "Retired power plant nearby", source: SRC.eia860m,
      value: s => isNum(s.ret_mi) && s.ret_mi < FAR ? `${s.ret_name || "Plant"}, ${n0(s.ret_mw)} MW, closed ${s.ret_year || "(year not on record)"}, ${fmt.mi(s.ret_mi)}` : null},
    {label: "Plant due to retire nearby", source: SRC.eia860m,
      value: s => isNum(s.pret_mi) && s.pret_mi < FAR ? `${s.pret_name || "Plant"}, ${n0(s.pret_mw)} MW, retiring ${s.pret_year || ""}, ${fmt.mi(s.pret_mi)}` : null},
    {label: "Gas pipeline", source: SRC.hifldGas, value: mi("gas_mi", 100)},
    {label: "Sunlight", source: SRC.repowerData, value: s => isNum(s.ghi) ? `${s.ghi.toFixed(1)} kWh/m² a day` : null},
  ]},
  {id: "move", label: "Transport", rows: [
    {label: "Rail line", source: SRC.narn, value: s => { const v = mi("rail_mi", 100)(s); return v && s.rail_owner ? `${v} (${s.rail_owner})` : v; }},
    {label: "Major (Class I) railroad", source: SRC.narn, value: s => isNum(s.rail1_mi) && isNum(s.rail_mi) && s.rail1_mi > s.rail_mi + 0.1 ? mi("rail1_mi", 100)(s) : null},
    {label: "Rail-truck terminal", source: SRC.intermodal,
      value: s => !isNum(s.ramp_mi) ? null : s.ramp_mi >= FAR ? "none within 300 mi" : `${fmt.mi(s.ramp_mi)}${s.ramp_name ? `, ${s.ramp_name}` : ""}`},
    {label: "Interstate", source: SRC.nhfn, value: mi("hwy_mi", 100)},
    {label: "Primary highway", source: SRC.tiger, value: mi("road_mi", 100)},
    {label: "Cargo airport", source: {title: "FAA cargo airports, 2025 landed weight", url: "https://www.faa.gov/airports/planning_capacity/passenger_allcargo_stats/passenger"},
      value: s => isNum(s.airport_mi) && s.airport_mi < FAR ? `${fmt.mi(s.airport_mi)}${s.airport_name ? `, ${s.airport_name}` : ""}` : null},
    {label: "Cargo dock", source: SRC.docks,
      value: s => !isNum(s.dock_mi) ? null : s.dock_mi >= FAR ? "none within 100 mi"
        : `${fmt.mi(s.dock_mi)}${s.dock_name ? `, ${title(s.dock_name)}` : ""}${isNum(s.dock_depth) ? `, ${n0(s.dock_depth)} ft deep` : ""}${isNum(s.dock_n5) && s.dock_n5 > 1 ? ` (${n0(s.dock_n5)} within 5 mi)` : ""}`},
    {label: "Dock with 30 ft or more of water", source: SRC.docks,
      value: s => !isNum(s.deep_mi) ? null : s.deep_mi >= FAR ? "none within 100 mi" : `${fmt.mi(s.deep_mi)}${s.deep_name ? `, ${title(s.deep_name)}` : ""}`},
    {label: "Internet exchange", source: SRC.peeringdb, value: s => !isNum(s.ix_mi) ? null : s.ix_mi >= FAR ? "none within 300 mi"
        : `About ${Math.round(s.ix_mi)} mi${s.ix_name ? `, ${s.ix_name}` : ""}${isNum(s.ix_nets) ? ` (${n0(s.ix_nets)} networks)` : ""}`},
  ]},
  {id: "water", label: "Water and hazards", rows: [
    {label: "River gage with 100 cfs or more", source: SRC.usgs,
      value: s => !isNum(s.river_mi) ? null : s.river_mi >= FAR ? "none in range" : `${fmt.mi(s.river_mi)}${isNum(s.river_cfs) ? `, mean flow ${n0(s.river_cfs)} cfs` : ""}`},
    {label: "Large river (4,150 cfs or more)", source: SRC.usgs,
      value: s => isNum(s.bigriver_mi) && s.bigriver_mi <= 20 ? `${s.bigriver_name || "Gage"}, ${fmt.mi(s.bigriver_mi)}, mean flow ${n0(s.bigriver_cfs)} cfs` : null},
    {label: "Low flow at that gage (7Q10)", source: SRC.gagestats,
      value: s => isNum(s.river_low_cfs) ? `${n0(s.river_low_cfs)} cfs, the lowest week expected once in ten years` : null},
    {label: "Large lake, wide river or tidal water", source: SRC.nhd,
      value: s => !isNum(s.water_mi) ? null : s.water_mi >= FAR ? "none within 50 mi" : `${s.water_name || {lake: "Lake", reservoir: "Reservoir", river: "River", canal: "Canal", coast: "Tidal water"}[s.water_kind] || "Water"}, ${s.water_mi < 0.05 ? "at the site" : fmt.mi(s.water_mi)}`},
    {label: "Nearest streamgage", source: SRC.usgs, value: s => isNum(s.gage_mi) && s.gage_name ? `${s.gage_name}, ${fmt.mi(s.gage_mi)}` : null},
    {label: "Flood zone", source: SRC.fema, always: true,
      value: s => s.sfha === true ? `Inside the 1-in-100-year floodplain${s.fz ? ` (zone ${s.fz})` : ""}`
        : s.sfha === false ? `Outside${s.fz ? ` (zone ${s.fz})` : ""}` : "Flood map not on record"},
    {label: "County natural hazard risk", source: SRC.nri, value: s => isNum(s.nri) ? `Riskier than ${n0(s.nri)}% of U.S. counties` : null},
    {label: "Wildfire", source: SRC.nri, value: s => isNum(s.fire) ? RATING[s.fire] : null},
    {label: "Drought", source: SRC.nri, value: s => isNum(s.drought) ? RATING[s.drought] : null},
  ]},
  {id: "people", label: "People and work", rows: [
    {label: "People within 10 miles", source: SRC.census, value: s => isNum(s.pop10) ? fmt.big(s.pop10) : null},
    {label: "Nearest town of 25,000 or more", source: SRC.popPlaces, value: s => s.town && isNum(s.town_mi) && s.town_mi < FAR ? `${s.town}, center ${fmt.mi(s.town_mi)} away` : null},
    {label: "County labor force", source: SRC.qcew,
      value: s => isNum(s.labor) ? `${n0(s.labor)}${isNum(s.jobless) ? `, ${s.jobless.toFixed(1)}% unemployed` : ""}` : null},
    {label: "County manufacturing jobs", source: SRC.qcew,
      value: s => isNum(s.mfg_jobs) ? `${n0(s.mfg_jobs)}${isNum(s.mfg_wage) ? `, average pay $${n0(s.mfg_wage)} a year` : ""}` : null},
  ]},
  {id: "related", label: "Related plants and suppliers", rows: [
    nearest("minerals", "Critical minerals plant"), nickel("feed", "Nickel mine or recycler"), nickel("buyer", "Nickel customer"), nickel("acid", "Sulfuric acid plant"),
    nearest("transformer", "Transformer plant"), nearest("turbine", "Gas turbine plant"), nearest("robotics", "Robotics plant"),
  ]},
];

// Programs a site may qualify for. Dated: a row past `until` is not shown.
export const MONEY = [
  {test: s => s.oz2, label: s => `In a 2027 Opportunity Zone${s.oz2_rural ? " (rural)" : ""}`,
    note: "Investments made after 2026 can defer capital gains for five years and exclude gains after ten.",
    source: {title: "Treasury and IRS, Opportunity Zone designations", url: "https://www.irs.gov/newsroom/treasury-irs-announce-opportunity-zones-designations-for-over-6500-communities-across-america"}},
  {test: s => s.oz && !s.oz2, until: "2028-12-31", label: () => "In a 2018 Opportunity Zone, not on the 2027 map",
    note: "The first-round designation runs to the end of 2028.", source: SRC.oz},
  {test: s => s.ec, label: s => `In an energy community${s.ec_type === "coal_closure" ? " (coal closure)" : ""}`,
    note: "Adds ten percentage points to a clean-electricity tax credit that is still open: storage, nuclear and others through 2033. Wind and solar must be in service by the end of 2027.",
    source: SRC.energyCommunity},
  {test: s => s.program === "brownfield", label: () => "Eligible ground for EPA brownfield grants",
    note: "Cleanup grants run to $650,000 in fiscal 2027 for public and nonprofit owners. Applications close January 28, 2027.",
    source: {title: "EPA Brownfields grant funding", url: "https://www.epa.gov/brownfields/brownfields-grant-funding"}},
];
