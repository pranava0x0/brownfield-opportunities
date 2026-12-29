#!/usr/bin/env python3
"""Build three public-data joins for the site corpus.

* ``land-size.json``          EPA RE-Powering Mapper 2022 screening attributes (acreage etc.)
* ``cleanup-status.json``     EPA Cleanups in My Community (CIMC) Brownfield/Superfund indicators
* ``opportunity-zone-2.json`` Opportunity Zones 2.0 designated tracts, point-in-polygon

Run: ``python3 scripts/build_epa_land_status.py [--only land|cleanup|oz2]``
Responses are cached under ``data/cache/epa-land-status/``; re-runs are free.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import logging
import statistics
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
CACHE = ROOT / "data" / "cache" / "epa-land-status"
NEW_IDS_PATH = ROOT / "data" / "cache" / "cimc-new-ids.json"

EPA = "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services"
REPOWER_URL = f"{EPA}/RE_Powering_Mapper_Sites_2022/FeatureServer/0"
CIMC_URL = f"{EPA}/Cleanups_in_my_Community_Sites/FeatureServer/0"
OZ2_URL = ("https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/"
           "Opportunity_Zones_2/FeatureServer/0")
USER_AGENT = "brownfield-atlas-data-build/1.0"
DELAY_S = 1.5
MAX_RETRIES = 4
IMPLAUSIBLE_BROWNFIELD_ACRES = 50_000
CORPUS_FILES = ("superfund-npl.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json")

log = logging.getLogger("build_epa_land_status")

Record = dict[str, Any]


class Blocked(RuntimeError):
    """The host refused the request (401/403). Never worked around."""


# ---------------------------------------------------------------- HTTP

_last_request: dict[str, float] = {}


def fetch_json(url: str, params: dict[str, Any]) -> dict[str, Any]:
    """Cached, throttled GET. Retries transient failures, then raises."""
    full = f"{url}?{urllib.parse.urlencode(sorted(params.items()))}"
    path = CACHE / (hashlib.sha256(full.encode()).hexdigest()[:24] + ".json")
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    host = urllib.parse.urlsplit(url).netloc
    wait = 10.0
    for attempt in range(1, MAX_RETRIES + 1):
        pause = DELAY_S - (time.monotonic() - _last_request.get(host, -DELAY_S))
        if pause > 0:
            time.sleep(pause)
        try:
            req = urllib.request.Request(full, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=120) as resp:
                payload = json.load(resp)
            _last_request[host] = time.monotonic()
            # ArcGIS reports query errors with HTTP 200 and an `error` object.
            if "error" in payload:
                code = payload["error"].get("code")
                if code in (401, 403, 498, 499):
                    raise Blocked(f"{url}: {payload['error']}")
                raise RuntimeError(f"ArcGIS error: {payload['error']}")
            break
        except urllib.error.HTTPError as exc:
            _last_request[host] = time.monotonic()
            if exc.code in (401, 403):
                raise Blocked(f"{url}: HTTP {exc.code}") from exc
            error: Exception = exc
        except (urllib.error.URLError, TimeoutError, ConnectionError, RuntimeError,
                json.JSONDecodeError) as exc:
            if isinstance(exc, Blocked):
                raise
            _last_request[host] = time.monotonic()
            error = exc
        if attempt == MAX_RETRIES:
            raise RuntimeError(f"giving up after {attempt} attempts: {full}") from error
        log.warning("attempt %d failed (%s); retrying in %.0fs", attempt, error, wait)
        time.sleep(wait)
        wait *= 2
    CACHE.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload), encoding="utf-8")
    return payload


def fetch_features(url: str, where: str, out_fields: str, geometry: bool = False,
                   page_size: int = 2000) -> list[dict[str, Any]]:
    """Page a FeatureServer layer and verify the total against returnCountOnly."""
    expected = fetch_json(f"{url}/query", {"where": where, "returnCountOnly": "true", "f": "json"})["count"]
    features: list[dict[str, Any]] = []
    while len(features) < expected:
        params: dict[str, Any] = {
            "where": where, "outFields": out_fields, "orderByFields": "OBJECTID",
            "resultOffset": len(features), "resultRecordCount": page_size,
            "returnGeometry": "true" if geometry else "false", "f": "json",
        }
        if geometry:
            params.update({"outSR": 4326, "maxAllowableOffset": 0.0002, "geometryPrecision": 5})
        page = fetch_json(f"{url}/query", params).get("features", [])
        if not page:
            break
        features.extend(page)
        log.info("%s: %d / %d", url.split("/services/")[1], len(features), expected)
    if len(features) != expected:
        raise RuntimeError(f"{url}: got {len(features)} of {expected} features")
    return features


# ---------------------------------------------------------------- pure logic

def load_corpus() -> list[Record]:
    sites: list[Record] = []
    for name in CORPUS_FILES:
        sites.extend(json.loads((DATA / name).read_text(encoding="utf-8"))["sites"])
    return sites


def program_index(corpus: Iterable[Record]) -> dict[str, dict[str, str]]:
    """{'brownfield': {source_key: corpus_id}, 'superfund': {...}}."""
    index: dict[str, dict[str, str]] = {"brownfield": {}, "superfund": {}}
    for site in corpus:
        if site["program"] == "brownfield":
            index["brownfield"][site["id"].removeprefix("ACRES-")] = site["id"]
        elif site["program"] == "superfund":
            index["superfund"][site["id"].upper()] = site["id"]
    return index


def text(value: Any) -> str:
    return str(value).strip() if value is not None else ""


def positive(value: Any, digits: int = 2) -> float | None:
    """A float > 0, else None (the source writes 0 for unknown)."""
    if value is None:
        return None
    number = round(float(value), digits)
    return number if number > 0 else None


def merge_flag(values: Iterable[Any]) -> str | None:
    """Combine EPA Y/N/U codes across duplicate rows: Y beats N beats U; blank is absent."""
    seen = {text(v).upper() for v in values}
    for code in ("Y", "N", "U"):
        if code in seen:
            return code
    return None


def merge_ready(values: Iterable[Any]) -> str | None:
    """Ready-for-use merge. Conflicting Y and N rows resolve to N (no overclaim)."""
    seen = {text(v).upper() for v in values}
    for code in ("N", "Y", "U"):
        if code in seen:
            return code
    return None


LAND_PROGRAMS = {"BROWNFIELDS": "brownfield", "SUPERFUND": "superfund"}


def land_records(rows: Iterable[Record], index: dict[str, dict[str, str]]) -> list[Record]:
    grouped: dict[str, list[Record]] = {}
    programs: dict[str, str] = {}
    for row in rows:
        program = LAND_PROGRAMS.get(text(row.get("Program")))
        if not program:
            continue
        site_id = index[program].get(text(row.get("SiteID")).upper())
        if site_id:
            grouped.setdefault(site_id, []).append(row)
            programs[site_id] = program
    out: list[Record] = []
    for site_id, group in grouped.items():
        rec: Record = {"id": site_id, "program": programs[site_id]}
        for key, field, digits in (("epa_acres", "Acreage", 2), ("ghi", "GHI", 2), ("wind_80m", "WS80m", 2)):
            values = [v for v in (positive(r.get(field), digits) for r in group) if v is not None]
            if values:
                rec[key] = max(values)
        for key, field in (("landfill", "Landfill"), ("mine_land", "AML")):
            if any(text(r.get(field)).upper() == "Y" for r in group):
                rec[key] = True
        if rec["program"] == "brownfield" and rec.get("epa_acres", 0) > IMPLAUSIBLE_BROWNFIELD_ACRES:
            rec["epa_acres_flag"] = "implausible"
        if len(rec) > 2:
            out.append(rec)
    return out


CONTROL_FIELDS = {
    "governmental": "BF_IC_GC_IND", "enforcement_permit": "BF_IC_EP_IND",
    "informational": "BF_IC_ID_IND", "proprietary": "BF_IC_PR_IND",
}
GRANT_FIELDS = {
    "assessment": "BF_ASSESS_IND", "assessment_pilot": "BF_ASSESS_PILOT_IND",
    "targeted_assessment": "BF_TBA_IND", "cleanup": "BF_CLEANUP_IND",
    "state_tribal_128a": "BF_128A_IND", "rlf_grant": "BF_RLF_GRANT_IND",
    "rlf_pilot": "BF_RLF_PILOT_IND", "multipurpose": "BF_MULTIPURPOSE_IND",
}
BF_OUT_FIELDS = ["BF_PROPERTY_ID", "BF_READY_FOR_REUSE_IND", "BF_IC_CODE",
                 *CONTROL_FIELDS.values(), *GRANT_FIELDS.values()]
SF_OUT_FIELDS = ["EPA_ID", "SF_SITE_ID", "SF_READY_FOR_REUSE_IND", "SF_IC_IND", "SF_EC_IND",
                 "SF_EI_HE_CODE", "SF_EI_GM_CODE", "SAA_SITE"]

FIELD_NOTES = {
    "ready": "BF_READY_FOR_REUSE_IND 'Brownfield Ready for Reuse' / SF_READY_FOR_REUSE_IND "
             "'Superfund Ready for Reuse' (Y/N as reported; absent when blank).",
    "controls": "BF_IC_CODE 'Brownfield Institutional Controls Type' (Y/N/U as reported; brownfield only).",
    "control_types": "BF_IC_{GC,EP,ID,PR}_IND 'Brownfield Institutional Controls - Governmental / "
                     "Enforcement/Permit Tools / Informational Devices / Proprietary'; only those equal to Y.",
    "grants": "Grant or assistance indicators equal to Y: BF_ASSESS_IND, BF_ASSESS_PILOT_IND, BF_TBA_IND "
              "('Brownfield Targeted Assessments'), BF_CLEANUP_IND ('Brownfield Cleanup Grants'), BF_128A_IND, "
              "BF_RLF_GRANT_IND, BF_RLF_PILOT_IND, BF_MULTIPURPOSE_IND. A grant is not a finished "
              "assessment or cleanup.",
    "sf_ic_code": "SF_IC_IND 'Superfund Institutional Controls' (raw code 1-4; the layer publishes no code list).",
    "sf_engineering_controls": "SF_EC_IND 'Superfund Engineering Controls' (Y/U as reported).",
    "sf_human_exposure": "SF_EI_HE_CODE 'Superfund Human Exposure Indicator' (raw Y/N/U).",
    "sf_groundwater_migration": "SF_EI_GM_CODE 'Superfund Groundwater Migration Indicator' (raw Y/N/U).",
    "sf_alternative_approach": "SAA_SITE 'Superfund Alternative Approach Site Indicator'; true only when Y.",
}


def bf_key(value: Any) -> str:
    return "" if value is None else str(int(float(value)))


def cleanup_records(bf_rows: Iterable[Record], sf_rows: Iterable[Record],
                    index: dict[str, dict[str, str]]) -> tuple[list[Record], list[str]]:
    """Return (records joined to the corpus, sorted BF property ids not in the corpus)."""
    bf: dict[str, list[Record]] = {}
    for row in bf_rows:
        if key := bf_key(row.get("BF_PROPERTY_ID")):
            bf.setdefault(key, []).append(row)
    sf: dict[str, list[Record]] = {}
    for row in sf_rows:
        if key := text(row.get("EPA_ID")).upper():
            sf.setdefault(key, []).append(row)

    out: list[Record] = []
    new_ids: list[str] = []
    for key, group in bf.items():
        site_id = index["brownfield"].get(key)
        if not site_id:
            new_ids.append(key)
            continue
        rec: Record = {"id": site_id, "program": "brownfield"}
        if ready := merge_ready(r.get("BF_READY_FOR_REUSE_IND") for r in group):
            rec["ready"] = ready
        if controls := merge_flag(r.get("BF_IC_CODE") for r in group):
            rec["controls"] = controls
        for name, fields in (("control_types", CONTROL_FIELDS), ("grants", GRANT_FIELDS)):
            flagged = [label for label, f in fields.items() if merge_flag(r.get(f) for r in group) == "Y"]
            if flagged:
                rec[name] = flagged
        out.append(rec)

    for key, group in sf.items():
        site_id = index["superfund"].get(key)
        if not site_id:
            continue
        rec = {"id": site_id, "program": "superfund"}
        if ready := merge_ready(r.get("SF_READY_FOR_REUSE_IND") for r in group):
            rec["ready"] = ready
        codes = sorted({text(r.get("SF_IC_IND")) for r in group} - {""})
        if codes:
            rec["sf_ic_code"] = ",".join(codes)
        for name, field in (("sf_engineering_controls", "SF_EC_IND"),
                            ("sf_human_exposure", "SF_EI_HE_CODE"),
                            ("sf_groundwater_migration", "SF_EI_GM_CODE")):
            if value := merge_flag(r.get(field) for r in group):
                rec[name] = value
        if merge_flag(r.get("SAA_SITE") for r in group) == "Y":
            rec["sf_alternative_approach"] = True
        if len(rec) > 2:
            out.append(rec)
    return out, sorted(new_ids, key=int)


def oz2_records(corpus: Iterable[Record], tract_index: Any) -> list[Record]:
    """Positives only. tract_index.containing(lat, lon) -> (geoid, rural) or None."""
    out: list[Record] = []
    for site in corpus:
        lat, lon = site.get("lat"), site.get("lon")
        if lat is None or lon is None:
            continue
        hit = tract_index.containing(lat, lon)
        if hit:
            out.append({"id": site["id"], "program": site["program"], "oz2": True,
                        "oz2_tract": hit[0], "oz2_rural": hit[1]})
    return out


# ---------------------------------------------------------------- builders

def write_output(name: str, payload: Record) -> None:
    if not payload["sites"]:
        raise RuntimeError(f"{name}: refusing to write an empty result")
    body = {"generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), **payload}
    path = DATA / name
    path.write_text(json.dumps(body, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    log.info("wrote %s (%d records, %d bytes)", path, len(payload["sites"]), path.stat().st_size)


def report_counts(records: list[Record], corpus: list[Record]) -> None:
    totals = Counter(s["program"] for s in corpus)
    matched = Counter(r["program"] for r in records)
    for program, total in totals.items():
        log.info("  %s: %d / %d (%.1f%%)", program, matched[program], total, 100 * matched[program] / total)
    fields: dict[str, Counter] = {}
    for rec in records:
        for key, value in rec.items():
            if key in ("id", "program"):
                continue
            values = value if isinstance(value, list) else [value]
            fields.setdefault(key, Counter()).update(map(str, values))
    for key, counter in fields.items():
        shown = dict(counter.most_common(8)) if len(counter) <= 20 else f"{len(counter)} distinct"
        log.info("  field %s: n=%d %s", key, sum(counter.values()), shown)


def build_land(corpus: list[Record]) -> None:
    rows = [f["attributes"] for f in fetch_features(
        REPOWER_URL, "1=1", "OBJECTID,SiteID,Program,Acreage,Landfill,AML,GHI,WS80m")]
    index = program_index(corpus)
    records = land_records(rows, index)
    report_counts(records, corpus)
    for program, label in (("brownfield", "BROWNFIELDS"), ("superfund", "SUPERFUND")):
        keys = {text(r["SiteID"]).upper() for r in rows if text(r["Program"]) == label}
        log.info("%s SiteID matched in layer (any field): %d of %d", program,
                 len(keys & set(index[program])), len(index[program]))
    other = {text(r["SiteID"]).upper() for r in rows if text(r["Program"]) not in LAND_PROGRAMS}
    fuds = {s["id"].removeprefix("FUDS-").upper() for s in corpus if s["program"] == "fuds"}
    brac = {s["id"].upper() for s in corpus if s["program"] == "brac"}
    log.info("other-program SiteIDs equal to a FUDS id: %d; BRAC id: %d", len(other & fuds), len(other & brac))
    unmatched_sf = set(index["superfund"]) - {r["id"].upper() for r in records}
    log.info("unmatched superfund ids present under another program: %d", len(unmatched_sf & other))
    acres = sorted(r["epa_acres"] for r in records if r["program"] == "brownfield" and "epa_acres" in r)
    cuts = statistics.quantiles(acres, n=100)
    log.info("brownfield acres n=%d median=%.2f p90=%.2f p99=%.2f max=%.0f >=5:%d >=35:%d >=50:%d >=100:%d",
             len(acres), statistics.median(acres), cuts[89], cuts[98], acres[-1],
             *[sum(a >= t for a in acres) for t in (5, 35, 50, 100)])
    write_output("land-size.json", {
        "source": {"name": "EPA RE-Powering America's Land Mapper Sites", "url": REPOWER_URL,
                   "vintage": "2022 screening dataset"},
        "sites": records})


def build_cleanup(corpus: list[Record]) -> None:
    bf = [f["attributes"] for f in fetch_features(
        CIMC_URL, "BF_PROPERTY_ID IS NOT NULL", ",".join(["OBJECTID", *BF_OUT_FIELDS]))]
    sf = [f["attributes"] for f in fetch_features(
        CIMC_URL, "SF_SITE_ID <> ''", ",".join(["OBJECTID", *SF_OUT_FIELDS]))]
    records, new_ids = cleanup_records(bf, sf, program_index(corpus))
    log.info("CIMC rows: brownfield=%d (distinct ids %d), superfund=%d", len(bf),
             len({bf_key(r["BF_PROPERTY_ID"]) for r in bf}), len(sf))
    ready_sets: dict[str, set[str]] = {}
    for r in bf:
        ready_sets.setdefault(bf_key(r["BF_PROPERTY_ID"]), set()).add(text(r["BF_READY_FOR_REUSE_IND"]))
    log.info("brownfield ids with conflicting ready Y and N: %d",
             sum({"Y", "N"} <= v for v in ready_sets.values()))
    report_counts(records, corpus)
    log.info("CIMC brownfield ids not in corpus: %d", len(new_ids))
    NEW_IDS_PATH.parent.mkdir(parents=True, exist_ok=True)
    NEW_IDS_PATH.write_text(json.dumps(new_ids, separators=(",", ":")), encoding="utf-8")
    write_output("cleanup-status.json", {
        "source": {"name": "EPA Cleanups in My Community", "url": CIMC_URL},
        "field_notes": FIELD_NOTES, "sites": records})


def load_polygon_index() -> Any:
    # Load spatial.py directly: the connectors package pulls in unrelated dependencies.
    spec = importlib.util.spec_from_file_location("spatial", ROOT / "connectors" / "spatial.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.PolygonIndex()


def build_oz2(corpus: list[Record]) -> None:
    features = fetch_features(OZ2_URL, "DESIGNATED_OZ2=1", "OBJECTID,GEOID,RURAL_QOZ",
                              geometry=True, page_size=500)
    tracts = load_polygon_index()
    rural_total = 0
    for feature in features:
        attrs = feature["attributes"]
        rural = text(attrs.get("RURAL_QOZ")).lower() == "rural"
        rural_total += rural
        if not tracts.add_polygon(feature["geometry"]["rings"], (attrs["GEOID"], rural)):
            raise RuntimeError(f"tract {attrs['GEOID']} has unusable geometry")
    log.info("tracts=%d rural=%d", len(features), rural_total)
    records = oz2_records(corpus, tracts)
    report_counts(records, corpus)
    old_payload = json.loads((DATA / "opportunity-zone.json").read_text(encoding="utf-8"))
    old = {r["id"] for r in old_payload["sites"] if r.get("in_opportunity_zone")}
    new = {r["id"] for r in records}
    log.info("vs OZ 1.0: both=%d only_old=%d only_new=%d", len(old & new), len(old - new), len(new - old))
    write_output("opportunity-zone-2.json", {
        "source": {"name": "Opportunity Zones 2.0 designated tracts", "url": OZ2_URL},
        "effective": "2027-01-01", "sites": records})


BUILDERS = {"land": build_land, "cleanup": build_cleanup, "oz2": build_oz2}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", choices=sorted(BUILDERS))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    corpus = load_corpus()
    failed = 0
    for name, build in BUILDERS.items():
        if args.only and name != args.only:
            continue
        try:
            build(corpus)
        except Blocked as exc:
            log.error("%s BLOCKED, skipped: %s", name, exc)
            failed += 1
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
