// Run: node --test tests/node/
// build/corpus.mjs on a five-site fixture: what fills a field, what clears it,
// and when "nothing recorded" means unknown rather than "none in range".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "corpus-"));
process.env.ATLAS_DATA_DIR = dir;                 // read when corpus.mjs is first imported
test.after(() => fs.rmSync(dir, {recursive: true, force: true}));

const put = (name, body) => fs.writeFileSync(path.join(dir, name), JSON.stringify({generated_at: "2026-01-01", ...body}));
const near = {lat: 40, lon: -80};
const FIXTURE = {
  "sites.json": [{id: "SF1", program: "superfund", name: "OLD WORKS (USDOE)", state: "PA", ...near, acreage: 120},
    {id: "SF2", program: "superfund", name: "Lead district", state: "PA", ...near, acreage: 5000},
    {id: "SF3", program: "superfund", name: "Mill with a few houses", state: "PA", ...near, acreage: 400},
    {id: "SF4", program: "superfund", name: "Mining district", state: "PA", ...near, acreage: 597025.5, acreage_flag: "county_outline", federal_facility_code: "N"},
    {id: "SF5", program: "superfund", name: "Air base", state: "PA", ...near, acreage: 305104, acreage_flag: "region", federal_facility_code: "Y"},
    {id: "SF6", program: "superfund", name: "Oil yard", state: "PA", ...near, acreage: 156219, acreage_flag: "county_outline", federal_facility_code: "N"},
    {id: "SF7", program: "superfund", name: "Cleared foundry lot", state: "PA", ...near, acreage: 100},
    {id: "SF8", program: "superfund", name: "Working plant", state: "PA", ...near, acreage: 100}],
  "land-size.json": [{id: "SF4", epa_acres: 597025.56}, {id: "SF5", epa_acres: 300723}, {id: "SF6", epa_acres: 4.2}],
  "land-cover.json": [{id: "SF2", frame: "boundary", frame_acres: 5000, residential_structures: 900, open_acres: 600},
    {id: "SF3", frame: "boundary", frame_acres: 4000, residential_structures: 12, open_acres: 3000},
    {id: "SF7", frame: "boundary", frame_acres: 100, open_acres: 12, open_share: 0.12, water_wetland_share: 0.1, built_footprint_share: 0.02},
    {id: "SF8", frame: "boundary", frame_acres: 100, open_acres: 12, open_share: 0.12, water_wetland_share: 0.1, built_footprint_share: 0.3},
    {id: "FUDS-2", frame: "circle", frame_acres: 100, open_acres: 12, open_share: 0.12, water_wetland_share: 0.1, built_footprint_share: 0.02}],
  // Real ids from Puerto Rico and Alaska. population.json has a row for each and no city in range.
  "population.json": [{id: "ACRES-10144"}, {id: "ACRES-122841", pop_center_mi: 12.5}, {id: "ACRES-102061"}, {id: "FUDS-H09HI0004"}],
  "epa-acres.json": [
    {id: "ACRES-10144", program: "brownfield", name: "Puerto Rico site", state: "PR", lat: 18.4, lon: -66.1},
    {id: "ACRES-122841", program: "brownfield", name: "Puerto Rico site with a distance", state: "PR", lat: 18.4, lon: -66.1},
    {id: "ACRES-102061", program: "brownfield", name: "Alaska site", state: "AK", lat: 64, lon: -150},
    {id: "ACRES-1", program: "brownfield", name: "Mill", state: "PA", ...near},
    {id: "ACRES-2", program: "brownfield", name: "Shared point", state: "PA", ...near},
    {id: "ACRES-3", program: "brownfield", name: "Corner lot", state: "PA", ...near},
    {id: "SF1", program: "brownfield", name: "Repeated id", state: "OH", lat: 1, lon: 1},
    {id: "ACRES-9", program: "brownfield", name: "Dry cleaner", state: "PA", ...near, acreage: 13000},
    {id: "ACRES-20", program: "brownfield", name: "Mill with a fact sheet", state: "PA", ...near},
    {id: "ACRES-21", program: "brownfield", name: "Dry cleaner with a fact sheet", state: "PA", ...near, acreage: 13000},
    {id: "ACRES-8", program: "brownfield", name: "Airfield", state: "PA", ...near, acreage: 900}],
  "dod-fuds.json": [{id: "FUDS-7", program: "fuds", name: "Refuge", state: "AK", ...near, current_owner: "Wildlife refuge", current_owner_source: "USACE FUDS"},
    {id: "FUDS-8", program: "fuds", name: "Field", state: "ND", ...near, current_owner: "Private", current_owner_source: "USACE FUDS"},
    {id: "FUDS-9", program: "fuds", name: "Yard", state: "ND", ...near},
    {id: "FUDS-1", program: "fuds", name: "Range", state: "PA", ...near, acreage: 9e6, acreage_flag: "county_outline"},
    {id: "FUDS-H09HI0004", program: "fuds", name: "Island site", state: "HI", lat: 20, lon: -156},
    {id: "FUDS-2", program: "fuds", name: "Airfield now a highway", state: "PA", ...near, acreage: 100}],
  "dod-brac.json": [{id: "BRAC-1", program: "brac", name: "Moved base", state: "PA", ...near, acreage: 0}],
  "infra-proximity.json": [
    {id: "SF1", program: "superfund", transmission_mi: 0.4, transmission_kv: 69, transmission_115kv_mi: 3.1},
    {id: "ACRES-1", program: "brownfield"},       // checked, nothing within 100 miles
    {id: "BRAC-1", program: "brac", transmission_mi: 2, rail_mi: 1},
    {id: "SF2", program: "superfund", in_sfha: false, flood_zone: "D"},
    {id: "SF3", program: "superfund", in_sfha: false, flood_zone: "X"},
    {id: "SF4", program: "superfund", in_sfha: false, flood_zone: "OPEN WATER"},
    {id: "SF5", program: "superfund", in_sfha: true, flood_zone: "AE"},
    {id: "SF6", program: "superfund", infra_evidence: {substation: {status: "unsupported_region"}, rail: {status: "no_mapped_asset_within_radius"}}}],
  "epa-redev.json": [{id: "SF1", program: "superfund", lat: 10, lon: 10, acreage: 11e6, in_reuse: "No"}],
  "parcel-owner.json": [...["FUDS-7", "FUDS-8", "FUDS-9"].map(id => ({id, parcel_acreage: 77.6, parcel_id: "P7", current_owner: "City of X", current_owner_source: "State parcels"})), {id: "ACRES-2", parcel_acreage: 22}, {id: "FUDS-1", parcel_acreage: 40}, {id: "ACRES-3", parcel_acreage: 7}, {id: "ACRES-1", parcel_acreage: 0}, {id: "ACRES-8", parcel_acreage: 1100}],
  "coord-quality.json": [{id: "FUDS-7", coord_flags: ["low_precision"]}, {id: "ACRES-2", coord_flags: ["shared_point"]}],
  "nickel-anchor-proximity.json": [{id: "SF1", nickel_feedstock_mi: 98.2, nickel_feedstock_id: "NIA-mine"}, {id: "SF2"}],   // SF2: searched, no feed source in range
  "water-proximity.json": [{id: "SF6", water_evidence_status: "unsupported_region"}, {id: "SF7"}],
  "retired-industrial.json": [],
};
const EMPTY = ["port-proximity", "eia-retired-plants", "planned-retirements-proximity", "fema-nri", "opportunity-zone",
  "ira-energy-community", "iso-rto", "tribal-areas", "acreage-flags"];
