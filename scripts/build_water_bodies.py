#!/usr/bin/env python3
"""Distance from every site to the nearest large water body.

`water_gage_mi` measures to a streamgage, so a lakefront site with no gage
nearby reads as dry (issue #32). This script measures to water itself, using
polygons from the USGS National Hydrography Dataset (NHD).

Layers (hydro.nationalmap.gov .../nhd/MapServer):
  7 / 10   Area and Waterbody, small scale: lower 48 only
  8 / 11   the same for HI, PR, VI and the Pacific territories
  9 / 12   large scale, used for Alaska, which 7 and 10 do not contain

Kept: open ocean and estuaries, the Great Lakes, perennial lakes and
reservoirs of 10 sq km or more, and rivers and canals wide enough that NHD
draws them as polygons of 0.5 sq km or more. Left out: swamps, playas, washes, intermittent water,
flood pools, tailings and evaporation ponds.

What the number is not: it says nothing about depth, access, water rights or
whether a withdrawal is allowed. A river drawn only as a line (narrow) is
absent, so a large distance does not mean there is no stream.

Output: docs/data/water-bodies.json. Every site checked gets a row; a row with
no distance means nothing was found within MAX_DISTANCE_MI. Sites outside NHD's
coverage get no row and are listed in source_metadata.not_covered_ids.

    python3 scripts/build_water_bodies.py            # uses data/cache/water-bodies/
    python3 scripts/build_water_bodies.py --refresh  # re-downloads
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors.base import REQUEST_DELAY_S, USER_AGENT, prefer_ipv4  # noqa: E402
from connectors.geom import polygon_area_sq_meters  # noqa: E402
from connectors.spatial import PolygonIndex, SegmentIndex  # noqa: E402

log = logging.getLogger("build_water_bodies")

DATA = ROOT / "docs" / "data"
CACHE = ROOT / "data" / "cache" / "water-bodies"
OUTPUT = DATA / "water-bodies.json"
SERVICE = "https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer"

MAX_DISTANCE_MI = 50.0
MIN_LAKE_SQKM = 10.0
# Rivers and canals: smaller polygons are mostly short wide spots on small
# streams, or slivers of a big river whose larger neighbours stay in the index.
MIN_RIVER_SQKM = 0.5
PAGE_SIZE = 500
CELL_DEG = 0.1
# ~22 m of line simplification and ~1 m of rounding: both far below the 0.1 mi
# the output is rounded to.
SIMPLIFY_DEG = 0.0002
ALASKA_BOX = "-180,51,-129,72"
ALASKA_BOX_WEST = "170,50,180,54"  # Aleutians past the 180th meridian

# NHD FCode -> kind. Explicit, so an unexpected code is dropped, not guessed.
KIND_BY_FCODE: dict[int, str] = {
    44500: "coast",                       # SeaOcean
    31200: "coast",                       # BayInlet
    49300: "coast",                       # Estuary
    46000: "river", 46006: "river",       # StreamRiver (perennial / unattributed)
    43100: "river",                       # Rapids
    39800: "river",                       # Lock chamber
    33600: "canal", 33601: "canal",       # CanalDitch
    # LakePond, perennial or unattributed (39001/39005/39006 are intermittent)
    39000: "lake", 39004: "lake", 39009: "lake",
    39010: "lake", 39011: "lake", 39012: "lake",
    # Reservoirs holding water (43604-43607 are tailings/disposal/evaporation)
    43600: "reservoir", 43609: "reservoir", 43613: "reservoir",
    43614: "reservoir", 43615: "reservoir", 43617: "reservoir",
    43618: "reservoir", 43619: "reservoir", 43621: "reservoir",
}

_RIVER_CODES = "44500,31200,46000,46006,39009,43100,39800,33600,33601"
LAYERS: list[dict[str, Any]] = [
    {"id": "area_conus", "layer": 7, "where": f"FCODE IN ({_RIVER_CODES})"},
    {"id": "lakes_conus", "layer": 10, "where": f"AREASQKM>={MIN_LAKE_SQKM:g}"},
    {"id": "area_islands", "layer": 8, "where": f"FCODE IN ({_RIVER_CODES})"},
    {"id": "lakes_islands", "layer": 11, "where": f"AREASQKM>={MIN_LAKE_SQKM:g}"},
    {"id": "coast_ak", "layer": 9, "where": "FTYPE IN (445,312)", "box": ALASKA_BOX},
    {"id": "coast_ak_west", "layer": 9, "where": "FTYPE IN (445,312)", "box": ALASKA_BOX_WEST},
    {"id": "rivers_ak", "layer": 9,
     "where": f"FCODE IN (46000,46006) AND AREASQKM>=0.1", "box": ALASKA_BOX},
    {"id": "lakes_ak", "layer": 12, "where": f"AREASQKM>={MIN_LAKE_SQKM:g}", "box": ALASKA_BOX},
]


# ---- fetch -----------------------------------------------------------------

def _get_json(url: str, params: dict[str, Any]) -> dict[str, Any]:
    """GET JSON. ArcGIS reports failures as HTTP 200 with an `error` object."""
    for attempt in range(4):
        time.sleep(REQUEST_DELAY_S if attempt == 0 else 10 * 2 ** (attempt - 1))
        try:
            resp = requests.get(url, params=params, timeout=180,
                                headers={"User-Agent": USER_AGENT})
        except (requests.ConnectionError, requests.Timeout) as e:
            log.warning("connection failure (%s), attempt %d", type(e).__name__, attempt + 1)
            continue
        if resp.status_code in (429, 500, 502, 503, 504):
            log.warning("HTTP %d, attempt %d", resp.status_code, attempt + 1)
            continue
        resp.raise_for_status()
        data = resp.json()
        if "error" in data:
            log.warning("service error %s, attempt %d", data["error"], attempt + 1)
            continue
        return data
    raise RuntimeError(f"gave up on {url} {params.get('where')} offset {params.get('resultOffset')}")


def fetch_layer(spec: dict[str, Any], refresh: bool = False) -> list[dict[str, Any]]:
    """All features of one layer query, paged and disk-cached.

    Checked against the server's own count, so a short read cannot pass as a
    complete layer.
    """
    path = CACHE / f"{spec['id']}.json"
    if path.exists() and not refresh:
        cached = json.loads(path.read_text())
        if cached.get("query") == spec:
            log.info("%s: %d features (cached)", spec["id"], len(cached["features"]))
            return cached["features"]
    url = f"{SERVICE}/{spec['layer']}/query"
    base: dict[str, Any] = {"where": spec["where"], "f": "json"}
    if spec.get("box"):
        base.update(geometry=spec["box"], geometryType="esriGeometryEnvelope", inSR=4326,
                    spatialRel="esriSpatialRelIntersects")
    expected = _get_json(url, {**base, "returnCountOnly": "true"})["count"]
    features: list[dict[str, Any]] = []
    while len(features) < expected:
        page = _get_json(url, {
            **base, "outFields": "OBJECTID,GNIS_NAME,AREASQKM,FCODE", "outSR": 4326,
            "maxAllowableOffset": SIMPLIFY_DEG, "geometryPrecision": 5,
            "orderByFields": "OBJECTID", "resultOffset": len(features),
            "resultRecordCount": PAGE_SIZE,
        }).get("features") or []
        if not page:
            break
        features += page
        log.info("%s: %d / %d", spec["id"], len(features), expected)
    if len(features) != expected:
        raise RuntimeError(f"{spec['id']}: got {len(features)} of {expected} features")
    CACHE.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({
        "query": spec, "features": features,
        "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }))
    return features


# ---- pure logic ------------------------------------------------------------

def parse_feature(feature: dict[str, Any]) -> Optional[dict[str, Any]]:
    """ESRI feature -> {name, kind, sqkm, rings}, or None if it is not kept."""
    attrs = {k.lower(): v for k, v in (feature.get("attributes") or {}).items()}
    kind = KIND_BY_FCODE.get(attrs.get("fcode"))
    rings = (feature.get("geometry") or {}).get("rings") or []
    rings = [r for r in rings if len(r) >= 4]
    if kind is None or not rings:
        return None
    name = (attrs.get("gnis_name") or "").strip() or None
    # Some Pacific coast polygons carry an area near zero; measure those here.
    sqkm = attrs.get("areasqkm") or 0
    if sqkm < 0.01:
        sqkm = polygon_area_sq_meters(rings) / 1e6
    if kind in ("river", "canal") and sqkm < MIN_RIVER_SQKM:
        return None
    return {"name": name, "kind": kind, "rings": rings, "sqkm": float(sqkm)}


class WaterIndex:
    """Nearest-shoreline and containment lookups over water polygons."""

    def __init__(self, cell_deg: float = CELL_DEG) -> None:
        self.segments = SegmentIndex(cell_deg)
        self.polygons = PolygonIndex(cell_deg)
        self.bodies: list[dict[str, Any]] = []

    def add(self, body: dict[str, Any]) -> None:
        i = len(self.bodies)
        self.bodies.append({k: body[k] for k in ("name", "kind", "sqkm")})
        self.polygons.add_polygon(body["rings"], i)
        for ring in body["rings"]:
            self.segments.add_polyline(ring, i)

    def nearest(self, lat: float, lon: float,
                cap_mi: float = MAX_DISTANCE_MI) -> Optional[tuple[float, dict[str, Any]]]:
        """(miles, body); 0 miles inside a body, None when nothing is in range."""
        inside = self.polygons.containing_all(lat, lon)
        if inside:
            return 0.0, max((self.bodies[i] for i in inside), key=lambda b: b["sqkm"])
        hit = self.segments.nearest_with_attr(lat, lon)
        if hit is None or hit[0] > cap_mi:
            return None
        return hit[0], self.bodies[hit[1]]


PROGRAM_OF: dict[str, Optional[str]] = {}


def site_row(site_id: str, hit: Optional[tuple[float, dict[str, Any]]]) -> dict[str, Any]:
    row: dict[str, Any] = {"id": site_id}
    if PROGRAM_OF.get(site_id):
        row["program"] = PROGRAM_OF[site_id]
    if hit is None:
        return row
    miles, body = hit
    row["water_body_mi"] = round(miles, 1)
    if body["name"]:
        row["water_body_name"] = body["name"]
    row["water_body_kind"] = body["kind"]
    row["water_body_sqkm"] = round(body["sqkm"], 1)
    return row


def in_mapped_area(lat: float, lon: float) -> bool:
    """Lower 48 or Alaska, where NHD coverage is complete.

    Elsewhere (Kure, Palmyra, Chuuk, Palau, points plotted abroad by a bad
    coordinate) finding nothing means NHD has no polygons there, not that the
    site is dry.
    """
    return (24.3 <= lat <= 49.6 and -125 <= lon <= -66.8) or (lat >= 51 and lon <= -129)


def load_sites(data_dir: Path = DATA) -> Iterable[tuple[str, float, float]]:
    """(id, lat, lon, overlay) for the program inventories and for the sites
    build/corpus.mjs overlaySites() adds, with the ids it gives them."""
    seen: set[str] = set()
    sources = [("sites.json", "sites", "", False), ("epa-acres.json", "sites", "", False),
               ("dod-fuds.json", "sites", "", False), ("dod-brac.json", "sites", "", False),
               ("coal-plants.json", "plants", "", True), ("retired-industrial.json", "sites", "", True),
               ("ap1000-sites.json", "sites", "MIL-", True), ("nuclear-civilian-sites.json", "sites", "NPP-", True)]
    sources += [(f"{name}-e2e.json", "parcels", "DOE-", True) for name in ("hanford", "srs", "portsmouth", "paducah", "wipp")]
    for name, key, prefix, overlay in sources:
        path = data_dir / name
        if not path.exists():
            continue
        for s in json.loads(path.read_text())[key]:
            site_id = prefix + s["id"]
            if s.get("lat") is None or s.get("lon") is None or site_id in seen:
                continue
            seen.add(site_id)
            PROGRAM_OF[site_id] = s.get("program")
            yield site_id, float(s["lat"]), float(s["lon"]), overlay


# ---- main ------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--refresh", action="store_true", help="re-download every layer")
    ap.add_argument("--output", type=Path, default=OUTPUT)
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    prefer_ipv4()

    index = WaterIndex()
    fresh = WaterIndex()     # the same bodies without tidal water, for uses that need fresh water
    layer_meta = {}
    for spec in LAYERS:
        features = fetch_layer(spec, args.refresh)
        kept = 0
        for feature in features:
            body = parse_feature(feature)
            if body:
                index.add(body)
                if body["kind"] != "coast":
                    fresh.add(body)
                kept += 1
        layer_meta[spec["id"]] = {
            "url": f"{SERVICE}/{spec['layer']}", "where": spec["where"],
            "fetched": len(features), "kept": kept,
            "retrieved_at": json.loads((CACHE / f"{spec['id']}.json").read_text())["retrieved_at"],
        }
    log.info("indexed %d bodies, %d shoreline segments",
             len(index.bodies), index.segments.segment_count)

    records, not_covered, overlay_ids = [], [], set()
    for site_id, lat, lon, overlay in load_sites():
        if overlay:
            overlay_ids.add(site_id)
        hit = index.nearest(lat, lon)
        if hit is None and not in_mapped_area(lat, lon):
            not_covered.append(site_id)
            continue
        row = site_row(site_id, hit)
        inland = fresh.nearest(lat, lon)
        if inland is not None:
            row["fresh_water_mi"] = round(inland[0], 1)
            row["fresh_water_kind"] = inland[1]["kind"]
            if inland[1]["name"]:
                row["fresh_water_name"] = inland[1]["name"]
        records.append(row)
        if len(records) % 5000 == 0:
            log.info("%d sites measured", len(records))
    if not records or not index.bodies:
        log.error("nothing to write")
        return 1

    payload = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": "USGS National Hydrography Dataset (The National Map)",
        "source_url": SERVICE,
        "source_metadata": {
            "source_url": SERVICE,
            "layers": layer_meta,
            "max_distance_mi": MAX_DISTANCE_MI,
            "min_lake_sqkm": MIN_LAKE_SQKM,
            "min_river_sqkm": MIN_RIVER_SQKM,
            "not_covered_ids": not_covered,
            "distance": "straight line to the nearest mapped shoreline or bank; 0 when the site point is inside the polygon",
            "note": ("water_body_sqkm is the area of the matched polygon; NHD splits rivers and the coast "
                     "into pieces, so for those it is not the size of the river. River and coast polygons "
                     "carry no name in this source. A river too narrow to be drawn as a polygon, or drawn smaller than min_river_sqkm, is not counted. "
                     "Distance says nothing about water rights or available supply."),
        },
        "count": len(records) - len(overlay_ids),
        # `sites` are program inventory ids. Coal, industrial, military, nuclear and DOE sites have no
        # SiteRecord program, so they sit in `overlay_sites`, as in county-workforce.json.
        "sites": [r for r in records if r["id"] not in overlay_ids],
        "overlay_sites": [r for r in records if r["id"] in overlay_ids],
    }
    args.output.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    hits = sum("water_body_mi" in r for r in records)
    log.info("wrote %s: %d rows, %d with a water body", args.output, len(records), hits)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
