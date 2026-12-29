#!/usr/bin/env python3
"""Cleanup sites a state or EPA tracks today, checked against the atlas.

Writes docs/data/state-program-sites.json: one row per site in a state's voluntary cleanup
program, and one per brownfield property on EPA's current list, for the states in STATE_LAYERS.
A row carries `atlas_id` when the atlas already holds the site. The rest are what the atlas is
missing: its own brownfield list is EPA's August 2021 copy, and no state program is in it.

No distance or land fact is joined to a missing site, so the Best reuse page lists it and does
not rank it.

A state program row matches an atlas site within half a mile when the street address is the
same, the name is the same, or the names share two or more distinctive words.

Usage: python3 scripts/build_state_program_sites.py --state VA [--output FILE]
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from build_community_context import miles  # noqa: E402
from build_county_context import load_sites  # noqa: E402
from build_epa_land_status import CIMC_URL, bf_key, fetch_features, merge_ready  # noqa: E402
from schema import StateProgramSite  # noqa: E402

LOG = logging.getLogger("state_program_sites")
DATA = ROOT / "docs" / "data"
OUTPUT = DATA / "state-program-sites.json"
MATCH_MI = 0.5

# One verified public layer per state. `fields` maps our names to the layer's.
STATE_LAYERS: dict[str, dict[str, Any]] = {
    "VA": {"program": "Virginia Voluntary Remediation Program",
           "url": "https://apps.deq.virginia.gov/arcgis/rest/services/public/EDMA/MapServer/99",
           "page": "https://geohub-vadeq.hub.arcgis.com/",
           "fields": {"key": "SITE_NUMBER", "name": "SITE_NAME", "status": "PRIMARY_STATUS", "detail": "SECONDARY_STATUS", "address": "STREET1", "city": "CITY", "zip": "ZIP"}},
}
# When a site has several rows, the status that says most about where it stands now.
STATUS_ORDER = ("Certificate Amendment", "Certificate Issued", "Enrolled in Program", "Pre-VRP", "Potential Site", "Terminated")
# A detail that only repeats or points back to the status.
EMPTY_DETAIL = {"Refer to Certificate Status", "Undetermined", "Other"}
COMMON = set("former the site property properties inc llc co corp corporation company of and at street st road rd avenue ave drive dr "
             "highway hwy boulevard blvd lane ln north south east west n s e w plant building facility center shopping parcel".split())
STREET = {"street": "st", "road": "rd", "avenue": "ave", "drive": "dr", "highway": "hwy", "boulevard": "blvd", "lane": "ln", "north": "n", "south": "s", "east": "e", "west": "w"}


def site_name(name: Optional[str], address: Optional[str], key: str) -> Optional[str]:
    """A name that says a person's home or estate is replaced by the address: only organizations are named."""
    if name and re.search(r"\b(residence|(?<!real )estate)\b", name, re.I):
        return address or f"Site {key}"
    return name


def number(value: Any) -> Optional[float]:
    """A finite coordinate, or None. The service writes a missing point as the text NaN."""
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return v if abs(v) <= 180 else None


def clean(value: Any) -> Optional[str]:
    text = re.sub(r"\s+", " ", str(value)).strip() if value is not None else ""
    return text or None


def words(text: Optional[str]) -> list[str]:
    return re.sub(r"[^a-z0-9 ]", " ", (text or "").lower()).split()


def address_key(text: Optional[str]) -> str:
    """'123 East Main Street' and '123 E. Main St' are one address. No house number, no key."""
    w = [STREET.get(x, x) for x in words(text)]
    return " ".join(w) if w and w[0][0].isdigit() and len(w) > 1 else ""


def same_site(a: dict[str, Any], b: dict[str, Any]) -> bool:
    ka, kb = address_key(a.get("address")), address_key(b.get("address"))
    if ka and ka == kb:
        return True
    na, nb = ([w for w in words(x.get("name")) if w not in COMMON] for x in (a, b))
    return bool(na) and (na == nb or len({w for w in na if len(w) > 2} & {w for w in nb if len(w) > 2}) >= 2)