for (const [name, sites] of Object.entries(FIXTURE)) put(name, {sites});
for (const name of EMPTY) put(`${name}.json`, {sites: []});
put("coal-plants.json", {plants: [{id: "EIA-1", name: "Plant", state: "PA", ...near, status: "retired", coal_mw: 900, retire_year: 2020, other_operating_mw: 49.2, deal_note: "A gas plant is planned.", deal_source_url: "https://example.org/deal"}]});
put("manufacturing-facilities.json", {sites: [
  {sector: "turbine", status: "cancelled", lat: 40, lon: -80},
  {sector: "turbine", name: "Turbine works", status: "operating", lat: 41, lon: -80},
  {sector: "minerals", status: "paused", lat: 40, lon: -80}]});
put("ap1000-sites.json", {sites: [{id: "fort-x", name: "Fort X", state: "PA", ...near, installation_acreage: 90000, developable_acreage: 4000,
  janus_site: true, af_rflp_site: false, water_note: "River at the gate.", substation_mi: 1.2, substation_kv: 161,
  janus_status: "Selected", janus_status_url: "https://example.org/army", usgs_pgam: 0.37, usgs_sdc: "D", supply_source: "Big River", supply_flow_cfs: 5000},
  {id: "lease-y", name: "Lease Y", state: "PA", ...near, installation_acreage: 9000, developable_acreage: 2000, af_rflp_site: true, af_rflp_acres: 265}]});
