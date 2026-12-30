// Optional national map of the same screening verdicts used by the finder.
import {geo, states, verdicts} from "./data.mjs";
import {project, pathOf} from "./projection.mjs";
import {h, mount, num} from "./ui.mjs";

const CLASSES = [[1, "Fits", "fit"], [2, "Needs evidence", "open"], [3, "Ruled out", "out"]];

async function readMap(use) {
  const [stateShapes, sites, bytes] = await Promise.all([states(), geo(), verdicts(use)]);
  if (sites.lat.length !== bytes.length) throw new Error("Verdicts and site locations differ in length");
  const paths = stateShapes.features.map(({geometry}) => pathOf(geometry, project));
  const buckets = CLASSES.map(() => ({total: 0, mapped: 0, dots: new Set()}));
  for (let i = 0; i < bytes.length; i++) {
    const bucket = buckets[(bytes[i] & 3) - 1];
    if (!bucket) continue;
    bucket.total++;
    const point = project(sites.lon[i], sites.lat[i]);
    if (!point || point[0] < 0 || point[0] > 960 || point[1] < 0 || point[1] > 600) continue;
    bucket.mapped++;
    // Group close points into single marks. Keep counts on the underlying sites.
    const [x, y] = point.map(coord => Math.round(coord / 4) * 4);
    bucket.dots.add(`M${x} ${y}h4v4h-4z`);
  }
  return {paths, buckets};
}

export function render(use) {
  const body = h("div.compare-map-body");
  const disclosure = h("details.compare-map", h("summary", "Map national screening results"), body);
  let state = null;
  let pending = false;

  function paint(index) {
    const {paths, buckets} = state;
    const [, label, kind] = CLASSES[index];
    const {total, mapped, dots} = buckets[index];
    const counts = `${num(mapped)} of ${num(total)} sites shown.`;
    mount(body.querySelector(".compare-map-plot"),
      h("svg", {viewBox: "0 0 960 600", role: "img", "aria-label": `${label} across the United States. ${counts}`},
        h("g.compare-map-land", paths.map(d => h("path", {d}))),
        h("path.compare-map-points", {d: [...dots].join(""), "data-kind": kind})),
      h("p.small", {role: "status"}, counts,
        mapped ? " Nearby sites share a mark." : " No locations for this status on the map."),
      h("p.small", "Points mark site locations. The outlines show states and Puerto Rico."));
    body.querySelectorAll("button[data-kind]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.kind === kind));
    });
  }

  async function load() {
    if (!disclosure.open || state || pending) return;
    pending = true;
    mount(body, h("p", {role: "status"}, "Loading national site locations…"));
    try {
      state = await readMap(use);
      mount(body, h("div.compare-map-switch", {role: "group", "aria-label": "Screening status"},
        CLASSES.map(([, label, kind], i) => h("button", {type: "button", "data-kind": kind, onclick: () => paint(i)}, label))),
        h("div.compare-map-plot"));
      paint(0);
    } catch (error) {
      console.error(error);
      mount(body, h("p", {role: "status"}, "National site locations could not load."),
        h("button.more", {type: "button", onclick: load}, "Retry map"));
    } finally {
      pending = false;
    }
  }

  disclosure.addEventListener("toggle", load);
  return disclosure;
}
