// The map. Loaded only when it will be seen. Sites are coloured by the answer
// for the chosen use: fits, needs evidence, ruled out.
import * as data from "./data.mjs";
import {h, mount, num} from "./ui.mjs";
import {siteHash} from "./main.mjs";
import {createLayers} from "./layers.mjs";
import {Map as GLMap, Popup, NavigationControl, AttributionControl, setWorkerUrl} from "../vendor/maplibre/maplibre-gl.mjs";

const css = document.createElement("link");
css.rel = "stylesheet"; css.href = new URL("../vendor/maplibre/maplibre-gl.css", import.meta.url).href;
document.head.append(css);
setWorkerUrl(new URL("../vendor/maplibre/maplibre-gl-worker.mjs", import.meta.url).href);

const US = [[-125, 24.2], [-66.5, 49.6]];
const NAIP_TILES = "https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=jpgpng&f=image";
const USGS_TILES = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}";
const tone = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const dark = () => document.documentElement.dataset.theme === "dark";

// Street and place context from OpenFreeMap. If it cannot be reached the map
// still works on a plain background with state outlines.
async function baseStyle() {
  try {
    const res = await fetch(`https://tiles.openfreemap.org/styles/${dark() ? "dark" : "positron"}`);
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } catch {
    return {version: 8, sources: {states: {type: "geojson", data: new URL("../data/us-states.json", import.meta.url).href}},
      layers: [{id: "bg", type: "background", paint: {"background-color": tone("--line-2")}},
        {id: "land", type: "fill", source: "states", paint: {"fill-color": tone("--card")}},
        {id: "state-lines", type: "line", source: "states", paint: {"line-color": tone("--line"), "line-width": 1}}]};
  }
}

let map = null, starting = null, geo = null, shown = null, base = "plain", popup = null, hoverId = null, layers = null;

