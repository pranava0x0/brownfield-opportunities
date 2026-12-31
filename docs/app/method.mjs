// How the atlas works. Every threshold on this page is read from the same
// definitions the ranking runs on, so the page cannot drift from the code.
import {h, mount, num, isWebUrl} from "./ui.mjs";
import {findHash} from "./main.mjs";

const REPO = "https://github.com/pranava0x0/brownfield-opportunities";
const ext = (url, text) => isWebUrl(url) ? h("a", {href: url, target: "_blank", rel: "noopener"}, text) : h("span", text);
const tag = kind => kind === "rule" ? h("span.tag.rule", {title: "Applied as published by an agency or standards body"}, "published criterion")
  : h("span.tag", {title: "The atlas chooses or adapts the cutoff using the cited source"}, "atlas threshold");
const range = p => p.zero == null ? "" : `${num(p.zero)} counts for nothing, ${num(p.full)} or ${p.full > p.zero ? "more" : "less"} counts in full`;

const FILES = {"sites.json": "EPA Superfund sites", "epa-acres.json": "EPA brownfield grant properties", "dod-fuds.json": "Army Corps former defense sites",
  "dod-brac.json": "Closed military bases", "coal-plants.json": "EIA coal plants, closed or closing", "retired-industrial.json": "EPA greenhouse-gas reporters that stopped reporting",
  "infra-proximity.json": "Lines, substations, pipelines, rail, highways, flood zones", "water-proximity.json": "USGS streamgages near each site", "streamgages.json": "USGS streamgages, for large rivers", "port-proximity.json": "Shipyards", "port-access.json": "Cargo docks",
  "water-bodies.json": "Lakes, wide rivers and tidal water", "low-flow.json": "USGS published low flow", "overlay-facts.json": "The same joins for plants, bases and DOE land",
  "overlay-flood.json": "Flood zones for plants, bases and DOE land", "overlay-substations.json": "Substations for plants, bases and DOE land",
  "ap1000-sites.json": "Military installations offering land", "nuclear-civilian-sites.json": "Nuclear plant sites",
  "parcel-owner.json": "State parcel layers (27 states)", "eia-retired-plants.json": "EIA closed power plants", "planned-retirements-proximity.json": "EIA plants due to close",
  "fema-nri.json": "FEMA National Risk Index", "opportunity-zone.json": "Opportunity Zones, 2018", "opportunity-zone-2.json": "Opportunity Zones, 2027",
  "ira-energy-community.json": "Energy communities", "tribal-areas.json": "Census tribal areas", "coord-quality.json": "Location checks",
  "land-size.json": "EPA RE-Powering site sizes and landfill flags", "cleanup-status.json": "EPA Cleanups in My Community", "county-workforce.json": "BLS county employment and wages",
  "acres-cleanup.json": "EPA ACRES cleanup completion dates and cooperative agreement status",
  "land-cover.json": "Land cover and building footprints", "rail-network.json": "Rail network and owners", "freight-access.json": "Rail-truck terminals, interstates, cargo airports",
  "internet-exchange.json": "Internet exchanges", "protected-land.json": "Protected areas", "population.json": "Census population", "site-research.json": "Per-site research notes",
  "epa-superfund-docs.json": "EPA Superfund documents", "epa-echo.json": "EPA enforcement records", "acreage-flags.json": "Boundary checks"};

// One bar a use: the sites each requirement removes in the order it is asked, then what is left. A site is
// counted once, at the first requirement it fails.
const STEP = {land: "Land", flood: "Flood zone", open: "Conservation land"};
function eliminated(uses) {
  return h("table.gone", h("caption", "Each bar is every site asked. Gray blocks are sites removed by one requirement after another, light amber sites that still need evidence, green sites that fit."),
    h("tbody", uses.map(u => {
      const part = (n, cls, text) => n ? h("i", {class: cls, style: {"flex-grow": n}, title: `${text}: ${num(n)}`}) : null;
      const steps = u.gates.map((g, k) => ({label: STEP[g.id] || g.label, n: u.funnel[k][0]})).filter(s => s.n);
      const top = [...steps].sort((a, b) => b.n - a.n)[0];
      return h("tr", h("th", {scope: "row"}, h("a", {href: findHash({use: u.key})}, u.label)),
        h("td", h("span.gonebar", {"aria-hidden": "true"}, steps.map(s => part(s.n, "out", s.label)), part(u.counts.open, "open", "Needs evidence"), part(u.counts.fit, "fit", "Fits")),
          h("small", top ? `Most removed by: ${top.label} (${num(top.n)}). ` : "No site ruled out. ", `${num(u.counts.fit)} of ${num(u.counts.scope)} fit, ${num(u.counts.open)} need evidence.`)));
    })));
}

