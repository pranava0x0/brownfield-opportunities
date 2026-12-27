#!/usr/bin/env python3
"""Build docs/data/nickel-anchors.json — the US nickel supply-chain catalog.

What this is
------------
A curated catalog of the places that make a nickel refinery site good or bad:
where the feedstock is, where the offtake is, where bulk sulfuric acid comes
from, and the one site in the country that has actually been a nickel refinery
before. The `nickel-anchor-proximity` connector distance-joins it onto all
46,759 corpus sites; docs/nickel-score.js scores against those distances.

An OVERLAY like coal-conversions.json, NOT a SiteRecord set — it stays out of
schema.py's Payload pipeline, but every row IS validated against
schema.NickelAnchor here and again in CI.

Why curated
-----------
There is no authoritative public GIS layer of US mineral processing plants.
The USGS "Active Mines and Mineral Processing Plants" dataset is a 2003 layer
package, and the ArcGIS-Online search for a live equivalent returns only
third-party storymap copies (probed 2026-09-08, data-source-research.md §34).
So this follows the coal-conversions contract: per-row citation plus a
verified_at date, re-audited on a quarterly cadence.

Coordinates: two tiers, and the distinction is enforced
-------------------------------------------------------
`site` rows carry a lat/lon from a source that located that specific facility.
`locality` rows carry the **Census Gazetteer internal point** for a named
place, fetched live from the 2024 national place file — good to a few miles.

The tiering exists because the alternative was typing town coordinates from
memory, which is fabrication wearing a plausible number's clothing. A demand
centre 500 miles away does not need site precision; it needs an honest label
saying it does not have it. `coord_precision` carries that label and
schema.NickelAnchor forbids omitting it.

Re-run: `python3 scripts/build_nickel_anchors.py`
"""
from __future__ import annotations

import io
import json
import logging
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from schema import NickelAnchor  # noqa: E402

log = logging.getLogger("build_nickel_anchors")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

OUT_PATH = ROOT / "docs" / "data" / "nickel-anchors.json"
CACHE = ROOT / "data" / "cache" / "census_gazetteer_place_2024.txt"
GAZETTEER_URL = (
    "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/"
    "2024_Gaz_place_national.zip"
)
USER_AGENT = "brownfield-opportunities/nickel-anchors (census.gov gazetteer)"

