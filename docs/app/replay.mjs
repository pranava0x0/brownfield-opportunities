// Historical evidence replay. Outcome records are requested only at the final step.
import {json} from "./data.mjs";
import {siteHash} from "./main.mjs";
import {h, mount, isWebUrl} from "./ui.mjs";
import {currentScreen} from "./replay-screen.mjs";
import {evaluate, outcomeLabel, rank, TOP_K} from "../engine/replay.mjs";

const STAGES = ["April 2022 awards", "December 2022 predictions", "End of 2025 outcomes"];
const STATUS = {operating: "Operating", terminated: "Terminated", stalled: "Stalled", unknown: "Unknown", late: "Late"};
function date(value) {
  if (!value) return "Not on record";
  if (value.length === 4) return value;
  return new Date(value.length === 7 ? value + "-01" : value)
    .toLocaleDateString("en-US", {year: "numeric", month: "short",
      ...(value.length === 7 ? {} : {day: "numeric"}), timeZone: "UTC"});
}
const quantity = (value, units) => value == null ? "Not on record" : value.toLocaleString("en-US") + " " + units;

function resultKey(outcome) {
  if (outcome?.status === "operating" && outcomeLabel(outcome) === false) return "late";
  return outcome?.status ?? "unknown";
}

function sourceLink(source) {
  if (!isWebUrl(source?.source_url)) return null;
  return h("li", h("a", {href: source.source_url}, source.title),
    h("small", [source.published && `Published ${date(source.published)}`, source.verified_at && `checked ${date(source.verified_at)}`].filter(Boolean).join(" · ")));
}

function aerials(images, source) {
  if (images?.length !== 2) return null;
  const caption = "USDA NAIP aerials · host area only";
  return h("figure.replay-aerials",
    h("div", images.map(({src, date: acquired}) => h("div",
      h("img", {src, alt: "Aerial view of the coal host area", loading: "lazy",
        onerror: e => e.target.replaceWith(h("p.replay-image-error", "Image unavailable"))}),
      h("small", date(acquired))))),
    h("figcaption", isWebUrl(source) ? h("a", {href: source}, caption) : caption,
      ". Operating status comes from the records below."));
}

const fact = (label, text) => h("div", h("dt", label), h("dd", text));