put("janus-nepa.json", {sites: [{id: "fort-x", screening: {ipac: {status: "ok", counts: {listed_species: 13, critical_habitat: 0, wetland_types: 5}}, nrhp: {status: "unavailable"}, tribal: {status: "ok", count: 0}}}]});
put("documented-size.json", {sites: [["ACRES-20", 31.5], ["ACRES-21", 12], ["SF1", 5], ["FUDS-1", 60], ["GONE", 9]].map(([id, acres]) => ({id, acres, scope: "The whole former mill.", publisher: "City", source_url: "https://example.org/fact-sheet"}))});
put("nickel-anchors.json", {sites: [{id: "NIA-mine", name: "Feed mine"}]});
put("streamgages.json", {coverage: {complete_regions: ["PA"]}, sites: [{name: "Creek", lat: 40, lon: -80, mean_flow_cfs: 4149}, {name: "Big River", lat: 40.1, lon: -80, mean_flow_cfs: 4150}]});
put("nuclear-civilian-sites.json", {sites: [{id: "plant-y", name: "Plant Y", state: "PA", ...near, status: "operating", owner_operator: "Utility", notes: "Two units.", site_acreage: 1600, reactor_type: "AP1000", col_status: "issued", state_policy: "smr_only"}]});
put("hanford-e2e.json", {site_label: "Hanford", parcels: [{id: "unit-z", name: "Unit Z", ...near, approx_acres: 700, status: "Cleanup finished.",
  facility_fit: [{type: "smr", fit: "conditional", rationale: "Needs a land transfer."}]},
  {id: "reserve", name: "Wildlife reserve", ...near, kind: "conservation", approx_acres: 9000, facility_fit: ["data_center", "lwr_pwr", "smr", "microreactor"].map(type => ({type, fit: "precluded"}))},
  {id: "no-reactor", name: "Industrial park", ...near, approx_acres: 300, facility_fit: [{type: "data_center", fit: "strong"}, {type: "lwr_pwr", fit: "precluded"}, {type: "smr", fit: "precluded"}, {type: "microreactor", fit: "conditional"}]}]});
put("overlay-facts.json", {sites: [{id: "DOE-reserve", in_protected_area: false}]});
put("evidence-invalidations.json", {by_id: {"BRAC-1": {invalidate: true, clear_fields: ["transmission_mi"], restore_core_fields: {}}}});

const {loadCorpus, titleCase, isMain, toFacts, nearBigRiver} = await import("../../build/corpus.mjs");
const {pathToFileURL} = await import("node:url");
const {USES, USE_BY_KEY} = await import("../../docs/engine/uses.mjs");
const {FACT_GROUPS} = await import("../../docs/engine/facts.mjs");
const {factsUsed, FAR} = await import("../../docs/engine/engine.mjs");
const {sites} = loadCorpus();
const at = Object.fromEntries(sites.map(s => [s.id, s]));

test("cleanup status and specific controls do not substitute for readiness", () => {
  const superfund = {program: "superfund", rau_status: "Meets the Measure"};
  assert.equal(toFacts(superfund).band, 4);
  assert.equal(toFacts({...superfund, sf_engineering_controls: "Y"}).band, 5);
  assert.ok(toFacts({...superfund, ready: "N"}).band < 4);
  assert.ok(toFacts({...superfund, rau_status: "Does Not Meet the Measure (Retracted)", ready: "Y"}).band < 4);
  const closedGrant = toFacts({program: "brownfield", cleanup_status: "Closed"});
  assert.equal(closedGrant.band, 0);
  assert.equal(closedGrant.acres_grant_status, "Closed");
  const finished = toFacts({program: "brownfield", cleanup_status: "Open", cleanup_complete_date: "2024-02-29"});
  assert.equal(finished.band, 2);
  assert.equal(finished.acres_grant_status, "Open");
  assert.equal(finished.cleanup_complete_date, "2024-02-29");
  assert.equal(toFacts({program: "brownfield", cleanup_complete_date: "2025-02-29"}).band, 0);
  assert.equal(toFacts({program: "brownfield", ready: "Y", controls: "N", control_types: ["Proprietary"]}).band, 5);
});

