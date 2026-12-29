// Small maps drawn as SVG from docs/data/us-states.json: a map of the country with one dot per
// table row, and a state outline with one dot for a site page. No tiles and no outside request.
import * as data from "./data.mjs";
import {h, mount, isWebUrl} from "./ui.mjs";
import {siteHash} from "./main.mjs";
import {project, pathOf, locatorShape} from "./projection.mjs";

let sheet = null;                                   // the outlines are the same on every map
const outlines = async () => sheet ??= pathsOf(await data.states());
const pathsOf = fc => fc.features.map(f => pathOf(f.geometry, (x, y) => project(x, y)));

/** A map of the points filed under one table, or null when none has a place on the sheet. */
export async function tableMap(topic, section, title, rows) {
  const points = (await data.places()).places.filter(p => p.g === topic && p.s === section).map(p => ({...p, xy: project(...p.at)})).filter(p => p.xy);
  if (points.length < 2) return null;
  const paths = await outlines();
  const label = h("p.small.muted", points.length < rows ? `${points.length} of ${rows} rows have a point on record. Pick a dot to see its name.` : "Pick a dot to see its name.");
  let picked = null;
  const pick = (dot, p) => {
    picked?.classList.remove("on"); (picked = dot).classList.add("on");
    mount(label, p.site ? h("a", {href: siteHash(p.site)}, p.t) : isWebUrl(p.u) ? h("a", {href: p.u, target: "_blank", rel: "noopener"}, p.t) : h("b", p.t), p.d ? ` · ${p.d}` : null);
  };
  const dots = points.map(p => { const dot = h("circle", {cx: p.xy[0].toFixed(1), cy: p.xy[1].toFixed(1), r: 7, onpointerenter: () => pick(dot, p), onclick: () => pick(dot, p)}); return dot; });
  // The table under the map lists the same rows, so the drawing itself is one labelled image.
  return h("figure.usmap", h("svg", {viewBox: "0 0 960 600", role: "img", "aria-label": `Map of ${points.length} places in the table ${title}`},
    h("g.land", paths.map(d => h("path", {d}))), h("g.dots", dots)), h("figcaption", label));
}

export async function locator(name, lon, lat) {
  const shape = locatorShape(await data.states(), name, lon, lat);
  return shape && h("svg.locator", {viewBox: "0 0 96 96", role: "img", "aria-label": `Location in ${name}`},
    h("path", {d: shape.d}), h("circle", {cx: shape.dot[0].toFixed(1), cy: shape.dot[1].toFixed(1), r: 4.5}));
}
