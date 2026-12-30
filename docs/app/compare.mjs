// Compare the first four fitting sites in the published national screen.
import * as data from "./data.mjs";
import {render as renderContextMap} from "./compare-map.mjs";
import {findHash, siteHash} from "./main.mjs";
import {h, isWebUrl, mount, num, rankText} from "./ui.mjs";
import {FACT_GROUPS} from "../engine/facts.mjs";

const LIMIT = 4;
const NAIP = "https://planetarycomputer.microsoft.com/dataset/naip";
const UNKNOWN = "Not on record";
const ISSUES = {land: "Land", cleanup: "Cleanup", environment: "Environment and zoning", power: "Power"};
const evidence = (url, text) => isWebUrl(url) ? h("a", {href: url}, text) : text;

const facts = new Map(FACT_GROUPS.flatMap(group => group.rows.map(row => [row.label, row])));
function fact(site, label, caption = label) {
  const row = facts.get(label);
  const value = row.value(site);
  if (!value) return null;
  const source = typeof row.source === "function" ? row.source(site) : row.source;
  return h("div", evidence(source?.url, caption), " · ", value);
}

function photo(row, chip, earlier) {
  const date = chip?.none ? null : earlier ? chip?.d0 : chip?.d;
  if (!date) return h("figure.compare-photo.compare-photo-empty", earlier ? "No earlier aerial in the atlas" : "No dated aerial in the atlas");
  const url = `${data.chipPath(row.id)}${earlier ? ".0" : ""}.avif`;
  const fallback = h("span", {hidden: true}, "Aerial unavailable");
  const img = h("img", {
    src: url, alt: `Aerial frame around ${row.n}`, width: 560, height: 350, decoding: "async",
    onerror: () => { img.hidden = true; fallback.hidden = false; },
  });
  return h("figure.compare-photo", img, fallback,
    h("figcaption", evidence(NAIP, "USDA NAIP"), " · ", h("time", {datetime: date}, date)));
}

function note(label, ...detail) {
  return [h("dt", label), h("dd", detail)];
}

function siteCard(row, site, use, chip, earlier, issue, manifest) {
  const hasDetail = site != null;
  site ||= {};
  const knownArea = Number.isFinite(site.acres);
  const exposure = [
    fact(site, "Flood zone", "FEMA flood map"),
    fact(site, "PAD-US conservation coverage at the recorded point", "PAD-US at mapped point"),
  ];
  const factors = use.factors.flatMap((factor, i) => {
    const item = row.f?.[i];
    return item ? [{label: factor.label, text: item[2], low: item[0], high: item[1]}] : [];
  });
  const weakest = factors.reduce((low, factor) => !low || factor.low < low.low ? factor : low, null);
  const gaps = factors.filter(factor => factor.low !== factor.high).map(factor => factor.label);
  const program = manifest.programs.find(item => item.key === row.g);
  const record = facts.get("Recorded area").value(site);
  const cleanup = manifest.bands[row.b] || UNKNOWN;
  const environment = site.sfha === true ? "Inside mapped special flood hazard area"
    : site.sfha === false ? "Outside mapped special flood hazard area" : "Flood map not on record";
  const power = facts.get("Nearest transmission line").value(site);
  const summary = {
    land: evidence(facts.get("Recorded area").source(site)?.url || (knownArea ? site.url : null), record),
    cleanup: evidence(site.url, cleanup),
    environment: evidence(facts.get("Flood zone").source.url, environment),
    power: evidence(facts.get("Nearest transmission line").source.url, power),
  };
  const areaCaveat = h("div.small", "Parcel availability unconfirmed.");
  const zoningCaveat = h("div.small", "Confirm zoning and parcel limits with the local planning office.");
  const powerCaveat = h("div.small", "Ask the serving utility about capacity and connection rights.");
  const cleanupDate = site.cleanup_complete_date ? h("div.small", `ACRES completion date · ${site.cleanup_complete_date}`) : null;
  const sections = {
    land: note(ISSUES.land, fact(site, "Recorded area"), knownArea && !site.acres_src ? h("div.small", program?.label || "Area source unspecified") : null,
      fact(site, "Open land estimate"), areaCaveat),
    cleanup: note(ISSUES.cleanup, evidence(site.url, [cleanup, site.band_label !== cleanup && site.band_label].filter(Boolean).join(" · ")),
      cleanupDate),
    environment: note(ISSUES.environment, exposure, zoningCaveat),
    power: note(ISSUES.power, fact(site, "Nearest transmission line", "Mapped transmission"), fact(site, "Nearest substation", "Substation record"),
      powerCaveat),
  };
  const focused = {
    land: [fact(site, "Open land estimate"), areaCaveat],
    cleanup: [site.band_label !== cleanup ? site.band_label : null, cleanupDate],
    environment: [exposure[1], zoningCaveat],
    power: [fact(site, "Nearest substation", "Substation record"), powerCaveat],
  };
  return h("article.compare-card", {"data-site": row.id},
    h("header", h("span.compare-rank", rankText(row.r, row.t)), h("h3", row.n), h("p", row.p)),
    issue !== "all" ? h(".compare-fact", hasDetail || issue === "cleanup" ? summary[issue] : "Site details unavailable") : null,
    photo(row, chip, earlier),
    h(".compare-card-detail",
      !hasDetail ? h("p.compare-missing", "The site evidence record could not load.") : null,
      issue === "all" ? h("dl.compare-evidence", Object.values(sections),
        note("Why it fits", "Passes the published screening gates.",
          weakest ? h("div.small", `Lowest-scoring factor · ${weakest.label}`, weakest.text ? ` · ${weakest.text}` : null) : null),
        gaps.length ? note("Ranking evidence gaps", gaps.join(", ")) : null)
        : hasDetail && focused[issue].some(Boolean) ? h("details.compare-focus-detail",
          h("summary", `${ISSUES[issue]} details`), h(".compare-focus-body", focused[issue])) : null),
    h("a.compare-site", {href: siteHash(row.id, use.key)}, "Site evidence and map"));

}

