// Assemble one fact record per site from the connector outputs in docs/data.
//
// Program records come first; each enrichment file then fills only the fields
// that are still empty (the same rule the validators use), and stale
// geographic fields named in evidence-invalidations.json are removed. The
// result is mapped to the short fact names the engine and the site use.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = process.env.ATLAS_DATA_DIR || path.join(ROOT, "docs", "data");

const PROGRAM_FILES = ["sites.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json"];
// Enrichment files joined by site id. Optional ones are skipped when absent.
const ENRICHMENT = [
  ["infra-proximity.json", true], ["water-proximity.json", true], ["port-proximity.json", true],
  ["parcel-owner.json", true], ["eia-retired-plants.json", true], ["planned-retirements-proximity.json", true],
  ["fema-nri.json", true], ["opportunity-zone.json", true], ["ira-energy-community.json", true],
  ["iso-rto.json", true], ["tribal-areas.json", true], ["coord-quality.json", true], ["acreage-flags.json", true],
  ["epa-redev.json", true], ["acres-cleanup.json", false], ["nickel-anchor-proximity.json", false],
  ["land-size.json", false], ["rail-network.json", false], ["freight-access.json", false],
  ["internet-exchange.json", false], ["county-workforce.json", false], ["power-price.json", false],
  ["land-cover.json", false], ["protected-land.json", false], ["population.json", false],
  ["solar-resource.json", false], ["cleanup-status.json", false], ["opportunity-zone-2.json", false],
];

export const read = f => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
export const exists = f => fs.existsSync(path.join(DATA, f));
const num = v => typeof v === "number" && Number.isFinite(v);

const APPROX_POINT = new Set(["shared_point", "low_precision", "placeholder", "outside_us", "state_mismatch"]);
const RATING = {"Very Low": 0, "Relatively Low": 1, "Relatively Moderate": 2, "Relatively High": 3, "Very High": 4};
const NON_CONUS = new Set(["AK", "HI", "PR", "VI", "GU", "MP", "AS", "FM", "MH", "PW"]);

export function loadRaw() {
  const byId = new Map();
  for (const f of PROGRAM_FILES) for (const s of read(f).sites) if (!byId.has(s.id)) byId.set(s.id, {...s});
  const dates = {};
  for (const f of PROGRAM_FILES) dates[f] = read(f).generated_at;
  for (const [f, required] of ENRICHMENT) {
    if (!exists(f)) {
      if (required) throw new Error(`missing required input docs/data/${f}`);
      continue;
    }
    const file = read(f);
    dates[f] = file.generated_at;
    for (const rec of file.sites || []) {
      const s = byId.get(rec.id);
      if (!s) continue;
      (s._joined = s._joined || new Set()).add(f);
      for (const [k, v] of Object.entries(rec)) {
        if (k === "id" || k === "program") continue;
        if (s[k] == null && v != null) s[k] = v;
      }
    }
  }
  const inv = read("evidence-invalidations.json").by_id || {};
  for (const [id, x] of Object.entries(inv)) {
    const s = byId.get(id);
    if (!s || !x.invalidate) continue;
    for (const f of x.clear_fields || []) { delete s[f]; (s._cleared = s._cleared || new Set()).add(f); }
    Object.assign(s, x.restore_core_fields || {});
  }
  return {sites: [...byId.values()], dates};
}

// Initialisms that stay in capitals. The list was tuned against the corpus in
// the previous site (military, federal, chemical, compass, roman numerals).
const TITLE_KEEP = new Set(["AFB", "AAF", "AAFB", "AFS", "AFR", "USARC", "USAF", "USAFR", "USMC", "USMCR", "USCG", "USCGA",
  "USN", "USNR", "USA", "USS", "NAS", "NAAS", "NAVSTA", "NAVFAC", "DOD", "ANG", "NG", "AAA", "OLF", "POW", "ROTC", "USACE",
  "AFRC", "NORAD", "EPA", "USEPA", "USDOE", "DOE", "DOT", "DOJ", "DOI", "DOC", "DOL", "USDA", "USFS", "USFWS", "USGS",
  "USPS", "GSA", "TVA", "VA", "FAA", "FBI", "NASA", "BLM", "NPS", "NRC", "FERC", "PCB", "PCBS", "PFAS", "PFOS", "PFOA",
  "TCE", "PCE", "VOC", "VOCS", "NRDA", "AAP", "MEW", "RCRA", "CERCLA", "NPL", "US", "USVI", "DC", "PR", "NE", "NW", "SE",
  "SW", "II", "III", "IV", "VI", "VII", "VIII", "IX", "USARMY", "USNAVY", "LLC", "IBM", "GE", "GM", "FMC", "PPG", "BASF",
  "ITT", "RCA", "NL", "UXO", "MGP", "NWS", "ARNG", "NSA", "NWIRP", "NAWC", "NSWC", "NCBC", "MCAS", "MCB", "NAVAL".slice(0, 0)]);