test("reuse status stays unknown in the absence of an explicit answer", () => {
  assert.equal(toFacts({in_reuse: "Unknown"}).in_reuse, null);
  assert.equal(toFacts({in_reuse: "No"}).in_reuse, false);
  assert.equal(toFacts({in_reuse: "Yes"}).in_reuse, true);
});

test("the local coal catalog can fill missing evidence for core sites", () => {
  assert.equal(at.SF1.ret_mi, 0);
  assert.equal(at.SF1.ret_mw, 900);
});

test("an observed primary road does not establish freight highway coverage", () => {
  const s = toFacts({highway_mi: 0.5});
  assert.equal(s.road_mi, 0.5);
  assert.equal(s.hwy_mi, null);
});

test("a negative point overlay cannot erase structured DOE designations or assessments", () => {
  const reserve = at["DOE-reserve"];
  assert.equal(reserve.protected, false);
  assert.equal(reserve.conservation_designation, true);
  assert.equal(reserve.doe_no_smr, true);
  assert.equal(reserve.doe_no_dc, true);
  assert.equal(at["DOE-unit-z"].doe_no_smr, false);
  assert.equal(at["DOE-unit-z"].doe_no_dc, null);
});

test("the program record wins: an enrichment file only fills empty fields, and a repeated id keeps the first record", () => {
  assert.equal(sites.filter(s => s.id === "SF1").length, 1);
  assert.deepEqual([at.SF1.lat, at.SF1.lon, at.SF1.acres, at.SF1.state], [40, -80, 120, "PA"]);
  assert.equal(at.SF1.in_reuse, false, "an empty field is filled");
});

test("three kinds of missing distance: checked and none in range, never checked, withdrawn after the point moved", () => {
  assert.equal(at["ACRES-1"].line_mi, FAR);
  assert.equal(at["ACRES-2"].line_mi, null);
  assert.equal(at["BRAC-1"].line_mi, null, "a withdrawn value must not read as none in range");
  assert.equal(at["BRAC-1"].line115_mi, null);
  assert.equal(at["BRAC-1"].rail_mi, 1, "only the named fields are withdrawn");
  assert.equal(at.SF1.line230_mi, FAR);
});

test("a nickel feed source searched for and not found is far, and a site the search never reached is unknown", () => {
  assert.equal(at.SF1.feed_mi, 98.2);
  assert.equal(at.SF2.feed_mi, FAR);
  assert.equal(at.SF3.feed_mi, null);
});

test("a row for a region the source does not cover is not a search", () => {
  assert.equal(at.SF6.sub_mi, null);
  assert.equal(at.SF6.river_mi, null);
  assert.equal(at.SF6.rail_mi, FAR, "the layers that do cover the region still count");
  assert.equal(at.SF7.river_mi, FAR);
});

test("a DOE project's exclusions follow the facility type assessed in its dossier", () => {
  const gate = key => USES.find(u => u.key === key).gates.find(g => g.id === "plan");
  const reserve = at["DOE-reserve"], park = at["DOE-no-reactor"], unit = at["DOE-unit-z"];
  for (const key of ["micro", "nuclear", "large", "dc", "edge"]) assert.equal(gate(key).test(reserve), false, key);
  assert.equal(gate("nuclear").test(park), false);
  assert.equal(gate("large").test(park), false);
  assert.equal(gate("micro").test(park), true, "each reactor size follows its own assessment");
  assert.equal(gate("dc").test(park), true);
  assert.equal(USE_BY_KEY.solar.gates.find(g => g.id === "conservation").test(park), true);
  assert.equal(gate("nuclear").test(unit), true, "conditional is not precluded");
  assert.equal(gate("nuclear").test(at.SF1), true, "a site with no plan on file is not held back by one");
});

