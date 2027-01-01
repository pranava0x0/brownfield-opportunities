// Loading. Every file is fetched once and kept; a failed fetch can be retried.
import {decode, shardOf} from "../engine/columns.mjs";

const BASE = new URL("../a/", import.meta.url);
const kept = new Map();
function once(key, load) {
  if (!kept.has(key)) kept.set(key, load().catch(err => { kept.delete(key); throw err; }));
  return kept.get(key);
}
async function fetchOk(path) {
  const res = await fetch(new URL(path, BASE));
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res;
}
export const json = path => once(path, async () => (await fetchOk(path)).json());

// .bin files are gzip streams. A host that already unpacks them is fine too.
export const bytes = path => once(path, async () => {
  const buf = new Uint8Array(await (await fetchOk(path)).arrayBuffer());
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
});

export const manifest = () => json("manifest.json");
export const rank = use => json(`rank/${use}.json`);
export const topic = group => json(`topic/${group}.json`);
export const place = state => json(`place/${state}.json`);
export const verdicts = use => bytes(`rank/${use}.bin`);
export const index = () => json("index.json");
export const imagery = () => once("imagery", () => fetchOk("../img/index.json").then(r => r.json()).catch(() => ({sites: {}})));
export const detail = id => json(`detail/${shardOf(id)}.json`).then(group => Object.hasOwn(group, id) ? group[id] : null);
export const geo = () => once("geo", async () => {
  const m = await manifest();
  return decode(await bytes("geo.bin"), m.geo.columns, m.sites);
});

export const points = () => json("points.json");
export const states = () => once("states", () => fetchOk("../data/us-states.json").then(r => r.json()));

// Aerial photo for a site: a stored chip when we have one, otherwise a request to a
// public image service for a frame sized to the site. USDA NAIP covers the lower 48 states,
// Hawaii, Puerto Rico and the Virgin Islands. The USGS basemap covers Alaska, Guam and the
// Northern Marianas. `wider` multiplies the width of the frame.
const NAIP = "https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer/exportImage";
export function frameMetres(acres) {
  const side = Number.isFinite(acres) && acres > 0 ? 2.6 * Math.sqrt(acres * 4046.86) : 900;
  return Math.max(700, Math.min(8000, side));
}
const USGS = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export";
// Request parameters for a frame of `metres` ground width around a point.
function frameQuery(lat, lon, metres, w, h) {
  const R = 6378137, rad = Math.PI / 180;
  const x = lon * rad * R, y = Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)) * R;
  const k = 1 / Math.cos(lat * rad);                       // web-mercator metres per ground metre
  const halfW = metres * k / 2, halfH = halfW * h / w;
  const bbox = [x - halfW, y - halfH, x + halfW, y + halfH].map(v => v.toFixed(1)).join(",");
  return `bbox=${bbox}&bboxSR=3857&imageSR=3857&size=${w},${h}&f=image`;
}
export function aerialUrl({lat, lon, state, acres}, {w = 560, h = 350, wider = 1, metres = frameMetres(acres)} = {}) {
  const usgs = aerialSource(state) === "usgs";
  return `${usgs ? USGS : NAIP}?${frameQuery(lat, lon, metres * wider, w, h)}&format=${usgs ? "jpg" : "jpgpng"}`;
}
// Shaded relief of the bare ground, from USGS elevation data with trees and buildings taken off. Pits, ponds,
// berms, tank dikes and capped landfills show here when a photograph hides them.
const RELIEF = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";
export const reliefUrl = ({lat, lon}, metres, {w = 560, h = 350} = {}) =>
  `${RELIEF}?${frameQuery(lat, lon, metres, w, h)}&format=jpg&renderingRule=${encodeURIComponent('{"rasterFunction":"Hillshade Gray"}')}`;
export const chipPath = id => `img/s/${id.replace(/[^A-Za-z0-9_-]/g, "_")}`;
export const aerialSource = state => ["AK", "GU", "MP"].includes(state) ? "usgs" : ["AS", "FM", "MH", "PW"].includes(state) ? null : "naip";
