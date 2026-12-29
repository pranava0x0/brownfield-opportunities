// Points for the reference maps: every row of a curated file that has coordinates, filed under
// the page and table it appears in. The map's "Plants" and "Projects" layers and the maps on the
// reference pages (docs/app/usmap.mjs) read the one file this builds, docs/a/points.json.
//
// Shape: {points: [{g: page, s: table id in build/topics.mjs, k: map layer or null, t: name, d: detail, at: [lon, lat], site?, u?}]}
// `t` is the first cell of the table row, so a dot and its row carry the same name.
import {read, exists} from "./corpus.mjs";
import {stageText} from "./topics.mjs";

const r4 = v => Math.round(v * 1e4) / 1e4;
const words = s => s ? String(s).replace(/_/g, " ").replace(/^./, c => c.toUpperCase()) : null;
const join = (...a) => a.filter(Boolean).join(", ");

// One line per table. `rows` reads the curated file, `row` gives the name, detail and link of a dot.
const TABLES = [
  {g: "industry", s: "plants", k: "plants", file: "manufacturing-facilities.json", rows: d => d.sites.filter(r => r.sector !== "minerals"), row: r => ({t: r.name, d: join(words(r.sector), words(r.status)), u: r.source_url})},
  {g: "industry", s: "yards", k: "plants", file: "shipyards.json", rows: d => d.sites, row: r => ({t: r.name, d: join("Shipyard or fabrication yard", r.city), u: r.source_url})},
  {g: "materials", s: "plants", k: "plants", file: "manufacturing-facilities.json", rows: d => d.sites.filter(r => r.sector === "minerals"), row: r => ({t: r.name, d: join("Critical minerals", words(r.status)), u: r.source_url})},
  {g: "materials", s: "nickel", k: "nickel", file: "nickel-anchors.json", rows: d => d.sites, row: r => ({t: r.name, d: words(r.kind), u: r.source_url})},
  {g: "data", s: "campuses", k: "projects", file: "reference-campuses.json", rows: d => d.campuses, row: r => ({t: r.name, d: join("Data center", words(r.status)), u: r.source_url})},
  {g: "data", s: "federal", k: "projects", file: "federal-clean-energy.json", rows: d => d.sites, row: r => ({t: r.site_name, d: join("Federal land on offer", words(r.program_stage)), u: r.solicitation_url})},
  {g: "nuclear", s: "commitments", k: "projects", file: "microreactor-fleet.json", rows: d => d.commitments, row: r => ({t: r.name, d: join("Microreactor", r.location), u: r.sources?.[0]?.url})},
  {g: "nuclear", s: "bases", file: "ap1000-sites.json", rows: d => d.sites, row: r => ({t: r.name, d: r.state, site: `MIL-${r.id}`})},
  {g: "nuclear", s: "army", file: "ap1000-sites.json", rows: d => d.sites.filter(r => r.janus_site), row: r => ({t: r.name, d: r.janus_status, site: `MIL-${r.id}`})},
  {g: "nuclear", s: "licensed", file: "nuclear-civilian-sites.json", rows: d => d.sites, row: r => ({t: r.name, d: join(r.state, stageText(r.status)), site: `NPP-${r.id}`})},
  ...["hanford", "srs", "portsmouth", "paducah", "wipp"].map(f => ({g: "doe", s: "options", file: `${f}-e2e.json`, rows: d => d.parcels.filter(p => p.opportunities?.length),
    row: (p, d) => ({t: p.name.split(" — ")[0], d: d.site_label, site: `DOE-${p.id}`})})),
];

export function buildMapPoints(tables = TABLES, load = read, has = exists) {
  const points = [];
  for (const {g, s, k = null, file, rows, row} of tables) {
    if (!has(file)) continue;
    const d = load(file);
    for (const r of rows(d)) {
      const lat = r.lat ?? r.latitude, lon = r.lon ?? r.longitude;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;      // no point on record: the table still lists it
      points.push({g, s, k, ...row(r, d), at: [r4(lon), r4(lat)]});
    }
  }
  return {points};
}