test("a script knows it was started directly when its folder has a space in the name or is reached through a link", () => {
  const spaced = path.join(dir, "Project Folder"), script = path.join(spaced, "tool.mjs"), link = path.join(dir, "link");
  fs.mkdirSync(spaced); fs.writeFileSync(script, ""); fs.symlinkSync(spaced, link);
  const url = pathToFileURL(script).href;
  assert.match(url, /%20/, "the fixture must exercise the encoded space");
  assert.equal(isMain(url, script), true);
  assert.equal(isMain(url, path.join(link, "tool.mjs")), true);
  assert.equal(isMain(url, path.join(dir, "sites.json")), false);
  assert.equal(isMain(url, undefined), false);
});

test("the owner of the lot under an approximate point is not the site's owner", () => {
  const s = {program: "brownfield", current_owner: "A church", current_owner_source: "State parcels", owner_of_parcel: true, parcel_source: "State parcels", parcel_id: "P1"};
  assert.equal(toFacts(s).owner, "A church");
  const rough = toFacts({...s, coord_flags: ["shared_point"]});
  assert.deepEqual([rough.owner, rough.owner_src, rough.parcel_id, rough.parcel_src], [null, null, null, null]);
});

test("an owner in the program's own record stays at an approximate point, and a parcel names its own source", () => {
  assert.deepEqual([at["FUDS-7"].owner, at["FUDS-7"].owner_src, at["FUDS-7"].parcel_id], ["Wildlife refuge", "USACE FUDS", null]);
  assert.deepEqual([at["FUDS-8"].owner, at["FUDS-8"].owner_src, at["FUDS-8"].parcel_src], ["Private", "USACE FUDS", "State parcels"]);
  assert.deepEqual([at["FUDS-9"].owner, at["FUDS-9"].owner_src], ["City of X", "State parcels"]);
  const line = FACT_GROUPS.flatMap(g => g.rows).find(f => f.label === "Tax parcel at the recorded point");
  assert.match(line.value(at["FUDS-8"]), /\(State parcels\)/);
});

test("a document that states a site's size fills a missing or doubted one and replaces no record", () => {
  assert.deepEqual([at["ACRES-20"].acres, at["ACRES-20"].land, at["ACRES-20"].acres_src], [31.5, 31.5, "City"]);
  assert.equal(at["ACRES-20"].acres_doc.url, "https://example.org/fact-sheet");
  assert.deepEqual([at["ACRES-21"].acres, at["ACRES-21"].acres_doubt], [12, null]);
  assert.deepEqual([at.SF1.acres, at.SF1.acres_doc], [120, null], "the program record stands");
  assert.equal(at["FUDS-1"].acres, null, "a boundary set aside as a county outline stays aside");
});

test("area: a flagged boundary and a zero are not areas, and a parcel under a shared point is nobody's parcel", () => {
  assert.deepEqual([at["ACRES-3"].acres, at["ACRES-3"].land, at["ACRES-3"].acres_parcel], [null, null, 7], "a lot under a grant's point is a candidate until a record ties it to the grant");
  assert.deepEqual([at["FUDS-1"].acres, at["FUDS-1"].land, at["FUDS-1"].acres_parcel], [null, null, 40],
    "one lot under a former base's point is shown and is not the base");
  assert.equal(at["ACRES-2"].acres_parcel, null, "nor is a lot under a point several sites share shown as this site's");
  assert.equal(at["BRAC-1"].acres, null);
  assert.equal(at["ACRES-1"].acres, null);
  assert.equal(at["ACRES-2"].acres, null);
});

test("nearest plant of a sector ignores cancelled and paused projects", () => {
  assert.ok(Math.abs(at.SF1.near_turbine_mi - 69.1) < 0.2, `${at.SF1.near_turbine_mi}`);
  assert.equal(at.SF1.near_minerals_mi ?? null, null);
});

test("a missing required input stops the build", () => {
  const from = path.join(dir, "fema-nri.json"), to = from + ".away";
  fs.renameSync(from, to);
  try { assert.throws(() => loadCorpus(), /fema-nri\.json/); } finally { fs.renameSync(to, from); }
});