def match(row: dict[str, Any], others: Iterable[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """The nearest site within range that is the same one."""
    if row.get("lat") is None:
        return None
    near = [(miles(row["lat"], row["lon"], o["lat"], o["lon"]), o) for o in others
            if o.get("lat") is not None and abs(o["lat"] - row["lat"]) < 0.02]
    hits = sorted(((d, o["id"], o) for d, o in near if d <= MATCH_MI and same_site(row, o)), key=lambda h: h[:2])
    return hits[0][2] if hits else None


def program_rows(features: list[dict[str, Any]], state: str, layer: dict[str, Any]) -> list[dict[str, Any]]:
    """One row per program site. The layer repeats a site once per certificate or address."""
    groups: dict[str, list[dict[str, Any]]] = {}
    for f in features:
        a, g = f["attributes"], f.get("geometry") or {}
        row = {k: clean(a.get(v)) for k, v in layer["fields"].items()}
        if row["key"] and row["name"]:
            groups.setdefault(row["key"], []).append({**row, "lat": number(g.get("y")), "lon": number(g.get("x"))})
    out = []
    for key, rows in groups.items():
        best = min(rows, key=lambda r: (STATUS_ORDER.index(r["status"]) if r["status"] in STATUS_ORDER else 99, r["lat"] is None))
        rec = {"id": f"{state}-{key}", "state": state, "list": "state", "program": layer["program"], "name": site_name(best["name"], best["address"], key), "status": best["status"],
               "detail": None if best["detail"] in EMPTY_DETAIL else best["detail"], "address": best["address"], "city": best["city"], "zip": best["zip"],
               "lat": best["lat"], "lon": best["lon"], "source_url": layer["page"]}
        if rec["lat"] is None or rec["lon"] is None:
            rec["lat"] = rec["lon"] = None
        out.append(rec)
    return out


def epa_rows(attributes: list[dict[str, Any]], state: str) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for a in attributes:
        if key := bf_key(a.get("BF_PROPERTY_ID")):
            groups.setdefault(key, []).append(a)
    out = []
    for key, rows in groups.items():
        a, lat, lon = rows[0], number(rows[0].get("LATITUDE")), number(rows[0].get("LONGITUDE"))
        name = clean(a.get("BF_PROPERTY_NAME")) or clean(a.get("PRIMARY_NAME"))
        if not name:
            LOG.warning("EPA property %s has no name; left out", key)
            continue
        name = site_name(name, clean(a.get("LOCATION_ADDRESS")), key)
        ready = merge_ready(r.get("BF_READY_FOR_REUSE_IND") for r in rows)
        out.append({"id": f"ACRES-{key}", "state": state, "list": "epa", "program": "EPA brownfield grant property", "name": name,
                    "status": "Reported ready for reuse" if ready == "Y" else None, "detail": None, "address": clean(a.get("LOCATION_ADDRESS")),
                    "city": clean(a.get("CITY_NAME")), "zip": clean(a.get("POSTAL_CODE")),
                    "lat": lat if lon is not None else None, "lon": lon if lat is not None else None,
                    "source_url": "https://www.epa.gov/cleanups/cleanups-my-community"})
    return out


def join(state_rows: list[dict[str, Any]], epa: list[dict[str, Any]], atlas: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Mark what the atlas holds. A state row that is also a missing EPA property points to it, so it counts once."""
    ids = {s["id"] for s in atlas}
    missing = []
    for r in epa:
        if r["id"] in ids:
            r["atlas_id"] = r["id"]
        else:
            missing.append(r)
    for r in state_rows:
        if hit := match(r, atlas):
            r["atlas_id"] = hit["id"]
        elif hit := match(r, missing):
            r["same_as"] = hit["id"]
    out = [{k: v for k, v in r.items() if v is not None} for r in state_rows + epa]
    return sorted(out, key=lambda r: r["id"])


def atlas_sites(state: str) -> list[dict[str, Any]]:
    program, overlay = load_sites(DATA, None)
    return [{"id": s["id"], "name": s.get("name"), "address": s.get("address"), "lat": number(s.get("lat")), "lon": number(s.get("lon"))}
            for s in program + overlay if s.get("state") == state]


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--state", required=True, choices=sorted(STATE_LAYERS))
    ap.add_argument("--output", type=Path, default=OUTPUT)
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    layer = STATE_LAYERS[args.state]
    try:
        features = fetch_features(layer["url"], "1=1", ",".join(["OBJECTID", *layer["fields"].values()]), geometry=True, page_size=1000)
        epa = fetch_features(CIMC_URL, f"STATE_CODE='{args.state}' AND BF_PROPERTY_ID IS NOT NULL",
                             "OBJECTID,BF_PROPERTY_ID,BF_PROPERTY_NAME,PRIMARY_NAME,LOCATION_ADDRESS,CITY_NAME,POSTAL_CODE,LATITUDE,LONGITUDE,BF_READY_FOR_REUSE_IND", page_size=1000)
    except Exception as err:  # any source failure leaves the shipped file as it was
        LOG.error("not written: %s", err)
        return 1
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    rows = [{**r, "verified_at": today} for r in
            join(program_rows(features, args.state, layer), epa_rows([f["attributes"] for f in epa], args.state), atlas_sites(args.state))]
    for r in rows:
        StateProgramSite.model_validate(r)
    old = json.loads(args.output.read_text())["sites"] if args.output.exists() else []
    rows = sorted([r for r in old if r["state"] != args.state] + rows, key=lambda r: r["id"])
    args.output.write_text(json.dumps({"generated_at": today, "source": f"EPA Cleanups in My Community; {'; '.join(l['program'] for l in STATE_LAYERS.values())}",
                                       "source_url": layer["url"], "count": len(rows), "sites": rows}, ensure_ascii=False, separators=(",", ":")) + "\n")
    LOG.info("%s: %s", args.state, dict(Counter((r["list"], "in the atlas" if "atlas_id" in r else "same as an EPA row" if "same_as" in r else "missing") for r in rows)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