TITLE_KEEP.delete("");
const SMALL = new Set(["of", "and", "the", "at", "in", "for", "on", "de", "la", "del", "a", "an", "to", "by"]);
function titleToken(tok) {
  const upper = tok.toUpperCase();
  if (TITLE_KEEP.has(upper)) return upper;
  if (/^\d+(ST|ND|RD|TH|MM|KV|MW)$/.test(upper)) return upper.toLowerCase();   // 35th, 90mm
  if (/^[A-Z]{1,2}\d+[A-Z]?$/.test(upper) || /^\d+[A-Z]$/.test(upper)) return upper;  // OU2, B52, 4A
  if (/^[A-Z]\.([A-Z]\.)*$/.test(upper)) return upper;                          // B.F., U.S.
  const lower = tok.toLowerCase();
  let out = lower.replace(/^[a-z]/, c => c.toUpperCase());
  out = out.replace(/^Mc([a-z])/, (m, c) => "Mc" + c.toUpperCase());
  out = out.replace(/^(O|D)'([a-z])/, (m, p, c) => `${p}'${c.toUpperCase()}`);
  return out;
}
// Source names arrive in capitals. Title-case them, keeping known initialisms.
export function titleCase(s) {
  if (typeof s !== "string" || !s.trim()) return null;
  const t = s.trim().replace(/\s+/g, " ");
  if (t !== t.toUpperCase()) return t;
  return t.split(" ").map((w, i) => {
    if (i > 0 && SMALL.has(w.toLowerCase())) return w.toLowerCase();
    // Tokenise on separators, keeping them, so "NRDA/PCB" and "PH-41" case per part.
    return w.split(/([\/\-(),&#]+)/).map(part => /^[\/\-(),&#]*$/.test(part) ? part : titleToken(part)).join("");
  }).join(" ");
}
const SENTINEL = /^(-- ?not defined ?--|_null_|n\/a|unknown|none|no city|tbd|--|not available|postal address is unavailable for the site)$/i;
const place = s => (typeof s === "string" && s.trim() && !SENTINEL.test(s.trim())) ? titleCase(s) : null;

// ---- land ---------------------------------------------------------------------
// acres: the best recorded area. land: the part of it that is open, where a
// land-cover estimate exists; large-site uses read `land`.
function landOf(s) {
  const approx = (s.coord_flags || []).some(f => APPROX_POINT.has(f));
  let acres = null, src = null;
  if (num(s.acreage) && s.acreage > 0 && !s.acreage_flag) [acres, src] = [s.acreage, "program record"];
  else if (s.acreage_flag === "water_or_plume") acres = null;      // a plume or waterway: no source's area is a property
  else if (num(s.epa_acres) && s.epa_acres > 0 && !s.epa_acres_flag) [acres, src] = [s.epa_acres, "EPA RE-Powering 2022"];
  else if (num(s.parcel_acreage) && s.parcel_acreage > 0 && !approx) [acres, src] = [s.parcel_acreage, "county parcel"];
  let land = acres, basis = acres == null ? null : "record";
  if (acres != null && num(s.open_acres) && num(s.frame_acres) && Math.abs(s.frame_acres - acres) / acres < 0.25) {
    land = Math.min(acres, s.open_acres); basis = "open";
  }
  return {acres, acres_src: src, land, land_basis: basis};
}

// ---- cleanup status ---------------------------------------------------------------
// One scale across programs, kept apart from fit. `band` orders ties and
// filters lists; the label is what the page prints. An EPA "N" means the
// grantee has not reported the property ready, never that it is not ready.
export const BANDS = [
  "Status not reported",
  "Cleanup open",
  "Cleanup built, reuse not cleared",
  "No cleanup project identified",
  "Ready, controls not reported",
  "Ready, with use controls",
  "Ready, no controls recorded",
];
function bandOf(s) {
  if (s.program === "superfund") {
    if ((typeof s.rau_status === "string" && s.rau_status.startsWith("Meets")) || s.ready === "Y") return [5, "EPA: sitewide ready for anticipated use"];
    if (s.npl_status_code === "D") return [2, "Deleted from the National Priorities List"];
    if (s.npl_status_code === "F") return [1, "On the National Priorities List"];
    if (s.npl_status_code === "P") return [1, "Proposed for the National Priorities List"];
    return [0, s.npl_status || null];
  }
  if (s.program === "fuds") {
    if (s.fuds_status === "Properties with all projects at site closeout") return [2, "All Army Corps cleanup projects closed out"];
    if (s.fuds_status === "Properties with projects") return [1, "Army Corps cleanup projects open"];
    if (s.eligibility === "Ineligible" || s.eligibility === "Categorical Exclusion") return [3, `Army Corps: ${s.eligibility.toLowerCase()} for the cleanup program`];
    if (s.fuds_status === "Properties without projects") return [3, "Army Corps: no cleanup project identified"];
    return [0, null];
  }
  if (s.program === "brownfield") {
    if (s.ready === "Y") return s.controls === "N" ? [6, "Grantee reports ready for reuse, no use controls"]
      : s.controls === "Y" ? [5, "Grantee reports ready for reuse, with use controls"] : [4, "Grantee reports ready for reuse"];
    if (s.cleanup_done === true || s.cleanup_started === true) return [1, "Cleanup reported to EPA"];
    return [0, s.ready === "N" ? "Not reported ready for reuse" : null];
  }
  if (s.program === "brac") return [1, "Closed base in the defense cleanup program"];
  return [0, null];
}

const KIND_LABEL = {superfund: "Superfund site", brownfield: "Brownfield grant property", fuds: "Former defense site",
  brac: "Closed military base", coal: "Coal plant", industrial: "Closed industrial plant"};
export const PROGRAMS = Object.keys(KIND_LABEL);
export const programLabel = p => KIND_LABEL[p] || p;

const FAR = 9999;
// A distance absent from a join that covered the site means "searched, nothing
// in range". Absent because the join never saw the site, or because the value
// was withdrawn after a coordinate change, stays unknown.
// A join writes a row for every site it checked and leaves the distance off when
// nothing is in range. So a missing distance on a checked site means "none in range".
const far = (s, file, field, v) => num(v) ? v
  : (((s._joined && s._joined.has(file)) || (s._checked && s._checked.has(field))) && !(s._cleared && s._cleared.has(field)) ? FAR : null);
const OVERLAY_CHECKED = ["transmission_mi", "transmission_69kv_mi", "transmission_115kv_mi", "transmission_230kv_mi", "rail_mi", "highway_mi",
  "gas_pipeline_mi", "power_plant_mi", "rail_net_mi", "class1_rail_mi", "intermodal_mi", "interstate_mi", "cargo_airport_mi", "ix_mi", "pop_center_mi"];

export function toFacts(s) {
  const L = landOf(s);
  const [band, bandLabel] = bandOf(s);
  const approx = (s.coord_flags || []).some(f => APPROX_POINT.has(f));
  const I = "infra-proximity.json";
  const cleared = field => Boolean(s._cleared && s._cleared.has(field));
  // A point outside the United States is a source error. The site is kept out of
  // the atlas, the same as a site with no coordinates, until its location is fixed.
  const misplaced = (s.coord_flags || []).includes("outside_us");
  const lineAny = far(s, I, "transmission_mi", s.transmission_mi);
  const f = {
    id: s.id, program: s.program, kind_label: programLabel(s.program),
    name: titleCase(s.name) || s.id,
    city: place(s.city), county: place(s.county), state: s.state || null, address: place(s.address), zip: s.zip || null,
    lat: misplaced ? null : s.lat, lon: misplaced ? null : s.lon, url: s.profile_url || null,
    conus: s.state ? !NON_CONUS.has(s.state) : null,
    ...L, acres_flag: s.acreage_flag || null, acres_reported: num(s.acreage) ? s.acreage : null,
    open_share: s.open_share, developed_share: s.developed_share, structures: s.structures, homes: s.residential_structures,
    landfill: s.landfill === true || /\b(landfill|dump)\b/i.test(s.name || "") || null, mine_land: s.mine_land === true || null,
    approx, coord_flags: s.coord_flags || null,
    // grid
    line_mi: lineAny, line_kv: s.transmission_kv,
    line69_mi: num(lineAny) ? far(s, I, "transmission_69kv_mi", s.transmission_69kv_mi) : null,
    line115_mi: num(lineAny) ? far(s, I, "transmission_115kv_mi", s.transmission_115kv_mi) : null,
    line230_mi: num(lineAny) ? far(s, I, "transmission_230kv_mi", s.transmission_230kv_mi) : null,
    line_unk_mi: s.transmission_unknown_kv_mi,
    sub_mi: far(s, I, "substation_mi", s.substation_mi), sub_kv: s.substation_kv,
    plant_mi: s.power_plant_mi, plant_mw: s.power_plant_mw, plant_fuel: s.power_plant_fuel,
    ret_mi: s.retired_plant_mi, ret_mw: s.retired_plant_mw, ret_year: s.retired_plant_year, ret_fuel: s.retired_plant_fuel, ret_name: s.retired_plant_name,
    pret_mi: s.planned_retirement_mi, pret_mw: s.planned_retirement_mw, pret_year: s.planned_retirement_year, pret_name: s.planned_retirement_name,
    plants_checked: !(s._cleared && s._cleared.has("retired_plant_mi")) && s.lat != null ? true : null,
    gas_mi: far(s, I, "gas_pipeline_mi", s.gas_pipeline_mi),
    // transport
    // Rail in use (FRA network) where that join ran; the older Census line layer otherwise.
    rail_mi: far(s, "rail-network.json", "rail_net_mi", s.rail_net_mi) ?? far(s, I, "rail_mi", s.rail_mi),
    road_mi: far(s, I, "highway_mi", s.highway_mi),
    hwy_mi: far(s, "freight-access.json", "interstate_mi", s.interstate_mi) ?? far(s, I, "highway_mi", s.highway_mi),
    rail1_mi: far(s, "rail-network.json", "class1_rail_mi", s.class1_rail_mi),
    rail_owner: (num(s.rail_net_mi) && num(s.class1_rail_mi) && s.class1_rail_mi <= s.rail_net_mi + 0.1 ? s.class1_rail_owner : s.rail_owner) || null,
    ramp_mi: far(s, "freight-access.json", "intermodal_mi", s.intermodal_mi), ramp_name: s.intermodal_name || null,
    port_mi: far(s, "port-proximity.json", "port_mi", s.port_mi), port_name: s.port_name || null,
    yard_mi: far(s, "port-proximity.json", "shipyard_mi", s.shipyard_mi), yard_name: s.shipyard_name || null,
    airport_mi: far(s, "freight-access.json", "cargo_airport_mi", s.cargo_airport_mi), airport_name: s.cargo_airport_name || null,
    // water
    gage_mi: s.water_gage_mi, flow_cfs: s.water_flow_cfs, gage_name: s.water_gage_name || null,
    river_mi: far(s, "water-proximity.json", "water_100cfs_gage_mi", s.water_100cfs_gage_mi), river_cfs: s.water_100cfs_flow_cfs,
    // hazards
    sfha: typeof s.in_sfha === "boolean" ? s.in_sfha : null, fz: s.flood_zone || null,
    nri: s.nri_risk_score, fire: RATING[s.nri_wildfire_rating] ?? null, drought: RATING[s.nri_drought_rating] ?? null,
    protected: typeof s.in_protected_area === "boolean" ? s.in_protected_area : null, protected_name: s.protected_area_name || null,
    // people and work
    pop10: s.pop_10mi, popd: s.pop_density_sqmi, town: s.pop_center_name || null, town_mi: far(s, "population.json", "pop_center_mi", s.pop_center_mi), town_pop: s.pop_center_pop,
    chem_jobs: s.county_chem_jobs, metal_jobs: s.county_metal_jobs, fabmetal_jobs: s.county_fabmetal_jobs, machinery_jobs: s.county_machinery_jobs,
    electronics_jobs: s.county_electronics_jobs, electrical_jobs: s.county_electrical_jobs, vehicle_jobs: s.county_transport_equip_jobs,
    warehouse_jobs: s.county_warehouse_jobs, truck_jobs: s.county_truck_jobs, hosting_jobs: s.county_datacenter_jobs,
    mfg_jobs: s.county_mfg_jobs, mfg_wage: s.county_mfg_wage, mfg_share: s.county_mfg_share, labor: s.county_labor_force,
    jobless: s.county_unemployment_rate, fips: s.county_fips || null,
    ix_mi: far(s, "internet-exchange.json", "ix_mi", s.ix_mi), ix_name: s.ix_name || null, ix_nets: s.ix_net_count,
    ghi: s.ghi ?? s.solar_ghi, feed_mi: s.nickel_feedstock_mi,
    // money and jurisdiction
    // A value withdrawn because the site's point moved is unknown, not "no".
    oz: cleared("in_opportunity_zone") ? null : s.in_opportunity_zone === true, oz2: s.oz2 === true, oz2_rural: s.oz2_rural === true,
    ec: cleared("in_energy_community") ? null : s.in_energy_community === true, ec_type: s.energy_community_type || null,
    tribal: s.in_aiannha_area === true,
    // cleanup and ownership
    band, band_label: bandLabel, ready: s.ready || null, controls: s.controls || null, control_types: s.control_types || null,
    npl: s.npl_status_code || null, rau: s.rau_status || null,
    in_reuse: typeof s.in_reuse === "string" ? /^yes/i.test(s.in_reuse) : null,
    fed: s.federal_facility_code === "Y" ? true : s.federal_facility_code === "N" ? false : null,
    fuds_elig: s.eligibility || null, fuds_status: s.fuds_status || null, component: s.component || null,
    owner: s.current_owner || null, owner_src: s.current_owner_source || null, parcel_id: s.parcel_id || null,
    // plant and industry records
    own_mw: s.coal_mw, plant_status: s.status || null, retire_year: s.retire_year, operator: s.operator || null,
    sector: s.sector || null, last_report: s.last_report_year, parent: s.parent_company || null,
    tracked_id: s.tracked_site_id || null, tracked_mi: s.tracked_site_mi,
  };
  for (const k of Object.keys(f)) if (f[k] === undefined || (typeof f[k] === "number" && !Number.isFinite(f[k]))) f[k] = null;
  return f;
}

// Coal plants and closed industrial plants join the corpus as sites of their
// own kind. A plant is its own "retired plant nearby".
function overlaySites() {
  const out = [];
  for (const p of read("coal-plants.json").plants) {
    const retired = p.status === "retired";
    out.push({...p, id: p.id, program: "coal", name: p.name,
      transmission_mi: p.line_mi, transmission_kv: p.line_kv, transmission_69kv_mi: p.line_69kv_mi,
      transmission_115kv_mi: p.line_115kv_mi, transmission_230kv_mi: p.line_230kv_mi,
      ...(retired ? {retired_plant_mi: 0, retired_plant_mw: p.coal_mw, retired_plant_year: p.retire_year, retired_plant_name: p.name, retired_plant_fuel: "coal"}
        : p.retire_year ? {planned_retirement_mi: 0, planned_retirement_mw: p.coal_mw, planned_retirement_year: p.retire_year, planned_retirement_name: p.name} : {}),
      _joined: new Set(p.line_mi != null ? ["infra-lines"] : [])});
  }
  for (const r of read("retired-industrial.json").sites) out.push({...r, program: "industrial"});
  return out;
}

const R = 3958.8, rad = Math.PI / 180;
export function haversineMi(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function loadCorpus() {
  const {sites, dates} = loadRaw();
  const extra = overlaySites();
  // Overlay facts computed by the spatial joins (same field names as the site joins).
  if (exists("overlay-facts.json")) {
    const byId = new Map(extra.map(s => [s.id, s]));
    const file = read("overlay-facts.json");
    dates["overlay-facts.json"] = file.generated_at;
    for (const rec of file.sites || []) {
      const s = byId.get(rec.id);
      if (!s) continue;
      s._checked = new Set(OVERLAY_CHECKED);
      for (const [k, v] of Object.entries(rec)) if (k !== "id" && k !== "program" && s[k] == null && v != null) s[k] = v;
    }
  }
  if (exists("county-workforce.json")) {
    const byId = new Map(extra.map(s => [s.id, s]));
    for (const rec of read("county-workforce.json").overlay_sites || []) {
      const s = byId.get(rec.id);
      if (s) for (const [k, v] of Object.entries(rec)) if (k !== "id" && s[k] == null && v != null) s[k] = v;
    }
  }
  const all = [...sites, ...extra];
  const facts = all.map(toFacts);
  // Distance to the nearest announced or operating plant of each sector.
  const plants = read("manufacturing-facilities.json").sites.filter(p => num(p.lat) && num(p.lon) && !/cancel|pause/i.test(p.status || ""));
  const sectors = [...new Set(plants.map(p => p.sector))];
  for (const f of facts) {
    if (!num(f.lat) || !num(f.lon)) continue;
    for (const sec of sectors) {
      let best = Infinity;
      for (const p of plants) if (p.sector === sec) { const d = haversineMi(f.lat, f.lon, p.lat, p.lon); if (d < best) best = d; }
      f[`near_${sec}_mi`] = Number.isFinite(best) ? Math.round(best * 10) / 10 : null;
    }
  }
  facts.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {sites: facts, raw: new Map(all.map(s => [s.id, s])), dates, sectors};
}