// activeUses() drops a gate whose fact is nowhere in the corpus, so a
// misspelled fact name would remove the gate without an error.
test("every fact a use reads is a field the corpus defines", () => {
  const defined = new Set(["i", ...Object.keys(at.SF1), "near_robotics_mi", "near_transformer_mi", "near_minerals_mi"]);
  for (const u of USES) for (const f of factsUsed(u)) assert.ok(defined.has(f), `${u.key} reads "${f}", which build/corpus.mjs never sets`);
});

test("source names in capitals keep their initialisms", () => {
  assert.equal(titleCase("SAVANNAH RIVER SITE (USDOE)"), "Savannah River Site (USDOE)");
  assert.equal(titleCase("FOX RIVER NRDA/PCB RELEASES"), "Fox River NRDA/PCB Releases");
  assert.equal(titleCase("35TH AVENUE"), "35th Avenue");
  assert.equal(titleCase("Already Mixed iron"), "Already Mixed iron");
  assert.equal(titleCase("  "), null);
});

test("curated sets join as sites of their own kind and carry their notes", () => {
  const mil = at["MIL-fort-x"], npp = at["NPP-plant-y"], doe = at["DOE-unit-z"];
  assert.equal(mil.program, "military"); assert.equal(mil.land, 4000); assert.equal(mil.fed, true);
  assert.equal(mil.sub_mi, 1.2); assert.equal(mil.sub_kv, 161);
  assert.equal(at["EIA-1"].sub_mi, 0); assert.equal(at["EIA-1"].sub_basis, "plant switchyard");
  assert.ok(mil.notes.some(n => n.label === "Land on offer" && /Janus/.test(n.text)));
  assert.equal(npp.program, "nuclear"); assert.equal(npp.land, 1600); assert.equal(npp.owner, "Utility");
  assert.equal(doe.program, "doe"); assert.equal(doe.state, "WA"); assert.equal(doe.land, 700); assert.equal(doe.approx, true);
  assert.ok(doe.notes.some(n => /small reactor/.test(n.label) && /conditional/.test(n.text)));
});

test("pavement counts as land where few buildings stand; a built-up site keeps only its open ground", () => {
  assert.equal(at["SF7"].land, 90); assert.equal(at["SF7"].land_basis, "paved");
  assert.equal(at["SF8"].land, 12); assert.equal(at["SF8"].land_basis, "open");
  assert.equal(at["FUDS-2"].land, 12, "a former defense site keeps only open ground: its pavement is someone else's road");
});

test("a boundary that takes in hundreds of homes is a neighborhood, and its area is set aside", () => {
  assert.equal(at["SF2"].land, null); assert.equal(at["SF2"].acres_homes, 900); assert.equal(at["SF2"].acres_doubt, 5000);
  assert.equal(at["SF3"].land, 400, "a few homes inside a large boundary change nothing");
});

test("a brownfield over one square mile needs a parcel that agrees", () => {
  assert.equal(at["ACRES-9"].land, null); assert.equal(at["ACRES-9"].acres_doubt, 13000);
  assert.equal(at["ACRES-8"].land, 900);
});

test("topSites: one row per site, with each use it leads and nothing past the cut", async () => {
  const {topSites} = await import("../../build/top_sites.mjs");
  const sites = [{id: "A", name: "a", program: "superfund", state: "OH", lat: 1, lon: 2, land: 40, owner: "City"}, {id: "B", name: "b", program: "fuds", state: "PA", lat: 3, lon: 4}];
  const ranks = {dc: {fit: [{id: "A", r: 1}, {id: "B", r: 1}, {id: "GONE", r: 1}]}, port: {fit: [{id: "A", r: 1}, {id: "GONE", r: 2}, {id: "B", r: 9}]}};
  const rows = topSites(sites, ranks, 2);
  assert.deepEqual(rows.map(r => [r.id, r.tabs]), [["A", [{tab: "dc", rank: 1}, {tab: "port", rank: 1}]], ["B", [{tab: "dc", rank: 1}]]],
    "two rows a use, however many sites tie; a site missing from the corpus is skipped");
  assert.equal(rows[0].acreage, 40); assert.equal(rows[0].current_owner, "City");
  assert.equal(rows[1].acreage, null, "a missing field is null, never undefined");
  assert.deepEqual(topSites(sites, ranks, 0), []);
});