# Curated rows. `lat`/`lon` present => site precision, and the source_url must
# be the thing that located it. `locality` present => resolved from the
# gazetteer below. Never both.
ANCHORS: list[dict] = [
    # --- Feedstock: the only US primary nickel mine, and its mill ----------
    {
        "id": "NIA-eagle-mine", "name": "Eagle Mine", "kind": "feedstock_mine",
        "state": "MI", "lat": 46.746, "lon": -87.881, "coord_precision": "site",
        "status": "Operating (Talon Metals, acquired January 2026)",
        "note": "The only operating primary nickel-copper mine in the United "
                "States. Its concentrate currently leaves the country to be "
                "smelted at Sudbury, Ontario — the gap a domestic refinery "
                "would close.",
        "source_url": "https://talonmetals.com/talon-metals-completes-previously-announced-acquisition-of-lundin-minings-eagle-mine-and-humboldt-mill-operations-creating-a-multi-asset-u-s-nickel-copper-company/",
    },
    {
        "id": "NIA-humboldt-mill", "name": "Humboldt Mill", "kind": "feedstock_mine",
        "state": "MI", "lat": 46.484, "lon": -87.898, "coord_precision": "site",
        "status": "Operating; selected for Tamarack processing September 10, 2026",
        "note": "Talon selected its existing Humboldt Mill for Tamarack processing on September 10, 2026. Future Tamarack processing remains dependent on project development; existing plant proximity does not establish available toll-processing capacity.",
        "verified_at": "2026-12-27",
        "source_url": "https://talonmetals.com/talon-metals-selects-humboldt-mill-as-the-processing-location-for-tamarack-project/",
    },
    {
        "id": "NIA-tamarack", "name": "Tamarack nickel-copper project",
        "kind": "feedstock_mine", "state": "MN", "locality": "Tamarack city",
        "coord_precision": "locality",
        "status": "Environmental review; scoping comments closed Sep 14, 2026, EIS not yet drafted",
        "note": "A US nickel sulfide project in state environmental review. Talon signed a conditional 2022 agreement to supply Tesla 75,000 t of nickel in concentrate, with a January 2026 production target that has passed. Talon now plans to process the ore at Humboldt Mill in Michigan.",
        "source_url": "https://www.dnr.state.mn.us/input/environmentalreview/tamarack-nickel-project.html",
    },
    {
        "id": "NIA-madison-mine", "name": "Madison Mine (US Strategic Metals)",
        "kind": "feedstock_mine", "state": "MO", "lat": 37.560, "lon": -90.294,
        "coord_precision": "site",
        "status": "Not confirmed operating; dewatering permit under state review (December 2026)",
        "note": "Former lead mine and Superfund site near Fredericktown where US Strategic Metals plans to recover cobalt and nickel from mine waste. A 2021 company release said its hydrometallurgical facility was near completion; no source confirms it has been commissioned. The company faces an EPA Clean Water Act lawsuit.",
        "source_url": "https://www.stlpr.org/health-science-environment/2026-12-24/mining-company-seeks-permit-in-fredericktown-to-drain-historic-lead-mine-amid-environmental-concerns",
    },
    {
        "id": "NIA-warren-union", "name": "Warren/Union nickel deposit (Exiro)",
        "kind": "feedstock_mine", "state": "ME", "lat": 44.191, "lon": -69.245,
        "coord_precision": "site",
        "status": "Exploration stalled; Union and Warren restricted industrial metal mining in June 2024",
        "note": "Nickel-copper-cobalt sulfide around Crawford Pond. No public "
                "grade or tonnage. Maine's Chapter 200 rules constrain the "
                "mine but explicitly do not reach a refinery.",
        "source_url": "https://www.bangordailynews.com/2024/06/13/midcoast/midcoast-environment/union-warren-mining-restrictions-exiro-xoasq1i29i/",
        "verified_at": "2026-09-08",
    },
    # --- Feedstock: recycled ------------------------------------------------
    {
        "id": "NIA-rev-nickel", "name": "REV Nickel (Revex Technologies)",
        "kind": "feedstock_recycled", "state": "MI", "locality": "Ishpeming city",
        "coord_precision": "locality",
        "status": "DOE award of up to $145M announced; final agreement not confirmed",
        "note": "Proposes to reprocess Eagle Mine tailings and spent lithium-ion batteries into nickel concentrate. DOE announced up to $145M; a further $50M from Michigan was still being finalized as of March 2025.",
        "source_url": "https://www.uppermichiganssource.com/2025/03/10/revex-technologies-receives-145m-grant-production-critical-minerals/",
        "verified_at": "2026-09-08",
    },
    # --- Refineries: planned ------------------------------------------------
    {
        "id": "NIA-westwin-lawton", "name": "Westwin Elements demonstration plant, Lawton",
        "kind": "refinery_planned", "state": "OK", "locality": "Lawton city",
        "coord_precision": "locality",
        "status": "Demonstration plant (20 t/yr); commercial Phase 1 moved to Natchez, MS",
        "note": "Nickel carbonyl demonstration plant. On October 5, 2026 Westwin chose Natchez, Mississippi for its commercial refinery, which had earlier been planned for Lawton.",
        "source_url": "https://www.westwinelements.com/media-coverage/westwinelementsselectsnatchezmsforclass1nickelrefinery",
    },
    {
        "id": "NIA-westwin-natchez", "name": "Westwin Elements nickel refinery, Natchez",
        "kind": "refinery_planned", "state": "MS", "locality": "Natchez city",
        "coord_precision": "locality",
        "status": "Announced October 2026; construction not started; 2029 target",
        "note": "Planned $502M Class 1 nickel refinery at the Belwood Industrial "
                "Site beside Natchez's inland port on the Mississippi River. "
                "Phase 1 targets 18,000 t/yr, subject to financing, permitting "
                "and engineering.",
        "source_url": "https://www.westwinelements.com/media-coverage/westwinelementsselectsnatchezmsforclass1nickelrefinery",
    },
    {
        "id": "NIA-beulah-bmpf", "name": "Talon Battery Minerals Processing Facility",
        "kind": "refinery_planned", "state": "ND", "locality": "Beulah city",
        "coord_precision": "locality",
        "status": "Not advancing construction (Talon decision September 10, 2026)",
        "proximity_eligible": False,
        "note": "Talon discontinued advancement of the proposed Beulah processing facility after selecting its existing Humboldt Mill in Michigan. Its US$114.8M DOE funding agreement had supported Beulah; Talon said on September 10, 2026 it was working with DOE on the award's future. Retained as historical project context, not a forthcoming refinery.",
        "source_url": "https://talonmetals.com/talon-metals-selects-humboldt-mill-as-the-processing-location-for-tamarack-project/",
    },
    # --- Refinery: historic, and the reuse precedent ------------------------
    {
        "id": "NIA-port-nickel", "name": "Port Nickel (former AMAX Metals Recovery)",
        "kind": "refinery_historic", "state": "LA", "lat": 29.858, "lon": -89.963,
        "coord_precision": "site",
        "status": "387-acre tract for sale ($29.9M) or lease, listing updated 2026-12-03",
        "note": "Built 1957-58 by a Freeport Sulphur subsidiary to refine Moa Bay ore; closed in 1959. AMAX refined nickel and cobalt here from 1974 to 1985, then processed spent refinery catalysts, recovering nickel among other metals, until 2000. The current Louisiana site listing shows a Mississippi River dock, Norfolk Southern on an active on-site spur with reciprocal switching, and Foreign Trade Zone status.",
        "source_url": "https://www.epa.gov/system/files/documents/2025-05/amax-metals-ready-for-reuse-determination.pdf",
    },
    # --- Demand -------------------------------------------------------------
    {
        "id": "NIA-nas-ghent", "name": "North American Stainless, Ghent",
        "kind": "demand_stainless", "state": "KY", "locality": "Ghent city",
        "coord_precision": "locality", "status": "Operating; $244M expansion announced 2023",
        "note": "Kentucky calls it the largest fully integrated US stainless producer, on 1,600 acres in Carroll County beside the Ohio River. Stainless is the majority of world nickel demand, though this mill runs heavily on scrap.",
        "source_url": "https://newkentuckyhome.ky.gov/Newsroom/NewsPage/012623_NAS",
    },
    {
        "id": "NIA-ultium-spring-hill", "name": "Ultium Cells, Spring Hill",
        "kind": "demand_battery", "state": "TN", "locality": "Spring Hill city",
        "coord_precision": "locality", "status": "LFP storage cells plus continuing high-nickel cells; LMR retooling announced",
        "note": "GM says Spring Hill will keep making high-nickel batteries while the plant adds LFP storage cells and retools for lithium manganese-rich cells. Nickel purchase volume is unverified.",
        "source_url": "https://www.manufacturingdive.com/news/caterpillar-ultium-cells-1b-facility-investments-avio-usa-genentech/831996/",
    },
    {
        "id": "NIA-ultium-warren", "name": "Ultium Cells, Warren",
        "kind": "demand_battery", "state": "OH", "locality": "Warren city",
        "coord_precision": "locality", "status": "Operating; restarted August 2026 after a seven-month shutdown",
        "note": "The Ohio Valley anchor of the same corridor.",
        "source_url": "https://www.manufacturingdive.com/news/caterpillar-ultium-cells-1b-facility-investments-avio-usa-genentech/831996/",
    },
    {
        "id": "NIA-blueoval-glendale", "name": "Ford Energy Systems, Glendale (former BlueOval SK)",
        "kind": "demand_battery", "state": "KY", "locality": "Elizabethtown city",
        "coord_precision": "locality", "status": "Retooling for LFP stationary storage; production planned late 2027",
        "nickel_demand_eligible": False,
        "note": "Ford reports EV battery production ended in December 2025 and the Kentucky plant is converting to lithium iron phosphate (LFP) storage batteries. LFP does not establish nickel demand; retained as manufacturing context, excluded from nickel-demand distance. The Elizabethtown Census point is about 10 miles from Glendale, not the factory footprint.",
        "source_url": "https://www.fordenergy.com/newsroom/kentucky-gigafactory",
    },
    # --- Bulk sulfuric acid -------------------------------------------------
    {
        "id": "NIA-acid-mulberry", "name": "Central Florida phosphate acid complex",
        "kind": "reagent_acid", "state": "FL", "locality": "Mulberry city",
        "coord_precision": "locality", "status": "Operating",
        "note": "Mosaic's Florida phosphate plants, including New Wales in Polk County, make sulfuric acid from molten sulfur, primarily for their own use. A hydromet refinery would need merchant acid or its own sulfur burner.",
        "source_url": "https://www.sec.gov/Archives/edgar/data/1285785/000128578526000017/mos-20251231.htm",
    },
    {
        "id": "NIA-acid-garfield", "name": "Kennecott Garfield smelter acid plant",
        "kind": "reagent_acid", "state": "UT", "locality": "Magna metro township",
        "coord_precision": "locality", "status": "Operating",
        "note": "One of two operating US copper smelters; its acid plant is a "
                "byproduct sulfuric acid source.",
        "source_url": "https://www.riotinto.com/-/media/content/documents/products/copper/rt-copper-sulfuric-acid",
    },
    {
        "id": "NIA-acid-miami-az", "name": "Freeport-McMoRan Miami smelter acid plant",
        "kind": "reagent_acid", "state": "AZ", "locality": "Miami town",
        "coord_precision": "locality", "status": "Operating",
        "note": "The other operating US copper smelter. Its byproduct acid is Freeport's largest source for its own North American leaching, so merchant supply is unverified.",
        "source_url": "https://fcx.com/operations/north-america",
    },
]

