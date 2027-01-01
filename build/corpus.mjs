// Assemble one fact record per site from the connector outputs in docs/data.
//
// Program records come first; each enrichment file then fills only the fields
// that are still empty (the same rule the validators use), and stale
// geographic fields named in evidence-invalidations.json are removed. The
// result is mapped to the short fact names the engine and the site use.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {LARGE_RIVER_CFS} from "../docs/engine/uses.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = process.env.ATLAS_DATA_DIR || path.join(ROOT, "docs", "data");

const PROGRAM_FILES = ["sites.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json"];
// Enrichment files joined by site id. Optional ones are skipped when absent.
const ENRICHMENT = [
  ["infra-proximity.json", true], ["water-proximity.json", true], ["water-bodies.json", false], ["low-flow.json", false], ["overlay-substations.json", false], ["overlay-flood.json", false], ["port-access.json", false], ["port-proximity.json", true],
  ["parcel-owner.json", true], ["eia-retired-plants.json", true], ["planned-retirements-proximity.json", true],
  ["fema-nri.json", true], ["opportunity-zone.json", true], ["ira-energy-community.json", true],
  ["iso-rto.json", true], ["tribal-areas.json", true], ["coord-quality.json", true], ["acreage-flags.json", true],
  ["epa-redev.json", true], ["acres-cleanup.json", false], ["nickel-anchor-proximity.json", false],
  ["land-size.json", false], ["rail-network.json", false], ["freight-access.json", false],
  ["internet-exchange.json", false], ["county-workforce.json", false], ["power-price.json", false],
  ["land-cover.json", false], ["protected-land.json", false], ["population.json", false],
  ["solar-resource.json", false], ["cleanup-status.json", false], ["opportunity-zone-2.json", false],
  ["community-context.json", false],
];

/** Whether a module is the script node was started with. Compares real file paths, so a folder name with a space
 * (a URL writes it %20) or a symlinked folder still matches. */
