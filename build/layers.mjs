// The layer registry. A layer is one source plus the facts it gives a site.
//
//   key, title, url   source name and a URL a person can open
//   kind              "line" | "point" | "polygon"
//   where, outFields, pageSize   the ArcGIS query (omit when `load` is given)
//   attrs(a)          source attributes -> the few values the facts need;
//                     return null to drop the feature
//   load(ctx)         for non-ArcGIS sources: returns {features: [{lat, lon, attrs}],
//                     retrievedAt, lastEdit?, fetched?}
//   facts             nearest: {maxMi, accept?(attrs), skip?(attrs, site, hit), write(mi, attrs) -> fields}
//                     sum:     {withinMi, weight(attrs), nearMi, applies?(site), write(sum) -> fields}
//                     polygon: write(attrs or null) -> fields
//   note              what a reader must know to use the numbers
//
// Distances are miles, rounded to 0.1 by join.mjs. A site with nothing inside
// maxMi gets no field.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {xlsxRows} from "./fetch.mjs";

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "data");
const NTAD = "https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services";
const TIGER = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer";
const HIFLD_LINES = "https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0";
const HIFLD = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services";
const PADUS = "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Protection_Status_by_GAP_Status_Code/FeatureServer/0";
const FAA_CARGO_PAGE = "https://www.faa.gov/airports/planning_capacity/passenger_allcargo_stats/passenger";
const FAA_CARGO = `${FAA_CARGO_PAGE}/ARP-CY2025-all-cargo-airports.xlsx`;
const PCH = "https://www.pch.net/api/ixp/directory/Active";
const CENPOP = "https://www2.census.gov/geo/docs/reference/cenpop2020/blkgrp/CenPop2020_Mean_BG.txt";

const DOCKS = "https://services7.arcgis.com/n1YM8pTrFmm7L4hs/arcgis/rest/services/Docks/FeatureServer/0";

const LINE_MI = 100;     // lines: the cap infra-proximity uses
const DEEP_FT = 30;      // berth depth that takes seagoing ships, not only barges
const HUB_MI = 300;      // hubs: beyond this the number says nothing useful

const text = v => { const s = String(v ?? "").replace(/\s+/g, " ").trim(); return s && !/^(unknown|not applicable|n\/a|null)$/i.test(s) ? s : null; };
const nearest = (field, extra = {}) => ({maxMi: LINE_MI, write: mi => ({[field]: mi}), ...extra});

// "Ayer, MA" in Ayer, MA is "Ayer, MA", not "Ayer, MA, Ayer, MA".
export const terminalName = (name, city, state) => {
  const has = part => part && name.toLowerCase().includes(part.toLowerCase());
  return [name, has(city) ? "" : city, new RegExp(`\\b${state}\\b`).test(name) ? "" : state].filter(Boolean).join(", ");
};

// Whether two plant names share a distinctive word: "Donald C Cook" and "Donald C. Cook".
const words = s => (String(s || "").toLowerCase().match(/[a-z]{4,}/g) || []).filter(w => !/^(nuclear|power|plant|station|generat\w+|energy|center|point|units?|facility|site|project|former)$/.test(w));
const sharesName = (a, b) => words(a).some(w => words(b).includes(w));

// Reporting marks of the Class I railroads and the subsidiaries that still
// appear under their own mark.
const CLASS1 = {BNSF: "BNSF", UP: "UP", CSXT: "CSXT", CSX: "CSXT", NS: "NS", CN: "CN", WC: "CN", GTW: "CN", IC: "CN", CPKC: "CPKC", CP: "CPKC", CPRS: "CPKC", KCS: "CPKC", KCSM: "CPKC", SOO: "CPKC", DME: "CPKC"};
const mark = v => { const s = text(v); return s && s !== "XXXX" ? s : null; };

const kv = a => (Number.isFinite(a.VOLTAGE) && a.VOLTAGE > 0 ? a.VOLTAGE : null);