function useBlock(u) {
  return h("details.use", h("summary", h("b", u.label), h("span.muted", ` ${num(u.counts.fit)} fit · ${num(u.counts.open)} need evidence`)),
    h("p", u.blurb, " ", h("a", {href: findHash({use: u.key})}, "See the list")),
    u.mw ? h("p.small", `Estimated ${num(u.mw / 1000)} GW across the sites that fit, from ${u.mw_basis}.`) : null,
    h("h4", "Must have"),
    h("table", h("tbody", u.gates.map(g => h("tr", h("td", g.label, " ", tag(g.kind)), h("td", g.note || "", " ", g.source ? ext(g.source.url, g.source.title) : null))))),
    h("h4", "Ranked on"),
    h("table", h("tbody", u.factors.flatMap(f => f.parts.map((p, k) => h("tr",
      h("td", k === 0 ? h("b", f.label) : null, f.parts.length > 1 ? h("div.small", p.label) : null, k === 0 && f.why ? h("div.small.muted", f.why) : null),
      h("td", range(p), p.scale === "log" ? ", on a ratio scale" : "", p.note ? `. ${p.note}` : "", " ", tag(p.kind), " ", p.source ? ext(p.source.url, p.source.title) : null)))))),
    u.unassessed.length ? h("p.small.muted", `Not checked: ${u.unassessed.join("; ")}`) : null);
}

