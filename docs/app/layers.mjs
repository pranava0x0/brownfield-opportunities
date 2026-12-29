// Reference layers a reader can switch on over the map: power lines, substations, rail, flood
// zones, protected land, recorded boundaries, plants and projects.
//
// Nothing here is fetched until its switch is on. Agency layers are read live from the public
// feature service that publishes them, one map cell at a time (the usual web map grid), so a view
// asks for a handful of small answers and never for a national file. Each source is asked for less
// detail when the map is zoomed out: `where(z)` narrows it and shapes are simplified to one pixel.
// Substations and the curated plants have no such service and come from small files of our own.
//
// The top half is plain data and functions, tested in Node. createLayers() at the end draws.
import * as data from "./data.mjs";
import {h, mount, isWebUrl, num} from "./ui.mjs";

const HIFLD = "https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0";
const RAIL = "https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_North_American_Rail_Network_Lines/FeatureServer/0";
const FLOOD = "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28";
const PADUS = "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Protection_Status_by_GAP_Status_Code/FeatureServer/0";
const NPL = "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0";
const FUDS = "https://services7.arcgis.com/n1YM8pTrFmm7L4hs/arcgis/rest/services/fuds/FeatureServer/4";
const BASES = "https://services.arcgis.com/hRUr1F8lE8Jq2uJo/arcgis/rest/services/milbases/FeatureServer/0";

const clean = s => { const t = String(s ?? "").trim(); return t && !/^(unknown|not available|null|-999999)$/i.test(t) ? t : null; };
const kv = p => p.VOLTAGE > 0 ? `${num(p.VOLTAGE)} kV` : "Voltage not on record";
/** Lowest voltage drawn at a zoom: the long-distance grid first, then everything on record. */
export const minKv = z => z < 5 ? 500 : z < 6 ? 345 : z < 7 ? 230 : 0;

// from: lowest map zoom that shows the layer. cap: finest cell size asked for.
// parts: [{url, where(z), fields, name(props) -> [title, detail]}]   or   file: () -> GeoJSON features
export const LAYERS = [
  {key: "power", label: "Power lines", tone: "--ly-power", draw: "line", from: 0, cap: 9, credit: "Power lines: HIFLD", note: z => z < 7 ? `${minKv(z)} kV and up. Zoom in for the rest` : "Thicker is higher voltage",
    parts: [{url: HIFLD, where: z => z < 7 ? `VOLTAGE>=${minKv(z)}` : "1=1", fields: ["VOLTAGE", "OWNER"], name: p => [`${kv(p)} power line`, clean(p.OWNER)]}]},
  {key: "substations", label: "Substations, 100 kV and up", tone: "--ly-power", draw: "square", from: 5, credit: "Substations: OpenStreetMap contributors",
    file: async () => (await data.mapSubstations()).rows.map(([x, y, v]) => point([x, y], {VOLTAGE: v, t: `${num(v)} kV substation`}))},
  {key: "rail", label: "Rail lines", tone: "--ly-rail", draw: "dash", from: 8, cap: 10, credit: "Rail: FRA", note: z => z < 9 ? "Main lines. Zoom in for industrial track" : null,
    parts: [{url: RAIL, where: z => z < 9 ? "COUNTRY='US' AND NET='M'" : "COUNTRY='US' AND NET IN ('M','I')", fields: ["RROWNER1", "NET"], name: p => [p.NET === "I" ? "Industrial track" : "Main rail line", clean(p.RROWNER1) && `Owner ${p.RROWNER1}`]}]},
  {key: "flood", label: "FEMA flood zones", tone: "--ly-flood", draw: "area", from: 11, cap: 13, credit: "Flood zones: FEMA",
    parts: [{url: FLOOD, where: () => "SFHA_TF='T'", fields: ["FLD_ZONE"], name: p => [`Flood zone ${p.FLD_ZONE}`, "At least a 1% chance of flooding each year"]}]},
  {key: "protected", label: "Protected land", tone: "--ly-land", draw: "area", from: 8, cap: 10, credit: "Protected land: USGS PAD-US",
    parts: [{url: PADUS, where: () => "GAP_Sts IN ('1','2')", fields: ["Unit_Nm", "MngNm_Desc"], name: p => [clean(p.Unit_Nm) || "Protected land", clean(p.MngNm_Desc)]}]},
  {key: "bounds", label: "Site boundaries on record", tone: "--ly-bound", draw: "outline", from: 7, cap: 11, credit: "Boundaries: EPA, Army Corps, Defense Department", note: () => "Superfund, former defense sites, closed bases",
    parts: [{url: NPL, where: () => "1=1", fields: ["EPA_ID", "SITE_NAME"], name: p => [clean(p.SITE_NAME) || p.EPA_ID, "Superfund boundary, EPA"]},
      {url: FUDS, where: () => "1=1", fields: ["DODFUDSPROPERTYIDPK", "FEATURENAME"], name: p => [clean(p.FEATURENAME) || p.DODFUDSPROPERTYIDPK, "Former defense site boundary, Army Corps"]},
      {url: BASES, where: () => "BRAC_SITE='YES'", fields: ["SITE_NAME"], name: p => [clean(p.SITE_NAME) || "Closed base", "Closed base boundary, Defense Department"]}]},
  {key: "plants", label: "Plants and shipyards", tone: "--ly-plant", draw: "diamond", from: 0, file: () => places("plants")},
  {key: "nickel", label: "Nickel supply chain", tone: "--ly-nickel", draw: "diamond", from: 0, file: () => places("nickel")},
  {key: "projects", label: "Announced projects", tone: "--ly-project", draw: "diamond", from: 0, note: () => "Data centers, microreactors, federal land offers", file: () => places("projects")},
];