export const LAYERS = {
  "rail-net": {
    title: "FRA North American Rail Network Lines (BTS NTAD)", kind: "line",
    url: `${NTAD}/NTAD_North_American_Rail_Network_Lines/FeatureServer/0`, pageSize: 2000,
    // NET codes: M main, I major industrial lead, O other, S siding, Y yard are
    // in use. X out of service, A abandoned, R removed, T trail, F ferry are not.
    where: "COUNTRY='US' AND NET IN ('M','I','O','S','Y')",
    outFields: ["RROWNER1", "RROWNER2", "RROWNER3", ...Array.from({length: 9}, (_, i) => `TRKRGHTS${i + 1}`)],
    attrs: a => {
      const owners = [a.RROWNER1, a.RROWNER2, a.RROWNER3].map(mark).filter(Boolean);
      const rights = Array.from({length: 9}, (_, i) => mark(a[`TRKRGHTS${i + 1}`])).filter(Boolean);
      return {owner: owners[0] || null, class1: CLASS1[[...owners, ...rights].find(m => CLASS1[m])] || null};
    },
    facts: [
      {maxMi: LINE_MI, write: (mi, a) => ({rail_net_mi: mi, rail_owner: a.owner})},
      {maxMi: LINE_MI, accept: a => a.class1, write: (mi, a) => ({class1_rail_mi: mi, class1_rail_owner: a.class1})},
    ],
    note: "US track in use (main, industrial lead, siding, yard, other). A nearby line is not a rail connection: a spur or switch agreement is separate. class1_rail_owner is the Class I owner, or the Class I railroad with trackage rights when another railroad owns the line.",
  },

  "intermodal": {
    title: "Intermodal Freight Facilities, Rail TOFC/COFC (BTS NTAD)", kind: "point",
    url: `${NTAD}/NTAD_Intermodal_Freight_Facilities_Rail_TOFC_COFC/FeatureServer/0`, pageSize: 2000,
    outFields: ["TERMINAL", "CITY", "STATE"],
    attrs: a => ({name: terminalName(text(a.TERMINAL) || "", text(a.CITY) || "", text(a.STATE) || "")}),
    facts: [{maxMi: HUB_MI, write: (mi, a) => ({intermodal_mi: mi, intermodal_name: a.name})}],
    note: "Terminals that lift trailers or containers between rail and truck. The list includes port ramps.",
  },

  "interstate": {
    title: "National Highway System, Interstate-signed routes (FHWA via BTS NTAD)", kind: "line",
    url: `${NTAD}/NTAD_National_Highway_System/FeatureServer/0`, pageSize: 2000,
    where: "SIGNT1='I' AND STATUS=1 AND SIGN1 NOT LIKE '%B'", outFields: ["SIGN1"], attrs: () => ({}),
    facts: [nearest("interstate_mi")],
    note: "Distance to the roadway, not to an interchange. Business loops (I-85B and similar), which are ordinary arterials, are left out. Includes the unsigned Interstate routes in Alaska and Puerto Rico.",
  },

  "cargo-airport": {
    title: "FAA cargo service airports (2025 all-cargo landed weight), located with FAA Aviation Facilities (BTS NTAD)", kind: "point",
    url: FAA_CARGO, load: loadCargoAirports,
    facts: [{maxMi: HUB_MI, write: (mi, a) => ({cargo_airport_mi: mi, cargo_airport_name: a.name})}],
    note: "Airports with more than 100 million lb of all-cargo landed weight in 2025, the FAA definition of a cargo service airport. Distance is to the airport reference point.",
  },

  "cargo-dock": {
    title: "Navigation Facilities (Docks), USACE Navigation Data Center via BTS NTAD", kind: "point", url: DOCKS, load: loadDocks,
    facts: [
      {maxMi: LINE_MI, write: (mi, a) => ({dock_mi: mi, dock_name: a.name, dock_port: a.port, dock_depth_ft: a.depth})},
      {maxMi: LINE_MI, accept: a => a.depth >= DEEP_FT, write: (mi, a) => ({deep_dock_mi: mi, deep_dock_name: a.name, deep_dock_depth_ft: a.depth})},
      {withinMi: 5, nearMi: LINE_MI, weight: () => 1, write: n => ({dock_count_5mi: n})},
    ],
    note: "Docks whose recorded purpose is moving freight, or, where no purpose is recorded, that report freight traffic. Marinas, ferry and cruise landings, seafood docks, mooring-only berths and docks marked not used are left out. Most are shallow barge docks, and many descriptions date from the 1990s, so a dock here may be closed or privately held. dock_depth_ft is the deepest berth on the record, absent for about a third of docks; it is a surveyed depth, not a current channel depth. deep_dock_* is the nearest dock recorded at 30 ft or more; docks with no recorded depth cannot count.",
  },

  "internet-exchange": {
    title: "PCH Internet Exchange Directory (CC BY-NC-SA 4.0)", kind: "point",
    url: "https://www.pch.net/ixp/dir", load: loadExchanges,
    facts: [{maxMi: HUB_MI, write: (mi, a) => ({ix_mi: mi, ix_name: a.name, ix_net_count: a.networks})}],
    note: "PCH places most exchanges at the metro area, not the building, so read ix_mi as good to about 10 miles. ix_net_count is participants at the exchange. This says nothing about fiber at the site.",
  },

  "protected-land": {
    title: "USGS PAD-US, Protection Status by GAP Status Code", kind: "polygon", url: PADUS,
    where: "GAP_Sts IN ('1','2')", outFields: ["Category", "Unit_Nm", "GAP_Sts", "MngNm_Desc", "GIS_Acres"],
    attrs: a => ({name: text(a.Unit_Nm), manager: text(a.MngNm_Desc), gap: +a.GAP_Sts, easement: a.Category === "Easement", acres: a.GIS_Acres ?? Infinity}),
    // Overlapping units: strictest status first, then land over easement, then the smaller unit.
    prefer: (a, b) => a.gap - b.gap || a.easement - b.easement || a.acres - b.acres,
    write: a => (a ? {in_protected_area: true, protected_area_name: a.name, protected_area_manager: a.manager} : {in_protected_area: false}),
    note: "GAP status 1 or 2: managed mainly for biodiversity. Tests the site's single map point, so a large site can overlap protected land and still read false.",
  },

  "pop-center": {
    title: "Census places of 25,000 or more residents (2024 estimates)", kind: "point",
    url: "https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/cities/totals/sub-est2024.csv", load: loadPlaces,
    facts: [{maxMi: HUB_MI, write: (mi, a) => ({pop_center_mi: mi, pop_center_name: a.name, pop_center_pop: a.pop})}],
    note: "Incorporated places only: unincorporated communities such as Arlington, VA and Silver Spring, MD are absent. Distance is to the place's internal point.",
  },

  "block-groups": {
    title: "Census 2020 block-group centers of population", kind: "point", url: CENPOP, load: loadBlockGroups,
    facts: [{
      // No block-group file for the island areas, so they get no figure rather than 0.
      withinMi: 10, nearMi: LINE_MI, weight: a => a.pop, applies: s => !["VI", "GU", "MP", "AS", "FM", "MH", "PW"].includes(s.state),
      write: sum => ({pop_10mi: sum, pop_density_sqmi: Math.round(sum / (Math.PI * 100) * 10) / 10}),
    }],
    note: "2020 residents of block groups whose population center is within 10 miles. 0 means no center falls in the circle, not that nobody lives there. The density divides by the full circle, water included.",
  },

  "transmission": {
    title: "HIFLD Electric Power Transmission Lines", kind: "line", url: HIFLD_LINES, pageSize: 2000,
    outFields: ["VOLTAGE"], attrs: a => ({kv: kv(a)}),
    facts: [
      {maxMi: LINE_MI, write: (mi, a) => ({transmission_mi: mi, transmission_kv: a.kv})},
      ...[69, 115, 230].map(t => nearest(`transmission_${t}kv_mi`, {accept: a => a.kv >= t})),
      nearest("transmission_unknown_kv_mi", {accept: a => a.kv == null}),
    ],
    note: "transmission_kv is the nearest line's reported voltage; a missing or -999999 voltage stays unknown.",
  },
  "rail": {title: "Census TIGERweb Railroads", kind: "line", url: `${TIGER}/9`, pageSize: 1000, attrs: () => ({}), facts: [nearest("rail_mi")]},
  "highway": {title: "Census TIGERweb Primary Roads", kind: "line", url: `${TIGER}/2`, where: "MTFCC='S1100'", pageSize: 1000, attrs: () => ({}), facts: [nearest("highway_mi")]},
  "gas-pipeline": {title: "HIFLD/EIA Natural Gas Interstate and Intrastate Pipelines", kind: "line", url: `${HIFLD}/Natural_Gas_Interstate_and_Intrastate_Pipelines_1/FeatureServer/0`, pageSize: 2000, attrs: () => ({}), facts: [nearest("gas_pipeline_mi")]},
  "power-plant": {
    title: "HIFLD/EIA Power Plants in the US", kind: "point", url: `${HIFLD}/Power_Plants_in_the_US/FeatureServer/0`, pageSize: 2000,
    outFields: ["Plant_Code", "Plant_Name", "Total_MW", "PrimSource"],
    attrs: a => ({code: a.Plant_Code, name: text(a.Plant_Name), mw: a.Total_MW > 0 ? Math.round(a.Total_MW * 10) / 10 : null, fuel: text(a.PrimSource)}),
    facts: [{
      maxMi: LINE_MI,
      // A plant is not its own neighbour.
      skip: (a, site, hitMi) => (site.program === "nuclear" && a.fuel === "nuclear" && (sharesName(a.name, site.name) || hitMi() < 0.25)) || (site.eia_plant_id != null && a.code === site.eia_plant_id) || (a.name && a.name === site.name && hitMi() < 0.3),
      write: (mi, a) => ({power_plant_mi: mi, power_plant_mw: a.mw, power_plant_fuel: a.fuel}),
    }],
    note: "Operating plants of 1 MW or more. For a coal or nuclear plant, the plant itself is excluded.",
  },
};

