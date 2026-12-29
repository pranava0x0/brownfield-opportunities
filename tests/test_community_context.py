"""Homes near a site and county need: counting, the state line, and ACS codes that mean no estimate."""
from __future__ import annotations

import io
import json
import struct
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_community_context as cc  # noqa: E402


def dbf(rows, fields=(("INTPTLAT20", 11), ("INTPTLON20", 12), ("HOUSING20", 6)), deleted=()):
    desc = b"".join(n.encode().ljust(11, b"\0") + b"C" + b"\0" * 4 + bytes([w]) + b"\0" * 15 for n, w in fields)
    row_len = 1 + sum(w for _, w in fields)
    head = struct.pack("<4BIHH", 3, 0, 0, 0, len(rows), 32 + len(desc) + 1, row_len).ljust(32, b"\0")
    body = b"".join((b"*" if i in deleted else b" ") + b"".join(str(v).rjust(w).encode() for v, (_, w) in zip(r, fields)) for i, r in enumerate(rows))
    return head + desc + b"\r" + body


def test_dbf_reads_columns_skips_deleted_rows_and_refuses_a_short_file():
    raw = dbf([("37.0", "-80.0", 5), ("38.0", "-81.0", 7)], deleted={0})
    assert list(cc.dbf_rows(io.BytesIO(raw), ["HOUSING20", "INTPTLAT20"])) == [{"HOUSING20": "7", "INTPTLAT20": "38.0"}]
    with pytest.raises(ValueError, match="no column POP"):
        list(cc.dbf_rows(io.BytesIO(raw), ["POP"]))
    with pytest.raises(ValueError, match="ends early"):
        list(cc.dbf_rows(io.BytesIO(raw[:-3]), ["HOUSING20"]))


def test_homes_within_matches_brute_force():
    blocks = [(37 + i * 0.0031, -80 + j * 0.0037, i + j + 1) for i in range(-9, 10) for j in range(-9, 10)]
    blocks = [b for b in blocks if b[2] > 0]
    counter = cc.HomeCounter(blocks)
    for lat, lon in ((37.0, -80.0), (37.0199, -79.9801), (36.98, -80.02)):
        for r in (0.5, 1.0):
            assert counter.within(lat, lon, r) == sum(n for a, o, n in blocks if cc.miles(lat, lon, a, o) <= r)
    assert counter.within(40.0, -80.0, 1.0) == 0


def test_rent_burden_leaves_out_renters_with_no_computed_share():
    full = dict(zip(cc.RENT, (110, 10, 10, 10, 20, 10)))
    assert cc.rent_burden(full) == 0.5
    assert cc.rent_burden({}) is None
    assert cc.rent_burden({**full, cc.RENT[0]: 10}) is None


def test_acs_keeps_counties_and_drops_no_estimate_codes():
    text = "GEO_ID|B19013_E001|B19013_M001\n0100000US|80000|1\n0500000US51155|61000|9\n0500000US51720|-666666666|0\n0500000US51640||0"
    assert cc.acs_counties(text, ("B19013_E001",)) == {"51155": {"B19013_E001": 61000.0}, "51720": {}, "51640": {}}
    with pytest.raises(ValueError):
        cc.acs_counties("GEO_ID|B19013_E001\n0100000US|1", ("B19013_E001",))


def test_a_count_that_reaches_an_unloaded_state_is_left_out():
    lookup = lambda lat, lon: "51520" if lat > 36.6 else "47163"          # Bristol sits on the line
    site = {"id": "ACRES-1", "program": "brownfield", "state": "VA", "lon": -82.18}
    counter = cc.HomeCounter([(36.61, -82.18, 40)])
    build = lambda lat, loaded: cc.build_rows([{**site, "lat": lat}], counter, lookup, loaded, {}, {}, False)[0]
    assert "homes_half_mi" not in build(36.605, {"51"})
    assert build(36.605, {"51", "47"})["homes_half_mi"] == 40
    near = build(36.61, {"51"})                                          # 0.69 mi from the line
    assert near["homes_half_mi"] == 40 and "homes_1mi" not in near
    assert "homes_half_mi" not in cc.build_rows([{**site, "lat": None, "lon": None}], counter, lookup, {"51"}, {}, {}, False)[0]


def test_a_second_state_keeps_the_first():
    old = {"sites": [{"id": "B", "state": "VA"}, {"id": "C", "state": "NC"}]}
    assert cc.merge(old, "sites", [{"id": "A", "state": "VA"}], "VA") == [{"id": "A", "state": "VA"}, {"id": "C", "state": "NC"}]


def test_the_shipped_file_has_a_row_for_every_virginia_site():
    data = json.loads(cc.OUTPUT.read_text())
    program, overlay = cc.load_sites(cc.DATA, None)
    assert {r["id"] for r in data["sites"]} == {s["id"] for s in program if s.get("state") == "VA"}
    assert {s["id"] for s in overlay if s.get("state") == "VA"} <= {r["id"] for r in data["overlay_sites"]}
