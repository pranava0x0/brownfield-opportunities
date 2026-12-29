#!/usr/bin/env python3
"""What the place around a site looks like: homes close by, rent burden and income.

Writes docs/data/community-context.json, one row per site in the states asked for. Other
states' rows are kept, so states can be added one at a time. The Best reuse view reads it
through build/corpus.mjs.

  homes_half_mi, homes_1mi   housing units in 2020 Census blocks whose internal point is within
                             half a mile or a mile of the site point. Left out when the circle
                             crosses into a state whose blocks were not loaded (`--with`).
  county_rent_burden         share of renter households paying 30% or more of income in rent
  county_median_income       median household income, dollars
                             (both American Community Survey five-year estimates)

Usage:
  python3 scripts/build_community_context.py --state VA --with DC [--limit 20 --output FILE]

The block file is about 300 MB for Virginia. It is cached under data/cache/community.
"""
from __future__ import annotations

import argparse
import json
import logging
import math
import struct
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Iterator, Optional

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from build_county_context import CountyFips, Downloader, FetchError, load_sites  # noqa: E402
from connectors.county_lookup import CountyIndex  # noqa: E402
from schema import SiteRecord  # noqa: E402

LOG = logging.getLogger("community_context")
DATA = ROOT / "docs" / "data"
CACHE = ROOT / "data" / "cache" / "community"
OUTPUT = DATA / "community-context.json"
BLOCK_URL = "https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_{fips}_tabblock20.zip"
ACS_YEAR = 2024
ACS_URL = "https://www2.census.gov/programs-surveys/acs/summary_file/{year}/table-based-SF/data/5YRData/acsdt5y{year}-{table}.dat"
EARTH_MI = 3958.8
STATE_FIPS = dict(zip(
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(),
    "01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split()))


def dbf_rows(stream: Any, wanted: Iterable[str]) -> Iterator[dict[str, str]]:
    """The named columns of a dBASE file, row by row. The Census ships block counts in one."""
    head = stream.read(32)
    count, head_len, row_len = struct.unpack("<IHH", head[4:12])
    fields, at = {}, 1                                     # byte 0 of a row is its deletion mark
    raw = stream.read(head_len - 32)
    for i in range(0, len(raw) - 31, 32):
        if raw[i] == 0x0D:
            break
        name = raw[i:i + 11].split(b"\0")[0].decode("ascii")
        fields[name] = (at, raw[i + 16])
        at += raw[i + 16]
    missing = [w for w in wanted if w not in fields]
    if missing:
        raise ValueError(f"block file has no column {', '.join(missing)}")
    slots = [(w, *fields[w]) for w in wanted]
    for _ in range(count):
        row = stream.read(row_len)
        if len(row) < row_len:
            raise ValueError("block file ends early")
        if row[:1] != b"*":
            yield {name: row[a:a + n].decode("ascii").strip() for name, a, n in slots}


def read_blocks(path: Path) -> list[tuple[float, float, int]]:
    """(lat, lon, housing units) for every block that has homes."""
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if n.endswith(".dbf"))
        with z.open(name) as f:
            return [(float(r["INTPTLAT20"]), float(r["INTPTLON20"]), int(r["HOUSING20"]))
                    for r in dbf_rows(f, ("INTPTLAT20", "INTPTLON20", "HOUSING20")) if int(r["HOUSING20"] or 0) > 0]


def miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    a = (math.sin(math.radians(lat2 - lat1) / 2) ** 2
         + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(math.radians(lon2 - lon1) / 2) ** 2)
    return 2 * EARTH_MI * math.asin(min(1.0, math.sqrt(a)))


class HomeCounter:
    """Homes within a radius of a point, from a grid of blocks."""
    CELL = 0.02                                            # degrees; wider than a mile north to south

    def __init__(self, blocks: Iterable[tuple[float, float, int]]) -> None:
        self.grid: dict[tuple[int, int], list[tuple[float, float, int]]] = {}
        for b in blocks:
            self.grid.setdefault((math.floor(b[0] / self.CELL), math.floor(b[1] / self.CELL)), []).append(b)

    def within(self, lat: float, lon: float, radius_mi: float) -> int:
        dy = math.ceil(radius_mi / 69 / self.CELL)
        dx = math.ceil(radius_mi / (69 * math.cos(math.radians(lat))) / self.CELL)
        y, x = math.floor(lat / self.CELL), math.floor(lon / self.CELL)
        return sum(n for i in range(y - dy, y + dy + 1) for j in range(x - dx, x + dx + 1)
                   for a, o, n in self.grid.get((i, j), ()) if miles(lat, lon, a, o) <= radius_mi)


def acs_counties(text: str, cols: tuple[str, ...]) -> dict[str, dict[str, float]]:
    """County rows of a table-based ACS file: FIPS -> column -> value. Negative codes mean no estimate."""
    lines = iter(text.splitlines())
    head = next(lines).split("|")
    at = {c: head.index(c) for c in cols}
    out: dict[str, dict[str, float]] = {}
    for line in lines:
        if not line.startswith("0500000US"):
            continue
        cells = line.split("|")
        values = {c: float(cells[i]) for c, i in at.items() if cells[i] not in ("", ".") and float(cells[i]) >= 0}
        out[cells[0][9:]] = values
    if not out:
        raise ValueError("no county rows in ACS file")
    return out


RENT = tuple(f"B25070_E{n:03d}" for n in (1, 7, 8, 9, 10, 11))


def rent_burden(row: dict[str, float]) -> Optional[float]:
    """Renters paying 30% or more, among those for whom the share is computed."""
    if any(c not in row for c in RENT):
        return None
    base = row[RENT[0]] - row[RENT[5]]
    return round(sum(row[c] for c in RENT[1:5]) / base, 3) if base > 0 else None


def crosses(lookup: Any, lat: float, lon: float, radius_mi: float, loaded: set[str]) -> bool:
    """Whether the circle reaches land in a state whose blocks are not loaded."""
    for k in range(16):
        t = 2 * math.pi * k / 16
        fips = lookup(lat + radius_mi / 69 * math.sin(t), lon + radius_mi / (69 * math.cos(math.radians(lat))) * math.cos(t))
        if fips and fips[:2] not in loaded:
            return True
    return False


def build_rows(sites: list[dict[str, Any]], homes: HomeCounter, lookup: Any, loaded: set[str],
               rent: dict[str, dict[str, float]], income: dict[str, dict[str, float]], overlay: bool) -> list[dict[str, Any]]:
    out = []
    for s in sites:
        rec: dict[str, Any] = {"id": s["id"], "state": s["state"]}
        if not overlay:
            rec["program"] = s["program"]
        lat, lon = s.get("lat"), s.get("lon")
        if lat is not None and lon is not None:
            for field, r in (("homes_half_mi", 0.5), ("homes_1mi", 1.0)):
                if not crosses(lookup, lat, lon, r, loaded):
                    rec[field] = homes.within(lat, lon, r)
            fips = lookup(lat, lon)
            if fips:
                rec["county_fips"] = fips
                burden, median = rent_burden(rent.get(fips, {})), income.get(fips, {}).get("B19013_E001")
                if burden is not None:
                    rec["county_rent_burden"] = burden
                if median is not None:
                    rec["county_median_income"] = int(median)
        SiteRecord.model_validate({**rec, "program": rec.get("program", "brownfield")})
        out.append(rec)
    return out


def merge(old: dict[str, Any], key: str, rows: list[dict[str, Any]], state: str) -> list[dict[str, Any]]:
    kept = [r for r in old.get(key, []) if r["state"] != state]
    return sorted(kept + rows, key=lambda r: r["id"])


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--state", required=True, choices=sorted(STATE_FIPS))
    ap.add_argument("--with", dest="near", nargs="*", default=[], choices=sorted(STATE_FIPS), help="neighbor states whose blocks to load too")
    ap.add_argument("--limit", type=int, help="first N sites; needs --output")
    ap.add_argument("--output", type=Path, default=OUTPUT)
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if args.limit and args.output == OUTPUT:
        ap.error("--limit needs --output, so a trial run cannot replace the shipped file")
    fetch = Downloader(CACHE)
    try:
        blocks: list[tuple[float, float, int]] = []
        for st in [args.state, *args.near]:
            name = f"tl_2020_{STATE_FIPS[st]}_tabblock20.zip"
            fetch(BLOCK_URL.format(fips=STATE_FIPS[st]), name)
            blocks += read_blocks(CACHE / name)
        tables = [acs_counties(fetch(ACS_URL.format(year=ACS_YEAR, table=t), f"acs{ACS_YEAR}-{t}.dat").decode("utf-8"), cols)
                  for t, cols in (("b25070", RENT), ("b19013", ("B19013_E001",)))]
    except (FetchError, OSError, ValueError) as err:
        LOG.error("not written: %s", err)
        return 1
    LOG.info("%d blocks with homes", len(blocks))
    program, overlay = load_sites(DATA, None)
    nuclear = [{**n, "id": f"NPP-{n['id']}"} for n in json.loads((DATA / "nuclear-civilian-sites.json").read_text())["sites"]]
    lookup = CountyFips(CountyIndex.from_path(DATA / "us-counties-topo.json"))
    homes, loaded = HomeCounter(blocks), {STATE_FIPS[s] for s in [args.state, *args.near]}
    old = json.loads(args.output.read_text()) if args.output.exists() else {}
    out: dict[str, Any] = {}
    for key, rows in (("sites", program), ("overlay_sites", overlay + nuclear)):
        mine = [s for s in rows if s.get("state") == args.state][: args.limit]
        out[key] = merge(old, key, build_rows(mine, homes, lookup, loaded, *tables, overlay=key != "sites"), args.state)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": f"2020 Census blocks (housing units); American Community Survey {ACS_YEAR - 4}-{ACS_YEAR} five-year estimates, tables B25070 and B19013",
        "source_url": ACS_URL.format(year=ACS_YEAR, table="b25070"),
        "source_metadata": {"states": sorted({r["state"] for r in out["sites"] + out["overlay_sites"]}),
                            "blocks": BLOCK_URL.format(fips="XX"), "income": ACS_URL.format(year=ACS_YEAR, table="b19013")},
        "count": len(out["sites"]), **out}
    args.output.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    LOG.info("wrote %d sites and %d overlay sites", len(out["sites"]), len(out["overlay_sites"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