const point = (at, properties) => ({type: "Feature", geometry: {type: "Point", coordinates: at}, properties});
const places = async kind => (await data.places()).places.filter(p => p.k === kind).map(p => point(p.at, {t: p.t, d: p.d || "", u: p.u || ""}));

// ---- cells ------------------------------------------------------------------------
const col = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const row = (lat, z) => { const r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180; return Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z); };
const lonOf = (x, z) => x / 2 ** z * 360 - 180;
const latOf = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;

/** The grid cells that cover a view: [west, south, east, north] at a map zoom, never finer than `cap`. */
export function cellsFor([w, s, e, n], zoom, cap) {
  const z = Math.max(0, Math.min(cap, Math.floor(zoom))), last = 2 ** z - 1, out = [];
  const clip = v => Math.max(0, Math.min(last, v));
  for (let y = clip(row(n, z)); y <= clip(row(s, z)); y++) for (let x = clip(col(w, z)); x <= clip(col(e, z)); x++) out.push({z, x, y});
  return out;
}
/** The address that returns one cell of a source as GeoJSON, simplified to about a pixel. */
export function cellUrl(part, {z, x, y}) {
  const box = [lonOf(x, z), latOf(y + 1, z), lonOf(x + 1, z), latOf(y, z)].map(v => +v.toFixed(6)).join(",");
  return `${part.url}/query?${new URLSearchParams({where: part.where(z), geometry: box, geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326",
    spatialRel: "esriSpatialRelIntersects", outFields: part.fields.join(","), geometryPrecision: "5", maxAllowableOffset: (360 / 2 ** z / 512).toFixed(6), f: "geojson"})}`;
}
/** Reads an ArcGIS answer. A failure arrives with status 200 and an `error` object. */
export function readAnswer(body, part) {
  if (body?.error || !Array.isArray(body?.features)) throw new Error(`Layer query failed: ${body?.error?.message || "no features in the answer"}`);
  const features = body.features.filter(f => f.geometry).map(f => {
    const [t, d] = part.name(f.properties || {});
    return {type: "Feature", geometry: f.geometry, properties: {VOLTAGE: f.properties?.VOLTAGE > 0 ? f.properties.VOLTAGE : 0, t, d: d || ""}, key: keyOf(f)};
  });
  return {features, partial: Boolean(body.exceededTransferLimit || body.properties?.exceededTransferLimit)};
}
// A shape that crosses a cell edge arrives with both cells. Not every service sends an id, so
// the title and the outer coordinates stand in for one.
function keyOf(f) {
  if (f.id !== undefined && f.id !== null) return `#${f.id}`;
  const flat = f.geometry.coordinates.flat(Infinity);
  return `${flat.length}:${flat.slice(0, 4)}:${flat.slice(-4)}`;
}
export function mergeCells(answers) {
  const seen = new Set(), out = [];
  for (const a of answers) for (const f of a.features) { if (seen.has(f.key)) continue; seen.add(f.key); out.push(f); }
  return out;
}

