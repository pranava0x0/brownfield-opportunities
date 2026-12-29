#!/usr/bin/env python3
"""Nearest substation for the sites the infrastructure connector does not cover.

    python3 scripts/build_overlay_substations.py

The infra-proximity connector measures the four program inventories. Coal plants,
closed industrial plants, military installations, nuclear plant sites and Energy
Department land units are added later by build/corpus.mjs, so they had no
substation distance and every grid factor for them was unknown.

This asks Overpass for the same OpenStreetMap objects in small tiles around those
sites (a continent-sized query times out), parses voltage the way the connector
does, and writes docs/data/overlay-substations.json with one row per
site in `overlay_sites`. A row without `substation_mi` means none within 100 miles.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import requests  # noqa: E402

from connectors.base import REQUEST_DELAY_S, USER_AGENT, prefer_ipv4  # noqa: E402
from connectors.infra_proximity import MAX_DISTANCE_MI, MIN_SUBSTATION_KV, OVERPASS_URL, _parse_osm_voltage  # noqa: E402
from connectors.spatial import PointIndex  # noqa: E402
from scripts.build_overlay_flood import load_rows, merge_rows, write_atomic  # noqa: E402
from scripts.build_water_bodies import load_sites  # noqa: E402

DATA = ROOT / "docs" / "data"
OUTPUT = DATA / "overlay-substations.json"
log = logging.getLogger("overlay-substations")


def row_for(site_id: str, hit: Any) -> dict[str, Any]:
    """One output row from a (miles, attr) hit, or a bare row when nothing is in range."""
    row: dict[str, Any] = {"id": site_id}
    if hit is None or hit[0] is None or hit[0] > MAX_DISTANCE_MI:
        return row
    miles, attr = hit
    row["substation_mi"] = round(miles, 1)
    attr = attr if isinstance(attr, dict) else {}
    kv = attr.get("kv")
    if kv is not None and float(kv) >= MIN_SUBSTATION_KV:      # below 1 kV is traction or street gear
        row["substation_kv"] = round(float(kv), 1)
    if attr.get("asset_id"):
        row["substation_asset_id"] = attr["asset_id"]
    return row


TILE_DEG = 3.0          # query tile size
MARGIN_DEG = 1.6        # 100 miles of latitude, a little more of longitude
CACHE = ROOT / "data" / "cache" / "overlay-substations"
SKIP_ROLES = {"gas", "valve", "compression", "heat-exchanger", "internet"}


def tile_of(lat: float, lon: float) -> tuple[int, int]:
    return int(lat // TILE_DEG), int(lon // TILE_DEG)


def fetch_tile(tile: tuple[int, int], use_cache: bool) -> Optional[list[dict[str, Any]]]:
    """OSM substations in one tile plus its margin. None when the service fails twice."""
    s_, w_ = tile[0] * TILE_DEG - MARGIN_DEG, tile[1] * TILE_DEG - MARGIN_DEG / 0.7
    n_, e_ = (tile[0] + 1) * TILE_DEG + MARGIN_DEG, (tile[1] + 1) * TILE_DEG + MARGIN_DEG / 0.7
    path = CACHE / f"{tile[0]}_{tile[1]}.json"
    if use_cache and path.exists():
        return json.loads(path.read_text())["elements"]
    ql = (f'[out:json][timeout:90];(node["power"="substation"]({s_},{w_},{n_},{e_});'
          f'way["power"="substation"]({s_},{w_},{n_},{e_}););out center tags;')
    for wait in (REQUEST_DELAY_S, 20):
        time.sleep(wait)
        try:
            resp = requests.get(OVERPASS_URL, params={"data": ql}, headers={"User-Agent": USER_AGENT}, timeout=150)
            if resp.status_code == 200:
                data = resp.json()
                if not data.get("remark") and isinstance(data.get("elements"), list):
                    CACHE.mkdir(parents=True, exist_ok=True)
                    path.write_text(json.dumps(data))
                    return data["elements"]
            log.warning("tile %s: HTTP %s", tile, resp.status_code)
        except (requests.RequestException, ValueError) as err:
            log.warning("tile %s: %s", tile, err)
    return None


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--output", type=Path, default=OUTPUT)
    ap.add_argument("--no-cache", action="store_true", help="fetch OpenStreetMap again")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    prefer_ipv4()

    sites = [(i, lat, lon) for i, lat, lon, overlay in load_sites(DATA) if overlay]
    tiles = sorted({tile_of(lat, lon) for _, lat, lon in sites})
    log.info("%d overlay sites in %d tiles", len(sites), len(tiles))
    index, seen, failed = PointIndex(), set(), set()
    for n, tile in enumerate(tiles, 1):
        elements = fetch_tile(tile, use_cache=not args.no_cache)
        if elements is None:
            failed.add(tile)
            continue
        for el in elements:
            key = (el.get("type"), el.get("id"))
            lat = el.get("lat") or (el.get("center") or {}).get("lat")
            lon = el.get("lon") or (el.get("center") or {}).get("lon")
            tags = el.get("tags") or {}
            if key in seen or lat is None or lon is None or tags.get("substation") in SKIP_ROLES:
                continue
            seen.add(key)
            index.add_point(lat, lon, attr={"kv": _parse_osm_voltage(tags.get("voltage")), "asset_id": f"osm:{key[0]}/{key[1]}"})
        if n % 10 == 0:
            log.info("%d of %d tiles, %d substations", n, len(tiles), index.point_count)
    if not index.point_count:
        log.error("no substations fetched; nothing written")
        return 1
    # A site in a tile that failed keeps its prior row, else stays out: unknown, never "none in range".
    rows = [row_for(i, index.nearest_with_attr(lat, lon)) for i, lat, lon in sites if tile_of(lat, lon) not in failed]
    rows, carried = merge_rows(load_rows(args.output), rows)
    have = {r["id"] for r in rows}
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "OpenStreetMap power=substation, through Overpass",
        "source_url": "https://www.openstreetmap.org/copyright",
        "source_metadata": {"substations_indexed": index.point_count, "search_radius_mi": MAX_DISTANCE_MI,
                            "tiles": len(tiles), "tiles_failed": sorted(f"{a}_{b}" for a, b in failed),
                            "sites_not_measured": sum(i not in have for i, _, _ in sites),
                            "rows_carried_forward": carried,
                            "note": "Distance to the mapped point or the center of the mapped outline, not to a surveyed connection point."},
        "count": 0, "sites": [], "overlay_sites": rows,
    }
    write_atomic(args.output, payload)
    log.info("wrote %s: %d rows (%d carried forward), %d with a substation in range, %d tiles failed", args.output, len(rows), carried,
             sum("substation_mi" in r for r in rows), len(failed))
    return 0


if __name__ == "__main__":
    sys.exit(main())
