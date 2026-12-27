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
  ["solar-resource.json", false], ["cleanup-status.json", false],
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
    for (const f of x.clear_fields || []) delete s[f];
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

function landOf(s) {
  if (num(s.acreage) && s.acreage > 0 && !s.acreage_flag) return [s.acreage, "reported"];
  const approx = (s.coord_flags || []).some(f => APPROX_POINT.has(f));
  if (num(s.parcel_acreage) && s.parcel_acreage > 0 && !approx) return [s.parcel_acreage, "parcel"];
  if (num(s.land_size_acres) && s.land_size_acres > 0) return [s.land_size_acres, s.land_size_source || "listed"];
  return [null, null];
}

// Cleanup readiness, coarse and comparable across programs.
//   3 = cleanup finished or not needed, 2 = remedy in place / ready for the
//   anticipated use, 1 = cleanup under way or assessed, 0 = listed, work not
//   finished, null = no status published.
function readinessOf(s) {
  if (s.program === "superfund") {
    if (s.npl_status_code === "D") return [3, "Deleted from the NPL"];
    if (typeof s.rau_status === "string" && s.rau_status.startsWith("Meets")) return [2, "Sitewide ready for anticipated use"];
    if (s.npl_status_code === "F") return [1, "On the NPL, cleanup under way"];
    if (s.npl_status_code === "P") return [0, "Proposed for the NPL"];
    return [null, s.npl_status || null];
  }
  if (s.program === "fuds") {
    if (s.eligibility === "Ineligible" || s.eligibility === "Categorical Exclusion") return [3, `${s.eligibility}: no federal cleanup planned`];
    if (s.fuds_status === "Properties with all projects at site closeout") return [3, "All cleanup projects closed out"];
    if (s.fuds_status === "Properties without projects") return [2, "Eligible, no cleanup project identified"];
    if (s.fuds_status === "Properties with projects") return [1, "Cleanup projects open"];
    return [null, null];
  }
  if (s.program === "brownfield") {
    if (typeof s.cleanup_stage === "number") return [s.cleanup_stage, s.cleanup_stage_label || null];
    return [null, "EPA brownfields grant property; cleanup status not published"];
  }
  if (s.program === "brac") return [1, "Closed base under the BRAC cleanup program"];
  return [null, null];
}

export function toFacts(s) {
  const [acres, acresSrc] = landOf(s);
  const [ready, readyLabel] = readinessOf(s);
  const approx = (s.coord_flags || []).some(f => APPROX_POINT.has(f));
  const f = {
    id: s.id, program: s.program, _pool: s.program,
    name: titleCase(s.name) || s.id, name_raw: s.name,
    city: place(s.city), county: place(s.county), state: s.state || null, address: place(s.address), zip: s.zip || null,
    lat: s.lat, lon: s.lon, url: s.profile_url || null,
    conus: s.state ? !NON_CONUS.has(s.state) : null,
    acres, acres_src: acresSrc, acres_flag: s.acreage_flag || null, acres_reported: num(s.acreage) ? s.acreage : null,
    approx, coord_flags: s.coord_flags || null,
    // grid
    line_mi: s.transmission_mi, line_kv: s.transmission_kv, line69_mi: s.transmission_69kv_mi, line115_mi: s.transmission_115kv_mi,
    line230_mi: s.transmission_230kv_mi, line_unk_mi: s.transmission_unknown_kv_mi,
    sub_mi: s.substation_mi, sub_kv: s.substation_kv, plant_mi: s.power_plant_mi, plant_mw: s.power_plant_mw, plant_fuel: s.power_plant_fuel,
    ret_mi: s.retired_plant_mi, ret_mw: s.retired_plant_mw, ret_year: s.retired_plant_year, ret_fuel: s.retired_plant_fuel, ret_name: s.retired_plant_name,
    pret_mi: s.planned_retirement_mi, pret_mw: s.planned_retirement_mw, pret_year: s.planned_retirement_year, pret_name: s.planned_retirement_name,
    gas_mi: s.gas_pipeline_mi, iso: s.iso_rto || null,
    // transport
    rail_mi: s.rail_mi, road_mi: s.highway_mi, port_mi: s.port_mi, port_name: s.port_name || null,
    yard_mi: s.shipyard_mi, yard_name: s.shipyard_name || null,
    rail1_mi: s.class1_rail_mi, rail_owner: s.rail_owner || null, ramp_mi: s.intermodal_mi, ramp_name: s.intermodal_name || null,
    interstate_mi: s.interstate_mi, airport_mi: s.cargo_airport_mi,
    // water
    gage_mi: s.water_gage_mi, flow_cfs: s.water_flow_cfs, river_mi: s.water_100cfs_gage_mi, river_cfs: s.water_100cfs_flow_cfs,
    gage_name: s.water_gage_name || null,
    // hazards
    sfha: typeof s.in_sfha === "boolean" ? s.in_sfha : null, fz: s.flood_zone || null,
    nri: s.nri_risk_score, fire: RATING[s.nri_wildfire_rating] ?? null, drought: RATING[s.nri_drought_rating] ?? null,
    heat: RATING[s.nri_heatwave_rating] ?? null,
    // money and jurisdiction
    oz: typeof s.in_opportunity_zone === "boolean" ? s.in_opportunity_zone : null,
    ec: typeof s.in_energy_community === "boolean" ? s.in_energy_community : null, ec_type: s.energy_community_type || null,
    tribal: s.in_aiannha_area === true,
    // cleanup and ownership
    ready, ready_label: readyLabel, npl: s.npl_status_code || null, npl_label: s.npl_status || null,
    rau: s.rau_status || null, in_reuse: typeof s.in_reuse === "string" ? /^yes/i.test(s.in_reuse) : null,
    fed: s.federal_facility_code === "Y" ? true : s.federal_facility_code === "N" ? false : null,
    fuds_elig: s.eligibility || null, fuds_status: s.fuds_status || null, component: s.component || null,
    owner: s.current_owner || null, owner_src: s.current_owner_source || null, parcel_id: s.parcel_id || null,
    // context from newer joins (absent until those files exist)
    ix_mi: s.ix_mi, ix_name: s.ix_name || null, mfg_jobs: s.county_mfg_jobs, mfg_share: s.county_mfg_share,
    labor: s.county_labor_force, wage: s.county_mfg_wage, power_c: s.industrial_cents_kwh, pop5: s.pop_5mi, popd: s.pop_density_sqmi,
    built: s.built_share, tree: s.tree_share, protected: typeof s.in_protected_area === "boolean" ? s.in_protected_area : null,
    protected_name: s.protected_area_name || null, ghi: s.solar_ghi, slope: s.slope_pct,
    nickel_feed_mi: s.nickel_feedstock_mi,
  };
  for (const k of Object.keys(f)) if (f[k] === undefined || (typeof f[k] === "number" && !Number.isFinite(f[k]))) f[k] = null;
  return f;
}

export function loadCorpus() {
  const {sites, dates} = loadRaw();
  const facts = sites.map(toFacts);
  facts.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {sites: facts, raw: new Map(sites.map(s => [s.id, s])), dates};
}
