// The reference page of a use group: tables of curated rows that inform a group of uses without ranking
// anything (who has a license, which reactors exist, who refines nickel). One JSON file per group,
// drawn by docs/app/topic.mjs. A group gets a page by having `topic` text in GROUPS and an entry here.
//
// Shape: {title, lede, sections: [{id, title, intro, head: [...], rows: [[cell, ...]]}]}
// A cell is text, or {t: text, site: id, url, sub: second line, links: [{t, u}]}.
import {read, exists, nepaCounts} from "./corpus.mjs";
import {evaluate, FAR, isNum} from "../docs/engine/engine.mjs";
import {fmt} from "../docs/engine/uses.mjs";

const words = s => s ? String(s).replace(/_/g, " ").replace(/^./, c => c.toUpperCase()) : "Not on record";
const list = (a, sep = "; ") => a.filter(Boolean).join(sep) || "Not on record";
const sources = rows => (rows || []).filter(r => r.url).map(r => ({t: r.label || r.publisher || "Source", u: r.url}));
const town = s => !isNum(s?.town_mi) ? "Not on record" : s.town_mi >= FAR ? "None in range" : {t: fmt.mi(s.town_mi), sub: s.town};
const VERDICT = {fit: "Fits", open: "Needs evidence", out: "Ruled out"};

// NRC licensing, furthest along first. A status missing from this list sorts last and fails a test.
export const LICENSE_STAGE = ["construction_permit_issued", "under_construction", "restarting", "col_issued", "partial_construction",
  "esp_approved", "col_application_filed", "esp_under_review", "pre_application", "site_characterization", "possible_restart",
  "operating_expansion", "col_suspended", "col_withdrawn", "col_terminated"];
const STAGE_TEXT = {construction_permit_issued: "Construction permit issued", under_construction: "Under construction", restarting: "Restarting",
  col_issued: "Combined license issued", partial_construction: "Partly built, work stopped", esp_approved: "Early site permit approved",
  col_application_filed: "Combined license application filed", esp_under_review: "Early site permit under review", pre_application: "Talking to the NRC before applying",
  site_characterization: "Site being studied", possible_restart: "Restart under study", operating_expansion: "Reactors running, room for more under study",
  col_suspended: "License application suspended", col_withdrawn: "License application withdrawn", col_terminated: "License issued, then terminated"};
export const stageText = s => STAGE_TEXT[s] || words(s);