VERIFIED_AT = "2026-12-27"


def _load_gazetteer() -> dict[tuple[str, str], tuple[float, float]]:
    """{(state, place name): (lat, lon)} from the Census place gazetteer."""
    if CACHE.exists():
        text = CACHE.read_text()
    else:
        req = urllib.request.Request(GAZETTEER_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=120) as resp:
            blob = resp.read()
        with zipfile.ZipFile(io.BytesIO(blob)) as zf:
            name = next(n for n in zf.namelist() if n.endswith(".txt"))
            text = zf.read(name).decode("utf-8", errors="replace")
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(text)
        log.info("cached Census gazetteer (%d KB)", len(text) // 1024)

    out: dict[tuple[str, str], tuple[float, float]] = {}
    lines = text.splitlines()
    header = [h.strip() for h in lines[0].split("\t")]
    ix = {h: i for i, h in enumerate(header)}
    for line in lines[1:]:
        parts = line.split("\t")
        if len(parts) <= ix["INTPTLONG"]:
            continue
        try:
            key = (parts[ix["USPS"]].strip(), parts[ix["NAME"]].strip())
            out[key] = (float(parts[ix["INTPTLAT"]]), float(parts[ix["INTPTLONG"]]))
        except (ValueError, IndexError):
            continue
    return out


def build() -> int:
    gaz = _load_gazetteer()
    rows: list[dict] = []
    for raw in ANCHORS:
        row = dict(raw)
        has_site = "lat" in row and "lon" in row
        has_locality = "locality" in row
        if has_site == has_locality:
            log.error("%s: needs exactly one of explicit lat/lon or locality", row["id"])
            return 1
        if has_locality:
            key = (row["state"], row["locality"])
            hit = gaz.get(key)
            if hit is None:
                log.error("%s: gazetteer has no place %r in %s",
                          row["id"], row["locality"], row["state"])
                return 1
            row["lat"], row["lon"] = round(hit[0], 5), round(hit[1], 5)
        row.setdefault("verified_at", VERIFIED_AT)
        rows.append(NickelAnchor.model_validate(row).model_dump())

    rows.sort(key=lambda r: (r["kind"], r["id"]))
    payload = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source": "Curated from research/nickel-*-2026-09.md; locality "
                  "coordinates from the 2024 Census Gazetteer place file",
        "source_url": GAZETTEER_URL,
        "count": len(rows),
        "sites": rows,
    }
    OUT_PATH.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    log.info("wrote %s (%d anchors)", OUT_PATH, len(rows))
    for r in rows:
        log.info("  %-22s %-18s %s (%s)", r["id"], r["kind"],
                 f'{r["lat"]},{r["lon"]}', r["coord_precision"])
    return 0


if __name__ == "__main__":
    raise SystemExit(build())
