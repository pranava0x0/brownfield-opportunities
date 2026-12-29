#!/usr/bin/env python3
"""Estimate how much of each site's footprint is open land.

A site's recorded boundary often traces contamination or a whole neighbourhood,
so its acreage is not land anyone could build on. For every site with a usable
area this script makes one request to each of two public services:

* Annual NLCD land cover (`computeHistograms`): 30 m pixel counts per class.
* USA Structures (`outStatistics`): building count and roof area by occupancy.

Sites and their areas come from build/corpus.mjs, so the atlas and this file agree
on which acreages to trust. Sites on the first page of any ranking are fetched
first (run `node build/atlas.mjs` beforehand), then the rest from largest down.

The footprint is EPA's own polygon for Superfund sites and an equal-area circle
around the site point for everything else. Output: docs/data/land-cover.json.

Every response is cached under data/cache/land-cover/, keyed by site id plus a
hash of the footprint and query, so a stopped run resumes where it left off:

    python3 scripts/build_land_cover.py --min-acres 5 --max-minutes 150
    python3 scripts/build_land_cover.py --max-minutes 0   # write from cache only
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import math
import re
import subprocess
import sys
import threading
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors.base import prefer_ipv4  # noqa: E402

DATA = ROOT / "docs" / "data"
RANK_DIR = ROOT / "docs" / "a" / "rank"
OUT_PATH = DATA / "land-cover.json"
CACHE_DIR = ROOT / "data" / "cache" / "land-cover"

NLCD_URL = (
    "https://di-nlcd.img.arcgis.com/arcgis/rest/services/"
    "USA_NLCD_Annual_LandCover/ImageServer"
)
STRUCTURES_URL = (
    "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/"
    "USA_Structures_View/FeatureServer/0"
)
BOUNDARY_URL = (
    "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/"
    "FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0"
)
UNION_URL = (
    "https://utility.arcgisonline.com/arcgis/rest/services/Geometry/"
    "GeometryServer/union"
)

USER_AGENT = "land-cover-research-client/1.0 (python-requests; 1.5 s between requests)"
REQUEST_DELAY_S = 1.5
REQUEST_TIMEOUT_S = 90
BACKOFF_START_S = 10.0
MAX_ATTEMPTS = 4
MAX_CONSECUTIVE_FAILURES = 10
TRANSIENT_CODES = {408, 429, 500, 502, 503, 504}
BLOCKED_CODES = {401, 403, 498, 499}

NLCD_YEAR = 2025
SQ_M_PER_ACRE = 4046.8564224
PIXEL_ACRES = 900 / SQ_M_PER_ACRE
CIRCLE_VERTICES = 64
#: Statistics queries with a 27,000-vertex filter took 32 s; the generalized
#: ring is used only as the structures filter, never for the land-cover count.
MAX_FILTER_VERTICES = 1500
#: Shares are withheld when the raster covers less than this much of the frame.
MIN_RASTER_COVERAGE = 0.5

DEVELOPED_OPEN = {21}
DEVELOPED = {22, 23, 24}
WATER_WETLAND = {11, 12, 90, 95}
FOREST = {41, 42, 43}

METHOD = (
    "open_share is 1 minus the share of 30 m Annual NLCD "
    f"{NLCD_YEAR} pixels classed low, medium or high intensity developed (22-24), "
    "open water or ice (11, 12) or wetland (90, 95); developed open space (21: lawns, parks, "
    "road margins, under 20% paved) counts as open and is also given on its own as "
    "developed_open_space_share so a stricter reading can subtract it. "
    "Building figures count every USA Structures polygon that touches the frame, and "
    "a frame marked circle is an equal-area circle around the site point, not the "
    "parcel, so its shares describe the surroundings as well as the site; open means "
    "not built, water or wetland, and says nothing about ownership, slope, "
    "contamination or availability."
)

log = logging.getLogger("land-cover")

Ring = list[list[float]]


class ServiceError(RuntimeError):
    """The service answered, but this request cannot succeed."""


class TransientError(RuntimeError):
    """Worth retrying."""


class BlockedError(RuntimeError):
    """401/403: stop asking this host."""


# --- geometry -------------------------------------------------------------


def meters_per_degree(lat: float) -> tuple[float, float]:
    """(m per degree longitude, m per degree latitude) on the WGS84 ellipsoid."""
    p = math.radians(lat)
    lon_m = 111412.84 * math.cos(p) - 93.5 * math.cos(3 * p) + 0.118 * math.cos(5 * p)
    lat_m = 111132.92 - 559.82 * math.cos(2 * p) + 1.175 * math.cos(4 * p)
    return lon_m, lat_m


def ring_signed_acres(ring: Ring) -> float:
    """Shoelace area; positive for clockwise (ESRI exterior) rings."""
    if len(ring) < 3:
        return 0.0
    lat0 = (min(p[1] for p in ring) + max(p[1] for p in ring)) / 2
    lon0 = ring[0][0]
    mx, my = meters_per_degree(lat0)
    pts = [((x - lon0) * mx, (y - lat0) * my) for x, y in ring]
    twice = sum(
        a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])
    )
    return -twice / 2 / SQ_M_PER_ACRE


def polygon_acres(rings: list[Ring]) -> float:
    """Area with holes (counter-clockwise rings) subtracted."""
    return abs(sum(ring_signed_acres(r) for r in rings))


def circle_rings(lat: float, lon: float, acres: float) -> list[Ring]:
    """Closed clockwise polygon with exactly the requested area."""
    n = CIRCLE_VERTICES
    polygon_factor = 0.5 * n * math.sin(2 * math.pi / n)
    radius_m = math.sqrt(acres * SQ_M_PER_ACRE / polygon_factor)
    mx, my = meters_per_degree(lat)
    ring = [
        [
            round(lon + radius_m * math.sin(2 * math.pi * i / n) / mx, 7),
            round(lat + radius_m * math.cos(2 * math.pi * i / n) / my, 7),
        ]
        for i in range(n)
    ]
    return [ring + [ring[0]]]


def _simplify_open(points: Ring, tol: float) -> Ring:
    """Iterative Douglas-Peucker on an open line."""
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        lo, hi = stack.pop()
        (x1, y1), (x2, y2) = points[lo], points[hi]
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        best, best_i = tol, -1
        for i in range(lo + 1, hi):
            px, py = points[i][0] - x1, points[i][1] - y1
            d = abs(px * dy - py * dx) / length if length else math.hypot(px, py)
            if d > best:
                best, best_i = d, i
        if best_i >= 0:
            keep.add(best_i)
            stack += [(lo, best_i), (best_i, hi)]
    return [points[i] for i in sorted(keep)]


def simplify_rings(rings: list[Ring], max_vertices: int = MAX_FILTER_VERTICES) -> list[Ring]:
    """Generalize until the polygon has at most `max_vertices` points."""
    tol = 0.0001
    out = rings
    while sum(len(r) for r in out) > max_vertices:
        simplified = [_simplify_open(r, tol) for r in rings]
        out = [r for r in simplified if len(r) >= 4] or [max(rings, key=len)[:max_vertices]]
        tol *= 2
    return out


# --- pure result logic ----------------------------------------------------


def cache_key(site_id: str, service: str, rings: list[Ring], query: dict[str, Any]) -> str:
    """Filename stem: readable id plus a hash of footprint and query."""
    canon = json.dumps(
        {"rings": [[[round(x, 6), round(y, 6)] for x, y in r] for r in rings], "query": query},
        sort_keys=True,
        separators=(",", ":"),
    )
    digest = hashlib.sha256(canon.encode()).hexdigest()[:16]
    return f"{re.sub(r'[^A-Za-z0-9_-]', '_', site_id)}-{service}-{digest}"


def parse_histogram(payload: dict[str, Any]) -> dict[int, int]:
    """{NLCD class: pixels}. Empty when the raster has no data in the frame."""
    hists = payload.get("histograms") or []
    if not hists:
        return {}
    first = round(float(hists[0].get("min", -0.5)) + 0.5)
    return {first + i: int(n) for i, n in enumerate(hists[0].get("counts") or []) if n}


def cover_shares(classes: dict[int, int], frame_acres: float) -> dict[str, Any]:
    """Shares of the frame by class group; {} when the raster misses the frame."""
    total = sum(n for c, n in classes.items() if c > 0)
    if not total or total * PIXEL_ACRES < MIN_RASTER_COVERAGE * frame_acres:
        return {}

    def share(group: set[int]) -> float:
        return sum(classes.get(c, 0) for c in group) / total

    developed, wet = share(DEVELOPED), share(WATER_WETLAND)
    open_share = max(0.0, 1.0 - developed - wet)
    return {
        "developed_share": round(developed, 3),
        "developed_open_space_share": round(share(DEVELOPED_OPEN), 3),
        "water_wetland_share": round(wet, 3),
        "forest_share": round(share(FOREST), 3),
        "open_share": round(open_share, 3),
        "open_acres": round(frame_acres * open_share),
        "land_cover_year": NLCD_YEAR,
    }


def structure_stats(payload: dict[str, Any], frame_acres: float) -> dict[str, Any]:
    """Building count, residential count and roof share from grouped statistics."""
    if "features" not in payload:
        return {}
    count = residential = 0
    area_m2 = 0.0
    for feature in payload["features"]:
        a = feature.get("attributes") or {}
        n = int(a.get("n") or 0)
        count += n
        area_m2 += float(a.get("area_m2") or 0)
        if a.get("OCC_CLS") == "Residential":
            residential += n
    return {
        "structures": count,
        "residential_structures": residential,
        "built_footprint_share": round(
            min(1.0, area_m2 / (frame_acres * SQ_M_PER_ACRE)), 3
        ),
    }


def check_payload(payload: Any) -> dict[str, Any]:
    """Raise on the `error` object ArcGIS returns with HTTP 200."""
    if not isinstance(payload, dict):
        raise TransientError("response is not a JSON object")
    err = payload.get("error")
    if err:
        code = err.get("code")
        text = f"{code}: {err.get('message')} {err.get('details') or ''}"[:300]
        if code in BLOCKED_CODES:
            raise BlockedError(text)
        if code in TRANSIENT_CODES:
            raise TransientError(text)
        raise ServiceError(text)
    return payload


# --- http -----------------------------------------------------------------


class Host:
    """One upstream host: its own session, spacing and backoff."""

    def __init__(self, name: str, deadline: float, session: Optional[Any] = None,
                 sleep: Callable[[float], None] = time.sleep) -> None:
        self.name = name
        self.deadline = deadline
        self.session = session or requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self.sleep = sleep
        self._last = 0.0
        self.latencies: list[float] = []

    def out_of_time(self) -> bool:
        return time.monotonic() >= self.deadline

    def post(self, url: str, data: dict[str, Any]) -> dict[str, Any]:
        """POST with spacing; retries transient failures from 10 s, doubling."""
        backoff = BACKOFF_START_S
        for attempt in range(1, MAX_ATTEMPTS + 1):
            wait = self._last + REQUEST_DELAY_S - time.monotonic()
            if wait > 0:
                self.sleep(wait)
            started = time.monotonic()
            try:
                r = self.session.post(url, data={**data, "f": "json"}, timeout=REQUEST_TIMEOUT_S)
                if r.status_code in BLOCKED_CODES:
                    raise BlockedError(f"HTTP {r.status_code}")
                if r.status_code in TRANSIENT_CODES:
                    raise TransientError(f"HTTP {r.status_code}")
                if r.status_code != 200:
                    raise ServiceError(f"HTTP {r.status_code}")
                try:
                    body = r.json()
                except ValueError as e:
                    raise TransientError(f"not JSON: {e}") from e
                payload = check_payload(body)
                self.latencies.append(time.monotonic() - started)
                return payload
            except (TransientError, requests.ConnectionError, requests.Timeout) as e:
                if attempt == MAX_ATTEMPTS:
                    raise TransientError(f"{MAX_ATTEMPTS} attempts failed: {e}") from e
                log.warning("[%s] attempt %d: %s; waiting %.0f s", self.name, attempt, e, backoff)
                self.sleep(backoff)
                backoff *= 2
            finally:
                self._last = time.monotonic()
        raise AssertionError("unreachable")


def read_cache(key: str) -> Optional[dict[str, Any]]:
    path = CACHE_DIR / f"{key}.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text())
    except ValueError as e:
        log.warning("discarding unreadable cache file %s: %s", path.name, e)
        return None


def write_cache(key: str, payload: Any) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = CACHE_DIR / f"{key}.json"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, separators=(",", ":")))
    tmp.replace(path)


# --- inputs ---------------------------------------------------------------


def load_boundaries(refresh: bool = False) -> dict[str, list[Ring]]:
    """EPA_ID -> rings. Sites with several features are unioned by Esri's service."""
    cached = None if refresh else read_cache("_superfund-boundaries")
    if cached:
        return cached["rings"]
    host = Host("boundaries", math.inf)
    by_id: dict[str, list[list[Ring]]] = {}
    offset = 0
    while True:
        page = host.post(f"{BOUNDARY_URL}/query", {
            "where": "1=1", "outFields": "EPA_ID", "outSR": 4326,
            "geometryPrecision": 6, "maxAllowableOffset": 0.00005,
            "orderByFields": "OBJECTID", "resultOffset": offset, "resultRecordCount": 500,
        })
        features = page.get("features") or []
        for f in features:
            rings = (f.get("geometry") or {}).get("rings")
            if rings:
                by_id.setdefault(f["attributes"]["EPA_ID"], []).append(rings)
        offset += len(features)
        if not features or not page.get("exceededTransferLimit"):
            break
    log.info("fetched %d boundary features for %d EPA ids", offset, len(by_id))
    out: dict[str, list[Ring]] = {}
    union_host = Host("union", math.inf)
    for epa_id, parts in by_id.items():
        if len(parts) == 1:
            out[epa_id] = parts[0]
            continue
        merged = union_host.post(UNION_URL, {"sr": 4326, "geometries": json.dumps({
            "geometryType": "esriGeometryPolygon",
            "geometries": [{"rings": p} for p in parts],
        })})
        out[epa_id] = merged["geometry"]["rings"]
        log.info("unioned %d features for %s", len(parts), epa_id)
    write_cache("_superfund-boundaries", {"rings": out})
    return out