export async function render(root, route, ctx) {
  const title = () => h("h1", "Did Illinois coal sites go solar?");
  mount(root, title(), h("p", {role: "status"}, "Loading the 2022 awards…"));
  let awards, geography;
  try {
    [awards, geography] = await Promise.all([json("../data/reuse-awards.json"), json("../data/reuse-map.json")]);
  } catch (error) {
    if (ctx.stale()) return;
    console.error(error);
    mount(root, title(), h("p.lede", "The replay could not load."), h("button.more", {type: "button", onclick: () => render(root, route, ctx)}, "Try again"));
    return;
  }
  if (ctx.stale()) return;
  if (!awards.rows.length) {
    mount(root, title(), h("p.lede", "There are no award records in this replay."));
    return;
  }

  const byName = [...awards.rows].sort((a, b) => a.name.localeCompare(b.name));
  const ranked = rank(awards);
  const ranks = new Map(ranked.map((row, i) => [row.id, i + 1]));
  const body = h("div");
  const stageText = h("p.replay-stage-text", {role: "status"});
  let stage = 0, selected = byName[0], outcomes, pending = false, failed = false;
  const observed = row => stage === 2 && outcomes ? outcomes.byId.get(row.id) : null;
  const labels = ["Apr 2022", "Dec 2022", "Dec 2025"];
  const actions = ["Awards", "Predictions", "Reveal outcomes"];
  const dots = actions.map((text, i) => h("button", {type: "button", "aria-label": i === 2 ? text : STAGES[i], onclick: () => changeStage(i)},
    h("span", labels[i]), h("strong", i === 2 ? "Outcomes" : text)));
  const slider = h("input", {type: "range", min: 0, max: 2, step: 1, value: 0, "aria-label": "Evidence timeline", oninput: e => changeStage(Number(e.target.value))});

  function select(row, event) {
    selected = row;
    const marker = event.currentTarget.classList.contains("replay-pin");
    paint();
    body.querySelector(`.${marker ? "replay-pin" : "replay-row"}[aria-pressed="true"]`)?.focus({preventScroll: true});
  }

  function mapPanel() {
    const paths = geography.counties.map(({fips, d}) => h("path", {d, class: fips === selected.fips ? "selected" : null}));
    const map = h("svg", {viewBox: "0 0 320 500", role: "img", "aria-label": "Illinois county boundaries"}, paths);
    const pins = byName.map((row, i) => {
      const point = geography.sites[row.id];
      if (!point) return null;
      return h("button.replay-pin", {
        type: "button", style: {left: `${point.x / 3.2}%`, top: `${point.y / 5}%`},
        "aria-label": `${row.name}, ${row.county} County`, "aria-pressed": String(row === selected),
        "data-pick": String(stage > 0 && ranks.get(row.id) <= TOP_K),
        "data-result": stage === 2 && outcomes ? resultKey(observed(row)) : null, onclick: e => select(row, e),
      }, i + 1);
    });
    return h("div.replay-map", h("div.replay-map-shape", map, pins));
  }

  function siteList() {
    return h("ol.replay-sites", { "aria-label": "Coal hosts" }, byName.map((row, i) => {
      const pick = ranks.get(row.id) <= TOP_K, result = resultKey(observed(row));
      return h("li", h("button.replay-row", {type: "button", "aria-pressed": String(row === selected), onclick: e => select(row, e)},
        h("span.replay-row-number", {"aria-hidden": "true"}, i + 1),
        h("span.replay-row-title", h("strong", row.name), stage > 0 ? null : h("small", row.county)),
        stage > 0 ? h("span.replay-pick", {"data-pick": String(pick)}, pick ? "Picked" : "Not picked") : null,
        stage === 2 && outcomes ? h("span.replay-result", {"data-result": result}, STATUS[result]) : null));
    }));
  }

  function sheet() {
    const row = selected, result = observed(row);
    const showScreen = stage === 2 && outcomes;
    const screen = showScreen ? h("div", h("p", "Loading the current utility solar screen…")) : null;
    if (screen) {
      currentScreen(row.id).then(block => {
        if (!ctx.stale() && screen.isConnected) mount(screen, block);
      });
    }
    return h("section.replay-sheet", {"aria-label": "Selected host evidence", "aria-live": "polite"},
      h("h2", row.name), h("p.replay-location", `${row.county} County, IL · FIPS ${row.fips}`),
      h("dl.replay-facts",
        fact("Coal host capacity", quantity(row.coalMW, "MW")),
        fact("Solar award", quantity(row.solarMW, "MW")),
        fact("Award date", date(row.announced)),
        fact("Available acreage", quantity(row.acres, "acres"))),
      stage > 0 ? h("p.replay-reason", h("strong", `Rank ${ranks.get(row.id)} of ${ranked.length}. `), "The rule gives higher priority to larger coal hosts.") : null,
      stage === 2 && outcomes ? h("div.replay-outcome",
        h("h3", resultKey(result) === "late" ? "Operating after the deadline" : STATUS[resultKey(result)]),
        h("p", result?.note || "An operating outcome is not on record."),
        h("dl.replay-facts",
          fact("Construction start", date(result?.start)),
          fact("Operating date", date(result?.operating)),
          fact("Operating solar", quantity(result?.mw, "MW")),
          fact("Evidence grade", result?.grade ?? "U")),
        result?.next ? h("p", h("strong", "Next record. "), result.next) : null) : h("p.replay-boundary", "The award does not establish available acreage or grid capacity."),
      screen,
      showScreen ? aerials(geography.sites[row.id]?.images, geography.source_url) : null,
      showScreen ? h("a.replay-open", {href: siteHash(row.id, "solar")}, "Open atlas site →") : null,
      h("details.replay-records", h("summary", "Dated sources"),
        h("ul.replay-sources",
          sourceLink(awards.sources[row.source]),
          result ? [...new Set([result.source, result.secondary_source, result.start_source].filter(Boolean))]
            .map(key => sourceLink(outcomes.sources[key])) : null)));
  }

  function summary() {
    if (stage === 0) return `${byName.length} awards at or adjacent to coal power plants.`;
    if (stage === 1) return "Pick the three largest coal hosts to have operating solar by Dec 31, 2025.";
    if (pending) return "Loading outcome records…";
    if (failed) return "The outcome records could not load.";
    if (!outcomes) return "";
    const {coalMW: {hits, k}, positives} = outcomes.metrics;
    return `${hits} of ${k} picks confirmed operating by the deadline. ${positives - hits} operating outside the picks.`;
  }

  function baselines() {
    if (stage !== 2 || !outcomes) return null;
    const {coalMW, activeHost, proximity, total, labeled} = outcomes.metrics;
    const score = ({hits, k}) => `${Number(hits.toFixed(2))} / ${k}`;
    return h("section.replay-baselines", {"aria-label": "Benchmark comparison"},
      h("dl", fact("Largest coal hosts", score(coalMW)), fact("Active coal hosts", score(activeHost)),
        fact("Proximity (expected)", score(proximity))),
      h("p", `Operating hits by Dec 31, 2025. All ${total} hosts tie on proximity. ${labeled} of ${total} outcomes resolved.`));
  }

  function paint() {
    const message = summary();
    if (stageText.textContent !== message) stageText.textContent = message;
    mount(body,
      failed && stage === 2 ? h("button.more.replay-retry", {type: "button", onclick: () => changeStage(2)}, "Retry outcomes") : null,
      h("div.replay-grid",
        h("section.replay-comparison", {"aria-label": "Illinois host comparison"}, mapPanel(), h("div.replay-roster",
          h("h2", "Illinois coal hosts"),
          stage > 0 ? h("p.replay-roster-key", stage === 2 && outcomes ? "Prediction and outcome" : "Prediction") : null, siteList()), baselines()),
        sheet()));
  }

  async function changeStage(next) {
    stage = next;
    slider.value = next;
    slider.setAttribute("aria-valuetext", STAGES[next]);
    dots.forEach((dot, i) => dot.setAttribute("aria-pressed", String(i === next)));
    const load = stage === 2 && !outcomes && !pending;
    if (load) {
      pending = true;
      failed = false;
    }
    paint();
    if (!load) return;
    try {
      const data = await json("../data/reuse-outcomes.json");
      outcomes = {...data, metrics: evaluate(awards, data), byId: new Map(data.rows.map(row => [row.id, row]))};
    } catch (error) {
      console.error(error);
      failed = true;
    } finally {
      pending = false;
      if (!ctx.stale()) paint();
    }
  }

  mount(root, h("article.replay",
    h("header.replay-header", title(), h("p", "Follow six coal-to-solar awards from 2022. ", h("a", {href: "#/audit"}, "See every new solar and battery plant"))),
    h("div.replay-timeline", {role: "group", "aria-label": "Replay steps"}, slider, h("div", dots)),
    stageText, body,
    h("p.replay-method", "The rule uses 2022 award data with no fitting. We chose the rule retrospectively. Outcomes apply to these six contracts. An unknown outcome may still have happened."),
    h("p.replay-method", h("a", {href: "#/compare/solar"}, "Compare current utility solar sites"))));
  changeStage(0);
}