function cohort(rank, use, total) {
  const {scope, out, open, fit} = rank.counts;
  const groups = [[total, "Atlas sites"], [out, "Eliminated"], [open, "Need evidence"], [fit, "Fit"]];
  return h("section.compare-cohort", {"aria-label": "National screening counts"},
    h("ol.compare-counts", groups.map(([count, label]) => h("li", h("strong", num(count)), h("span", label)))),
    scope !== total ? h("p.small", `${num(scope)} sites are in scope for this use.`) : null,
    h(".compare-disclosures", h("details.compare-cuts", h("summary", "Why sites were eliminated"),
      h("ol.compare-gates", rank.funnel.slice(1).map(gate => {
        const source = use.gates.find(item => item.id === gate.id)?.source;
        return h("li", evidence(source?.url, gate.label),
          h("small", `${num(gate.failed)} eliminated`, gate.unknown ? ` · ${num(gate.unknown)} missing this fact` : ""));
      }))), renderContextMap(use.key)));
}

export async function render(root, route, ctx) {
  const {manifest} = ctx;
  const use = manifest.uses.find(item => item.key === route.use) || manifest.uses[0];
  const results = h(".compare-results", {"aria-live": "polite", "aria-busy": true});
  mount(root, h(".compare-page",
    h("header.compare-header",
      h("div", h("a.back", {href: findHash({use: use.key})}, "National finder"), h("h1", "Compare top sites")),
      h("label.compare-use", "Reuse type", h("select", {onchange: event => { location.hash = `#/compare/${encodeURIComponent(event.target.value)}`; }},
        manifest.uses.map(option => h("option", {value: option.key, selected: option.key === use.key}, option.label))))),
    results));

  async function load() {
    results.setAttribute("aria-busy", "true");
    mount(results, h("p.muted", "Loading the national screen…"));
    try {
      const [rank, chips] = await Promise.all([data.rank(use.key), data.imagery()]);
      const top = rank.fit.slice(0, LIMIT);
      const sites = await Promise.all(top.map(row => data.detail(row.id).catch(() => null)));
      if (ctx.stale()) return;
      const cards = h(".compare-grid");
      let earlier = false;
      let issue = matchMedia("(max-width: 959px)").matches ? "land" : "all";
      const paint = () => mount(cards, top.map((row, i) =>
        siteCard(row, sites[i], use, chips.sites?.[row.id], earlier, issue, manifest)));
      const selectIssue = h("label.compare-use", "Evidence", h("select", {
        "aria-label": "Evidence", onchange: event => { issue = event.target.value; paint(); },
      }, Object.entries({all: "All evidence", ...ISSUES}).map(([value, label]) =>
        h("option", {value, selected: value === issue}, label))));
      paint();
      const hasEarlier = top.some(row => !chips.sites?.[row.id]?.none && chips.sites?.[row.id]?.d0);
      mount(results, cohort(rank, use, manifest.sites),
        h("section.compare-results-body",
          h(".compare-controls", h("h2", "Highest-ranked fits"), h(".compare-filters", selectIssue,
            hasEarlier ? h("label.compare-use", "Aerial", h("select", {"aria-label": "Aerial capture", onchange: event => { earlier = event.target.value === "earlier"; paint(); }},
              h("option", {value: "latest"}, "Latest per site"), h("option", {value: "earlier"}, "Earlier per site"))) : null)),
          h("p.small.muted.compare-caveat", "Confirm land availability and permitted use locally."),
          top.length ? cards : h("p.empty", "No site passes all screening gates for this use.")));
    } catch {
      if (!ctx.stale()) mount(results, h("p.empty", "The national ranking could not load. ",
        h("button.more", {type: "button", onclick: load}, "Try again")));
    } finally {
      if (!ctx.stale()) results.setAttribute("aria-busy", "false");
    }
  }
  await load();
}