export const isMain = (url, script = process.argv[1]) => Boolean(script) && fs.existsSync(script) && fs.realpathSync(script) === fs.realpathSync(fileURLToPath(url));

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
      if (f === "parcel-owner.json") {          // a program's own owner keeps its own source
        s.parcel_source = rec.current_owner_source;
        s.owner_of_parcel = s.current_owner == null && rec.current_owner != null;
      }
      for (const [k, v] of Object.entries(rec)) {
        if (k === "id" || k === "program") continue;
        if (s[k] == null && v != null) s[k] = v;
      }
    }
  }
  if (exists("documented-size.json")) {
    const file = read("documented-size.json");
    dates["documented-size.json"] = file.generated_at;
    for (const d of file.sites) { const s = byId.get(d.id); if (s) s.documented = d; }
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
const FLOOD_UNDETERMINED = /^(D|OPEN WATER|AREA NOT INCLUDED)$/i;
const BROWNFIELD_ACRES_CHECK = 640;
const HOMES_IN_BOUNDARY = 300;
// The tax parcel at a site's point is a candidate. It is shown and never tested, because a record that places a point
// on a lot does not say the site is that lot: where both sizes are known they differ by more than a factor of two at
// 35% of brownfields on parcels under 5 acres, and past 20 acres at most of them.
// Our judgment: under 5% roof cover, the developed pixels are pavement and yards, not buildings.
const ROOFS_FEW = 0.05;
const isApprox = s => (s.coord_flags || []).some(f => APPROX_POINT.has(f));
function landOf(s) {
  const approx = isApprox(s);
  let acres = null, src = null;
  if (num(s.acreage) && s.acreage > 0 && !s.acreage_flag) [acres, src] = [s.acreage, "program record"];
  else if (s.acreage_flag === "water_or_plume") acres = null;      // a plume or waterway: no source's area is a property
  // A flagged area that EPA repeats is the same number from the same boundary. For a federal installation
  // that boundary is the property (Edwards, Fort Wainwright); for a mining district it is not.
  else if (num(s.epa_acres) && s.epa_acres > 0 && !s.epa_acres_flag
    && !(s.acreage_flag && num(s.acreage) && s.federal_facility_code !== "Y" && Math.abs(s.epa_acres - s.acreage) <= 0.02 * s.acreage)) [acres, src] = [s.epa_acres, "EPA RE-Powering 2022"];
  // EPA's brownfield acreage is typed in by grantees and holds unit errors: a dry cleaner at 13,000 acres,
  // a city's whole boundary. Past one square mile it needs a county parcel that agrees within a factor of two.
  let doubt = null;
  if (s.program === "brownfield" && acres > BROWNFIELD_ACRES_CHECK) {
    const p = !approx && num(s.parcel_acreage) ? s.parcel_acreage : null;
    if (!(p && p >= acres / 2 && p <= acres * 2)) { doubt = acres; acres = null; src = null; }
  }
  // A grant, cleanup or city document that states the size of this property (docs/data/documented-size.json).
  // It fills a missing or doubted size and never replaces a program record. It needs no exact point.
  const doc = acres == null && !s.acreage_flag ? s.documented : null;
  if (doc) { acres = doc.acres; src = doc.publisher; doubt = null; }
  // An agency boundary that takes in hundreds of homes marks where contamination was found
  // (Omaha Lead: 41,000 homes). It is a neighborhood, and no part of its area is one property.
  let homes = null;
  if (acres != null && s.frame === "boundary" && num(s.residential_structures) && s.residential_structures >= HOMES_IN_BOUNDARY) {
    homes = s.residential_structures; doubt = acres; acres = null; src = null;
  }
  let land = acres, basis = acres == null ? null : "record";
  if (acres != null && num(s.open_acres) && num(s.frame_acres) && Math.abs(s.frame_acres - acres) / acres < 0.25) {
    // Land cover calls pavement "developed", so a cleared lot reads as built. Where roofs cover
    // little of the footprint the pavement is land, and only water and wetland come off.
    // Former defense sites passed to other owners decades ago; pavement there is most often
    // someone's road or runway (Yerba Buena Island is the Bay Bridge), so they keep the stricter rule.
    if (s.program !== "fuds" && num(s.built_footprint_share) && s.built_footprint_share < ROOFS_FEW && num(s.water_wetland_share)) {
      land = Math.round(acres * (1 - s.water_wetland_share) * 10) / 10; basis = "paved";
    } else { land = Math.min(acres, s.open_acres); basis = "open"; }
  }
  const parcel = acres == null && num(s.parcel_acreage) && s.parcel_acreage > 0 && !approx ? s.parcel_acreage : null;
  return {acres, acres_src: src, acres_doc: doc ? {url: doc.source_url, title: doc.publisher, scope: doc.scope} : null, acres_parcel: parcel, land, land_basis: basis, acres_doubt: doubt, acres_homes: homes};
}

// ---- cleanup status ---------------------------------------------------------------
// One scale across programs, kept apart from fit. `band` orders ties and
// filters lists; the label is what the page prints. An EPA "N" means the
// grantee has not reported the property ready, never that it is not ready.
export const BANDS = [
  "Status not reported",
  "Cleanup open",
  "Cleanup completed, closed or NPL delisted",
  "No cleanup project identified",
  "Ready, controls unconfirmed",
  "Ready, controls recorded",
  "Ready, no controls recorded",
];
function acresCleanupDate(s) {
  const date = s.program === "brownfield" ? s.cleanup_complete_date : null;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? date : null;
}

function bandOf(s, cleanupDate) {
  if (s.program === "superfund") {
    const sitewide = /^Meets the Measure(?: \(Formerly Retracted\))?$/.test(s.rau_status || "");
    const notSitewide = /^Does Not Meet the Measure(?: \(Retracted\))?$/.test(s.rau_status || "");
    const conflict = (sitewide && s.ready === "N") || (notSitewide && s.ready === "Y");
    if (!conflict && (sitewide || s.ready === "Y")) {
      const engineeringControls = s.sf_engineering_controls === "Y";
      return [engineeringControls ? 5 : 4, sitewide ? "EPA: sitewide ready for anticipated use" : "EPA reports ready for reuse"];
    }
    const status = conflict ? "EPA readiness indicators disagree" : null;
    if (s.npl_status_code === "D") return [2, status || "Deleted from the National Priorities List"];
    if (s.npl_status_code === "F") return [1, status || "On the National Priorities List"];
    if (s.npl_status_code === "P") return [1, status || "Proposed for the National Priorities List"];
    return [0, status || s.npl_status || null];
  }
  if (s.program === "fuds") {
    if (s.fuds_status === "Properties with all projects at site closeout") return [2, "All Army Corps cleanup projects closed out"];
    if (s.fuds_status === "Properties with projects") return [1, "Army Corps cleanup projects open"];
    if (s.eligibility === "Ineligible" || s.eligibility === "Categorical Exclusion") return [3, `Army Corps: ${s.eligibility.toLowerCase()} for the cleanup program`];
    if (s.fuds_status === "Properties without projects") return [3, "Army Corps: no cleanup project identified"];
    return [0, null];
  }
  if (s.program === "brownfield") {
    if (s.ready === "Y") {
      if (s.controls === "Y" || s.control_types?.length) return [5, "Grantee reports ready for reuse, with use controls"];
      if (s.controls === "N") return [6, "Grantee reports ready for reuse, no use controls"];
      return [4, "Grantee reports ready for reuse"];
    }
    if (cleanupDate) return [2, "EPA ACRES reports physical cleanup complete"];
    return [0, s.ready === "N" ? "Not reported ready for reuse" : null];
  }
  if (s.program === "brac") return [1, "Closed base in the defense cleanup program"];
  // Curated sets have no cleanup program status; the page prints what the record says instead.
  if (s.program === "military") return [0, "Active installation"];
  if (s.program === "doe") return [0, "Energy Department land; see the notes below"];
  if (s.program === "nuclear") return [0, s.status ? `Nuclear plant site: ${String(s.status).replace(/_/g, " ")}` : "Nuclear plant site"];
  return [0, null];
}

const KIND_LABEL = {superfund: "Superfund site", brownfield: "Brownfield grant property", fuds: "Former defense site",
  brac: "Closed military base", coal: "Coal plant", industrial: "Closed industrial plant",
  military: "Military installation offering land", nuclear: "Nuclear plant site", doe: "Department of Energy land unit"};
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
// A join writes a row for a site in a region its source does not cover (Guam, the Marianas). That row is not a search.
const unsupported = status => status === "unsupported_region";
// population.json is built from Census incorporated places and holds none in these territories, so its empty row is not a search.
const NO_CENSUS_PLACES = new Set(["PR", "GU", "VI", "MP", "AS", "FM", "PW", "MH"]);
const OVERLAY_CHECKED = ["transmission_mi", "transmission_69kv_mi", "transmission_115kv_mi", "transmission_230kv_mi", "rail_mi", "highway_mi",
  "gas_pipeline_mi", "power_plant_mi", "rail_net_mi", "class1_rail_mi", "intermodal_mi", "interstate_mi", "cargo_airport_mi", "ix_mi", "pop_center_mi", "dock_mi", "deep_dock_mi"];

const doePrecludes = (s, type) => s.doe_fit?.[type] == null ? null : s.doe_fit[type] === "precluded";

export function toFacts(s) {
  const L = landOf(s);
  const cleanupDate = acresCleanupDate(s);
  const [band, bandLabel] = bandOf(s, cleanupDate);
  const approx = isApprox(s);
  const I = "infra-proximity.json";
  const cleared = field => Boolean(s._cleared && s._cleared.has(field));
  // A point outside the United States is a source error. The site is kept out of
  // the atlas, the same as a site with no coordinates, until its location is fixed.
  const misplaced = (s.coord_flags || []).includes("outside_us");
  const lineAny = far(s, I, "transmission_mi", s.transmission_mi);
  const reuse = typeof s.in_reuse === "string" ? s.in_reuse.trim().toLowerCase() : null;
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
    sub_mi: !num(s.substation_mi) && unsupported(s.infra_evidence?.substation?.status) ? null : far(s, s._joined && s._joined.has("overlay-substations.json") ? "overlay-substations.json" : I, "substation_mi", s.substation_mi), sub_kv: s.substation_kv, sub_basis: s.substation_basis || null,
    plant_mi: s.power_plant_mi, plant_mw: s.power_plant_mw, plant_fuel: s.power_plant_fuel,
    ret_mi: s.retired_plant_mi, ret_mw: s.retired_plant_mw, ret_year: s.retired_plant_year, ret_fuel: s.retired_plant_fuel, ret_name: s.retired_plant_name,
    pret_mi: s.planned_retirement_mi, pret_mw: s.planned_retirement_mw, pret_year: s.planned_retirement_year, pret_name: s.planned_retirement_name,
    // The retired-plant joins ran on the program inventories. A site that joined later was searched only
    // against the coal plants, so "none found" there is unknown; a coal plant is its own answer.
    plants_checked: !(s._cleared && s._cleared.has("retired_plant_mi")) && s.lat != null && (!s._late || s.program === "coal") ? true : null,
    gas_mi: far(s, I, "gas_pipeline_mi", s.gas_pipeline_mi),
    // transport
    // Rail in use (FRA network) where that join ran; the older Census line layer otherwise.
    rail_mi: far(s, "rail-network.json", "rail_net_mi", s.rail_net_mi) ?? far(s, I, "rail_mi", s.rail_mi),
    road_mi: far(s, I, "highway_mi", s.highway_mi),
    hwy_mi: far(s, "freight-access.json", "interstate_mi", s.interstate_mi),
    rail1_mi: far(s, "rail-network.json", "class1_rail_mi", s.class1_rail_mi),
    rail_owner: (num(s.rail_net_mi) && num(s.class1_rail_mi) && s.class1_rail_mi <= s.rail_net_mi + 0.1 ? s.class1_rail_owner : s.rail_owner) || null,
    ramp_mi: far(s, "freight-access.json", "intermodal_mi", s.intermodal_mi), ramp_name: s.intermodal_name || null,
    // Measured to cargo docks, where freight is handled. The principal-port file places a port at the
    // centre of a large polygon, which was up to ten miles from its terminals.
    dock_mi: far(s, "port-access.json", "dock_mi", s.dock_mi), dock_name: s.dock_name || null, dock_port: s.dock_port || null,
    dock_depth: s.dock_depth_ft, dock_n5: s.dock_count_5mi,
    deep_mi: far(s, "port-access.json", "deep_dock_mi", s.deep_dock_mi), deep_name: s.deep_dock_name || null, deep_depth: s.deep_dock_depth_ft,
    port_mi: far(s, "port-proximity.json", "port_mi", s.port_mi), port_name: s.port_name || null,
    yard_mi: far(s, "port-proximity.json", "shipyard_mi", s.shipyard_mi), yard_name: s.shipyard_name || null,
    airport_mi: far(s, "freight-access.json", "cargo_airport_mi", s.cargo_airport_mi), airport_name: s.cargo_airport_name || null,
    // water
    gage_mi: s.water_gage_mi, flow_cfs: s.water_flow_cfs, gage_name: s.water_gage_name || null,
    river_mi: !num(s.water_100cfs_gage_mi) && unsupported(s.water_evidence_status) ? null : far(s, "water-proximity.json", "water_100cfs_gage_mi", s.water_100cfs_gage_mi), river_cfs: s.water_100cfs_flow_cfs,
    // 7Q10: the lowest week of flow expected once in ten years. Published for about a third of gages.
    river_low_cfs: s.water_100cfs_low_flow_cfs, low_cfs: s.low_flow_cfs,
    // Lakes of 10 sq km or more, rivers wide enough to be mapped as areas, and tidal water.
    water_mi: far(s, "water-bodies.json", "water_body_mi", s.water_body_mi), water_kind: s.water_body_kind || null,
    water_name: s.water_body_name || null, water_sqkm: s.water_body_sqkm,
    fresh_mi: far(s, "water-bodies.json", "fresh_water_mi", s.fresh_water_mi), fresh_kind: s.fresh_water_kind || null,
    fresh_name: s.fresh_water_name || null,
    // hazards
    // Zone D is "hazard not determined" and open water is no building site: neither says the land is clear.
    sfha: typeof s.in_sfha === "boolean" && !(s.in_sfha === false && FLOOD_UNDETERMINED.test(s.flood_zone || "")) ? s.in_sfha : null, fz: s.flood_zone || null,
    nri: s.nri_risk_score, fire: RATING[s.nri_wildfire_rating] ?? null, drought: RATING[s.nri_drought_rating] ?? null,
    // Keep the assessed uses separate from the land designation and the point overlay.
    doe_no_micro: doePrecludes(s, "microreactor"), doe_no_smr: doePrecludes(s, "smr"), doe_no_lwr: doePrecludes(s, "lwr_pwr"),
    doe_no_dc: doePrecludes(s, "data_center"),
    // USGS design ground motion, researched for the 14 military installations only.
    pgam: s.usgs_pgam, pgam_class: s.usgs_sdc || null, pgam_url: s.usgs_api_source || null,
    protected: typeof s.in_protected_area === "boolean" ? s.in_protected_area : null, protected_name: s.protected_area_name || null,
    conservation_designation: s.conservation_designation,
    // people and work
    pop10: s.pop_10mi, popd: num(s.pop_density_sqmi) ? Math.ceil(s.pop_density_sqmi) : null, town: s.pop_center_name || null, town_mi: !num(s.pop_center_mi) && NO_CENSUS_PLACES.has(s.state) ? null : far(s, "population.json", "pop_center_mi", s.pop_center_mi), town_pop: s.pop_center_pop,
    chem_jobs: s.county_chem_jobs, metal_jobs: s.county_metal_jobs, fabmetal_jobs: s.county_fabmetal_jobs, machinery_jobs: s.county_machinery_jobs,
    electronics_jobs: s.county_electronics_jobs, electrical_jobs: s.county_electrical_jobs, vehicle_jobs: s.county_transport_equip_jobs,
    warehouse_jobs: s.county_warehouse_jobs, truck_jobs: s.county_truck_jobs, hosting_jobs: s.county_datacenter_jobs,
    mfg_jobs: s.county_mfg_jobs, mfg_wage: s.county_mfg_wage, mfg_share: s.county_mfg_share, labor: s.county_labor_force,
    jobless: s.county_unemployment_rate, fips: s.county_fips || null,
    // The place around the site, on record for states that have a Best reuse page.
    homes_near: s.homes_half_mi, homes_mile: s.homes_1mi, rent_burden: s.county_rent_burden, median_income: s.county_median_income,
    ix_mi: far(s, "internet-exchange.json", "ix_mi", s.ix_mi), ix_name: s.ix_name || null, ix_nets: s.ix_net_count,
    ghi: s.ghi ?? s.solar_ghi, feed_mi: far(s, "nickel-anchor-proximity.json", "nickel_feedstock_mi", s.nickel_feedstock_mi),
    feed_id: s.nickel_feedstock_id || null,
    buyer_mi: s.nickel_demand_mi, buyer_id: s.nickel_demand_id || null, acid_mi: s.nickel_acid_mi, acid_id: s.nickel_acid_id || null,
    // money and jurisdiction
    // A value withdrawn because the site's point moved is unknown, not "no".
    oz: cleared("in_opportunity_zone") ? null : s.in_opportunity_zone === true, oz2: s.oz2 === true, oz2_rural: s.oz2_rural === true,
    ec: cleared("in_energy_community") ? null : s.in_energy_community === true, ec_type: s.energy_community_type || null,
    tribal: s.in_aiannha_area === true,
    // cleanup and ownership
    band, band_label: bandLabel, ready: s.ready || null, controls: s.controls || null, control_types: s.control_types || null,
    sf_engineering_controls: s.sf_engineering_controls, cleanup_complete_date: cleanupDate,
    acres_grant_status: s.program === "brownfield" ? s.cleanup_status : null,
    npl: s.npl_status_code || null, rau: s.rau_status || null,
    in_reuse: reuse === "yes" ? true : reuse === "no" ? false : null,
    fed: s.federal_facility_code === "Y" ? true : s.federal_facility_code === "N" ? false : null,
    fuds_elig: s.eligibility || null, fuds_status: s.fuds_status || null, component: s.component || null,
    notes: s.notes && s.notes.length ? s.notes : null,
    // A point that stands for a town or many sites is on someone else's lot. An owner in the program's own record does not depend on the point.
    ...(isApprox(s) && s.owner_of_parcel ? {owner: null, owner_src: null} : {owner: s.current_owner || null, owner_src: s.current_owner_source || null}),
    parcel_id: isApprox(s) ? null : s.parcel_id || null, parcel_src: isApprox(s) ? null : s.parcel_source || null,
    // plant and industry records
    own_mw: s.coal_mw, plant_status: s.status || null, retire_year: s.retire_year, operator: s.operator || null,
    // Rounded up, so a unit just over the 50 MW limit is never stored as under it.
    other_mw: num(s.other_operating_mw) ? Math.ceil(s.other_operating_mw) : null,
    sector: s.sector || null, last_report: s.last_report_year, parent: s.parent_company || null, report_status: s.reporting_status || null,
    tracked_id: s.tracked_site_id || null, tracked_mi: s.tracked_site_mi, tracked_name: s.tracked_site_name || null,
    // reactors: what the Army and the NRC have decided, shown on the page and read by no use
    janus: s.janus_status || null, janus_url: s.janus_status_url || s.janus_source_url || null,
    reactor: s.reactor_type || null, reactor_units: s.units_planned, reactor_mw: s.mwe_per_unit, license: s.col_status || null,
    land_limit: s.land_concern || null, reactor_policy: s.state_policy || null, nrc_url: s.nrc_url || null,
    supply_name: s.supply_source || s.water_source || null, supply_cfs: s.supply_flow_cfs,
  };
  for (const k of Object.keys(f)) if (f[k] === undefined || (typeof f[k] === "number" && !Number.isFinite(f[k]))) f[k] = null;
  return f;
}