const CORPUS_LAYERS = {
  "rail-network": ["rail-net"],
  "freight-access": ["intermodal", "interstate", "cargo-airport"],
  "port-access": ["cargo-dock"],
  "internet-exchange": ["internet-exchange"],
  "protected-land": ["protected-land"],
  "population": ["pop-center", "block-groups"],
};

// Output file key -> which points it covers and which layers fill it.
export const OUTPUTS = {
  ...Object.fromEntries(Object.entries(CORPUS_LAYERS).map(([key, layers]) => [key, {points: "corpus", layers}])),
  "overlay-facts": {points: "overlays", layers: ["transmission", "rail", "highway", "gas-pipeline", "power-plant", ...Object.values(CORPUS_LAYERS).flat()]},
};

// ---- sources that are not a single ArcGIS layer ----

async function loadCargoAirports({fetcher}) {
  const {data, retrievedAt} = await fetcher.get(FAA_CARGO, {as: "buffer", check: xlsxRows});
  const [head, ...rows] = xlsxRows(data);
  const col = name => { const i = head.findIndex(h => h && h.startsWith(name)); if (i < 0) throw new Error(`FAA cargo list has no "${name}" column`); return i; };
  const [locid, name, weight] = [col("Locid"), col("Airport Name"), col("2025 Landed")];
  const listed = rows.filter(r => r[weight] > 1e8); // the FAA's own threshold for a cargo service airport
  const url = `${NTAD}/NTAD_Aviation_Facilities/FeatureServer/0`;
  const where = `SITE_TYPE_CODE='A' AND ARPT_ID IN (${listed.map(r => `'${r[locid]}'`).join(",")})`;
  const {data: found} = await fetcher.arcgis(`${url}/query`, {where, outFields: "ARPT_ID,LAT_DECIMAL,LONG_DECIMAL", returnGeometry: "false"});
  const at = new Map(found.features.map(f => [f.attributes.ARPT_ID, f.attributes]));
  const missing = listed.filter(r => !at.has(r[locid])).map(r => r[locid]);
  if (missing.length) throw new Error(`No coordinates for cargo airports ${missing.join(", ")}`);
  return {retrievedAt, fetched: rows.length, features: listed.map(r => ({lat: at.get(r[locid]).LAT_DECIMAL, lon: at.get(r[locid]).LONG_DECIMAL, attrs: {name: `${r[name]} (${r[locid]})`}}))};
}