function addLayers() {
  const fit = tone("--fit"), open = tone("--open"), out = tone("--out"), ink = tone("--ink"), paper = tone("--paper");
  map.addSource("aerial", {type: "raster", tiles: [NAIP_TILES], tileSize: 512, minzoom: 10, maxzoom: 18,
    attribution: "Aerial: USDA NAIP"});
  map.addSource("aerial-usgs", {type: "raster", tiles: [USGS_TILES], tileSize: 256, minzoom: 8, maxzoom: 16, attribution: "Aerial: USGS"});
  for (const id of ["aerial", "aerial-usgs"]) map.addLayer({id, type: "raster", source: id, minzoom: 10, layout: {visibility: "none"}});
  paintAerial();
  map.addSource("sites", {type: "geojson", data: {type: "FeatureCollection", features: []}});
  const r = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 3, a, 8, b, 14, c];
  const top = ["==", ["get", "t"], 1];
  // Low zoom shows the answer at a glance: fits stand out, the rest recede.
  map.addLayer({id: "out", type: "circle", source: "sites", filter: ["==", ["get", "v"], 3],
    paint: {"circle-radius": r(0.8, 2, 5), "circle-color": out, "circle-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.25, 9, 0.7]}});
  map.addLayer({id: "open", type: "circle", source: "sites", filter: ["==", ["get", "v"], 2],
    paint: {"circle-radius": r(1, 3, 7), "circle-color": paper, "circle-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0, 7, 0.85],
      "circle-stroke-color": open, "circle-stroke-width": r(0.7, 1.4, 2), "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.55, 7, 1]}});
  map.addLayer({id: "fit", type: "circle", source: "sites", filter: ["==", ["get", "v"], 1],
    paint: {"circle-radius": ["interpolate", ["linear"], ["zoom"], 3, ["case", top, 3.8, 2.6], 8, ["case", top, 6.5, 4.6], 14, ["case", top, 11, 8]], "circle-color": fit, "circle-stroke-color": paper, "circle-stroke-width": r(0.6, 1, 1.5)}});
  map.addLayer({id: "plain", type: "circle", source: "sites", filter: ["==", ["get", "v"], 4],
    paint: {"circle-radius": r(1.2, 2.8, 6), "circle-color": tone("--ink-3"), "circle-opacity": 0.75, "circle-stroke-color": paper, "circle-stroke-width": r(0, 0.6, 1.2)}});
  map.addSource("focus", {type: "geojson", data: {type: "FeatureCollection", features: []}});
  map.addLayer({id: "focus-halo", type: "circle", source: "focus", paint: {"circle-radius": 15, "circle-color": "transparent", "circle-stroke-color": paper, "circle-stroke-width": 5}});
  map.addLayer({id: "focus", type: "circle", source: "focus", paint: {"circle-radius": 15, "circle-color": "transparent", "circle-stroke-color": ink, "circle-stroke-width": 2.5}});
  layers.add();
}

async function start() {
  const [style, g] = await Promise.all([baseStyle(), data.geo()]);
  geo = g;
  try {
    map = new GLMap({container: "map", style, bounds: US, fitBoundsOptions: {padding: 24}, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 18});
    map.touchZoomRotate.disableRotation();
    map.addControl(new AttributionControl({compact: true}), "bottom-right");
    map.addControl(new NavigationControl({showCompass: false}), "bottom-right");
    layers = createLayers({map, tone, host: document.querySelector(".mapwrap")});
    await new Promise(resolve => map.once("load", resolve));
    addLayers();
  } catch (err) {                                      // leave an empty box for another try
    map?.remove(); map = null;
    document.querySelector(".mapwrap .layers")?.remove();
    document.getElementById("map").replaceChildren();
    throw err;
  }
  document.getElementById("maphint").hidden = true;
  document.getElementById("mapctl").hidden = false;
  for (const layer of ["fit", "open", "out", "plain"]) {
    map.on("click", layer, e => openPopup(e.features[0].properties.i));
    map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
  }
  map.on("click", e => {                               // a site dot under the pointer wins over a layer
    if (map.queryRenderedFeatures(e.point, {layers: ["fit", "open", "out", "plain"]}).length) return;
    const hit = layers.at(e.point);
    if (hit) showPopup(e.lngLat, h("div", hit.url ? h("a", {href: hit.url, target: "_blank", rel: "noopener"}, hit.title) : h("b", hit.title), hit.detail ? h("p", hit.detail) : null));
  });
  map.on("moveend", paintAerial);
  document.getElementById("mapctl").addEventListener("click", e => {
    const b = e.target.closest("button[data-base]");
    if (b) setBase(b.dataset.base);
  });
  new ResizeObserver(() => map.resize()).observe(document.getElementById("map"));
  window.__map = map;
}

// NAIP has no Alaska, Guam or Northern Marianas; the USGS basemap does.
function paintAerial(at) {
  const {lat, lng} = at?.lat === undefined ? map.getCenter() : at, usgs = lat > 50.5 || lng > 100;
  for (const [id, mine] of [["aerial", !usgs], ["aerial-usgs", usgs]]) {
    const want = base === "aerial" && mine ? "visible" : "none";
    if (map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== want) map.setLayoutProperty(id, "visibility", want);
  }
}
function setBase(next, at) {
  base = next;
  paintAerial(at);
  document.querySelectorAll("#mapctl button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.base === base)));
  if (base === "aerial" && map.getZoom() < 10.5) map.easeTo({zoom: 11});
}

async function openPopup(i) {
  const [idx, m] = await Promise.all([data.index(), data.manifest()]);
  const label = m.programs.find(p => p.key === geo.program[i])?.label || "";
  const node = h("div", h("a", {href: siteHash(idx.id[i], shown?.use)}, idx.n[i]), h("p", [idx.c[i], geo.state[i]].filter(Boolean).join(", ")), h("p", label));
  showPopup([geo.lon[i], geo.lat[i]], node);
}
function showPopup(at, node) {
  popup?.remove();
  popup = new Popup({closeButton: false, offset: 10, maxWidth: "280px"}).setLngLat(at).setDOMContent(node).addTo(map);
}

function features(verdict) {                       // no verdicts: every site as a plain dot
  const out = [], n = geo.lat.length;
  for (let i = 0; i < n; i++) {
    const v = verdict ? verdict[i] & 3 : 4;
    if (!v) continue;
    out.push({type: "Feature", geometry: {type: "Point", coordinates: [geo.lon[i], geo.lat[i]]}, properties: {i, v, t: verdict ? verdict[i] >> 7 : 0}});
  }
  return {type: "FeatureCollection", features: out};
}

function legend(want) {
  const el = document.getElementById("legend");
  el.hidden = false;
  mount(el, h("li", h("b", want.label)),
    h("li", h("i.key.fit"), "Fits", h("span.num", num(want.counts.fit))),
    h("li", h("i.key.open"), "Needs evidence", h("span.num", num(want.counts.open))),
    h("li", h("i.key.out"), "Ruled out", h("span.num", num(want.counts.out))));
}

async function showUse(want) {
  const verdict = want.verdict || await data.verdicts(want.use);
  if (shown !== want) return;
  const fc = features(verdict);
  map.getSource("sites").setData(fc);
  painted = want.verdict ? null : want.use;
  map.getSource("focus").setData({type: "FeatureCollection", features: []});
  legend(want);
  layers.outline(null);
  popup?.remove();
  if (want.state) {
    let b = [180, 90, -180, -90], any = false;
    for (const f of fc.features) { if (f.properties.v === 3) continue; const [x, y] = f.geometry.coordinates; any = true; b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; }
    if (any) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], {padding: 60, maxZoom: 11, duration: 600});
  } else if (want.reset !== false) map.fitBounds(US, {padding: 24, duration: 600});
}

// On a site page the dots show the use you came from, or every site as a plain dot.
let painted = null;
async function paintFor(want) {
  const key = want.use || "plain";
  if (painted === key) return;
  const el = document.getElementById("legend");
  if (want.use) {
    const [verdict, m] = await Promise.all([data.verdicts(want.use), data.manifest()]);
    if (shown !== want) return;
    const u = m.uses.find(x => x.key === want.use);
    map.getSource("sites").setData(features(verdict));
    legend({label: u.label, counts: u.counts});
  } else {
    map.getSource("sites").setData(features(null));
    el.hidden = false;
    mount(el, h("li", h("i.key.out"), "Other sites in the atlas"));
  }
  painted = key;
}

function showSite(want) {
  paintFor(want).catch(console.error);
  map.getSource("focus").setData({type: "FeatureCollection", features: [{type: "Feature", geometry: {type: "Point", coordinates: [want.lon, want.lat]}, properties: {}}]});
  popup?.remove();
  const metres = data.frameMetres(want.acres);
  const zoom = Math.max(10.5, Math.min(16.5, Math.log2(40075016 * Math.cos(want.lat * Math.PI / 180) / (metres * 2.2)) - 1));
  layers.outline(want.id, want.program);
  if (data.aerialSource(want.state)) setBase("aerial", {lat: want.lat, lng: want.lon});
  map.flyTo({center: [want.lon, want.lat], zoom, duration: 900, essential: false});
}

export const api = {
  async show(want) {
    shown = want;
    starting = starting || start().catch(err => { starting = null; throw err; });
    await starting;                                    // also waits when a second call arrives mid-load
    if (shown !== want) return;
    map.resize();
    if (want.kind === "site") {
      showSite(want);
    } else await showUse(want);
  },
  hover() {},
  async retheme() {
    if (!map) return;
    const keep = shown;
    map.setStyle(await baseStyle());
    map.once("styledata", () => { addLayers(); painted = null; if (keep) { shown = null; api.show({...keep, reset: false}); } });
  },
};