INVENTORY_PROGRAMS = {"superfund", "brownfield", "fuds", "brac"}

NODE_DUMP = """
import {loadCorpus} from "./build/corpus.mjs";
const c = loadCorpus();
const rows = (c.sites || c.facts || c).map(f => ({id: f.id, program: f.program, lat: f.lat, lon: f.lon,
  acres: f.acres, doubt: f.acres_doubt, homes: f.acres_homes, flag: f.acres_flag, approx: f.approx}));
process.stdout.write(JSON.stringify(rows));
"""


def load_corpus() -> list[dict[str, Any]]:
    """Sites with the area the atlas itself uses, so `landOf()` stays the one rule."""
    done = subprocess.run(["node", "--input-type=module", "-e", NODE_DUMP], cwd=ROOT,
                          capture_output=True, text=True, check=False)
    if done.returncode:
        raise RuntimeError(f"build/corpus.mjs failed: {done.stderr[-800:]}")
    return json.loads(done.stdout)


def ranked_ids(rank_dir: Path = RANK_DIR) -> set[str]:
    """Ids on the first page of any use, from the last `node build/atlas.mjs`."""
    ids: set[str] = set()
    for path in sorted(rank_dir.glob("*.json")):
        ids.update(row["id"] for row in json.loads(path.read_text()).get("fit") or [])
    if not ids:
        log.warning("no ranked sites in %s; run node build/atlas.mjs first", rank_dir)
    return ids


