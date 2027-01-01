"""Parcel-owner enrichment — verify each site's owner against public
state/county cadastral (parcel) records by point-in-polygon.

The problem (see CLAUDE.md structural gap #7)
---------------------------------------------
There is NO free nationwide parcel-owner dataset. Commercial sources (Regrid,
CoreLogic) are paid; the only universal public owner signal we had was FUDS
`current_owner` (a USACE owner-TYPE category, ~26% of FUDS). But MANY states
publish a free statewide parcels layer with owner NAMES via ArcGIS REST. This
connector queries those, per state, by the site's lat/lon, and fills
`current_owner` + `current_owner_source` for any program.

Verified 2026-06-19 (spot-check): NC OneMap `NC1Map_Parcels` layer 1 (polygons)
returns `ownname` by point — e.g. Ore Knob Mine Superfund site → owner
"REEVES THOMAS G & EVELYN", and its `gisacres` (147.1) matched our acreage
(148.2), confirming the right parcel. Owners seen: individuals, "CITY OF
GREENSBORO", "CSX RAILROAD". Misses are federal megasites (military
reservations aren't in county parcels) and ACRES address-geocodes that land
just off-parcel.

Design — a per-state registry is the single extensibility point
---------------------------------------------------------------
`STATE_PARCEL_SOURCES[ST]` holds the endpoint + field names for one state.
Going broad = add one verified entry per state. Coverage is intentionally
incremental: states with a clean free statewide layer first (NC proven; TX
StratMap via TxGIO pending host confirmation in the deploy env — `feature.
tnris.org` did not resolve from the dev sandbox 2026-06-19).

Resumable, like the flood backfill: seeds prior owners from the on-disk output,
does up to `--parcel-limit` NEW point queries (cached), writes the merged set.
Run narrow first: `python3 refresh.py --source parcel-owner --parcel-state NC
--parcel-limit 50`. The base-class disk cache makes re-runs cheap.

Output: docs/data/parcel-owner.json — [{id, program, current_owner,
current_owner_source, parcel_acreage, parcel_id}]. All schema-clean. The parcel
acreage answers "how many acres are actually available for development" at the
parcel level and is the ONLY land-size signal for ACRES brownfields, whose
source ships no acreage column at all (CLAUDE.md gap #1). A site can now be
emitted with a parcel_acreage even when the parcel carries no owner name.

Records resolved in runs BEFORE parcel_acreage was emitted are backfilled for
free: their parcel response is already cached (it always contained the acreage,
we just discarded it), so a cache-only "acreage upgrade" pass fills them in
without a new query, without spending `--parcel-limit`, and without touching
the network. Only owner-resolved records qualify; tombstones stay untouched.
"""
from __future__ import annotations

import argparse
import json
import logging
import re
from pathlib import Path
from typing import Any

import requests

from connectors.base import Connector
from connectors.geom import net_polygon_acreage
from connectors.owner_privacy import publishable_owner

log = logging.getLogger("connector.parcel_owner")

# Per-state public statewide parcel sources. Each: an ArcGIS REST layer that
# supports point-intersect queries and exposes an owner-name field.
#   base        — FeatureServer/MapServer layer URL (…/<n>)
#   owner_field — attribute holding the owner name (None for an acreage-only
#       state: the statewide layer has parcel area but no owner name)
#   acreage_field / parcel_id_field — for validation / provenance (optional)
#   acreage_multiplier — OPTIONAL fixed to-acres factor when the layer reports
#       area in a single non-acre unit with NO per-record units column (FL's
#       DOR NAL convention is always sq ft). For per-record mixed units use
#       acreage_units_field/_map instead (the MA pattern).
#   area_from_geometry — OPTIONAL: compute acres from the returned polygon.
#       For layers whose only area is Shape__Area in Web Mercator (VA, UT, IA)
#       or square degrees (IN), and for layers with none (TN).
#   not_parcel_id — OPTIONAL regex for ids that mark a polygon as something
#       other than a tax parcel in this state. A missing id is tested as "".
#   more_layers — OPTIONAL further layer URLs with the same fields, asked in
#       turn when the first has no parcel at the point (MS is split in two).
#   source      — provenance label written to current_owner_source
# ADD A STATE: verify its endpoint + field names with a point query, then drop
# one entry here. That is the only change needed to extend coverage.
# Parcel ids that mark a polygon as something other than a tax parcel: road,
# rail or water rights-of-way ("27123-County RoW", "39113-ROW", "Road"),
# "unknown", all zeros, or a county FIPS prefix with no local number
# ("39029-"). Seen 2026-10-19 in MN, OH and ME; 148 records had matched them.
NON_PARCEL_ID = re.compile(
    r"(^|[-_ /])(ROW|R/W|ROAD|RAILROAD|WATER|UNKNOWN)$|^[-0 ]*$|^\d{5}-+$"
    # A word for water, a road or a forest, with a running number around it:
    # "009-Saltwater03", "009-033019road86", "STREET_ROW_12397", "...-0LAKE".
    r"|(^|[-_ /\d])(ROW|ROAD|STREET|SALTWATER|LAKE|FOREST)[-_\d]*$|^ROW-ALL$", re.I)