/** The query for one site's recorded boundary, or null when its program publishes none. */
export function boundaryUrl(id, program) {
  const ask = (url, where) => `${url}/query?${new URLSearchParams({where, outFields: "", outSR: "4326", geometryPrecision: "5", maxAllowableOffset: "0.00005", f: "geojson"})}`;
  if (program === "superfund" && /^[A-Z0-9]{12}$/.test(id)) return ask(NPL, `EPA_ID='${id}'`);
  if (program === "fuds" && /^FUDS-[A-Z0-9]+$/.test(id)) return ask(FUDS, `DODFUDSPROPERTYIDPK='${id.slice(5)}'`);
  if (program === "brac" && /^BRAC-\d+$/.test(id)) return ask(BASES, `OBJECTID=${id.slice(5)}`);
  return null;
}

// ---- drawing ----------------------------------------------------------------------
const KEEP = 240;                       // answers kept in memory, newest last
const AT_ONCE = 4;                      // requests in flight
const RETRY_MS = 2000;                  // FEMA drops an answer now and then; ask once more, later
const EMPTY = {type: "FeatureCollection", features: []};
const src = key => `ref-${key}`;

/** A small filled shape as a map image, so a plant never looks like a site. */
function shape(kind, fill, edge) {
  const n = 28, c = Object.assign(document.createElement("canvas"), {width: n, height: n}), g = c.getContext("2d");
  g.beginPath();
  if (kind === "square") g.rect(6, 6, n - 12, n - 12); else { g.moveTo(n / 2, 2); g.lineTo(n - 2, n / 2); g.lineTo(n / 2, n - 2); g.lineTo(2, n / 2); g.closePath(); }
  g.fillStyle = fill; g.fill(); g.lineWidth = 3; g.strokeStyle = edge; g.stroke();
  return g.getImageData(0, 0, n, n);
}