function nuclear(site, uses) {
  const sections = [];
  const bases = exists("ap1000-sites.json") ? read("ap1000-sites.json").sites : [];
  const verdict = (id, key) => {
    const s = site.get(id), u = uses.find(x => x.key === key);
    if (!s || !u) return "Not on record";
    const e = evaluate(s, u);
    return {t: VERDICT[e.verdict], sub: e.verdict === "out" ? e.gates.filter(g => g.status === "fail").map(g => g.fail).join("; ")
      : e.verdict === "open" ? `needs ${e.gates.filter(g => g.status === "unknown").map(g => g.missing).join(", ")}` : null};
  };
  sections.push({id: "bases", title: "Military bases by reactor size",
    intro: "Fourteen Army and Air Force installations, checked against each reactor size. Land is the parcel the Air Force offered for lease where there is one, and an estimate of buildable land elsewhere.",
    head: ["Base", "Microreactor", "Small modular reactor", "Large reactor"],
    rows: bases.map(b => [{t: b.name, site: `MIL-${b.id}`, sub: b.state}, ...["micro", "nuclear", "large"].map(k => verdict(`MIL-${b.id}`, k))])});

  const janus = bases.filter(b => b.janus_site).sort((a, b) => /^Selected/.test(b.janus_status) - /^Selected/.test(a.janus_status) || a.transmission_mi - b.transmission_mi);
  sections.push({id: "army", title: "Army microreactor bases",
    intro: "The Army named nine candidate bases for its Janus program and chose five in August 2026. Ground motion is the USGS building-code value; the AP1000 is certified for 0.30 g.",
    head: ["Base", "Army decision", "Nearest power line", "Ground motion", "Nearest city of 25,000", "River or supply"],
    rows: janus.map(b => [{t: b.name, site: `MIL-${b.id}`, sub: b.state}, {t: b.janus_status, links: sources([{label: "Source", url: b.janus_status_url || b.janus_source_url}])},
      {t: fmt.mi(b.transmission_mi), sub: isNum(b.transmission_kv) ? fmt.kv(b.transmission_kv) : null}, isNum(b.usgs_pgam) ? {t: `${b.usgs_pgam.toFixed(2)} g`, links: sources([{label: "USGS", url: b.usgs_api_source}])} : "Not on record",
      town(site.get(`MIL-${b.id}`)), {t: b.supply_source || "Not on record", sub: isNum(b.supply_flow_cfs) ? `mean flow ${fmt.int(b.supply_flow_cfs)} cfs` : null}])});

  if (exists("janus-nepa.json")) {
    const d = read("janus-nepa.json"), show = v => v == null ? "Source unavailable" : String(v);
    const days = d.sites.map(x => x.screening.ipac?.retrieved_at?.slice(0, 10)).filter(Boolean).sort(), from = days[0], to = days[days.length - 1];
    sections.push({id: "environment", title: "Environmental records around the Army bases",
      intro: `Federal records within ${d.screening_buffer_miles} miles of each base's reference point, read ${!to ? `on ${String(d.generated_at).slice(0, 10)}` : from === to ? `on ${to}` : `between ${from} and ${to}`}. No reactor parcel has been named. The counts describe the area and are not a permit finding.`,
      head: ["Base", "Protected species", "Critical habitat", "Wetland types", "Historic properties", "Tribal areas", "Army Corps district"],
      rows: d.sites.map(x => { const c = nepaCounts(x.screening); return [{t: x.name, site: `MIL-${x.id}`, sub: x.state, links: sources([{label: "EPA report", url: x.screening.nepa_assist?.report_url}])},
        show(c.species), show(c.habitat), show(c.wetlands), show(c.historic), show(c.tribal), c.districts ? list(c.districts, ", ") : "Source unavailable"]; })});
  }

  const stage = s => { const i = LICENSE_STAGE.indexOf(s.status); return i < 0 ? 99 : i; };
  const civilFile = exists("nuclear-civilian-sites.json") ? read("nuclear-civilian-sites.json") : {sites: []}, civil = civilFile.sites;
  sections.push({id: "licensed", title: "Civilian nuclear sites by licensing stage",
    intro: `Existing plants, stopped projects and announced ones, furthest along first. Stages come from NRC records, utility plans and an Idaho National Laboratory study${civilFile.generated_at ? `, last reviewed ${civilFile.generated_at}` : ""}. A row with no link has no single page on record for its stage. Most have no area on record, so the reactor rankings list them under needs evidence.`,
    head: ["Site", "Stage", "Reactor", "Nearest city of 25,000", "Limits on record"],
    rows: [...civil].sort((a, b) => stage(a) - stage(b) || (a.name < b.name ? -1 : 1)).map(s => [{t: s.name, site: `NPP-${s.id}`, sub: list([s.state, s.owner_operator], ", ")},
      {t: stageText(s.status), sub: s.nrc_url ? null : "source link not on record", links: sources([{label: "Source", url: s.nrc_url}])},
      {t: s.reactor_type, sub: isNum(s.mwe_per_unit) ? `${isNum(s.units_planned) ? `${s.units_planned} × ` : ""}${fmt.mw(s.mwe_per_unit)}` : null}, town(site.get(`NPP-${s.id}`)),
      [s.land_concern && `land ${s.land_concern.replace(/_/g, " ")}`, s.water_concern && `water ${s.water_concern.replace(/_/g, " ")}`,
        s.state_policy && `state policy: ${s.state_policy.replace(/_/g, " ")}`].filter(Boolean).join("; ") || "None noted"])});

  if (exists("microreactor-fleet.json")) {
    const f = read("microreactor-fleet.json");
    const band = Object.fromEntries(f.evidence_bands.map(b => [b.band, b]));
    sections.push({id: "designs", title: "Microreactor designs",
      intro: `${f.vendors.length} designs and the strongest step each has on record. Oklo's is larger than the 20 MW limit used here and is listed because it competes for the same sites.`,
      head: ["Design", "Output", "Coolant", "Between refuelings", "Furthest step"],
      rows: f.vendors.map(v => [{t: v.design, sub: v.name, links: sources(v.sources)}, v.mwe_label || "Not published", v.coolant || "Not published",
        v.refuel_years ? `${v.refuel_years} years` : "Not published", {t: band[v.band]?.label || words(v.band), sub: v.band_basis}])});
    const TRACK = {"us-gov": "U.S. government", "us-commercial": "U.S. commercial", intl: "Abroad"};
    const mw = Object.entries(f.committed_mwe_by_band).map(([k, v]) => `${v} MW ${(band[k]?.label || k).toLowerCase()}`).join(", ");
    sections.push({id: "commitments", title: "Microreactor commitments",
      intro: `Named projects and what backs each one. Output on record by strength of evidence: ${mw}. These are different kinds of promise, so they are not added together.`,
      head: ["Project", "Where", "Designer", "Output", "Evidence"],
      rows: f.commitments.map(c => [{t: c.name, sub: list([TRACK[c.track], c.owner], ", "), links: sources(c.sources)}, c.location || "Not on record", c.vendor_name || "Not chosen",
        c.power_label || "Not published", {t: band[c.band]?.label || words(c.band), sub: c.status}])});
    sections.push({id: "demand", title: "What a microreactor could run",
      intro: "Typical electric loads by sector. One unit of 20 MW or less covers the first group. In the second group it covers part of the load.",
      head: ["Sector", "Covered by one unit", "Partly covered"],
      rows: f.sectors.map(s => [s.sector, ...["full", "block"].map(k => s.loads.filter(l => l.fit === k).map(l => `${l.label} (${l.band})`).join("; ") || "None listed")])});
  }
  return {title: "Nuclear: bases, licenses and reactors", lede: "What the Army, the NRC and reactor companies have decided so far. None of it moves a ranking.", sections};
}

