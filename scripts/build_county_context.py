#!/usr/bin/env python3
"""County workforce and state power-price context joins (keyless bulk files).

Outputs:
  docs/data/county-workforce.json  BLS QCEW county employment/pay (private
      ownership) plus LAUS annual labor force and unemployment rate, taken from
      USDA ERS's county-level download (www.bls.gov refuses scripted clients).
  docs/data/power-price.json       EIA state average retail price by sector.

`sites` holds one record per program-inventory site. Coal plants and retired
industrial sites have no SiteRecord program, so they go in `overlay_sites`.

If EIA refuses the download, save avgprice_annual.xlsx by hand and pass
`--eia-file PATH`.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Optional

import requests
from pydantic import create_model

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors.county_lookup import CountyIndex  # noqa: E402
from schema import SiteRecord  # noqa: E402

LOG = logging.getLogger("county_context")

DATA = ROOT / "docs" / "data"
CACHE = ROOT / "data" / "cache" / "county-context"
USER_AGENT = "brownfield-atlas/1.0 (county context build)"
DELAY_S = 1.6
BACKOFF_S = 10.0
MAX_TRIES = 4

QCEW_URL = "https://data.bls.gov/cew/data/api/{year}/a/industry/{code}.csv"
QCEW_YEARS = (2025, 2024)
ERS_URL = (
    "https://www.ers.usda.gov/media/5497/unemployment-and-median-household-income-"
    "for-the-united-states-states-and-counties-2000-23.csv"
)
EIA_URL = "https://www.eia.gov/electricity/data/state/avgprice_annual.xlsx"

PROGRAM_FILES = ("sites.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json")
OVERLAY_SOURCES = (("coal-plants.json", "plants"), ("retired-industrial.json", "sites"))

# field prefix -> 3-digit NAICS; written as county_<prefix>_jobs
INDUSTRIES = {
    "chem": "325",
    "metal": "331",
    "fabmetal": "332",
    "machinery": "333",
    "electronics": "334",
    "electrical": "335",
    "transport_equip": "336",
    "warehouse": "493",
    "truck": "484",
    "datacenter": "518",
}

# field prefix -> (industry code in URL, industry_code in CSV, own_code, agglvl_code)
QCEW_SLICES = {
    "mfg": ("31_33", "31-33", "5", "74"),
    "construction": ("23", "23", "5", "74"),
    "utilities": ("22", "22", "5", "74"),
    "total": ("10", "10", "5", "71"),
    **{prefix: (code, code, "5", "75") for prefix, code in INDUSTRIES.items()},
}

# SiteRecord plus the industry job fields, so validation keeps extra="forbid".
ContextRecord = create_model(
    "ContextRecord",
    __base__=SiteRecord,
    **{f"county_{prefix}_jobs": (Optional[int], None) for prefix in INDUSTRIES},
)

Fetcher = Callable[[str, str], bytes]


class FetchError(RuntimeError):
    """A source could not be retrieved. `status` is the HTTP status, when there was one."""

    def __init__(self, message: str, status: Optional[int] = None) -> None:
        super().__init__(message)
        self.status = status


class Downloader:
    """Disk-cached GET with per-request delay and backoff on 429/5xx."""

    def __init__(self, cache_dir: Path = CACHE) -> None:
        self.cache_dir = cache_dir
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self._last = 0.0

    def __call__(self, url: str, name: str) -> bytes:
        path = self.cache_dir / name
        if path.exists():
            LOG.info("cache hit %s", path.name)
            return path.read_bytes()
        for attempt in range(MAX_TRIES):
            time.sleep(max(0.0, self._last + DELAY_S - time.monotonic()))
            LOG.info("GET %s", url)
            try:
                resp = self.session.get(url, timeout=300)
            except (requests.ConnectionError, requests.Timeout) as exc:
                if attempt == MAX_TRIES - 1:
                    raise FetchError(f"{url}: {exc}") from exc
                LOG.warning("%s (attempt %d)", exc, attempt + 1)
                time.sleep(BACKOFF_S * 2**attempt)
                continue
            except requests.RequestException as exc:
                raise FetchError(f"{url}: {exc}") from exc
            finally:
                self._last = time.monotonic()
            if resp.status_code == 200:
                self.cache_dir.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(path.suffix + ".part")
                tmp.write_bytes(resp.content)
                tmp.replace(path)
                return resp.content
            if resp.status_code != 429 and resp.status_code < 500:
                break
            time.sleep(BACKOFF_S * 2**attempt)
        raise FetchError(f"{url}: HTTP {resp.status_code}", resp.status_code)


def parse_qcew(text: str, industry: str, own: str, agglvl: str) -> dict[str, dict[str, int]]:
    """county FIPS -> {jobs, pay}. Suppressed (disclosure 'N') rows are dropped."""
    out: dict[str, dict[str, int]] = {}
    for row in csv.DictReader(io.StringIO(text)):
        if (row["industry_code"], row["own_code"], row["agglvl_code"]) != (industry, own, agglvl):
            continue
        if row["disclosure_code"].strip() == "N":
            continue
        entry = {"jobs": int(row["annual_avg_emplvl"])}
        pay = int(row["avg_annual_pay"] or 0)
        if pay > 0:
            entry["pay"] = pay
        out[row["area_fips"]] = entry
    return out


def parse_ers(text: str) -> tuple[int, dict[str, dict[str, float]]]:
    """Latest year of LAUS annual averages: (year, FIPS -> fields)."""
    wanted = {
        "Civilian_labor_force": "county_labor_force",
        "Unemployment_rate": "county_unemployment_rate",
    }
    values: dict[tuple[int, str, str], float] = {}
    for row in csv.DictReader(io.StringIO(text)):
        stem, _, year = row["Attribute"].rpartition("_")
        raw = row["Value"].replace(",", "").strip()
        if stem in wanted and year.isdigit() and raw:
            values[(int(year), row["FIPS_Code"].zfill(5), wanted[stem])] = float(raw)
    if not values:
        raise ValueError("no labor force rows in ERS file")
    latest = max(key[0] for key in values)
    out: dict[str, dict[str, float]] = {}
    for (year, fips, field), value in values.items():
        if year == latest:
            out.setdefault(fips, {})[field] = (
                int(value) if field == "county_labor_force" else value
            )
    return latest, out


def county_fields(
    fips: str,
    qcew: dict[str, dict[str, dict[str, int]]],
    laus: dict[str, dict[str, float]],
) -> dict[str, Any]:
    """Context fields for one county; absent values are omitted."""
    out: dict[str, Any] = {"county_fips": fips}
    mfg = qcew["mfg"].get(fips)
    if mfg:
        out["county_mfg_jobs"] = mfg["jobs"]
        if "pay" in mfg:
            out["county_mfg_wage"] = mfg["pay"]
    for prefix, field in (
        ("construction", "county_construction_jobs"),
        ("utilities", "county_utilities_jobs"),
        ("total", "county_jobs_total"),
    ):
        entry = qcew[prefix].get(fips)
        if entry:
            out[field] = entry["jobs"]
    for prefix in INDUSTRIES:
        entry = qcew.get(prefix, {}).get(fips)
        if entry:  # suppressed or unlisted: absent; a published 0 is kept
            out[f"county_{prefix}_jobs"] = entry["jobs"]
    total = out.get("county_jobs_total")
    if mfg and total:
        out["county_mfg_share"] = round(mfg["jobs"] / total, 4)
    out.update(laus.get(fips, {}))
    return out


class CountyFips:
    """(lat, lon) -> 5-digit county FIPS using the shipped TopoJSON."""

    def __init__(self, index: CountyIndex) -> None:
        self.index = index
        self._fips = {id(rec[2]): fips for rec, fips in zip(index._records, index._fips)}

    def __call__(self, lat: Optional[float], lon: Optional[float]) -> Optional[str]:
        if lat is None or lon is None:
            return None
        hit = self.index.lookup_polygon(lat, lon)
        return self._fips[id(hit[2])].zfill(5) if hit else None


def validate(record: dict[str, Any], overlay: bool = False) -> dict[str, Any]:
    """Check field names and types against SiteRecord."""
    probe = {**record, "program": "brownfield"} if overlay else record
    ContextRecord.model_validate(probe)
    return record


def build_workforce_records(
    sites: Iterable[dict[str, Any]],
    lookup: Callable[[Optional[float], Optional[float]], Optional[str]],
    qcew: dict[str, dict[str, dict[str, int]]],
    laus: dict[str, dict[str, float]],
    overlay: bool = False,
) -> list[dict[str, Any]]:
    out = []
    for site in sites:
        rec: dict[str, Any] = {"id": site["id"]}
        if not overlay:
            rec["program"] = site["program"]
        fips = lookup(site.get("lat"), site.get("lon"))
        if fips:
            rec.update(county_fields(fips, qcew, laus))
        out.append(validate(rec, overlay))
    return out


def parse_eia(blob: bytes) -> tuple[int, dict[str, dict[str, float]]]:
    """Latest year of 'Total Electric Industry' prices: (year, state -> fields)."""
    from openpyxl import load_workbook

    book = load_workbook(io.BytesIO(blob), read_only=True, data_only=True)
    columns: dict[str, int] = {}
    found: dict[tuple[int, str], dict[str, float]] = {}
    for row in book.worksheets[0].iter_rows(values_only=True):
        cells = [str(c).strip() if c is not None else "" for c in row]
        if not columns:
            if "Year" in cells and "State" in cells:
                columns = {name: i for i, name in enumerate(cells) if name}
            continue
        if cells[columns["Industry Sector Category"]] != "Total Electric Industry":
            continue
        fields = {}
        for header, field in (
            ("Industrial", "industrial_cents_kwh"),
            ("Commercial", "commercial_cents_kwh"),
        ):
            value = row[columns[header]]
            if isinstance(value, (int, float)):
                fields[field] = round(float(value), 2)
        found[(int(float(cells[columns["Year"]])), cells[columns["State"]])] = fields
    if not found:
        raise ValueError("no 'Total Electric Industry' rows in EIA workbook")
    latest = max(year for year, _ in found)
    return latest, {st: f for (year, st), f in found.items() if year == latest}


def build_price_records(
    sites: Iterable[dict[str, Any]],
    year: int,
    prices: dict[str, dict[str, float]],
    overlay: bool = False,
) -> list[dict[str, Any]]:
    out = []
    for site in sites:
        rec: dict[str, Any] = {"id": site["id"]}
        if not overlay:
            rec["program"] = site["program"]
        fields = prices.get(site.get("state") or "")
        if fields:
            rec.update(fields, power_price_year=year)
        out.append(validate(rec, overlay))
    return out


def fetch_workforce_sources(
    fetch: Fetcher,
) -> tuple[int, int, dict[str, dict[str, dict[str, int]]], dict[str, dict[str, float]]]:
    for year in QCEW_YEARS:
        try:
            qcew = {
                prefix: parse_qcew(
                    fetch(QCEW_URL.format(year=year, code=url_code),
                          f"qcew-{year}-{url_code}.csv").decode("utf-8"),
                    industry, own, agglvl,
                )
                for prefix, (url_code, industry, own, agglvl) in QCEW_SLICES.items()
            }
        except FetchError as exc:
            if exc.status != 404:  # only "not published yet" justifies an older year
                raise
            LOG.warning("QCEW %s unavailable: %s", year, exc)
            continue
        if not all(qcew.values()):
            raise FetchError(f"QCEW {year}: a slice has no county rows")
        laus_year, laus = parse_ers(
            fetch(ERS_URL, "ers-unemployment.csv").decode("utf-8-sig", errors="replace")
        )
        return year, laus_year, qcew, laus
    raise FetchError("no QCEW annual year could be fetched")


def write_output(path: Path, envelope: dict[str, Any], sites: list[dict], overlays: list[dict]) -> None:
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        **envelope,
        "count": len(sites),
        "sites": sites,
        "overlay_sites": overlays,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(payload, separators=(",", ":")))
    tmp.replace(path)
    LOG.info("wrote %s (%d sites, %d overlay)", path, len(sites), len(overlays))


def load_sites(data_dir: Path, limit: Optional[int]) -> tuple[list[dict], list[dict]]:
    sites = [
        s for name in PROGRAM_FILES
        for s in json.loads((data_dir / name).read_text())["sites"]
    ]
    overlays = [
        s for name, key in OVERLAY_SOURCES
        for s in json.loads((data_dir / name).read_text())[key]
    ]
    return sites[:limit], overlays[:limit]


def build_workforce(out: Path, sites: list[dict], overlays: list[dict],
                    fetch: Fetcher, lookup: Callable) -> None:
    year, laus_year, qcew, laus = fetch_workforce_sources(fetch)
    envelope = {
        "source": f"BLS QCEW {year} annual averages; BLS LAUS {laus_year} annual averages (USDA ERS)",
        "source_url": QCEW_URL.format(year=year, code="31_33"),
        "source_metadata": {
            "qcew": {
                "year": year,
                "urls": [QCEW_URL.format(year=year, code=s[0]) for s in QCEW_SLICES.values()],
                "note": "Private ownership only; county_mfg_share is of private jobs. "
                        "county_mfg_wage is average annual pay. BLS-suppressed cells are omitted.",
                "industries": {f"county_{p}_jobs": f"NAICS {c}" for p, c in INDUSTRIES.items()},
            },
            "laus": {"year": laus_year, "url": ERS_URL},
            "note": "County-level context for the county containing the site point.",
        },
    }
    write_output(
        out, envelope,
        build_workforce_records(sites, lookup, qcew, laus),
        build_workforce_records(overlays, lookup, qcew, laus, overlay=True),
    )


def build_power(out: Path, sites: list[dict], overlays: list[dict],
                fetch: Fetcher, eia_file: Optional[Path] = None) -> None:
    blob = eia_file.read_bytes() if eia_file else fetch(EIA_URL, "avgprice_annual.xlsx")
    year, prices = parse_eia(blob)
    envelope = {
        "source": f"EIA Average Price by State by Provider, {year}",
        "source_url": EIA_URL,
        "source_metadata": {
            "year": year,
            "note": "State averages for the total electric industry. Not a utility tariff "
                    "or a quote for the site; large loads often pay a different rate.",
        },
    }
    write_output(
        out, envelope,
        build_price_records(sites, year, prices),
        build_price_records(overlays, year, prices, overlay=True),
    )


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--limit", type=int, help="first N sites; writes under the cache dir")
    parser.add_argument("--only", choices=("workforce", "power"))
    parser.add_argument("--eia-file", type=Path, help="local avgprice_annual.xlsx")
    parser.add_argument("--out-dir", type=Path)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    out_dir = args.out_dir or (CACHE / "limit" if args.limit else DATA)
    sites, overlays = load_sites(DATA, args.limit)
    fetch = Downloader()
    jobs: dict[str, Callable[[], None]] = {
        "workforce": lambda: build_workforce(
            out_dir / "county-workforce.json", sites, overlays, fetch,
            CountyFips(CountyIndex.from_path(DATA / "us-counties-topo.json")),
        ),
        "power": lambda: build_power(
            out_dir / "power-price.json", sites, overlays, fetch, args.eia_file
        ),
    }
    status = 0
    for name, job in jobs.items():
        if args.only and name != args.only:
            continue
        try:
            job()
        except (FetchError, ValueError, KeyError, OSError) as exc:
            LOG.error("%s not written: %r", name, exc)
            status = 1
    return status


if __name__ == "__main__":
    sys.exit(main())
