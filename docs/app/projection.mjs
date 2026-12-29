// Map projections for the small SVG maps in usmap.mjs. Plain functions, tested in Node.
const rad = Math.PI / 180;
/** Albers equal-area cone, scaled and placed on the 960 by 600 sheet. */
function albers(lat1, lat2, lat0, lon0, scale, x0, y0) {
  const n = (Math.sin(lat1 * rad) + Math.sin(lat2 * rad)) / 2, c = Math.cos(lat1 * rad) ** 2 + 2 * n * Math.sin(lat1 * rad);
  const rho = lat => Math.sqrt(c - 2 * n * Math.sin(lat * rad)) / n, r0 = rho(lat0);
  return (lon, lat) => { const t = n * ((lon - lon0 + 540) % 360 - 180) * rad, r = rho(lat); return [x0 + scale * r * Math.sin(t), y0 - scale * (r0 - r * Math.cos(t))]; };
}
const MAIN = albers(29.5, 45.5, 38, -96, 1240, 470, 300);
const ALASKA = albers(55, 65, 63, -153, 420, 130, 510), HAWAII = albers(8, 18, 20.6, -157.5, 1240, 330, 555), PUERTO_RICO = albers(8, 18, 18.2, -66.4, 1240, 850, 560);
/** Where a place falls on the sheet, or null for the Pacific territories, which it leaves out. */
export function project(lon, lat) {
  if (lat > 50 && (lon < -129 || lon > 170)) return ALASKA(lon, lat);
  if (lat > 17 && lat < 30 && lon < -150) return HAWAII(lon, lat);
  if (lat > 17 && lat < 19 && lon > -68 && lon < -64) return PUERTO_RICO(lon, lat);
  if (lat > 24 && lat < 50 && lon > -125.5 && lon < -66) return MAIN(lon, lat);
  return null;
}
const rings = g => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flat();
export const pathOf = (g, at) => rings(g).map(ring => "M" + ring.map(p => at(...p)).map(p => p && p.map(v => v.toFixed(1)).join(" ")).filter(Boolean).join("L") + "Z").join("");

/** A state outline that fits a square, with the site as a dot. Null where there is no outline. */
export function locatorShape(fc, name, lon, lat, size = 96, pad = 6) {
  const state = fc.features.find(f => f.properties.name === name);
  if (!state) return null;
  const turn = x => x > 0 ? x - 360 : x;            // the Aleutians cross the date line
  const pts = rings(state.geometry).flat(), ys = pts.map(p => p[1]), mid = (Math.min(...ys) + Math.max(...ys)) / 2, k = Math.cos(mid * rad);
  const xs = pts.map(p => turn(p[0]) * k), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = (size - 2 * pad) / Math.max(x1 - x0, y1 - y0), dx = (size - s * (x1 - x0)) / 2, dy = (size - s * (y1 - y0)) / 2;
  const at = (x, y) => [dx + s * (turn(x) * k - x0), dy + s * (y1 - y)];
  return {d: pathOf(state.geometry, at), dot: at(lon, lat)};
}