const NICKEL_KIND = {feedstock_mine: "Mine or mill", feedstock_recycled: "Recycler", refinery_planned: "Refinery, planned", refinery_historic: "Refinery, closed",
  demand_battery: "Customer, batteries", demand_stainless: "Customer, stainless steel", reagent_acid: "Sulfuric acid"};
const FACTOR = {land: "Land", power: "Power", water: "Water", rail: "Rail", workforce: "Jobs", reuse: "Reuse", heavy_haul: "Heavy loads", port: "Port", other: "Other"};
const SECTOR = {transformer: "Transformers", turbine: "Gas turbines", robotics: "Robots", minerals: "Critical minerals"};
const usd = v => !isNum(v) ? null : v >= 1e9 ? `$${(v / 1e9).toFixed(1)} billion` : `$${Math.round(v / 1e6)} million`;

/** The plant catalog and the published statements for some of its sectors, as two sections. */
// A missing program name means "none" only where the status says the state has none.
const NO_PROGRAM = new Set(["none", "no_state_sales_tax", "pending_legislation", "restrictive"]);

function plantSections(sectors, {title, intro}) {
  if (!exists("manufacturing-facilities.json")) return [];
  const d = read("manufacturing-facilities.json"), many = sectors.length > 1, mine = r => sectors.includes(r.sector);
  const order = (a, b) => sectors.indexOf(a.sector) - sectors.indexOf(b.sector);
  const award = s => s.federal_award ? {t: [usd(s.federal_award.amount_usd), s.federal_award.agency].filter(Boolean).join(", "), sub: s.federal_award.program,
    links: sources([{label: "Award source", url: s.award_source_url}])} : "None on record";
  return [
    {id: "plants", title, intro: `${intro} Each plant is placed at its town, so distances are good to a few miles. Announced awards can be cancelled later.`,
      head: ["Plant", ...(many ? ["Kind"] : []), "Product", "Status", "Size on record", "Federal award"],
      rows: d.sites.filter(mine).sort((a, b) => order(a, b) || (a.name < b.name ? -1 : 1)).map(s => [{t: s.name, sub: `${s.city}, ${s.state}`, links: sources([{label: "Source", url: s.source_url}])},
        ...(many ? [SECTOR[s.sector]] : []), s.product || "Not on record", {t: words(s.status), sub: s.brownfield ? `Reused site: ${s.former_use || "former use not on record"}` : null},
        list([isNum(s.acres) && fmt.ac(s.acres), usd(s.investment_usd), isNum(s.jobs) && `${fmt.int(s.jobs)} jobs`]), award(s)])},
    {id: "needs", title: "What published plants needed", intro: "Statements from companies, states and the trade press about land, power, transport, water and permits.",
      head: [...(many ? ["Kind"] : []), "Subject", "Statement"],
      rows: d.requirements.filter(mine).sort(order).map(r => [...(many ? [SECTOR[r.sector]] : []), FACTOR[r.factor] || words(r.factor), {t: r.claim, links: sources([{label: "Source", url: r.source_url}])}])},
  ];
}

