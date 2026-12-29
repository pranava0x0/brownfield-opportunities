#!/usr/bin/env python3
"""7Q10 low flow for the gages the corpus already uses (issue #31).

`water_flow_cfs` is a long-run annual mean. Withdrawal and discharge permits
are written against low flow, usually the 7Q10: the lowest 7-day average flow
expected once in 10 years. USGS publishes that statistic for part of the gage
network through the StreamStats GageStats service.

How it is fetched. /statistics honours only `statisticGroups`, `page` and
`pageCount`; the region and statistic-code filters are silently ignored and
return everything. Its paging is also unordered, so one pass repeats some rows
and misses others. This script therefore reads the whole low-flow group (about
149,000 rows, 8 pages) and repeats passes with a different page size until the
number of distinct row ids equals the server's own total.

Output: docs/data/low-flow.json
  gages    {gage_id: {low_flow_cfs, low_flow_stat, ...}} for every USGS gage with a 7Q10
  records  one row per corpus site whose existing gage has one; look the gage
           id up in `gages` for the source link and report year. A site absent
           from `records` has a gage without a published 7Q10, or no gage.

    python3 scripts/build_low_flow.py [--refresh]
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors.base import REQUEST_DELAY_S, USER_AGENT, prefer_ipv4  # noqa: E402
from connectors.spatial import haversine_mi  # noqa: E402
from connectors.water_proximity import FLOW_THRESHOLD_CFS, MAX_DISTANCE_MI  # noqa: E402

log = logging.getLogger("build_low_flow")

DATA = ROOT / "docs" / "data"
CACHE = ROOT / "data" / "cache" / "low-flow"
OUTPUT = DATA / "low-flow.json"
SERVICE = "https://streamstats.usgs.gov/gagestatsservices"

LOW_FLOW_GROUP = 4
STAT_7Q10 = 92             # M7D10Y
STAT_7Q10_REGULATED = 1083  # M7D10YC, computed for the regulated period
UNIT_CFS = 44
USGS_AGENCY = 1
PAGE_SIZES = (20000, 17000, 19000, 15000, 18000, 16000, 14000, 13000)


def _get(path: str, params: dict[str, Any]) -> tuple[Any, int]:
    """(JSON body, server-reported total). Retries transient failures."""
    for attempt in range(4):
        time.sleep(REQUEST_DELAY_S if attempt == 0 else 10 * 2 ** (attempt - 1))
        try:
            resp = requests.get(f"{SERVICE}/{path}", params=params, timeout=180,
                                headers={"User-Agent": USER_AGENT})
        except (requests.ConnectionError, requests.Timeout) as e:
            log.warning("connection failure (%s), attempt %d", type(e).__name__, attempt + 1)
            continue
        if resp.status_code in (429, 500, 502, 503, 504):
            log.warning("HTTP %d, attempt %d", resp.status_code, attempt + 1)
            continue
        resp.raise_for_status()
        m = re.search(r"Total Count: (\d+)", resp.headers.get("x-usgswim-messages", ""))
        return resp.json(), int(m.group(1)) if m else -1
    raise RuntimeError(f"gave up on {path} {params}")


def fetch_statistics() -> list[dict[str, Any]]:
    """Every 7Q10 row, read until all low-flow row ids have been seen."""
    seen: set[int] = set()
    kept: dict[int, dict[str, Any]] = {}
    total = -1
    for size in PAGE_SIZES:
        page = 1
        while True:
            rows, total = _get("statistics", {"statisticGroups": LOW_FLOW_GROUP,
                                              "pageCount": size, "page": page})
            for r in rows:
                seen.add(r["id"])
                if r["regressionTypeID"] in (STAT_7Q10, STAT_7Q10_REGULATED):
                    kept[r["id"]] = {k: r.get(k) for k in (
                        "id", "regressionTypeID", "stationID", "value", "unitTypeID",
                        "isPreferred", "yearsofRecord", "citationID", "comments")}
            log.info("page size %d, page %d: %d of %d rows seen, %d are 7Q10",
                     size, page, len(seen), total, len(kept))
            if len(seen) >= total or page * size >= total or not rows:
                break
            page += 1
        if len(seen) >= total > 0:
            return list(kept.values())
    raise RuntimeError(f"saw {len(seen)} of {total} low-flow rows after {len(PAGE_SIZES)} passes")


def fetch(refresh: bool) -> dict[str, Any]:
    path = CACHE / "gagestats.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text())
    stations: dict[int, dict[str, Any]] = {}
    for code in ("M7D10Y", "M7D10YC"):
        rows, total = _get("stations", {"regressionTypes": code, "pageCount": 50000, "page": 1})
        if len(rows) != total:
            raise RuntimeError(f"stations {code}: got {len(rows)} of {total}")
        for s in rows:
            stations[s["id"]] = {"code": s["code"], "agency": s.get("agencyID"),
                                 "regulated": s.get("isRegulated")}
    citations, _ = _get("citations", {})
    bundle = {
        "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "stations": [{"id": k, **v} for k, v in stations.items()],
        "citations": citations, "statistics": fetch_statistics(),
    }
    CACHE.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(bundle))
    return bundle


# ---- pure logic ------------------------------------------------------------

def citation_year(citation: Optional[dict[str, Any]]) -> int:
    m = re.match(r"\s*(\d{4})\b", (citation or {}).get("title") or "")
    return int(m.group(1)) if m else 0


def choose(rows: list[dict[str, Any]], citations: dict[int, dict[str, Any]]) -> Optional[dict[str, Any]]:
    """The one 7Q10 to use for a gage.

    A gage can carry several, from different reports. Regulated-period values
    win, because that is the river as it runs below today's dams. Then the
    value USGS marks preferred, then the newest report, then the lowest value.
    """
    usable = [r for r in rows if r.get("unitTypeID") == UNIT_CFS
              and isinstance(r.get("value"), (int, float)) and r["value"] >= 0]
    if not usable:
        return None
    return min(usable, key=lambda r: (
        r["regressionTypeID"] != STAT_7Q10_REGULATED, not r.get("isPreferred"),
        -citation_year(citations.get(r.get("citationID"))), r["value"], r["id"]))


def gage_table(bundle: dict[str, Any]) -> dict[str, dict[str, Any]]:
    citations = {c["id"]: c for c in bundle["citations"]}
    by_station: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for r in bundle["statistics"]:
        by_station[r["stationID"]].append(r)
    out: dict[str, dict[str, Any]] = {}
    for s in bundle["stations"]:
        best = choose(by_station.get(s["id"], []), citations)
        if s["agency"] != USGS_AGENCY or best is None:
            continue
        row: dict[str, Any] = {
            "gage_id": s["code"], "low_flow_cfs": round(best["value"], 3), "low_flow_stat": "7Q10",
            "low_flow_source_url": f"{SERVICE}/stations/{s['code']}",
        }
        if best["regressionTypeID"] == STAT_7Q10_REGULATED:
            row["low_flow_period"] = "regulated"
        cite = citations.get(best.get("citationID")) or {}
        year = citation_year(cite)
        if year:
            row["low_flow_report_year"] = year
        if str(cite.get("citationURL") or "").startswith("http"):
            row["low_flow_report_url"] = cite["citationURL"]
        out[s["code"]] = row
    return dict(sorted(out.items()))


def drop_impossible(table: dict[str, dict[str, Any]], mean_flow: dict[str, float]) -> list[str]:
    """Remove gages whose 7Q10 is above the long-run mean flow at the same gage.

    A 7-day drought flow cannot exceed the mean of the same river, so one of
    the two numbers describes different conditions. Returns the ids removed.
    """
    bad = [g for g, r in table.items() if g in mean_flow and r["low_flow_cfs"] > mean_flow[g]]
    for g in bad:
        del table[g]
    return bad


def nearest_big_gage(lat: float, lon: float, gages: list[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Nearest gage in `gages`, exact great-circle, within the water join's cap."""
    best, best_d = None, MAX_DISTANCE_MI
    for g in gages:
        if abs(g["lat"] - lat) > 0.75:  # 50 mi of latitude is 0.73 degrees
            continue
        d = haversine_mi(lat, lon, g["lat"], g["lon"])
        if d <= best_d:
            best, best_d = g, d
    return best


