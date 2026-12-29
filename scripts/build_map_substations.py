#!/usr/bin/env python3
"""Substations of 100 kV and up as points for the map (docs/data/map-substations.json).

The map draws these when a reader switches the layer on. No use reads the file:
distances to substations are in infra-proximity.json. Source: OpenStreetMap through
Overpass (ODbL). One query per tile, cached under data/cache/. OVERPASS_URL in the
environment names another public instance when the default one is unreachable.

    python3 scripts/build_map_substations.py [--refresh]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors.base import USER_AGENT  # noqa: E402
from connectors.infra_proximity import OVERPASS_URL, _parse_osm_voltage  # noqa: E402

OUTPUT = ROOT / "docs" / "data" / "map-substations.json"
CACHE = ROOT / "data" / "cache"
MIN_KV = 100
MIN_ROWS = 5000                    # a national pull holds far more; fewer means a region came back short
# (south, west, north, east) and the step in degrees each region is cut into. A continent-sized
# query times out, and a small one answers in seconds.
REGIONS = [((24.0, -125.0, 50.0, -66.0), 5.0), ((50.0, -180.0, 72.0, -130.0), 25.0),
           ((17.0, -162.0, 23.0, -154.0), 8.0), ((17.0, -68.0, 19.0, -64.0), 4.0)]
GAP_S = 5.0                        # Overpass is a shared volunteer service
NOT_ELECTRIC = {"gas", "valve", "compression", "heat-exchanger", "internet"}

log = logging.getLogger("map-substations")


def tiles() -> list[tuple[float, float, float, float]]:
    out = []
    for (s, w, n, e), step in REGIONS:
        for i in range(math.ceil((n - s) / step)):
            for j in range(math.ceil((e - w) / step)):
                out.append((s + i * step, w + j * step, min(n, s + (i + 1) * step), min(e, w + (j + 1) * step)))
    return out


def with_sites(boxes: list[tuple[float, float, float, float]]) -> list[tuple[float, float, float, float]]:
    """Leaves out tiles that hold no atlas site: open ocean, Canada and Mexico."""
    points = [(r["lat"], r["lon"]) for name in ("sites.json", "epa-acres.json", "dod-fuds.json")
              for r in json.loads((ROOT / "docs" / "data" / name).read_text())["sites"] if r.get("lat") is not None and r.get("lon") is not None]
    return [b for b in boxes if any(b[0] <= lat <= b[2] and b[1] <= lon <= b[3] for lat, lon in points)]


def query(bbox: tuple[float, float, float, float]) -> str:
    box = ",".join(str(v) for v in bbox)
    # Six digits or more is 100,000 volts or more; a list such as "230000;69000" also matches.
    want = f'["power"="substation"]["voltage"~"[1-9][0-9]{{5}}"]({box});'
    return f"[out:json][timeout:170];(node{want}way{want});out center tags;"


def fetch(bbox: tuple[float, float, float, float], refresh: bool) -> dict[str, Any]:
    ql = query(bbox)
    path = CACHE / f"map-substations_{hashlib.sha256(ql.encode()).hexdigest()[:16]}.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text())
    for attempt in range(4):
        time.sleep(GAP_S if attempt == 0 else 10 * 2 ** attempt)
        resp = requests.get(OVERPASS_URL, params={"data": ql}, headers={"User-Agent": USER_AGENT}, timeout=200)
        if resp.status_code not in (429, 502, 503, 504):
            break
        log.warning("HTTP %s for %s, trying again", resp.status_code, bbox)
    resp.raise_for_status()
    data = resp.json()
    if data.get("remark") or not isinstance(data.get("elements"), list):
        raise ValueError(f"incomplete Overpass answer for {bbox}: {data.get('remark')}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data))
    return data


def rows_from(elements: list[dict[str, Any]], seen: set[tuple[str, int]]) -> list[list[float]]:
    """[longitude, latitude, kV] for each electric substation at or above MIN_KV not in `seen`."""
    out: list[list[float]] = []
    for el in elements:
        key = (el.get("type"), el.get("id"))
        at = el if el.get("lat") is not None else (el.get("center") or {})
        tags = el.get("tags") or {}
        kv = _parse_osm_voltage(tags.get("voltage"))
        if key in seen or at.get("lat") is None or at.get("lon") is None or tags.get("substation") in NOT_ELECTRIC:
            continue
        if kv is None or not MIN_KV <= kv <= 1200:      # above 1,200 kV is a typing error
            continue
        seen.add(key)
        out.append([round(at["lon"], 4), round(at["lat"], 4), round(kv)])
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--refresh", action="store_true", help="ignore the cache")
    ap.add_argument("--output", type=Path, default=OUTPUT)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    seen: set[tuple[str, int]] = set()
    rows: list[list[float]] = []
    stamps: list[str] = []
    failed = 0
    for bbox in with_sites(tiles()):
        try:
            data = fetch(bbox, args.refresh)
        except (requests.RequestException, ValueError) as exc:      # the other tiles are cached for the next run
            log.error("%s failed: %s", bbox, exc)
            failed += 1
            continue
        got = rows_from(data["elements"], seen)
        stamps.append((data.get("osm3s") or {}).get("timestamp_osm_base") or "")
        log.info("%s: %d of %d kept", bbox, len(got), len(data["elements"]))
        rows.extend(got)
    if failed:
        log.error("%d tiles failed; nothing written. Run again to ask for those only.", failed)
        return 1
    if len(rows) < MIN_ROWS:
        raise ValueError(f"only {len(rows)} substations; nothing written")
    rows.sort()
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "OpenStreetMap contributors, through Overpass", "source_url": "https://www.openstreetmap.org/copyright",
        "license": "ODbL 1.0", "source_snapshot_at": min(s for s in stamps if s) if any(stamps) else None,
        "note": f"Substations with a mapped voltage of {MIN_KV} kV or more. Points are node positions or the middle of the mapped outline. "
                "A substation with no voltage in OpenStreetMap is left out. Guam, the Northern Marianas and American Samoa are not covered.",
        "count": len(rows), "columns": ["lon", "lat", "kv"], "rows": rows,
    }
    args.output.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    log.info("wrote %d substations, %d KB", len(rows), args.output.stat().st_size // 1024)
    return 0


if __name__ == "__main__":
    sys.exit(main())
