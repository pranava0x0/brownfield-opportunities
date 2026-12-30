#!/usr/bin/env python3
"""Solar and battery plants that entered service since 2022, for the outcome audit.

Reads the EIA-860M workbook pinned in connectors/eia860m_source.py from
data/cache (scripts/build_coal_plants.py reads the same file). Units of one
plant that share a technology and an opening year become one row. The
coordinates are the plant's own, as reported to EIA.

  python3 scripts/build_new_generators.py [--workbook PATH]   # writes docs/data/new-generators.json
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import logging
import sys
from pathlib import Path
from typing import Any, Iterable, Optional

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors.eia860m_source import EIA_860M_URL, EIA_CACHE_FILENAME, EIA_WORKBOOK_MONTH  # noqa: E402
from scripts.build_coal_plants import mw, read_sheet  # noqa: E402

OUT = ROOT / "docs" / "data" / "new-generators.json"
FIRST_YEAR = 2022
KINDS = {"Solar Photovoltaic": "solar", "Batteries": "battery"}
log = logging.getLogger("new-generators")


def number(value: Any) -> Optional[float]:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def collect(rows: Iterable[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """One row per plant, kind and opening year, and the number of units skipped for a missing fact."""
    plants: dict[tuple[int, str, int], dict[str, Any]] = {}
    skipped = 0
    for row in rows:
        kind = KINDS.get(str(row.get("Technology") or ""))
        year = number(row.get("Operating Year"))
        if not kind or (year is not None and year < FIRST_YEAR):
            continue
        plant, lat, lon = (number(row.get(k)) for k in ("Plant ID", "Latitude", "Longitude"))
        if year is None or plant is None or not lat or not lon or mw(row) <= 0:
            skipped += 1
            continue
        key = (int(plant), kind, int(year))
        rec = plants.setdefault(key, {"plant_id": key[0], "kind": kind, "year": key[2], "name": str(row.get("Plant Name") or "").strip(),
                                      "state": row.get("Plant State"), "lat": round(lat, 5), "lon": round(lon, 5), "mw": 0.0})
        rec["mw"] += mw(row)
    out = [{**r, "mw": round(r["mw"], 1)} for _, r in sorted(plants.items())]
    return out, skipped


def planned_plants(rows: Iterable[dict[str, Any]]) -> list[int]:
    """Plants EIA already lists as planned. A forward test scores these apart: their sites were known."""
    return sorted({int(p) for r in rows if str(r.get("Technology") or "") in KINDS and (p := number(r.get("Plant ID"))) is not None})


def main(argv: Optional[list[str]] = None) -> int:
    import openpyxl
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workbook", type=Path, default=ROOT / "data" / "cache" / EIA_CACHE_FILENAME)
    args = parser.parse_args(argv)
    if not args.workbook.exists():
        log.error("no workbook at the given path; download %s first", EIA_860M_URL)
        return 1
    wb = openpyxl.load_workbook(io.BytesIO(args.workbook.read_bytes()), read_only=True)
    rows, skipped = collect(r for name in wb.sheetnames if name in ("Operating", "Operating_PR") for r in read_sheet(wb, name))
    planned = planned_plants(r for name in wb.sheetnames if name in ("Planned", "Planned_PR") for r in read_sheet(wb, name))
    if not rows:
        log.error("the workbook has no solar or battery plant since %d; nothing written", FIRST_YEAR)
        return 1
    OUT.write_text(json.dumps({
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "source": f"EIA-860M Preliminary Monthly Electric Generator Inventory ({EIA_WORKBOOK_MONTH})",
        "source_url": EIA_860M_URL,
        "through": EIA_WORKBOOK_MONTH,
        "first_year": FIRST_YEAR,
        "count": len(rows),
        "planned_plant_ids": planned,
        "records": rows,
    }, separators=(",", ":")) + "\n")
    log.info("wrote %d plants, skipped %d units with no year, location or size", len(rows), skipped)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