def measurable(row: dict[str, Any]) -> dict[str, Any]:
    """Keep a boundary measurable after the atlas has set its size aside for the homes inside it.

    The atlas drops such a size because of this file's own home count. If the site then left this
    file, the next build would have no count, restore the size, and the two would flip for ever.
    """
    if row.get("acres") or not row.get("homes") or not row.get("doubt"):
        return row
    return {**row, "acres": row["doubt"], "doubt": None}


def build_frames(corpus: list[dict[str, Any]], min_acres: float, boundaries: dict[str, list[Ring]],
                 first: set[str]) -> tuple[list[dict[str, Any]], Counter]:
    """Eligible sites with their footprint, ranked sites first and then by area.

    Also returns why every other site was left out.
    """
    frames: list[dict[str, Any]] = []
    excluded: Counter = Counter()
    for s in map(measurable, corpus):
        sid, program, acres = s["id"], s["program"], s.get("acres")
        rings = boundaries.get(sid) if program == "superfund" else None
        if not acres:
            why = "area in doubt" if s.get("doubt") else "area flagged" if s.get("flag") else "no area"
        elif acres < min_acres:
            why = "below minimum"
        elif rings and polygon_acres(rings) > 0:
            why = ""
        elif s.get("lat") is None or s.get("lon") is None:
            why = "no usable coordinates"
        elif s.get("approx"):
            why = "point only approximate"  # its circle would measure another place
        else:
            why, rings = "", None
        if why:
            excluded[f"{program}: {why}"] += 1
            continue
        frame = "boundary" if rings else "circle"
        rings = rings or circle_rings(s["lat"], s["lon"], acres)
        frames.append({"id": sid, "program": program, "frame": frame, "acres": acres,
                       "frame_acres": polygon_acres(rings), "rings": rings})
    frames.sort(key=lambda f: (f["id"] not in first, -f["acres"], f["id"]))
    return frames, excluded


