#!/usr/bin/env python3
"""FEMA flood zone for the sites the infrastructure connector does not cover.

    python3 scripts/build_overlay_flood.py [--limit N]

Coal plants, closed industrial plants, military installations, nuclear plant
sites and Energy Department land units join the atlas in build/corpus.mjs, after
the connector has run, so they had no flood zone and every use with a flood
requirement listed them as one fact short.

This asks FEMA the same question the connector asks (one point query per site,
cached on disk, 1.5 s apart) and writes docs/data/overlay-flood.json with the rows
under `overlay_sites`. A row with no zone means FEMA has no flood map there, which
stays unknown. A site not answered in this run keeps its prior row, if it has one;
a failed query is tried again next run.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from connectors.base import prefer_ipv4  # noqa: E402
from connectors.infra_proximity import FLOOD_QUERY_URL, InfraProximity  # noqa: E402
from scripts.build_water_bodies import load_sites  # noqa: E402

DATA = ROOT / "docs" / "data"
OUTPUT = DATA / "overlay-flood.json"
MAX_CONSECUTIVE_FAILURES = 10
log = logging.getLogger("overlay-flood")


def row_for(site_id: str, zone: Optional[str], in_sfha: Optional[bool]) -> dict[str, Any]:
    """One output row. An unmapped point keeps only its id."""
    row: dict[str, Any] = {"id": site_id}
    if zone:
        row["flood_zone"] = zone
    if in_sfha is not None:
        row["in_sfha"] = in_sfha
    return row


def load_rows(path: Path) -> list[dict[str, Any]]:
    """The `overlay_sites` of the existing output; none when there is no file yet."""
    if not path.exists():
        return []
    return json.loads(path.read_text()).get("overlay_sites") or []


def merge_rows(prior: list[dict[str, Any]], new: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """New answers win, unanswered ids keep their prior row. Returns (rows by id, number carried)."""
    merged = {r["id"]: r for r in prior}
    carried = len(merged.keys() - {r["id"] for r in new})
    merged.update((r["id"], r) for r in new)
    return [merged[i] for i in sorted(merged)], carried


def write_atomic(path: Path, payload: dict[str, Any]) -> None:
    tmp = path.with_name(path.name + ".part")
    tmp.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    tmp.replace(path)


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--output", type=Path, default=OUTPUT)
    ap.add_argument("--limit", type=int, default=0, help="ask about only the first N sites, cached ones included (0 = all)")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    prefer_ipv4()

    connector = InfraProximity(cache_dir=ROOT / "data" / "cache")
    sites = [(i, lat, lon) for i, lat, lon, overlay in load_sites(DATA) if overlay]
    rows, failed, streak = [], 0, 0
    for n, (site_id, lat, lon) in enumerate(sites, 1):
        if args.limit and n > args.limit:
            break
        try:
            zone, in_sfha = connector._query_flood_zone(lat, lon, use_cache=True)
        except (requests.RequestException, ValueError, RuntimeError) as err:
            failed += 1
            streak += 1
            log.warning("%s: %s", site_id, err)
            if streak >= MAX_CONSECUTIVE_FAILURES:
                log.error("%d failures in a row; stopping. Rows so far are kept.", streak)
                break
            continue
        streak = 0
        rows.append(row_for(site_id, zone, in_sfha))
        if n % 100 == 0:
            log.info("%d of %d sites", n, len(sites))
    if not rows:
        log.error("no site answered; nothing written")
        return 1
    answered = len(rows)
    rows, carried = merge_rows(load_rows(args.output), rows)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "FEMA National Flood Hazard Layer, flood hazard zones",
        "source_url": FLOOD_QUERY_URL,
        "source_metadata": {"sites_total": len(sites), "sites_asked": answered + failed,
                            "sites_answered": answered, "sites_failed": failed, "rows_carried_forward": carried,
                            "note": "A row without flood_zone is a point FEMA has not mapped: unknown, never 'outside'."},
        "count": 0, "sites": [], "overlay_sites": rows,
    }
    write_atomic(args.output, payload)
    log.info("wrote %s: %d rows (%d carried forward), %d in a mapped zone, %d failed", args.output, len(rows), carried,
             sum("flood_zone" in r for r in rows), failed)
    return 0 if not failed else 2


if __name__ == "__main__":
    sys.exit(main())