// Commodity codes that do not show a dock handles freight.
const NOT_FREIGHT = new Set(["", "Units (Ferried Autos, Passengers, Railway Cars)", "Fish", "Marine Shells", "Unknown or Not Elsewhere Classified"]);
const SAND = "Sand, Gravel, Stone, Rock, Limestone, Soil, Dredged Material";
const MOVES = /\b(receipt|receiv(e|es|ing)|shipments?|shipping|exports?|imports?|loading|unloading|transfer|container terminal)\b|\bhandl(es|ing)\b.*\b(cargo|containers|logs|steel|bulk|grain|aggregates?)\b/i;
const NOT_CARGO = /seafood|fish|shrimp|oyster|crab|used oil|bilge|suppl(y|ies)|awaiting|passenger|water barge/i;
const OTHER_USE = /moor|landing|ferry|fuel|launch|passenger|repair|fish|seafood|marina|pilot|haul|supplies/i;

/** Whether a USACE dock record describes a place that moves freight. */
export function isCargoDock(a) {
  if (a.FAC_TYPE !== "Dock") return false;
  const purpose = String(a.PURPOSE || "").replace(/([a-z])- (?=[a-z])/g, "$1").trim(); // undo line-break hyphens
  const freight = String(a.COMMODITIES || "").split("|").map(c => c.trim()).filter(c => !NOT_FREIGHT.has(c));
  if (/^not (currently )?used/i.test(purpose)) return false;
  if (purpose) return purpose.split(/[;.]/).some(c => MOVES.test(c) && !NOT_CARGO.test(c)) || (freight.length > 0 && !OTHER_USE.test(purpose));
  return freight.some(c => c !== SAND); // rock alone is often one jetty or levee delivery
}