export async function render(root, route, ctx) {
  const m = ctx.manifest;
  const e = m.engine;
  const group = key => m.uses.filter(u => u.group === key);
  mount(root, h("article.method",
    h("h1", "How the atlas works"),
    h("p.lede", `The atlas takes ${num(m.sites)} places where industry or the military left land behind, and asks of each one what could be built there. This page gives every rule it applies.`),

    h("h2", "What is in it"),
    h("table", h("tbody", m.programs.map(p => h("tr", h("td", p.label), h("td.num", num(p.sites)))))),
    h("p", "A site is a point and, where the source gives one, an area. Most brownfield grant properties are small lots in towns. Superfund sites and former defense sites can run to thousands of acres. Coal plants and closed industrial plants are included because their grid connections, rail spurs and water intakes are already built."),

    h("h2", "How a use is checked"),
    h("p", "Each use has screening requirements, such as enough land or a grid connection within reach. The atlas lists a site that fails any requirement as ruled out. The ranked list contains sites that pass every requirement. When no requirement fails and evidence is missing, the atlas lists the missing facts separately."),
    h("p", "Sites that fit are then compared on two to five factors, such as distance to a substation. Each factor runs from 0 to 1 between a level that counts for nothing and a level that counts in full. Where a factor needs two things at once, the worse one sets its value."),

    h("h2", "What rules sites out"),
    eliminated(m.uses),
    h("p", "The order matters: a small lot in a flood zone is counted under land when land is asked first. The list for each use shows every step. ", h("a", {href: "#/audit"}, "Compare the solar and battery screens with plants built since 2022"), "."),

    h("h2", "How sites are ranked"),
    h("p", `There is no single right way to weigh land against power against rail, so the atlas does not pick one. It ranks the sites ${num(e.weightings)} times, each time with a different set of weights, and reports how often a site lands in the top ${e.main_n}. A site in the top ${e.main_n} under 95% of weightings is a strong candidate however you weigh the factors. One at 20% depends on a particular view of what matters.`),
    h("p", "When a site is missing a fact used in a factor, two shares are shown. The lower one assumes the missing fact is as bad as possible, the higher one that it is as good as possible. Sites are ordered by the lower share. Sites that tie on every measure share a rank. Inside a tie, sites further along in cleanup come first, then sites not already in use; neither changes a rank."),
    h("p", "You can put one factor first. The weightings are then limited to those where that factor counts most. Choosing a state, a site type, a smallest size, reported readiness or reported non-reuse and non-federal status ranks that subset alone. A size filter leaves out sites with no usable acreage on record. The non-reuse filter requires both statuses on record. The cut-off is the top 5% of the subset, with a floor of 10 and a ceiling of 50."),
    h("p", "Cleanup status and tax incentives are shown on every site but are not part of any ranking. A site's physical fit should not move because a program changed."),

    h("h2", "Cleanup status"),
    h("table", h("tbody",
      [[6, "The agency reports the site ready for its expected use and records no limits on that use."],
        [5, "Ready for the anticipated use, with use or engineering controls on record."],
        [4, "Ready for the anticipated use. Controls remain unconfirmed."],
        [3, "The Army Corps found no cleanup project to carry out at a former defense site."],
        [2, "EPA ACRES records physical cleanup completion, the Army Corps closed all cleanup projects, or EPA removed the site from the National Priorities List."],
        [1, "Cleanup is still under way or has not started."],
        [0, "The agency does not report a status. This is most brownfield grant properties."]].map(([b, t]) => h("tr", h("td", h("b", m.bands[b])), h("td", t))))),
    h("p", "“Not reported ready” is not the same as “not ready”. EPA's brownfield records mark a site ready only when a grantee files that update, and many never do."),

    h("h2", "What it cannot tell you"),
    h("ul",
      h("li", "Whether the grid has spare capacity or an interconnection can be reused. The atlas marks substation proxies and mapped line distances separately."),
      h("li", "Who owns the land or whether it is for sale, outside sixteen states with public parcel records."),
      h("li", "How much of a large site is usable. Where land cover data exists the atlas leaves out water and wetland. It also leaves out built-up ground when roofs cover 5% or more of the site. Below that, pavement counts as land, because a cleared lot is still paved. Former defense sites are the exception: they passed to other owners decades ago, and pavement there is usually a road or a runway in use."),
      h("li", "What contamination remains, what cleanup would cost, or who is liable."),
      h("li", "Fiber routes. No public map of them exists, so distance to an internet exchange stands in."),
      h("li", "Zoning, local opposition, and state siting law.")),
    h("p", "Distances are straight lines from the site's recorded point. For about one site in twelve the point is known to be rough, and the site page says so."),

    h("h2", "Every use and its thresholds"),
    h("p", "Uses are listed by how many sites fit. Energy uses are listed by estimated gigawatts across those sites, with the two solar uses after the others. The gigawatts are rough, come from plant sizes or acres, and affect no ranking."),
    m.groups.map(g => [h("h3", g.label), g.topic ? h("p.small", h("a", {href: `#/topic/${g.key}`}, g.topic)) : null,
      (m.pages || []).filter(p => p.groups[0] === g.key).map(p => h("p.small", h("a", {href: `#/topic/${p.key}`}, p.link))), group(g.key).map(useBlock)]),

    h("h2", "Sources and dates"),
    h("table", h("thead", h("tr", h("th", "Data"), h("th", "Compiled"))),
      h("tbody", Object.entries(m.sources).filter(([f]) => FILES[f]).map(([f, d]) => h("tr", h("td", FILES[f]), h("td.num", String(d).slice(0, 10)))))),
    h("p", "Aerial photographs are from the USDA National Agriculture Imagery Program, taken in summer every two to three years. The base map is OpenStreetMap data served by OpenFreeMap."),
    h("p", "The code, the data files and the tests are public: ", ext(REPO, "github.com/pranava0x0/brownfield-opportunities"), ". The data files are described for programs in ", h("a", {href: "llms.txt"}, "llms.txt"), "."),
    h("p.small.muted", `Built ${m.generated_at}. Ranking version ${m.version || ""}.`)));
}
