"""Offline tests for scripts/build_county_context.py."""
from __future__ import annotations

import io
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
import requests
from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_county_context as bcc  # noqa: E402

HEADER = ("area_fips,own_code,industry_code,agglvl_code,disclosure_code,"
          "annual_avg_emplvl,avg_annual_pay\n")
SITE = {"id": "X", "program": "brownfield", "state": "AL", "lat": 1.0, "lon": 1.0}


def qcew_text(*rows: str) -> str:
    return HEADER + "".join(r + "\n" for r in rows)


def test_suppressed_rows_are_omitted_not_zeroed() -> None:
    parsed = bcc.parse_qcew(
        qcew_text("01001,5,31-33,74,N,0,0", "01003,5,31-33,74,,10,50000",
                  "01005,1,31-33,74,,99,1", "01000,5,31-33,54,,7,1"),
        "31-33", "5", "74",
    )
    assert parsed == {"01003": {"jobs": 10, "pay": 50000}}
    empty = {k: {} for k in bcc.QCEW_SLICES}
    assert bcc.county_fields("01001", empty, {}) == {"county_fips": "01001"}


def test_share_computation() -> None:
    qcew = {"mfg": {"01001": {"jobs": 250, "pay": 60000}}, "construction": {},
            "utilities": {}, "total": {"01001": {"jobs": 1000}}}
    fields = bcc.county_fields("01001", qcew, {"01001": {"county_labor_force": 5}})
    assert fields["county_mfg_share"] == 0.25
    assert fields["county_mfg_wage"] == 60000
    assert fields["county_labor_force"] == 5
    assert "county_construction_jobs" not in fields


def test_industry_suppressed_vs_zero_vs_value() -> None:
    parsed = bcc.parse_qcew(
        qcew_text("01001,5,325,75,N,0,0", "01003,5,325,75,,0,0",
                  "01005,5,325,75,,42,60000", "01007,5,325,74,,9,1"),
        "325", "5", "75",
    )
    qcew = {**{k: {} for k in bcc.QCEW_SLICES}, "chem": parsed}
    assert "county_chem_jobs" not in bcc.county_fields("01001", qcew, {})
    assert bcc.county_fields("01003", qcew, {})["county_chem_jobs"] == 0
    assert bcc.county_fields("01005", qcew, {})["county_chem_jobs"] == 42
    assert "county_chem_jobs" not in bcc.county_fields("01007", qcew, {})


def test_industry_fields_pass_validation_and_unknown_fields_do_not() -> None:
    record = {"id": "X", "program": "brownfield",
              **{f"county_{p}_jobs": 0 for p in bcc.INDUSTRIES}}
    assert bcc.validate(record) == record
    with pytest.raises(ValueError):
        bcc.validate({**record, "county_typo_jobs": 1})


def test_site_without_county_gets_tombstone() -> None:
    qcew = {k: {} for k in bcc.QCEW_SLICES}
    records = bcc.build_workforce_records([SITE], lambda lat, lon: None, qcew, {})
    assert records == [{"id": "X", "program": "brownfield"}]


def test_ers_takes_latest_year() -> None:
    year, data = bcc.parse_ers(
        "FIPS_Code,State,Area_Name,Attribute,Value\n"
        "1001,AL,A,Unemployment_rate_2022,3.0\n"
        "1001,AL,A,Unemployment_rate_2023,2.5\n"
        '1001,AL,A,Civilian_labor_force_2023,"1,200"\n'
    )
    assert year == 2023
    assert data == {"01001": {"county_unemployment_rate": 2.5, "county_labor_force": 1200}}


def eia_blob() -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.append(["Average price (cents per kilowatthour)"])
    sheet.append(["Year", "State", "Industry Sector Category", "Residential",
                  "Commercial", "Industrial"])
    sheet.append([2023, "AL", "Total Electric Industry", 1, 13.0, 7.0])
    sheet.append([2024, "AL", "Total Electric Industry", 1, 14.123, 7.456])
    sheet.append([2024, "AL", "Full-Service Providers", 1, 99, 99])
    sheet.append([2024, "AK", "Total Electric Industry", 1, 20.0, "."])
    buf = io.BytesIO()
    book.save(buf)
    return buf.getvalue()


def test_state_price_lookup() -> None:
    year, prices = bcc.parse_eia(eia_blob())
    assert year == 2024
    assert prices["AK"] == {"commercial_cents_kwh": 20.0}
    records = bcc.build_price_records([SITE, {**SITE, "id": "Y", "state": "ZZ"}], year, prices)
    assert records[0]["industrial_cents_kwh"] == 7.46
    assert records[0]["power_price_year"] == 2024
    assert records[1] == {"id": "Y", "program": "brownfield"}


def test_fetch_failure_writes_no_file(tmp_path: Path) -> None:
    def fail(url: str, name: str) -> bytes:
        raise bcc.FetchError("HTTP 403")

    with pytest.raises(bcc.FetchError):
        bcc.build_workforce(tmp_path / "w.json", [SITE], [], fail, lambda a, b: None)
    with pytest.raises(bcc.FetchError):
        bcc.build_power(tmp_path / "p.json", [SITE], [], fail)
    assert list(tmp_path.iterdir()) == []


def test_main_exits_nonzero_on_fetch_failure(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(self: bcc.Downloader, url: str, name: str) -> bytes:
        raise bcc.FetchError("HTTP 403")

    monkeypatch.setattr(bcc.Downloader, "__call__", fail)
    assert bcc.main(["--only", "power", "--limit", "1", "--out-dir", str(tmp_path)]) == 1
    assert list(tmp_path.iterdir()) == []


def _downloader(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, outcomes: list) -> bcc.Downloader:
    monkeypatch.setattr(bcc.time, "sleep", lambda s: None)
    down = bcc.Downloader(tmp_path)

    def get(url: str, timeout: int):
        out = outcomes.pop(0)
        if isinstance(out, Exception):
            raise out
        return out

    monkeypatch.setattr(down.session, "get", get)
    return down


@pytest.mark.parametrize("error", [requests.ConnectionError, requests.Timeout])
def test_downloader_retries_network_errors(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, error) -> None:
    ok = SimpleNamespace(status_code=200, content=b"x")
    assert _downloader(tmp_path, monkeypatch, [error("slow"), ok])("https://e.org/a", "a") == b"x"
    down = _downloader(tmp_path, monkeypatch, [error("slow")] * bcc.MAX_TRIES)
    with pytest.raises(bcc.FetchError) as caught:
        down("https://e.org/b", "b")
    assert caught.value.status is None


@pytest.mark.parametrize("status", [404, 403, None])
def test_only_a_404_falls_back_to_the_older_year(status) -> None:
    asked: list[str] = []

    def fetch(url: str, name: str) -> bytes:
        asked.append(name)
        raise bcc.FetchError("no", status)

    with pytest.raises(bcc.FetchError):
        bcc.fetch_workforce_sources(fetch)
    years = [name.split("-")[1] for name in asked]
    assert years == [str(y) for y in bcc.QCEW_YEARS][: 2 if status == 404 else 1]