# Several states label public land, water and streets with a word in the id
# field ("BLM", "USFS", "ROW", "NON AG"). A tax parcel id always has a digit.
NO_DIGIT = r"^\D*$"

STATE_PARCEL_SOURCES: dict[str, dict[str, Any]] = {
    # Verified 2026-06-19. "secure" path needs no token for Query.
    "NC": {
        "base": "https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1",
        "owner_field": "ownname",
        "acreage_field": "gisacres",
        "parcel_id_field": "parno",
        "source": "NC OneMap (NC1Map statewide parcels)",
    },
    # The old host (gisservicemt.gov) answers with a web page; the layer moved to
    # gisservice.mt.gov, found 2026-12-30.
    # Verified 2026-06-19 — Montana Cadastral (MT Dept. of Revenue ORION). Point
    # query returned owner "ARCO ENVIRONMENTAL REMEDIATION LLC" for the Anaconda
    # Smelter Superfund site (the correct PRP), with GISAcres matching.
    "MT": {
        "base": "https://gisservice.mt.gov/arcgis/rest/services/msdi_cadastral_map_v1/MapServer/1",
        "owner_field": "OwnerName",
        "acreage_field": "GISAcres",
        "parcel_id_field": "PARCELID",
        "source": "Montana Cadastral (MT Dept. of Revenue)",
    },
    # Verified 2026-06-19 — Wisconsin V8 Statewide Parcel Map (DOA). Use the
    # DYNAMIC service (the DW_Map_Cached tile service doesn't support Query).
    "WI": {
        "base": "https://uadnrmaps.wi.gov/arcgis/rest/services/DW_Map_Dynamic/EN_County_Tax_Parcels_WTM_Ext_Dynamic_L16/MapServer/0",
        "owner_field": "OWNERNME1",
        "acreage_field": "GISACRES",
        "parcel_id_field": "PARCELID",
        "source": "WI V8 Statewide Parcels (WI DOA)",
    },
    # Verified 2026-07-05 — NJ Parcels & MOD-IV Composite (NJOGIS). Point query
    # at a Camden ACRES site hit CALC_ACRE 1.92 / PAMS_PIN 0408_1279.01_8. Owner
    # (OWNER_NAME) is frequently blank in the composite, so many NJ records land
    # as acreage-only (which the parcel_acreage-without-owner path handles).
    "NJ": {
        "base": "https://services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/Parcels_Composite_NJ_WM/FeatureServer/0",
        "owner_field": "OWNER_NAME",
        "acreage_field": "CALC_ACRE",
        "parcel_id_field": "PAMS_PIN",
        "source": "NJOGIS (Parcels & MOD-IV Composite of NJ)",
    },
    # Verified 2026-07-05 — VT Statewide Standardized Parcels (VCGI). Sample
    # owner "WEST NANCY"; acreage is ACRESGL (grand-list acres, 0 → dropped).
    "VT": {
        "base": "https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Cadastral_VTPARCELS_poly_standardized_parcels_SP_v1/FeatureServer/0",
        "owner_field": "OWNER1",
        "acreage_field": "ACRESGL",
        "parcel_id_field": "MAPID",
        "source": "VCGI (VT Statewide Standardized Parcels)",
    },
    # Verified 2026-07-05 — CT CAMA & Parcel Layer 2024 (CT GIS Office). Sample
    # owner "CACCHIONE ROBERT" / Land_Acres 1.13 / Parcel_ID 134-41A.
    "CT": {
        "base": "https://services3.arcgis.com/3FL1kr7L4LvwA2Kb/arcgis/rest/services/Connecticut_CAMA_and_Parcel_Layer_2024/FeatureServer/0",
        "owner_field": "Owner",
        "acreage_field": "Land_Acres",
        "parcel_id_field": "Parcel_ID",
        "source": "CT GIS Office (Connecticut CAMA & Parcel Layer 2024)",
    },
    # Verified 2026-07-05 — MassGIS Standardized Property Tax Parcels. Lot size
    # is LOT_SIZE + a per-record LOT_UNITS ("Acres" 2.28M / "Sq. Ft." 264k), so
    # it uses the acreage_units_field/_map conversion below. Owner OWNER1.
    "MA": {
        "base": "https://services1.arcgis.com/hGdibHYSPO59RG1h/arcgis/rest/services/Massachusetts_Property_Tax_Parcels/FeatureServer/0",
        "owner_field": "OWNER1",
        "acreage_field": "LOT_SIZE",
        "acreage_units_field": "LOT_UNITS",
        "acreage_units_map": {"ACRES": 1.0, "SQ. FT.": 1.0 / 43560.0},
        "parcel_id_field": "LOC_ID",
        "source": "MassGIS (Standardized Property Tax Parcels)",
    },
    # Verified 2026-07-26 — Florida FDOR/FGIO Statewide Cadastral (all 67 county
    # appraisers' NAL tax-roll submissions in one DOR schema). Sample owner
    # "GSI OPA LOCKA OWNER LLC" (Opa-locka ACRES site). LND_SQFOOT is ALWAYS
    # square feet (fixed DOR NAL convention — no per-record units column), so
    # it uses acreage_multiplier. OWN_NAME is length-33 — long trust/multi-party
    # names may truncate.
    "FL": {
        "base": "https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0",
        "owner_field": "OWN_NAME",
        "acreage_field": "LND_SQFOOT",
        "acreage_multiplier": 1.0 / 43560.0,
        "parcel_id_field": "PARCEL_ID",
        "source": "Florida FDOR/FGIO Statewide Cadastral",
    },
    # Verified 2026-07-26 — Colorado Public Parcel Composite (Governor's OIT,
    # all 64 county assessors). Cleanest schema of the 2026-07 batch: native
    # acres, no conversions. Sample owner "DE JESUS PASILLAS MARIA AND" at the
    # Chemical Sales Co. Superfund site area. Govt-exempt parcels can carry
    # null landAcres (routine None-guard handles it).
    "CO": {
        "base": "https://gis.colorado.gov/public/rest/services/Address_and_Parcel/Colorado_Public_Parcels/FeatureServer/0",
        "owner_field": "owner",
        "acreage_field": "landAcres",
        "parcel_id_field": "parcel_id",
        "source": "Colorado OIT (Public Parcel Composite)",
    },
    # Verified 2026-07-26 — Iowa HSEMD Statewide Parcels, 2017 vintage (9 yr
    # stale; deed ownership will have drifted for some parcels — the source
    # label carries the vintage so the UI provenance is honest). No acreage
    # field, only Shape__Area in Web Mercator, so acres come from the polygon.
    # DEEDHOLDER casing/whitespace is inconsistent.
    "IA": {
        "base": "https://services3.arcgis.com/kd9gaiUExYqUbnoq/arcgis/rest/services/Iowa_Parcels_2017/FeatureServer/0",
        "owner_field": "DEEDHOLDER",
        "area_from_geometry": True,
        "parcel_id_field": "STATEPARID",
        "source": "Iowa HSEMD Statewide Parcels (2017 vintage)",
    },
    # Verified 2026-07-26 — MnGeo/MPCA "Parcels — Opt-In Open Data Counties".
    # TWO documented caveats: (1) coverage is PARTIAL by design (only opt-in
    # counties of the 87; non-covered counties tombstone like any no-match);
    # (2) the ArcGIS item states "intended for non-commercial use" — this
    # dashboard is a free, non-revenue public-interest tool, which fits, but
    # revisit if the project's posture ever changes. acres_deed is frequently
    # 0/unset — acres_poly (GIS-computed) is the reliable field, same pattern
    # as NC gisacres / MT GISAcres.
    "MN": {
        "base": "https://pca-gis02.pca.state.mn.us/arcgis/rest/services/base/parcels_open_data_counties/MapServer/0",
        "owner_field": "owner_name",
        "acreage_field": "acres_poly",
        "parcel_id_field": "state_pin",
        "source": "MnGeo/MPCA Parcels (opt-in counties)",
    },
    # Acreage-only states (no owner field in the public layer; area still fills
    # the land check for brownfields). Verified 2026-10-19 by point and sample
    # queries: OH Shape__Area is square feet (Ohio South state plane); ME
    # Shape__Area is square meters in UTM 19N (data-source-research.md §34.5,
    # §34.7).
    "OH": {
        "base": "https://services2.arcgis.com/MlJ0G8iWUyC7jAmu/arcgis/rest/services/OhioStatewidePacels_full_view/FeatureServer/0",
        "owner_field": None,
        # The county-reported LandArea agrees with this within ~2% but is 0
        # for whole counties (Clark, for one).
        "acreage_field": "Shape__Area",
        "acreage_multiplier": 1 / 43560,
        "parcel_id_field": "StateParcelID",
        "source": "Ohio OGRIP Statewide Parcels (area only)",
    },
    "ME": {
        "base": "https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Parcels_Organized_Towns/FeatureServer/10",
        "owner_field": None,
        "acreage_field": "Shape__Area",
        "acreage_multiplier": 1.0 / 4046.8564224,
        "parcel_id_field": "MAP_BK_LOT",
        "source": "MEGIS Maine Parcels, organized towns (area only)",
    },
    # Verified 2026-12-30 by point queries at six atlas sites in each state
    # (data-source-research.md §36). Area-only unless owner_field is set.
    "WA": {   # Washington State Plane South, US feet
        "base": "https://services.arcgis.com/jsIt88o09Q0r1j8h/arcgis/rest/services/Current_Parcels/FeatureServer/0",
        "owner_field": None,
        "acreage_field": "Shape__Area",
        "acreage_multiplier": 1 / 43560,
        "parcel_id_field": "PARCEL_ID_NR",
        "not_parcel_id": NO_DIGIT + r"|^\d+-\D*$",   # "047-TRIBAL", "047-BLM": a county number and a word
        "source": "Washington State Current Parcels (area only)",
    },
    "HI": {   # a tax map key ending in 999 is a road or other unnumbered land
        "base": "https://geodata.hawaii.gov/arcgis/rest/services/ParcelsZoning/MapServer/25",
        "owner_field": None,
        "acreage_field": "gisacres",
        "parcel_id_field": "tmk_txt",
        "not_parcel_id": r"999$|^\D*$",
        "source": "Hawaii Statewide GIS Program, tax map keys (area only)",
    },
    "VA": {
        "base": "https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VA_Base_Layers/VA_Parcels/FeatureServer/0",
        "owner_field": None,
        "area_from_geometry": True,
        "parcel_id_field": "PARCELID",
        "not_parcel_id": NO_DIGIT,
        "source": "Virginia Geographic Information Network parcels (area only)",
    },
    "UT": {   # OWN_TYPE is a category, not a name
        "base": "https://services1.arcgis.com/99lidPhWCzftIe9K/arcgis/rest/services/UtahStatewideParcels/FeatureServer/0",
        "owner_field": None,
        "area_from_geometry": True,
        "parcel_id_field": "PARCEL_ID",
        "not_parcel_id": NO_DIGIT,
        "source": "Utah Geospatial Resource Center parcels (area only)",
    },
    "IN": {
        "base": "https://gisdata.in.gov/server/rest/services/Hosted/Parcel_Boundaries_of_Indiana_Current/FeatureServer/0",
        "owner_field": None,
        "area_from_geometry": True,
        "parcel_id_field": "parcel_id",
        "source": "Indiana parcel boundaries (area only)",
    },
    "NY": {   # only the counties that agreed to publish; the rest find nothing
        "base": "https://services6.arcgis.com/EbVsqZ18sv1kVJ3k/arcgis/rest/services/NYS_Tax_Parcels_Public/FeatureServer/1",
        "owner_field": "PRIMARY_OWNER",
        "acreage_field": "CALC_ACRES",
        "parcel_id_field": "SWIS_PRINT_KEY_ID",
        "not_parcel_id": NO_DIGIT,
        "source": "New York State tax parcels (participating counties)",
    },
    "MD": {   # POLYACRES is measured; ACRES is typed in and covers several polygons for some accounts
        "base": "https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_ParcelBoundaries/MapServer/0",
        "owner_field": None,
        "acreage_field": "POLYACRES",
        "parcel_id_field": "ACCTID",
        "not_parcel_id": NO_DIGIT,
        "source": "Maryland parcel boundaries (area only)",
    },
    "AR": {   # square meters, UTM 15N
        "base": "https://gis.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Planning_Cadastre/FeatureServer/6",
        "owner_field": "ownername",
        "acreage_field": "Shape__Area",
        "acreage_multiplier": 1 / 4046.8564224,
        "parcel_id_field": "parcelid",
        "not_parcel_id": NO_DIGIT,
        "source": "Arkansas GIS Office parcels",
    },
    "WV": {
        "base": "https://services.wvgis.wvu.edu/arcgis/rest/services/Planning_Cadastre/WV_Parcels/MapServer/0",
        "owner_field": "FullOwnerName",
        "acreage_field": "CALC_ACRE",
        "parcel_id_field": "CleanParcelID",
        "not_parcel_id": NO_DIGIT,
        "source": "West Virginia GIS Technical Center parcels",
    },
    "DE": {
        "base": "https://enterprise.firstmap.delaware.gov/arcgis/rest/services/PlanningCadastre/DE_StateParcels/FeatureServer/0",
        "owner_field": None,
        "acreage_field": "ACRES",
        "parcel_id_field": "PIN",
        "not_parcel_id": NO_DIGIT,
        "source": "Delaware FirstMap parcels (area only)",
    },
    "NH": {   # New Hampshire State Plane, US feet. `Name` is the town. One broken polygon reaches eight sites in several towns.
        "base": "https://nhgeodata.unh.edu/nhgeodata/rest/services/CAD/ParcelMosaic/MapServer/1",
        "owner_field": None,
        "acreage_field": "Shape_Area",
        "acreage_multiplier": 1 / 43560,
        "parcel_id_field": "NH_GIS_ID",
        "not_parcel_id": NO_DIGIT + r"|^054213-4020010000000$",
        "source": "NH GRANIT parcel mosaic (area only)",
    },
    "MS": {
        "base": "https://gis.mississippi.edu/server/rest/services/Cadastral/MS_East_Parcels/MapServer/0",
        "more_layers": ["https://gis.mississippi.edu/server/rest/services/Cadastral/MS_West_Parcels/MapServer/0"],
        "owner_field": "OWNNAME",
        "acreage_field": "GISACRES",
        "parcel_id_field": "PARNO",
        "not_parcel_id": NO_DIGIT,
        "source": "Mississippi MARIS / MDEQ parcels",
    },
    "ND": {   # `Ownership` is mostly "Unknown"
        "base": "https://services1.arcgis.com/GOcSXpzwBHyk2nog/arcgis/rest/services/NDGISHUB_Parcels/FeatureServer/0",
        "owner_field": None,
        "acreage_field": "CalculatedAcres",
        "parcel_id_field": "GISID",
        "not_parcel_id": NO_DIGIT,
        "source": "North Dakota GIS Hub parcels (area only)",
    },
    "TN": {   # the large counties that run their own assessor systems are missing
        "base": "https://services1.arcgis.com/YuVBSS7Y1of2Qud1/arcgis/rest/services/Tennessee_Property_Boundaries_Public_Use/FeatureServer/0",
        "owner_field": "OWNER",
        "area_from_geometry": True,
        "parcel_id_field": "PARCELID",
        "not_parcel_id": NO_DIGIT,
        "source": "Tennessee Comptroller property boundaries",
    },
    # NY "Tax Parcels Public" layer 0 is municipal boundaries; layer 1 holds the
    # parcels.
    # TX StratMap (TxGIO): RE-PROBED 2026-07-26. Old host feature.tnris.org is
    # dead (real retirement); new host feature.geographic.texas.gov is live and
    # the schema is ideal (owner_name / gis_area+gis_area_unit / prop_id at
    # Parcels/stratmap_land_parcels_48_most_recent/MapServer/0) — but anonymous
    # Query is rejected ("operation is not supported" / sibling service says
    # "Token Required") despite advertised capabilities. Blocked on a TxGIO
    # token; don't re-attempt without one. See data-source-research.md §24.
    # Also probed & rejected 2026-07-26 (no statewide owner layer): MI, IL, MO,
    # KS, AZ (trust land only), OH + IN (statewide layers exist but carry no
    # owner-name field). See data-source-research.md §19-§30.
}