test("a flagged area that EPA repeats is dropped for a district and kept for a federal installation", () => {
  assert.equal(at["SF4"].land, null, "the same county outline from a second source is still a county outline");
  assert.equal(at["SF5"].land, 300723, "an installation's boundary is its property");
  assert.equal(at["SF6"].land, 4.2, "a different, plausible figure still replaces the flagged one");
});

test("zone D and open water leave the flood verdict unknown; a mapped zone keeps it", () => {
  assert.deepEqual([at["SF2"].sfha, at["SF2"].fz], [null, "D"]);
  assert.equal(at["SF4"].sfha, null);
  assert.equal(at["SF3"].sfha, false);
  assert.equal(at["SF5"].sfha, true);
});

test("sites that join after the plant search get the coal plants in hand, and no claim that nothing else is near", () => {
  for (const id of ["MIL-fort-x", "NPP-plant-y", "DOE-unit-z"]) {
    assert.deepEqual([at[id].ret_mi, at[id].ret_mw, at[id].ret_year], [0, 900, 2020], id);
    assert.equal(at[id].plants_checked, null, id);
  }
  assert.equal(at["EIA-1"].plants_checked, true, "a coal plant is its own answer");
  assert.equal(at["SF1"].plants_checked, true, "the program inventories were searched");
});

test("curated nuclear facts reach the site record", () => {
  const mil = at["MIL-fort-x"], npp = at["NPP-plant-y"];
  assert.deepEqual([mil.janus, mil.janus_url, mil.pgam, mil.pgam_class, mil.supply_name, mil.supply_cfs], ["Selected", "https://example.org/army", 0.37, "D", "Big River", 5000]);
  assert.deepEqual([npp.reactor, npp.license, npp.reactor_policy], ["AP1000", "issued", "smr_only"]);
  assert.equal(at["MIL-lease-y"].land, 265, "the parcel on offer, not the whole base");
  const env = mil.notes.find(n => n.label === "Environmental records nearby").text;
  assert.match(env, /13 protected species/);
  assert.match(env, /listed historic properties \(source unavailable\)/, "a source that did not answer is not a zero");
  assert.match(env, /0 mapped tribal areas/);
});

test("the large-river search skips smaller rivers, and a state with no gages is unknown", () => {
  assert.equal(at.SF1.bigriver_name, "Big River");
  assert.ok(Math.abs(at.SF1.bigriver_mi - 6.9) < 0.1);
  const facts = [{lat: 13.4, lon: 144.8, state: "GU"}, {lat: 45, lon: -80, state: "PA"}, {lat: null, lon: null, state: "PA"}];
  nearBigRiver(facts, {coverage: {complete_regions: ["PA"]}, sites: [{lat: 40, lon: -80, mean_flow_cfs: 9000}]});
  assert.deepEqual(facts.map(f => f.bigriver_mi), [null, FAR, null]);
});

test("coal plans, other running units and the names of nearby plants are kept", () => {
  const p = at["EIA-1"];
  assert.equal(p.other_mw, 50, "49.2 MW rounds up, so the 50 MW limit cannot be met by rounding");
  assert.deepEqual(p.notes, [{label: "What is planned here", text: "A gas plant is planned.", url: "https://example.org/deal"}]);
  assert.equal(at.SF1.near_turbine_name, "Turbine works");
  assert.equal(at.SF1.feed_name, "Feed mine");
});

test("a territory with no Census places has an unknown distance to a city, and Alaska keeps none in range", () => {
  assert.equal(at["ACRES-10144"].town_mi, null);
  assert.equal(at["ACRES-122841"].town_mi, 12.5, "a recorded distance stays");
  assert.equal(at["ACRES-102061"].town_mi, FAR);
  assert.equal(at["FUDS-H09HI0004"].town_mi, FAR);
  for (const state of ["PR", "GU", "VI", "MP", "AS"]) assert.equal(toFacts({state, _joined: new Set(["population.json"])}).town_mi, null, state);
  const town = USE_BY_KEY.large.gates.find(g => g.id === "town");
  assert.equal(town.test(at["ACRES-10144"]), null, "San Juan's own sites cannot pass the city gate");
});