# --- per-service requests ---------------------------------------------------


def _geometry(rings: list[Ring]) -> str:
    return json.dumps({"rings": rings, "spatialReference": {"wkid": 4326}}, separators=(",", ":"))


NLCD_QUERY: dict[str, Any] = {
    "geometryType": "esriGeometryPolygon",
    "pixelSize": '{"x":30,"y":30,"spatialReference":{"wkid":5070}}',
    "mosaicRule": json.dumps({"mosaicMethod": "esriMosaicNone", "where": f"Year={NLCD_YEAR}"}),
}
STRUCTURES_QUERY: dict[str, Any] = {
    "where": "1=1", "geometryType": "esriGeometryPolygon", "inSR": 4326,
    "spatialRel": "esriSpatialRelIntersects", "groupByFieldsForStatistics": "OCC_CLS",
    "outStatistics": json.dumps([
        {"statisticType": "sum", "onStatisticField": "SQMETERS", "outStatisticFieldName": "area_m2"},
        {"statisticType": "count", "onStatisticField": "OBJECTID", "outStatisticFieldName": "n"},
    ]),
}
SERVICES: dict[str, tuple[str, dict[str, Any]]] = {
    "nlcd": (f"{NLCD_URL}/computeHistograms", NLCD_QUERY),
    "structures": (f"{STRUCTURES_URL}/query", STRUCTURES_QUERY),
}


