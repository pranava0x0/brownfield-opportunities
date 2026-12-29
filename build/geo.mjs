// Distance and containment primitives plus a uniform lat/lon grid index over
// typed arrays. Units: degrees in, statute miles out.
//
// Nearest-feature search uses a local equirectangular projection (at the query
// latitude) to discard candidates cheaply, then measures the survivors with
// haversine. The projection never decides a reported distance.

export const EARTH_MI = 3958.7613;
const RAD = Math.PI / 180;
export const MI_PER_DEG = EARTH_MI * RAD;
// Within LOCAL_MI and below 72° latitude the projection is off by under 10%, so
// a candidate whose projected distance exceeds PRUNE x the best cannot win.
const LOCAL_MI = 100;
const PRUNE2 = 1.15 ** 2;
const TIE_MI = 1e-9;

export const wrapLon = d => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);

export function haversineMi(lat1, lon1, lat2, lon2) {
  const s1 = Math.sin((lat2 - lat1) * RAD / 2), s2 = Math.sin((lon2 - lon1) * RAD / 2);
  const h = s1 * s1 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * s2 * s2;
  return 2 * EARTH_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Position (0..1) of the closest point on segment a-b in a local plane centred
// on the query, where one degree of longitude is `k` times one of latitude.
function closestT(ax, ay, bx, by, k) {
  const X = ax * k, dx = (bx - ax) * k, dy = by - ay, len2 = dx * dx + dy * dy;
  if (len2 === 0) return 0;
  const t = -(X * dx + ay * dy) / len2;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Miles from a point to a segment drawn straight in lat/lon. */
export function pointSegmentMi(lat, lon, aLat, aLon, bLat, bLon) {
  const ax = wrapLon(aLon - lon), bx = ax + wrapLon(bLon - aLon);
  const ay = aLat - lat, by = bLat - lat;
  let t = closestT(ax, ay, bx, by, Math.cos(lat * RAD));
  // Second pass at the mean latitude: keeps `t` right for far, slanted segments.
  t = closestT(ax, ay, bx, by, Math.cos((lat + (ay + t * (by - ay)) / 2) * RAD));
  return haversineMi(lat, lon, lat + ay + t * (by - ay), lon + ax + t * (bx - ax));
}

/** Even-odd containment over every ring of a (multipart, holed) ESRI polygon. */
export function pointInRings(lon, lat, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export const validCoord = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
  && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

// Growable Float64/Int32 buffers: layers run to millions of vertices.
class Buf {
  constructor(Type) { this.Type = Type; this.a = new Type(1024); this.n = 0; }
  push(v) {
    if (this.n === this.a.length) { const b = new this.Type(this.n * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  }
  done() { this.a = this.a.slice(0, this.n); return this.a; }
}

// Items bucketed by grid cell (compressed rows: cell c holds items[start[c]..start[c+1])).
class Grid {
  constructor(cell) { this.cell = cell; this.rows = Math.ceil(180 / cell); this.cols = Math.ceil(360 / cell); }
  row(lat) { return Math.min(this.rows - 1, Math.max(0, Math.floor((lat + 90) / this.cell))); }
  col(lon) { return Math.min(this.cols - 1, Math.max(0, Math.floor((lon + 180) / this.cell))); }

  // cellsOf(i, visit) calls visit(cellIndex) for every cell item i touches.
  build(n, cellsOf) {
    const start = new Int32Array(this.rows * this.cols + 1);
    for (let i = 0; i < n; i++) cellsOf(i, c => { start[c + 1]++; });
    for (let c = 0; c < start.length - 1; c++) start[c + 1] += start[c];
    const fill = start.slice(), items = new Int32Array(start[start.length - 1]);
    for (let i = 0; i < n; i++) cellsOf(i, c => { items[fill[c]++] = i; });
    this.start = start; this.items = items;
  }

  // Visit items ring by ring outward. visit(item) may lower limit() as better
  // hits arrive; stop once nothing outside the visited block can be closer.
  search(lat, lon, limit, visit) {
    const {cell, rows, cols, start, items} = this;
    const r0 = this.row(lat), c0 = this.col(lon), cosLat = Math.cos(lat * RAD);
    const bucket = (r, c) => {
      const k = r * cols + ((c % cols) + cols) % cols;
      for (let i = start[k]; i < start[k + 1]; i++) visit(items[i]);
    };
    for (let ring = 0; ; ring++) {
      const wide = 2 * ring + 1 >= cols, half = wide ? Math.floor(cols / 2) : ring;
      for (let r = Math.max(0, r0 - ring); r <= Math.min(rows - 1, r0 + ring); r++) {
        if (Math.abs(r - r0) === ring || wide) for (let c = c0 - half; c <= c0 + half; c++) bucket(r, c);
        else { bucket(r, c0 - ring); bucket(r, c0 + ring); }
      }
      if (wide) return;
      // Lower bound on the distance to any unvisited cell: across the block's
      // north/south edges, or to the meridian at its nearer east/west edge.
      const south = lat - ((r0 - ring) * cell - 90), north = (r0 + ring + 1) * cell - 90 - lat;
      const west = lon - ((c0 - ring) * cell - 180), east = (c0 + ring + 1) * cell - 180 - lon;
      const dLon = Math.min(west, east, 90);
      const bound = Math.min(Math.min(south, north) * MI_PER_DEG, EARTH_MI * Math.asin(cosLat * Math.sin(dLon * RAD)));
      if (bound > limit()) return;
    }
  }
}

/** Nearest-line index. addPath() per part, then build(), then nearest(). */
export class SegmentIndex {
  constructor(cell = 0.25) { this.grid = new Grid(cell); this.lat = new Buf(Float64Array); this.lon = new Buf(Float64Array); this.seg = new Buf(Int32Array); this.feat = new Buf(Int32Array); }

  /** path = [[lon, lat], ...]; feat = the caller's feature number. */
  addPath(path, feat) {
    let prev = false;
    for (const [lon, lat] of path) {
      if (!validCoord(lat, lon)) { prev = false; continue; }
      if (prev) { this.seg.push(this.lat.n - 1); this.feat.push(feat); }
      this.lat.push(lat); this.lon.push(lon); prev = true;
    }
  }

  build() {
    const lat = this.lat = this.lat.done(), lon = this.lon = this.lon.done();
    const seg = this.seg = this.seg.done(); this.feat = this.feat.done();
    const {grid} = this;
    grid.build(seg.length, (i, visit) => {
      const v = seg[i], a = grid.col(lon[v]), b = grid.col(lon[v + 1]);
      const r1 = Math.max(grid.row(lat[v]), grid.row(lat[v + 1]));
      let c0 = Math.min(a, b), c1 = Math.max(a, b);
      if (Math.abs(lon[v] - lon[v + 1]) > 180) { [c0, c1] = [c1, c0 + grid.cols]; } // crossing the antimeridian: do not fill the whole row
      for (let r = Math.min(grid.row(lat[v]), grid.row(lat[v + 1])); r <= r1; r++) for (let c = c0; c <= c1; c++) visit(r * grid.cols + c % grid.cols);
    });
    this.stamp = new Int32Array(seg.length); this.tick = 0;
    return this;
  }

  get size() { return this.seg.length; }

  /** Nearest feature within maxMi for which accept(feat) holds: {mi, feat} or null. */
  nearest(qLat, qLon, {maxMi = LOCAL_MI, accept = null} = {}) {
    if (!validCoord(qLat, qLon)) return null;
    // Past LOCAL_MI the prune factor is not safe, so far searches scan everything.
    const near = this.#search(qLat, qLon, Math.min(maxMi, LOCAL_MI), accept);
    if (near || maxMi <= LOCAL_MI) return near;
    let mi = maxMi, best = -1;
    for (let i = 0; i < this.seg.length; i++) {
      if (accept && !accept(this.feat[i])) continue;
      const d = this.#exact(qLat, qLon, i);
      if (d < mi) { mi = d; best = this.feat[i]; }
    }
    return best < 0 ? null : {mi, feat: best};
  }

  #exact(qLat, qLon, i) {
    const v = this.seg[i];
    return pointSegmentMi(qLat, qLon, this.lat[v], this.lon[v], this.lat[v + 1], this.lon[v + 1]);
  }

  #search(qLat, qLon, maxMi, accept) {
    const {lat, lon, seg, feat, stamp} = this, tick = ++this.tick, k = Math.cos(qLat * RAD);
    let mi = maxMi, best = -1;
    this.grid.search(qLat, qLon, () => mi, i => {
      if (stamp[i] === tick) return;
      stamp[i] = tick;
      const v = seg[i];
      const ax = wrapLon(lon[v] - qLon), bx = ax + wrapLon(lon[v + 1] - lon[v]), ay = lat[v] - qLat, by = lat[v + 1] - qLat;
      const t = closestT(ax, ay, bx, by, k), px = (ax + t * (bx - ax)) * k * MI_PER_DEG, py = (ay + t * (by - ay)) * MI_PER_DEG;
      if (px * px + py * py > mi * mi * PRUNE2 + 1e-9) return;
      if (accept && !accept(feat[i])) return;
      const d = this.#exact(qLat, qLon, i);
      // Lines often share an end vertex; the lower feature number wins a tie.
      if (d < mi - TIE_MI || (d <= mi + TIE_MI && d <= maxMi && (best < 0 || feat[i] < best))) { mi = Math.min(mi, d); best = feat[i]; }
    });
    return best < 0 ? null : {mi, feat: best};
  }
}

/** Nearest-point and sum-within-radius index over parallel lat/lon arrays. */
export class PointIndex {
  constructor(lats, lons, cell = 0.25) {
    this.lat = Float64Array.from(lats); this.lon = Float64Array.from(lons);
    this.grid = new Grid(cell);
    this.grid.build(this.lat.length, (i, visit) => {
      if (validCoord(this.lat[i], this.lon[i])) visit(this.grid.row(this.lat[i]) * this.grid.cols + this.grid.col(this.lon[i]));
    });
  }

  get size() { return this.lat.length; }

  nearest(qLat, qLon, {maxMi = Infinity, accept = null} = {}) {
    if (!validCoord(qLat, qLon)) return null;
    let mi = Math.min(maxMi, LOCAL_MI), best = -1;
    const test = i => {
      if (accept && !accept(i)) return;
      const d = haversineMi(qLat, qLon, this.lat[i], this.lon[i]);
      if (d < mi || (d === mi && (best < 0 || i < best))) { mi = d; best = i; }
    };
    this.grid.search(qLat, qLon, () => mi, test);
    if (best < 0 && maxMi > LOCAL_MI) {
      mi = maxMi;
      for (let i = 0; i < this.lat.length; i++) if (validCoord(this.lat[i], this.lon[i])) test(i);
    }
    return best < 0 ? null : {mi, feat: best};
  }

  sumWithin(qLat, qLon, radiusMi, weights) {
    let sum = 0;
    this.grid.search(qLat, qLon, () => radiusMi, i => {
      if (haversineMi(qLat, qLon, this.lat[i], this.lon[i]) <= radiusMi) sum += weights[i];
    });
    return sum;
  }
}

/** Great-circle point-to-segment distance by unit vectors. Shares no code with
 *  the index; join.mjs --verify uses it as the independent check. */
export function vectorSegmentMi(lat, lon, aLat, aLon, bLat, bLon) {
  const cq = Math.cos(lat * RAD), qx = cq * Math.cos(lon * RAD), qy = cq * Math.sin(lon * RAD), qz = Math.sin(lat * RAD);
  const ca = Math.cos(aLat * RAD), ax = ca * Math.cos(aLon * RAD), ay = ca * Math.sin(aLon * RAD), az = Math.sin(aLat * RAD);
  const cb = Math.cos(bLat * RAD), dx = cb * Math.cos(bLon * RAD) - ax, dy = cb * Math.sin(bLon * RAD) - ay, dz = Math.sin(bLat * RAD) - az;
  const len2 = dx * dx + dy * dy + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy + (qz - az) * dz) / len2)) : 0;
  const px = ax + t * dx, py = ay + t * dy, pz = az + t * dz, n = Math.sqrt(px * px + py * py + pz * pz);
  const ex = px / n - qx, ey = py / n - qy, ez = pz / n - qz;
  return 2 * EARTH_MI * Math.asin(Math.min(1, Math.sqrt(ex * ex + ey * ey + ez * ez) / 2));
}