const YARD = {naval_repair: "Naval repair", heavy_module: "Heavy modules", large_hull: "Large hulls"};
function industry() {
  const sections = plantSections(["transformer", "turbine", "robotics"], {title: "Transformer, turbine and robot plants",
    intro: "Plants running, growing or announced. The three plant rankings measure distance to these."});
  if (exists("shipyards.json")) sections.push({id: "yards", title: "Shipyards and fabrication yards", intro: "Large U.S. yards that build or repair ships and offshore structures.",
    head: ["Yard", "Work", "Notes"],
    rows: read("shipyards.json").sites.map(y => [{t: y.name, sub: `${y.city}, ${y.state}`, links: sources([{label: "Source", url: y.source_url}])}, YARD[y.capability] || words(y.capability), y.note])});
  return {title: "Industry: plants and what they needed", lede: "Who already makes this equipment, where, and what they said about their sites.", sections};
}

const TAX = {active: "In force", expanded: "In force, recently widened", under_reform: "In force, under review", paused: "Closed to new applicants for now", partially_repealed: "Partly repealed",
  pending_legislation: "Bill pending", none: "No program", restrictive: "No program", no_state_sales_tax: "State has no sales tax"};
const TECH = {datacenter_ai: "data center", nuclear_smr: "small reactor", nuclear_micro: "microreactor", solar_utility: "solar", battery_storage: "storage", gas_generation: "gas power"};
function dataCenters() {
  const sections = [];
  if (exists("reference-campuses.json")) sections.push({id: "campuses", title: "Data centers on reused land", intro: "Projects announced or built on former power plants, mills and other used land.",
    head: ["Project", "Former use", "Status", "Size", "Notes"],
    rows: read("reference-campuses.json").campuses.map(c => [{t: c.name, sub: `${c.city}, ${c.state}`, links: sources([{label: "Source", url: c.source_url}])}, c.previous_use, {t: words(c.status), sub: `announced ${c.year_announced}`},
      list([isNum(c.acreage) && fmt.ac(c.acreage), isNum(c.capacity_mw) && fmt.mw(c.capacity_mw), usd(c.investment_usd)]), c.notes])});
  if (exists("federal-clean-energy.json")) sections.push({id: "federal", title: "Federal land offered for data centers and power", intro: "Energy Department sites and mine-land awards. Acres are the whole reservation unless an offered area is given.",
    head: ["Place", "Offered for", "Stage", "Area", "Partner"],
    rows: read("federal-clean-energy.json").sites.map(s => [{t: s.site_name, sub: `${s.county} County, ${s.state}`, links: sources([{label: "Source", url: s.solicitation_url}])},
      list(s.target_technologies.map(x => TECH[x] || x.replace(/_/g, " ")), ", "), {t: words(s.program_stage), sub: `checked ${s.verified_at}`},
      isNum(s.offered_acreage) ? {t: `${fmt.ac(s.offered_acreage)} offered`, sub: `of ${fmt.ac(s.available_acreage)}`} : fmt.ac(s.available_acreage), s.commercial_partner || "None on record"])});
  if (exists("state-datacenter-policy.json")) {
    const d = read("state-datacenter-policy.json");
    sections.push({id: "rules", title: "State rules on new data centers", intro: "State rules that limit new data centers or add steps for them, as last checked. Each note says whether the rule stops a project. This changes monthly, so check the current text.",
      head: ["State", "Rule"], rows: d.rules.map(r => [{t: r.state, sub: `checked ${r.verified_at}`}, {t: r.note, links: sources([{label: "Source", url: r.source_url}])}])});
    sections.push({id: "tax", title: "State tax programs for data centers", intro: "What each state offered when last checked, most of them in May 2026. Confirm with the state before relying on a row. No ranking reads this.",
      head: ["State", "Program", "Status", "Minimum", "Ends"],
      rows: d.incentives.map(r => [{t: r.state, sub: `checked ${r.verified_at}`}, {t: r.program || (NO_PROGRAM.has(r.status) ? "None" : "Not on record"), links: sources([{label: "Source", url: r.source_url}])}, TAX[r.status] || words(r.status),
        [usd(r.min_investment_usd), isNum(r.min_jobs) && `${fmt.int(r.min_jobs)} jobs`].filter(Boolean).join("; ") || "None on record", r.sunset ? String(r.sunset) : "No date on record"])});
  }
  return {title: "Data centers: projects, land and state rules", lede: "Where used land became a data center, which federal land is on offer, and what states allow.", sections};
}