export function createLayers({map, tone, host}) {
  const on = new Set(), answers = new Map(), status = new Map(), parts = new Map();
  let waiting = [], busy = 0, outlined = null;

  // One request at a time per slot; the newest view goes first and views already left are dropped.
  function pump() {
    while (busy < AT_ONCE && waiting.length) {
      const job = waiting.shift();
      busy++;
      fetch(job.url).then(r => { if (!r.ok) throw new Error(`Layer returned ${r.status}`); return r.json(); })
        .then(body => job.done(readAnswer(body, job.part)))
        .catch(err => { if (job.again) job.fail(err); else { job.again = true; setTimeout(() => { waiting.push(job); pump(); }, RETRY_MS); } })
        .finally(() => { busy--; pump(); });
    }
  }
  function ask(layer, part, cell) {
    const url = cellUrl(part, cell);
    if (answers.has(url)) { const kept = answers.get(url); answers.delete(url); answers.set(url, kept); return kept; }
    const promise = new Promise((done, fail) => waiting.push({url, part, done, fail, layer: layer.key}));
    answers.set(url, promise);
    promise.catch(() => { if (answers.get(url) === promise) answers.delete(url); });      // a failed cell can be asked for again
    while (answers.size > KEEP) answers.delete(answers.keys().next().value);
    return promise;
  }

  const say = (key, text) => { status.set(key, text); const el = parts.get(key)?.note; if (el) { el.textContent = text || ""; el.hidden = !text; } };
  async function refresh(layer) {
    if (!on.has(layer.key)) return;
    const z = map.getZoom(), turn = (layer.turn = (layer.turn || 0) + 1), current = () => layer.turn === turn && on.has(layer.key) && map.getSource(src(layer.key));
    if (z < layer.from) { say(layer.key, "Zoom in to see this"); map.getSource(src(layer.key))?.setData(EMPTY); return; }
    try {
      let features, partial = false;
      if (layer.file) {
        if (layer.drawn && layer.drawn === map.getSource(src(layer.key))) { say(layer.key, layer.note?.(z)); return; }
        say(layer.key, "Loading");
        features = await layer.file();
      } else {
        const b = map.getBounds(), cells = cellsFor([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], z, layer.cap);
        // Requests queued for a view the reader has left are not worth sending.
        waiting = waiting.filter(j => { if (j.layer !== layer.key) return true; answers.delete(j.url); j.fail(new Error("view changed")); return false; });
        say(layer.key, "Loading");
        const got = layer.parts.flatMap(part => cells.map(cell => ask(layer, part, cell)));
        pump();
        const settled = await Promise.allSettled(got);
        if (!current()) return;
        const ok = settled.filter(x => x.status === "fulfilled").map(x => x.value);
        if (ok.length < settled.length) throw Object.assign(new Error("some cells failed"), {features: mergeCells(ok)});
        features = mergeCells(ok); partial = ok.some(a => a.partial);
      }
      if (!current()) return;
      const target = map.getSource(src(layer.key));
      target.setData({type: "FeatureCollection", features});
      if (layer.file) layer.drawn = target;
      say(layer.key, partial ? "Too many to draw here. Zoom in for all of them" : features.length ? layer.note?.(z) : "None in this view");
    } catch (err) {
      if (!current()) return;
      console.error(err);
      if (err.features) map.getSource(src(layer.key)).setData({type: "FeatureCollection", features: err.features});
      say(layer.key, "Part of this layer did not load. Move the map to try again");
    }
  }
  const refreshAll = () => LAYERS.forEach(l => { refresh(l); });

  // A hidden layer costs nothing to draw, and the map credits only the sources it is drawing.
  function visible(l) {
    for (const id of [src(l.key), `${src(l.key)}-fill`]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on.has(l.key) ? "visible" : "none");
  }

  function add() {                      // called on first draw and again after a theme change
    const paper = tone("--paper"), before = map.getLayer("out") ? "out" : undefined;
    for (const l of LAYERS) {
      const id = src(l.key), color = tone(l.tone);
      map.addSource(id, {type: "geojson", data: EMPTY, ...(l.credit && {attribution: l.credit})});
      const z = (...stops) => ["interpolate", ["linear"], ["zoom"], ...stops];
      if (l.draw === "area" || l.draw === "outline") {
        map.addLayer({id: `${id}-fill`, type: "fill", source: id, paint: {"fill-color": color, "fill-opacity": l.draw === "area" ? 0.28 : 0.1}}, before);
        map.addLayer({id, type: "line", source: id, paint: {"line-color": color, "line-width": l.draw === "area" ? 0.8 : 1.8}}, before);
      } else if (l.draw === "line") {
        const wide = ["step", ["get", "VOLTAGE"], 0.9, 230, 1.7, 345, 2.6, 500, 3.4];
        map.addLayer({id, type: "line", source: id, layout: {"line-cap": "round"}, paint: {"line-color": color, "line-width": z(3, ["*", 0.4, wide], 8, wide, 14, ["*", 1.6, wide])}}, before);
      } else if (l.draw === "dash") {
        map.addLayer({id, type: "line", source: id, paint: {"line-color": color, "line-width": z(8, 1.2, 14, 2.6), "line-dasharray": [3, 1.4]}}, before);
      } else {
        const image = `${id}-icon`;
        if (map.hasImage(image)) map.removeImage(image);
        map.addImage(image, shape(l.draw, color, paper), {pixelRatio: 2});
        map.addLayer({id, type: "symbol", source: id, layout: {"icon-image": image, "icon-allow-overlap": true, "icon-size": l.draw === "square" ? z(5, 0.35, 9, 0.7, 14, 1.2) : z(3, 0.8, 8, 1.1)}}, l.draw === "square" ? before : undefined);
      }
      visible(l);
    }
    map.addSource("site-outline", {type: "geojson", data: outlined?.shape || EMPTY});
    map.addLayer({id: "site-outline-edge", type: "line", source: "site-outline", paint: {"line-color": paper, "line-width": 5, "line-opacity": 0.8}}, before);
    map.addLayer({id: "site-outline", type: "line", source: "site-outline", paint: {"line-color": tone("--ly-bound"), "line-width": 2.4}}, before);
    refreshAll();
  }

  /** Draws one site's recorded boundary, or clears it. */
  async function outline(id, program) {
    if (outlined?.id === id) return;
    const mine = outlined = {id, shape: null};
    map.getSource("site-outline")?.setData(EMPTY);
    const url = id && boundaryUrl(id, program);
    if (!url) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Boundary returned ${res.status}`);
      const got = readAnswer(await res.json(), {name: () => ["", ""]});
      if (outlined !== mine) return;
      mine.shape = {type: "FeatureCollection", features: got.features};
      map.getSource("site-outline")?.setData(mine.shape);
    } catch (err) { console.error(err); }                    // the photograph and the point still show
  }

  /** What is under the pointer in a layer that is on: {title, detail, url}, or null. */
  function at(p) {
    const ids = LAYERS.filter(l => on.has(l.key)).flatMap(l => l.draw === "area" || l.draw === "outline" ? [`${src(l.key)}-fill`] : [src(l.key)]).filter(id => map.getLayer(id));
    if (!ids.length) return null;
    const hit = map.queryRenderedFeatures([[p.x - 5, p.y - 5], [p.x + 5, p.y + 5]], {layers: ids})[0];
    return hit ? {title: hit.properties.t, detail: hit.properties.d, url: isWebUrl(hit.properties.u) ? hit.properties.u : null} : null;
  }

  // ---- the panel: one real button per layer ----
  function toggle(l) {
    const next = !on.has(l.key);
    if (next) on.add(l.key); else on.delete(l.key);
    parts.get(l.key).button.setAttribute("aria-pressed", String(next));
    if (map.getSource(src(l.key))) visible(l);
    if (next) refresh(l); else say(l.key, null);
    count();
  }
  const list = h("ul", LAYERS.map(l => {
    const note = h("small", {hidden: true, "aria-live": "polite"});
    const button = h("button", {type: "button", "aria-pressed": "false", "data-layer": l.key, onclick: () => toggle(l)},
      h(`i.swatch.${l.draw}`, {style: {"--c": `var(${l.tone})`}, "aria-hidden": "true"}), h("span", l.label, note));
    parts.set(l.key, {button, note});
    return h("li", button);
  }));
  const panel = h(".layerlist", {id: "layerlist", role: "group", "aria-label": "Map layers", hidden: true}, list);
  const opener = h("button", {type: "button", "aria-expanded": "false", "aria-controls": "layerlist", onclick: () => show(panel.hidden)}, "Layers");
  const show = open => { panel.hidden = !open; opener.setAttribute("aria-expanded", String(open)); };
  const count = () => mount(opener, on.size ? `Layers (${on.size})` : "Layers");
  const box = h(".layers", opener, panel);
  box.addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden) { show(false); opener.focus(); } });
  host.append(box);
  map.on("moveend", refreshAll);

  return {add, outline, at};
}