// Federal environmental records within 10 miles of a base's reference point. A source that did not
// answer is named as unavailable, never counted as zero.
export function nepaCounts(x) {
  const ok = k => x?.[k]?.status === "ok";
  return {species: ok("ipac") ? x.ipac.counts.listed_species : null, habitat: ok("ipac") ? x.ipac.counts.critical_habitat : null,
    wetlands: ok("ipac") ? x.ipac.counts.wetland_types : null, historic: ok("nrhp") ? x.nrhp.count : null, tribal: ok("tribal") ? x.tribal.count : null,
    districts: ok("usace") ? (x.usace.districts || []).map(d => d.district_name.replace("US Army Engineer District, ", "")) : null};
}
function nepaText(x) {
  if (!x) return null;
  const c = nepaCounts(x), say = (v, what) => v == null ? `${what} (source unavailable)` : `${v} ${what}`;
  return `Within 10 miles of the installation's reference point: ${[say(c.species, "protected species"), say(c.habitat, "critical habitat records"),
    say(c.wetlands, "wetland types"), say(c.historic, "listed historic properties"), say(c.tribal, "mapped tribal areas")].join(", ")}. `
    + "No reactor parcel has been named, so these counts describe the area. They are not a permit finding.";
}

// Coal plants and closed industrial plants join the corpus as sites of their
// own kind. A plant is its own "retired plant nearby".
function overlaySites() {
  const out = [];
  const note = (label, text, url) => text ? {label, text: String(text), ...(url ? {url} : {})} : null;
  for (const p of read("coal-plants.json").plants) {
    const retired = p.status === "retired";
    out.push({...p, id: p.id, program: "coal", name: p.name,
      notes: [note("What is planned here", p.deal_note, p.deal_source_url)].filter(Boolean),
      transmission_mi: p.line_mi, transmission_kv: p.line_kv, transmission_69kv_mi: p.line_69kv_mi,
      transmission_115kv_mi: p.line_115kv_mi, transmission_230kv_mi: p.line_230kv_mi,
      ...(retired ? {retired_plant_mi: 0, retired_plant_mw: p.coal_mw, retired_plant_year: p.retire_year, retired_plant_name: p.name, retired_plant_fuel: "coal"}
        : p.retire_year ? {planned_retirement_mi: 0, planned_retirement_mw: p.coal_mw, planned_retirement_year: p.retire_year, planned_retirement_name: p.name} : {}),
      substation_mi: 0, substation_kv: p.line_kv, substation_basis: "plant switchyard",
      _joined: new Set(p.line_mi != null ? ["infra-lines"] : [])});
  }
  for (const r of read("retired-industrial.json").sites) out.push({...r, program: "industrial"});
  // Three curated sets. Each carries its researched notes to the site page.
  const nepa = new Map((exists("janus-nepa.json") ? read("janus-nepa.json").sites : []).map(x => [x.id, x.screening]));
  for (const m of exists("ap1000-sites.json") ? read("ap1000-sites.json").sites : []) out.push({
    id: `MIL-${m.id}`, program: "military", name: m.name, state: m.state, lat: m.lat, lon: m.lon,
    // Where the Air Force named a parcel for lease, that is the land a developer could get.
    acreage: m.af_rflp_acres ?? m.developable_acreage, federal_facility_code: "Y", iso_rto: m.iso_rto,
    usgs_pgam: m.usgs_pgam, usgs_sdc: m.usgs_sdc, usgs_api_source: m.usgs_api_source, janus_status: m.janus_status, janus_status_url: m.janus_status_url,
    janus_source_url: m.janus_source_url, supply_source: m.supply_source, supply_flow_cfs: m.supply_flow_cfs,
    substation_mi: m.substation_mi, substation_kv: m.substation_kv,
    notes: [
      note("Land on offer", m.af_rflp_site ? `Air Force lease solicitation for about ${Math.round(m.af_rflp_acres).toLocaleString("en-US")} acres. ${m.af_rflp_detail || ""}${m.af_rflp_status ? `. ${m.af_rflp_status}` : ""}`
        : m.janus_site ? "On the Army's Janus shortlist of installations for a microreactor. The Army negotiates site use; no parcel is surveyed yet." : null, m.af_rflp_source_url),
      note("Installation", `${Math.round(m.installation_acreage).toLocaleString("en-US")} acres in all; about ${Math.round(m.developable_acreage).toLocaleString("en-US")} judged developable (${m.developable_basis || "analyst estimate"}).`, m.acreage_source),
      note("Water", m.water_note, m.water_source_url), note("Water rights", m.water_rights_note, m.water_rights_source_url),
      note("Siting", m.siting_note), note("Workforce", m.workforce_note, m.workforce_source_url),
      note("Environmental records nearby", nepaText(nepa.get(m.id)), nepa.get(m.id)?.nepa_assist?.report_url)].filter(Boolean)});
  for (const n of exists("nuclear-civilian-sites.json") ? read("nuclear-civilian-sites.json").sites : []) out.push({
    id: `NPP-${n.id}`, program: "nuclear", name: n.name, state: n.state, county: n.county, city: n.city, lat: n.lat, lon: n.lon,
    current_owner: n.owner_operator, current_owner_source: "Plant operator of record", iso_rto: n.iso_rto,
    acreage: n.site_acreage, reactor_type: n.reactor_type, units_planned: n.units_planned, mwe_per_unit: n.mwe_per_unit, col_status: n.col_status,
    land_concern: n.land_concern, state_policy: n.state_policy, nrc_url: n.nrc_url, water_source: n.water_source,
    status: n.status, ...(/operating|restart|partial_construction|under_construction/.test(n.status || "") ? {substation_mi: 0, substation_basis: "plant switchyard"} : {}),
    notes: [note("Status", [n.status && n.status.replace(/_/g, " "), n.reactor_type, n.units_planned && n.mwe_per_unit ? `${n.units_planned} unit${n.units_planned > 1 ? "s" : ""} of ${n.mwe_per_unit} MW` : null].filter(Boolean).join(" · ")),
      note("Notes", n.notes, n.nrc_url)].filter(Boolean)});
  for (const [file, state] of [["hanford-e2e.json", "WA"], ["srs-e2e.json", "SC"], ["portsmouth-e2e.json", "OH"], ["paducah-e2e.json", "KY"], ["wipp-e2e.json", "NM"]]) {
    if (!exists(file)) continue;
    const d = read(file);
    for (const u of d.parcels) {
      const assessments = u.facility_fit || [];
      out.push({
        id: `DOE-${u.id}`, program: "doe", name: `${u.name.split(" — ")[0]} (${d.site_label})`, state, lat: u.lat, lon: u.lon,
        acreage: u.approx_acres, federal_facility_code: "Y", coord_flags: ["low_precision"],
        conservation_designation: u.kind === "conservation",
        doe_fit: Object.fromEntries(assessments.map(f => [f.type, f.fit])),
        notes: [note("Status", u.status, u.source_url), note("Availability", u.availability), note("Land-use plan", u.clup_note, u.source_url),
          ...assessments.map(f => note(`Our reading for a ${({data_center: "data center", lwr_pwr: "large reactor", smr: "small reactor", microreactor: "microreactor"})[f.type] || f.type}`, `${f.fit}. ${f.rationale || ""}`, u.source_url))].filter(Boolean),
      });
    }
  }
  return out;
}