function materials() {
  const sections = [];
  if (exists("nickel-anchors.json")) {
    const kinds = Object.keys(NICKEL_KIND);
    sections.push({id: "nickel", title: "Nickel supply chain",
      intro: "Where nickel feed comes from, who would refine it and who buys it. The nickel ranking measures distance to the mines and recyclers. Site pages also give the nearest customer and acid plant.",
      head: ["Site", "Role", "Status", "Notes"],
      rows: [...read("nickel-anchors.json").sites].sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || (a.name < b.name ? -1 : 1))
        .map(a => [{t: a.name, sub: a.state, links: sources([{label: "Source", url: a.source_url}])}, NICKEL_KIND[a.kind] || words(a.kind), a.status, a.note])});
  }
  sections.push(...plantSections(["minerals"], {title: "Critical mineral plants",
    intro: "Lithium, graphite, rare earth, antimony and battery recycling plants, running or announced. The minerals ranking measures distance to these, leaving out cancelled and paused ones."}));
  return {title: "Critical materials: mines, refineries and customers", lede: "The supply chain around the two critical materials uses. Every row links to its source.", sections};
}

// Pages that serve several groups. Each is linked from the groups it names.
export const PAGES = [{key: "doe", label: "Energy Department land", link: "Energy Department land: reuse options and permits", groups: ["data", "nuclear", "energy"]}];
const DOE_FILES = ["hanford", "srs", "portsmouth", "paducah", "wipp"];
const STANDING = {anchored: "Signed, awarded or in use", strong: "Selected or planned, nothing signed", conditional: "Possible, with one thing to settle", precluded: "Ruled out"};
const OPTION = {solar_storage: "Solar and storage", advanced_nuclear: "Advanced nuclear", ai_datacenter: "Data center", advanced_manufacturing: "Manufacturing", battery_storage: "Battery storage",
  research_campus: "Research campus", conservation: "Conservation", heritage_tourism: "Historic site", gas_generation: "Gas power", hydrogen_ammonia: "Hydrogen and ammonia", nuclear_fuel_cycle: "Nuclear fuel", waste_disposal: "Waste disposal"};
function doeLand() {
  const files = DOE_FILES.filter(f => exists(`${f}-e2e.json`)).map(f => [f, read(`${f}-e2e.json`)]);
  const order = Object.keys(STANDING);
  return {title: "Energy Department land: reuse options and permits",
    lede: "Five cleanup sites, split into land units. What each unit could host, what stands in the way, and who has to approve it. The ratings are ours, from the linked sources.",
    sections: [
      {id: "options", title: "Reuse options by land unit", intro: "Leases and selections change. Each row shows when it was last checked.",
        head: ["Land unit", "Use", "Where it stands", "What decides it"],
        rows: files.flatMap(([, d]) => d.parcels.flatMap(p => [...(p.opportunities || [])].sort((a, b) => order.indexOf(a.fit) - order.indexOf(b.fit))
          .map(o => [{t: p.name.split(" — ")[0], site: `DOE-${p.id}`, sub: [d.site_label, isNum(p.approx_acres) && `about ${fmt.ac(p.approx_acres)}`].filter(Boolean).join(", ")}, OPTION[o.kind] || words(o.kind),
            {t: STANDING[o.fit] || words(o.fit), sub: `checked ${p.verified_at}`}, {t: o.rationale, links: sources([{label: "Source", url: p.source_url}, ...(p.extra_sources || [])])}])))},
      {id: "permits", title: "Permits and approvals", intro: "The main reviews a project on each site would go through. A project may need others.",
        head: ["Site", "Approval", "When it applies", "Who decides"],
        rows: files.flatMap(([, d]) => d.permitting_pathways.map(p => [d.site_label, p.regime, p.applies, {t: p.authority || "Not on record", links: sources([{label: "Source", url: p.url}])}]))},
      {id: "records", title: "Environmental records", intro: "Species, wetlands, historic places, flood zones and tribal areas near each unit, from federal databases. They describe the area around a point and are not a permit finding.",
        head: ["Site", "Land units", "Read on", "Data file"],
        rows: files.map(([f, d]) => [d.site_label, String(d.parcels.length), String(d.generated_at).slice(0, 10), {t: `${f}-e2e.json`, links: [{t: "Open", u: `https://pranava0x0.github.io/brownfield-opportunities/data/${f}-e2e.json`}]}])},
    ]};
}

const TOPICS = {nuclear, materials, industry, data: dataCenters};
/** {group key: page} for every group that names a topic. `sites` are the facts as the browser reads them. */
export function buildTopics(sites, uses, groups) {
  const byId = new Map(sites.map(s => [s.id, s]));
  return {...Object.fromEntries(groups.filter(g => g.topic).map(g => [g.key, TOPICS[g.key](byId, uses)])), doe: doeLand()};
}