_PROGRAM_FILES = ["superfund-npl", "epa-acres", "dod-fuds", "dod-brac"]


class ParcelOwner(Connector):
    slug = "parcel-owner"
    # Reads the per-program files (lat/lon + state), so run after producers.
    run_order = 500

    @classmethod
    def add_cli_args(cls, p: argparse.ArgumentParser) -> None:
        p.add_argument("--parcel-state", default=None,
                       help="Only query this state code (e.g. NC). Default: all covered states.")
        p.add_argument("--parcel-limit", type=int, default=200,
                       help="Max NEW point queries this run (resumable; cache makes re-runs cheap). 0 = unlimited.")
        p.add_argument("--parcel-upgrade-acreage", action="store_true",
                       help="Also re-query owner-resolved records that predate "
                            "parcel_acreage and have no cached response. Spends "
                            "the same budget as new-owner discovery, so it is "
                            "opt-in rather than automatic.")

    # ---- site loading -----------------------------------------------------
    def _load_sites(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        data_dir = self.OUTPUT_DIR
        for slug in _PROGRAM_FILES:
            path = data_dir / f"{slug}.json"
            if not path.exists():
                continue
            try:
                payload = json.loads(path.read_text())
            except Exception as e:  # noqa: BLE001
                log.warning("could not read %s: %s", path.name, e)
                continue
            for r in payload.get("sites", []):
                if r.get("lat") is not None and r.get("lon") is not None and r.get("state"):
                    out.append(r)
        return out

    # ---- cache key (shared by the query + the free acreage-upgrade pass) ---
    @staticmethod
    def _cache_key(src: dict[str, Any], lat: float, lon: float, layer: str | None = None) -> dict[str, Any]:
        # Stable cache key on rounded coords so tiny float drift still hits cache.
        key: dict[str, Any] = {"src": src["source"], "lat": round(lat, 6), "lon": round(lon, 6)}
        if src.get("area_from_geometry"):   # a response cached without its polygon has no area
            key["geometry"] = True
        if layer:
            key["layer"] = layer
        return key

    def _cache_exists(self, src: dict[str, Any], lat: float, lon: float) -> bool:
        """True when this coord's parcel response is already on disk — the
        acreage-upgrade pass only touches cached responses so it never spends
        the query budget or hits the network."""
        return self.cache_path(self._cache_key(src, lat, lon)).exists()

    # ---- per-site parcel query -------------------------------------------
    @staticmethod
    def is_non_parcel(parcel_id: str | None) -> bool:
        """True for polygons that are not tax parcels (see NON_PARCEL_ID)."""
        return parcel_id is not None and bool(NON_PARCEL_ID.search(parcel_id.strip()))

    def _query_owner(self, src: dict[str, Any], lat: float, lon: float,
                     use_cache: bool) -> dict[str, Any] | None:
        """The first tax parcel at the point, or None. Later layers are asked only when the first has none."""
        for i, base in enumerate([src["base"], *src.get("more_layers", [])]):
            key = self._cache_key(src, lat, lon, base if i else None)
            for feature in self._features_at(src, base, lat, lon, use_cache, key):
                parcel = self._read_parcel(src, feature)
                if parcel:
                    return parcel
        return None

    def _features_at(self, src: dict[str, Any], base: str, lat: float, lon: float,
                     use_cache: bool, cache_key: dict[str, Any]) -> list[dict[str, Any]]:
        params = {
            "geometry": f"{lon},{lat}",
            "geometryType": "esriGeometryPoint",
            "inSR": "4326",
            "spatialRel": "esriSpatialRelIntersects",
            "outFields": ",".join(
                f for f in (src.get("owner_field"), src.get("acreage_field"),
                            src.get("acreage_units_field"), src.get("parcel_id_field")) if f
            ),
            "returnGeometry": "false",
            "f": "json",
        }
        if src.get("area_from_geometry"):
            params.update({"returnGeometry": "true", "outSR": "4326", "geometryPrecision": "7"})
        data = self.http_get_json(f"{base}/query", params, use_cache=use_cache, cache_key=cache_key)
        return data.get("features") or []

    @staticmethod
    def _parcel_acres(src: dict[str, Any], feature: dict[str, Any]) -> float | None:
        if src.get("area_from_geometry"):
            acres = net_polygon_acreage((feature.get("geometry") or {}).get("rings") or [])
            return round(acres, 2) or None
        attrs = feature.get("attributes") or {}
        field = src.get("acreage_field")
        if not field or attrs.get(field) is None:
            return None
        # Some layers report lot size in mixed units per record (MassGIS LOT_SIZE
        # + LOT_UNITS). An unknown unit code gives None, never a wrong number.
        multiplier: float | None = src.get("acreage_multiplier", 1.0)
        if src.get("acreage_units_field"):
            code = str(attrs.get(src["acreage_units_field"]) or "").strip().upper()
            multiplier = (src.get("acreage_units_map") or {}).get(code)
        if multiplier is None:
            return None
        try:
            acres = round(float(attrs[field]) * multiplier, 2)
        except (TypeError, ValueError):
            return None
        return acres if acres > 0 else None

    def _read_parcel(self, src: dict[str, Any], feature: dict[str, Any]) -> dict[str, Any] | None:
        attrs = feature.get("attributes") or {}
        owner = attrs.get(src["owner_field"]) if src.get("owner_field") else None
        owner = str(owner).strip() if owner and str(owner).strip() else None
        pid = attrs.get(src["parcel_id_field"]) if src.get("parcel_id_field") else None
        pid = str(pid).strip() or None if pid is not None else None
        # A right-of-way or placeholder polygon says nothing about the site
        # (one Columbiana County OH polygon, id "39029-", is 14,383 acres).
        if self.is_non_parcel(pid) or (src.get("not_parcel_id") and re.search(src["not_parcel_id"], pid or "")):
            return None
        acreage = self._parcel_acres(src, feature)
        # A feature with neither an owner name nor parcel acreage is no signal.
        if owner is None and acreage is None:
            return None
        return {"owner": owner, "parcel_acreage": acreage, "parcel_id": pid}

    # ---- main -------------------------------------------------------------
    def fetch_records(self, args: argparse.Namespace, use_cache: bool) -> list[dict[str, Any]]:
        only_state = (getattr(args, "parcel_state", None) or "").upper() or None
        limit = getattr(args, "parcel_limit", 200)

        covered = set(STATE_PARCEL_SOURCES)
        if only_state:
            covered &= {only_state}
        if not covered:
            log.error("no covered states selected (have: %s)", sorted(STATE_PARCEL_SOURCES))
            return []

        # Seed prior owners from on-disk output so progress is never lost.
        upgrade_acreage = bool(getattr(args, "parcel_upgrade_acreage", False))
        seeded: dict[str, dict[str, Any]] = {r["id"]: r for r in self.existing_records() if r.get("id")}
        log.info("seeded %d owners from existing output", len(seeded))

        sites = [s for s in self._load_sites() if s.get("state") in covered]
        log.info("%d candidate sites in covered states %s", len(sites), sorted(covered))

        new_queries = 0
        hits = 0
        upgraded = 0
        # Consecutive API-error streak per state. A single pathological parcel
        # (e.g. FL's Davie Landfill point, which 400s/hangs the FL server —
        # 2026-07-26) must skip-and-continue, but a state that fails EVERY
        # query (wrong field name, layer moved) should be dropped for the run
        # rather than burn the whole candidate list on errors.
        API_ERROR_STREAK_LIMIT = 15
        api_fail_streak: dict[str, int] = {}
        for s in sites:
            sid = s.get("id")
            if not sid:
                continue
            if s.get("state") not in covered:  # state dropped mid-run (streak guard)
                continue
            # Skip any site already ATTEMPTED in a prior run — whether it
            # resolved to an owner OR is a null-owner tombstone. Keying on
            # `sid in seeded` (not `.get("current_owner")`) is load-bearing:
            # the output serializes with exclude_none, so a tombstone comes
            # back from existing_records() as just {id, program} with no
            # current_owner. The old `.get("current_owner")` check was falsy
            # for tombstones, so every known no-match re-consumed the budget
            # on every run. Guarded by test_seeded_null_owner_is_not_requeried.
            if sid in seeded:
                # FREE acreage-upgrade: owner-resolved records from runs before
                # parcel_acreage was emitted lack it, but their parcel response
                # is already cached (with gisacres). Backfill from cache only —
                # never a new query, never the budget, never the network. Only
                # owner-resolved records qualify; tombstones (no parcel) are left
                # untouched so they stay un-requeried.
                rec = seeded[sid]
                if rec.get("current_owner") and rec.get("parcel_acreage") is None:
                    src = STATE_PARCEL_SOURCES.get(s.get("state"))
                    try:
                        latf, lonf = float(s["lat"]), float(s["lon"])
                    except (TypeError, ValueError):
                        continue
                    cached = src and self._cache_exists(src, latf, lonf)
                    # A record resolved BEFORE parcel_acreage was emitted has
                    # no acreage and often no cache either — its response
                    # predates the field. Cache-only upgrading can never reach
                    # those, so they stay acreage-less however often the
                    # connector runs. Wisconsin proved it: 782 owners resolved
                    # 2026-06-19, zero acreage, and re-running changed nothing.
                    #
                    # Re-querying them is OPT-IN (--parcel-upgrade-acreage)
                    # because it spends the same budget as finding NEW owners,
                    # and silently trading owner discovery for acreage backfill
                    # is not a call this connector should make on its own. The
                    # default keeps the original guarantee: an upgrade is free
                    # or it does not happen.
                    if src and (cached or (upgrade_acreage
                                           and (not limit or new_queries < limit))):
                        if not cached:
                            new_queries += 1
                        try:
                            res = self._query_owner(src, latf, lonf, use_cache=True)
                        except (requests.ConnectionError, requests.Timeout,
                                requests.HTTPError, RuntimeError,
                                requests.exceptions.JSONDecodeError):
                            res = None
                        if res and res.get("parcel_acreage") is not None:
                            rec["parcel_acreage"] = res["parcel_acreage"]
                            rec["parcel_id"] = res.get("parcel_id")
                            upgraded += 1
                continue
            if limit and new_queries >= limit:
                break
            src = STATE_PARCEL_SOURCES[s["state"]]
            try:
                res = self._query_owner(src, float(s["lat"]), float(s["lon"]), use_cache)
                new_queries += 1
                api_fail_streak[s["state"]] = 0
            except (requests.ConnectionError, requests.Timeout) as e:
                log.warning("[%s] network error (%s) — skipping", sid, type(e).__name__)
                continue
            except (requests.HTTPError, RuntimeError,
                    requests.exceptions.JSONDecodeError) as e:
                # RuntimeError = ArcGIS error payload from http_get_json (e.g.
                # code 400 "Invalid query parameters" on a pathological parcel).
                # JSONDecodeError = a 200 carrying a non-JSON body — an HTML
                # error or maintenance page from a state's server. Uncaught, it
                # killed a 2,200-site backfill outright (2026-09-09); it belongs
                # with the other per-site failures that skip and continue.
                # Skip WITHOUT a tombstone — the site stays retryable — and
                # track the per-state streak so a systemically-broken state
                # config aborts that state instead of erroring 1,900 times.
                st = s["state"]
                streak = api_fail_streak.get(st, 0) + 1
                api_fail_streak[st] = streak
                log.warning("[%s] API error (%s) — skipping site", sid, e)
                if streak >= API_ERROR_STREAK_LIMIT:
                    covered.discard(st)
                    log.error("[%s] %d consecutive API errors — dropping state "
                              "for the rest of this run", st, streak)
                continue
            if res is None:
                # Record the attempt with a null owner so we don't re-query it
                # every run (tombstone — "tried, no parcel match").
                seeded[sid] = {"id": sid, "program": s.get("program"),
                               "current_owner": None, "current_owner_source": None}
                continue
            rec: dict[str, Any] = {"id": sid, "program": s.get("program")}
            if res.get("owner"):
                rec["current_owner"] = publishable_owner(res["owner"])   # a person's name is withheld
                hits += 1
            if res.get("parcel_acreage") is not None:
                rec["parcel_acreage"] = res["parcel_acreage"]
                rec["parcel_id"] = res.get("parcel_id")
            # Cite the state layer whenever we got ANY parcel data — owner OR
            # acreage-only (NJ's composite is frequently owner-blank) — so the
            # detail panel shows a precise source, not the generic fallback.
            if "current_owner" in rec or "parcel_acreage" in rec:
                rec["current_owner_source"] = src["source"]
            seeded[sid] = rec

        log.info("parcel-owner: %d new queries, %d owner hits, %d acreage upgrades "
                 "(from cache) this run; %d total records",
                 new_queries, hits, upgraded, len(seeded))
        # Emit every record; null-owner tombstones keep the resumable set honest.
        return list(seeded.values())