# ---- main ------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--refresh", action="store_true", help="re-download from USGS")
    ap.add_argument("--output", type=Path, default=OUTPUT)
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    prefer_ipv4()

    bundle = fetch(args.refresh)
    table = gage_table(bundle)
    gages = json.loads((DATA / "streamgages.json").read_text())["sites"]
    bad = drop_impossible(table, {g["gage_id"]: g["mean_flow_cfs"] for g in gages if g.get("mean_flow_cfs")})
    log.info("%d gages with a 7Q10; dropped %d where it exceeds the mean flow: %s",
             len(table), len(bad), bad[:10])
    if not table:
        log.error("no 7Q10 values; refusing to write an empty file")
        return 1

    # water-proximity.json stores the nearest gage's id but only the distance
    # and flow of the nearest gage above 100 cfs, so that one is found again
    # here and accepted only when both stored numbers match.
    big = [g for g in gages if (g.get("mean_flow_cfs") or 0) >= FLOW_THRESHOLD_CFS]
    where = {}
    for name in ("sites.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json"):
        for s in json.loads((DATA / name).read_text())["sites"]:
            where[s["id"]] = (s.get("lat"), s.get("lon"))
    records, near_n, big_n, big_total, mismatched = [], 0, 0, 0, 0
    for w in json.loads((DATA / "water-proximity.json").read_text())["sites"]:
        row: dict[str, Any] = {"id": w["id"], "program": w["program"]}
        near = table.get(w.get("water_gage_id"))
        if near:
            near_n += 1
            row.update(low_flow_gage_id=near["gage_id"], low_flow_cfs=near["low_flow_cfs"],
                       low_flow_stat=near["low_flow_stat"])
        lat, lon = where.get(w["id"], (None, None))
        if w.get("water_100cfs_gage_mi") is not None and lat is not None:
            big_total += 1
            g = nearest_big_gage(lat, lon, big)
            if g is None or g["mean_flow_cfs"] != w.get("water_100cfs_flow_cfs"):
                mismatched += 1
            elif g["gage_id"] in table:
                big_n += 1
                row.update(water_100cfs_gage_id=g["gage_id"],
                           water_100cfs_low_flow_cfs=table[g["gage_id"]]["low_flow_cfs"])
        if len(row) > 1:
            records.append(row)

    payload = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": "USGS StreamStats GageStats service",
        "source_url": SERVICE,
        "source_metadata": {
            "source_url": SERVICE, "retrieved_at": bundle["retrieved_at"],
            "statistic": "7Q10: lowest 7-day average flow expected once in 10 years",
            "gages_in_corpus_catalog": sum(g["gage_id"] in table for g in gages),
            "gage_catalog_size": len(gages),
            "sites_with_nearest_gage_7q10": near_n,
            "sites_with_100cfs_gage_7q10": big_n, "sites_with_100cfs_gage": big_total,
            "gages_dropped_above_mean_flow": bad,
            "note": ("Published for part of the gage network only; a site missing from `records` has no "
                     "published figure at its gage, which is not a low flow of zero. Values come from "
                     "reports of different years (low_flow_report_year). The gage may be on a different "
                     "stream from any intake, and 7Q10 is not an allocation or a permit limit."),
        },
        "count": len(records), "gages": table, "sites": records,
    }
    args.output.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    log.info("wrote %s: %d site rows; nearest gage %d, 100 cfs gage %d of %d (%d did not match the stored gage)",
             args.output, len(records), near_n, big_n, big_total, mismatched)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