def run_service(service: str, frames: list[dict[str, Any]], host: Host,
                failed: dict[str, str]) -> None:
    """Fill the cache for one service until done, out of time, or blocked."""
    url, query = SERVICES[service]
    fetched = cached = streak = 0
    for f in frames:
        key = cache_key(f["id"], service, f["rings"], query)
        if (CACHE_DIR / f"{key}.json").exists():
            cached += 1
            continue
        if host.out_of_time():
            log.info("[%s] time budget reached", service)
            break
        rings = simplify_rings(f["rings"]) if service == "structures" else f["rings"]
        try:
            payload = host.post(url, {**query, "geometry": _geometry(rings)})
            if service == "structures":
                payload = {"features": [{"attributes": x["attributes"]} for x in payload["features"]]}
            write_cache(key, payload)
            fetched += 1
            streak = 0
        except BlockedError as e:
            log.error("[%s] blocked, stopping this host: %s", service, e)
            failed[f["id"]] = f"{service}: blocked ({e})"
            break
        except (ServiceError, TransientError, KeyError) as e:
            log.warning("[%s] skipping %s: %s", service, f["id"], e)
            failed[f["id"]] = f"{service}: {e}"[:200]
            streak += 1
            if streak >= MAX_CONSECUTIVE_FAILURES:
                log.error("[%s] %d failures in a row, stopping this host", service, streak)
                break
        if fetched and fetched % 200 == 0:
            log.info("[%s] %d fetched, %d already cached, of %d", service, fetched, cached, len(frames))
    lat = sorted(host.latencies)
    if lat:
        log.info("[%s] latency median %.2f s, p95 %.2f s, max %.2f s over %d requests", service,
                 lat[len(lat) // 2], lat[int(len(lat) * 0.95)], lat[-1], len(lat))
    log.info("[%s] finished: %d fetched, %d already cached, of %d", service, fetched, cached, len(frames))


def build_record(f: dict[str, Any]) -> Optional[dict[str, Any]]:
    """One output row from cache; None when nothing was measured."""
    measured: dict[str, Any] = {}
    nlcd = read_cache(cache_key(f["id"], "nlcd", f["rings"], NLCD_QUERY))
    if nlcd is not None:
        measured.update(cover_shares(parse_histogram(nlcd), f["frame_acres"]))
    structures = read_cache(cache_key(f["id"], "structures", f["rings"], STRUCTURES_QUERY))
    if structures is not None:
        measured.update(structure_stats(structures, f["frame_acres"]))
    if not measured:
        return None
    return {"id": f["id"], "program": f["program"], "frame": f["frame"],
            "frame_acres": round(f["frame_acres"], 1), **measured}


SHRINK_FLOOR = 0.9  # same floor as refresh.py


def shrunk(prior: list[dict[str, Any]], new: list[dict[str, Any]]) -> list[str]:
    """What the new rows would lose: rows, or either measurement, under 90% of the prior file's."""
    lost = []
    for label, key in (("rows", "id"), ("rows with land cover", "open_share"), ("rows with structures", "structures")):
        before, after = sum(key in r for r in prior), sum(key in r for r in new)
        if after < before * SHRINK_FLOOR:
            lost.append(f"{label} {before} -> {after}")
    return lost


def main(argv: Optional[list[str]] = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--limit", type=int, default=0,
                   help="fetch only the first N sites in priority order (output still uses all cached results)")
    p.add_argument("--min-acres", type=float, default=5.0)
    p.add_argument("--max-minutes", type=float, default=150.0,
                   help="stop fetching after this long; 0 writes from cache only")
    p.add_argument("--ids", nargs="*", help="fetch only these site ids")
    p.add_argument("--refresh-boundaries", action="store_true")
    p.add_argument("--output", type=Path, default=OUT_PATH)
    p.add_argument("--allow-shrink", action="store_true",
                   help="write even if rows or a measurement fall under 90%% of the existing file's")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    prefer_ipv4()

    frames, excluded = build_frames(load_corpus(), args.min_acres,
                                    load_boundaries(args.refresh_boundaries), ranked_ids())
    log.info("%d eligible sites; excluded: %s", len(frames), dict(excluded))
    todo = [f for f in frames if not args.ids or f["id"] in args.ids]
    todo = todo[: args.limit] if args.limit else todo

    deadline = time.monotonic() + args.max_minutes * 60
    failures: dict[str, dict[str, str]] = {name: {} for name in SERVICES}
    threads = [
        threading.Thread(target=run_service, name=name,
                         args=(name, todo, Host(name, deadline), failures[name]))
        for name in SERVICES
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    records = [r for r in (build_record(f) for f in frames) if r]
    if not records:
        log.error("nothing measured; leaving %s untouched", args.output)
        return 1
    if args.output.exists() and not args.allow_shrink:
        prior = json.loads(args.output.read_text())
        lost = shrunk((prior.get("sites") or []) + (prior.get("overlay_sites") or []), records)
        if lost:
            log.error("would shrink %s (%s); leaving it untouched. Pass --allow-shrink if intended.",
                      args.output, "; ".join(lost))
            return 1
    failed = [{"id": sid, "reason": why} for group in failures.values() for sid, why in sorted(group.items())]
    eligible = Counter(f["program"] for f in frames)
    with_cover = Counter(r["program"] for r in records if "open_share" in r)
    with_structures = Counter(r["program"] for r in records if "structures" in r)
    # Sites outside the four program inventories go under overlay_sites, where the atlas looks for them.
    own = [r for r in records if r["program"] in INVENTORY_PROGRAMS]
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": f"Annual NLCD land cover {NLCD_YEAR} (USGS) and USA Structures (FEMA, ORNL)",
        "source_url": NLCD_URL,
        "count": len(own),
        "sources": [
            {"name": f"Annual NLCD land cover {NLCD_YEAR}", "publisher": "USGS / MRLC, hosted by Esri", "url": NLCD_URL},
            {"name": "USA Structures", "publisher": "FEMA / ORNL", "url": STRUCTURES_URL},
            {"name": "Superfund site boundaries", "publisher": "EPA", "url": BOUNDARY_URL},
        ],
        "method": METHOD,
        "min_acres": args.min_acres,
        "coverage": {
            prog: {"eligible": eligible[prog], "land_cover": with_cover[prog], "structures": with_structures[prog]}
            for prog in sorted(eligible)
        },
        "failed": failed,
        "sites": own,
        "overlay_sites": [r for r in records if r["program"] not in INVENTORY_PROGRAMS],
    }
    tmp = args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    tmp.replace(args.output)
    log.info("wrote %d sites to %s; coverage %s; %d failed", len(records), args.output, payload["coverage"], len(failed))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