const R = 3958.8, rad = Math.PI / 180;
export function haversineMi(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// The coal inventory can fill gaps in the separate retired and retiring plant joins.
// A miss in this catalog alone does not establish that other fuels were searched.
function nearCoal(sites, extra) {
  const coal = extra.filter(s => s.program === "coal" && num(s.lat) && num(s.coal_mw));
  for (const s of sites) {
    if (s.program === "coal" || !num(s.lat) || !num(s.lon)) continue;
    for (const kind of ["retired", "retiring"]) {
      const field = kind === "retired" ? "retired_plant_mi" : "planned_retirement_mi";
      if (s[field] != null || s._cleared?.has(field)) continue;
      let best = null;
      for (const p of coal) {
        if ((p.status === "retired") !== (kind === "retired") || !p.retire_year) continue;
        const d = haversineMi(s.lat, s.lon, p.lat, p.lon);
        if (d <= 3 && (!best || d < best[0])) best = [d, p];
      }
      if (!best) continue;
      const [d, p] = [Math.ceil(best[0] * 100) / 100, best[1]];
      if (kind === "retired") Object.assign(s, {retired_plant_mi: d, retired_plant_mw: p.coal_mw, retired_plant_year: p.retire_year, retired_plant_name: p.name, retired_plant_fuel: "coal"});
      else Object.assign(s, {planned_retirement_mi: d, planned_retirement_mw: p.coal_mw, planned_retirement_year: p.retire_year, planned_retirement_name: p.name});
    }
  }
}

// The nearest gage on a river large enough to cool a big reactor. The nearest gage of any size is usually
// a creek, so the threshold has to be part of the search. Territories have no gages in the file.
const BIG_RIVER_RANGE_MI = 50;
export function nearBigRiver(facts, file) {
  const big = file.sites.filter(g => num(g.lat) && num(g.lon) && num(g.mean_flow_cfs) && g.mean_flow_cfs >= LARGE_RIVER_CFS);
  const covered = new Set(file.coverage?.complete_regions || []);
  for (const f of facts) {
    f.bigriver_mi = f.bigriver_cfs = f.bigriver_name = null;
    if (!num(f.lat) || !num(f.lon) || !covered.has(f.state)) continue;
    let best = Infinity, at = null;
    for (const g of big) {
      if (Math.abs(g.lat - f.lat) > 1) continue;                      // a degree of latitude is 69 miles
      const d = haversineMi(f.lat, f.lon, g.lat, g.lon);
      if (d < best) { best = d; at = g; }
    }
    if (best > BIG_RIVER_RANGE_MI) f.bigriver_mi = FAR;
    else Object.assign(f, {bigriver_mi: Math.round(best * 10) / 10, bigriver_cfs: Math.round(at.mean_flow_cfs), bigriver_name: at.name || null});
  }
}

export function loadCorpus() {
  const {sites, dates} = loadRaw();
  const extra = overlaySites();
  for (const s of extra) s._late = true;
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
  // Files that also measured these sites keep them in `overlay_sites`.
  const extraById = new Map(extra.map(s => [s.id, s]));
  for (const [f] of ENRICHMENT) {
    if (!exists(f)) continue;
    for (const rec of read(f).overlay_sites || []) {
      const s = extraById.get(rec.id);
      if (!s) continue;
      (s._joined = s._joined || new Set()).add(f);
      for (const [k, v] of Object.entries(rec)) if (k !== "id" && s[k] == null && v != null) s[k] = v;
    }
  }
  const all = [...sites, ...extra];
  nearCoal(all, extra);
  const facts = all.map(toFacts);
  if (exists("streamgages.json")) {
    const gages = read("streamgages.json");
    dates["streamgages.json"] = gages.generated_at;
    nearBigRiver(facts, gages);
  }
  const anchors = new Map((exists("nickel-anchors.json") ? read("nickel-anchors.json").sites : []).map(a => [a.id, a.name]));
  for (const f of facts) for (const k of ["feed", "buyer", "acid"]) { f[`${k}_name`] = anchors.get(f[`${k}_id`]) || null; delete f[`${k}_id`]; }
  // Distance to the nearest announced or operating plant of each sector.
  const plants = read("manufacturing-facilities.json").sites.filter(p => num(p.lat) && num(p.lon) && !/cancel|pause/i.test(p.status || ""));
  const sectors = [...new Set(plants.map(p => p.sector))];
  for (const f of facts) {
    if (!num(f.lat) || !num(f.lon)) continue;
    for (const sec of sectors) {
      let best = Infinity, name = null;
      for (const p of plants) if (p.sector === sec) { const d = haversineMi(f.lat, f.lon, p.lat, p.lon); if (d < best) { best = d; name = p.name || null; } }
      f[`near_${sec}_mi`] = Number.isFinite(best) ? Math.round(best * 10) / 10 : null;
      f[`near_${sec}_name`] = name;
    }
  }
  facts.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {sites: facts, raw: new Map(all.map(s => [s.id, s])), dates, sectors};
}