/** Cargo docks from all records. A parent record repeats the berths filed under
 *  its dock code, so the berths speak for it. */
export function cargoDocks(records) {
  const berths = new Set(records.filter(a => a.PARENT_OR_CHILD === "Child").map(a => a.LOC_DOCK));
  return records.filter(a => isCargoDock(a) && !(a.PARENT_OR_CHILD === "Parent" && berths.has(a.LOC_DOCK)));
}

async function loadDocks({fetcher}) {
  const layer = {url: DOCKS, where: "1=1", pageSize: 2000, outFields: ["LATITUDE", "LONGITUDE", "LOC_DOCK", "NAV_UNIT_NAME", "FAC_TYPE", "PORT_NAME", "PURPOSE", "COMMODITIES", "DEPTH_MAX", "PARENT_OR_CHILD"]};
  const info = await fetcher.describe(layer.url, layer.where), records = [];
  let retrievedAt = null;
  for await (const page of fetcher.layerPages(layer, info)) {
    if (!retrievedAt || page.retrievedAt < retrievedAt) retrievedAt = page.retrievedAt;
    for (const f of page.features) records.push(f.attributes);
  }
  const depth = v => { const ft = parseFloat(v); return ft > 0 && ft <= 100 ? ft : null; }; // the file holds a 365
  return {retrievedAt, fetched: records.length, lastEdit: info.lastEdit, features: cargoDocks(records).map(a => ({lat: a.LATITUDE, lon: a.LONGITUDE,
    attrs: {name: text(a.NAV_UNIT_NAME)?.replace(/\.$/, ""), port: text(a.PORT_NAME), depth: depth(a.DEPTH_MAX)}}))};
}

// PCH rows whose published coordinates are wrong. `null` drops a row that names
// a region instead of a city.
const PCH_FIX = {
  "FD-IX - Amarillo": [35.2057, -101.83163],               // latitude and longitude swapped
  "Internet Exchange Oklahoma City": [35.4676, -97.5164],  // published point is in New Mexico
  "Coresite - Any2 Florida": null, "Community IX - Northern Virginia": null,
};

async function loadExchanges({fetcher}) {
  const {data, retrievedAt} = await fetcher.get(PCH);
  const rows = data.filter(x => ["United States", "Puerto Rico", "Guam"].includes(x.ctry) && x.stat === "Active" && +x.prts > 0);
  const features = [];
  for (const x of rows) {
    if (PCH_FIX[x.name] === null) continue;
    const [lat, lon] = PCH_FIX[x.name] || [+x.lat, +x.lon];
    if (!(lat > 13 && lat < 72 && (lon < -64 || lon > 144))) throw new Error(`PCH coordinate outside the US: ${x.name} ${lat}, ${lon}`);
    features.push({lat, lon, attrs: {name: text(x.name), networks: +x.prts}});
  }
  // Exchanges in one metro share a point; the first of equals wins, so put the largest first.
  features.sort((a, b) => b.attrs.networks - a.attrs.networks || a.attrs.name.localeCompare(b.attrs.name));
  return {features, retrievedAt, fetched: data.length};
}

const PLACE_KIND = /(?: city| town| village| borough| municipality| CDP| urban county| (?:metropolitan|metro|consolidated|unified) government| metro township| city and borough)?(?: \(balance\))?$/;

async function loadPlaces() {
  const src = JSON.parse(fs.readFileSync(path.join(DATA, "population-centers.json"), "utf8"));
  return {retrievedAt: src.generated_at, features: src.places.map(p => ({lat: p.lat, lon: p.lon, attrs: {name: `${p.name.replace(PLACE_KIND, "")}, ${p.state}`, pop: p.pop_2024}}))};
}

async function loadBlockGroups({fetcher}) {
  const {data, retrievedAt} = await fetcher.get(CENPOP, {as: "text", check: t => { if (!t.startsWith("STATEFP,COUNTYFP,TRACTCE,BLKGRPCE,POPULATION,LATITUDE,LONGITUDE")) throw new Error("Unexpected CenPop header"); }});
  return {retrievedAt, features: data.trim().split(/\r?\n/).slice(1).map(l => { const c = l.split(","); return {lat: +c[5], lon: +c[6], attrs: {pop: +c[4]}}; })};
}
