"""Water-body distance (scripts/build_water_bodies.py) and 7Q10 selection
(scripts/build_low_flow.py). Pure logic only; no network."""
import json
import math
import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts import build_low_flow as lf  # noqa: E402
from scripts import build_water_bodies as wb  # noqa: E402

MI_PER_M = 1 / 1609.344


def square(lat, lon, half):
    return [[lon - half, lat - half], [lon + half, lat - half], [lon + half, lat + half],
            [lon - half, lat + half], [lon - half, lat - half]]


def body(rings, name="Test Lake", kind="lake", sqkm=50.0):
    return {"name": name, "kind": kind, "sqkm": sqkm, "rings": rings}


def brute(lat, lon, bodies):
    """Exhaustive point-to-edge distance, in the index's own projection."""
    kx, ky = 111_320.0 * math.cos(math.radians(lat)), 110_540.0
    best = math.inf
    for b in bodies:
        for ring in b["rings"]:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                ax, ay, bx, by = (x1 - lon) * kx, (y1 - lat) * ky, (x2 - lon) * kx, (y2 - lat) * ky
                dx, dy = bx - ax, by - ay
                n = dx * dx + dy * dy
                t = 0 if n == 0 else max(0, min(1, -(ax * dx + ay * dy) / n))
                best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best * MI_PER_M


@pytest.mark.parametrize("lat0", [25.0, 40.0, 64.0])
def test_distance_matches_brute_force(lat0):
    rng = random.Random(7)
    bodies = []
    for _ in range(25):
        la, lo, r = lat0 + rng.uniform(-1, 1), -100 + rng.uniform(-1, 1), rng.uniform(0.01, 0.15)
        ring = [[lo + r * rng.uniform(0.6, 1) * math.cos(a), la + r * rng.uniform(0.6, 1) * math.sin(a)]
                for a in (i * math.pi / 6 for i in range(12))]
        bodies.append(body([ring + ring[:1]]))
    idx = wb.WaterIndex()
    for b in bodies:
        idx.add(b)
    outside = 0
    for _ in range(150):
        la, lo = lat0 + rng.uniform(-1.2, 1.2), -100 + rng.uniform(-1.2, 1.2)
        got = idx.nearest(la, lo)
        want = brute(la, lo, bodies)
        if got is None:
            assert want > wb.MAX_DISTANCE_MI
        elif got[0] > 0:
            outside += 1
            assert got[0] == pytest.approx(want, abs=1e-6)
    assert outside > 50


def test_inside_is_zero_and_an_island_is_not():
    idx = wb.WaterIndex()
    idx.add(body([square(45, -87, 0.5), square(45, -87, 0.1)]))
    assert idx.nearest(45.3, -87)[0] == 0
    miles, _ = idx.nearest(45, -87)  # on the island, 0.1 deg of longitude from water
    assert miles == pytest.approx(0.1 * 111_320 * math.cos(math.radians(45)) * MI_PER_M, rel=1e-6)


def test_overlap_reports_the_larger_body():
    idx = wb.WaterIndex()
    idx.add(body([square(45, -87, 0.1)], name="Cove", sqkm=12))
    idx.add(body([square(45, -87, 0.5)], name="Big Lake", sqkm=900))
    assert idx.nearest(45, -87)[1]["name"] == "Big Lake"


def test_cap_and_checked_but_empty_row():
    idx = wb.WaterIndex()
    idx.add(body([square(40, -100, 0.01)]))
    lat_49 = 40.01 + 49 * 1609.344 / 110_540
    lat_51 = 40.01 + 51 * 1609.344 / 110_540
    assert idx.nearest(lat_49, -100)[0] == pytest.approx(49, abs=0.01)
    assert idx.nearest(lat_51, -100) is None
    assert wb.site_row("X-1", None) == {"id": "X-1"}


@pytest.mark.parametrize("lat,lon,mapped", [
    (38.06, -117.22, True), (64.68, -147.12, True),      # Tonopah, Eielson
    (28.39, -178.30, False), (7.42, 151.78, False), (30.73, 76.77, False),  # Kure, Chuuk, bad point
])
def test_unmapped_places_are_not_called_dry(lat, lon, mapped):
    assert wb.in_mapped_area(lat, lon) is mapped


def test_row_shape():
    row = wb.site_row("X-1", (1.26, {"name": "Lake Michigan", "kind": "lake", "sqkm": 57516.647}))
    assert row == {"id": "X-1", "water_body_mi": 1.3, "water_body_name": "Lake Michigan",
                   "water_body_kind": "lake", "water_body_sqkm": 57516.6}
    unnamed = wb.site_row("X-2", (0.0, {"name": None, "kind": "river", "sqkm": 0.743}))
    assert unnamed == {"id": "X-2", "water_body_mi": 0.0, "water_body_kind": "river", "water_body_sqkm": 0.7}


@pytest.mark.parametrize("fcode,kind", [
    (39004, "lake"), (44500, "coast"), (46006, "river"),
    (46600, None),   # swamp
    (36100, None),   # playa
    (39001, None),   # intermittent lake
    (43607, None),   # evaporation pond
    (48400, None),   # wash
])
def test_only_standing_or_perennial_water_is_kept(fcode, kind):
    got = wb.parse_feature({"attributes": {"GNIS_Name": " ", "FCode": fcode, "AreaSqKm": 20},
                            "geometry": {"rings": [square(40, -100, 0.1)]}})
    assert (got and got["kind"]) == kind
    if got:
        assert got["name"] is None


def test_small_river_slivers_are_dropped_and_zero_areas_are_measured():
    def feature(fcode, sqkm, half):
        return {"attributes": {"FCODE": fcode, "AREASQKM": sqkm},
                "geometry": {"rings": [square(0.5, 170, half)]}}
    assert wb.parse_feature(feature(46006, 0.3, 0.1)) is None
    assert wb.parse_feature(feature(46006, 0.6, 0.1))["sqkm"] == 0.6
    # The source gives this ocean polygon an area near zero; 0.2 x 0.2 degrees is ~493 sq km.
    assert wb.parse_feature(feature(44500, 5.5e-07, 0.1))["sqkm"] == pytest.approx(493, rel=0.01)


def test_feature_without_geometry_is_dropped():
    assert wb.parse_feature({"attributes": {"FCODE": 39004}, "geometry": {"rings": []}}) is None


def stat(id, value, type=lf.STAT_7Q10, preferred=True, citation=1, unit=lf.UNIT_CFS):
    return {"id": id, "value": value, "regressionTypeID": type, "isPreferred": preferred,
            "citationID": citation, "unitTypeID": unit, "stationID": 9}


CITES = {1: {"id": 1, "title": "2003, Old report", "citationURL": "http://old"},
         2: {"id": 2, "title": "2024, New report", "citationURL": "null"}}


def test_low_flow_choice_order():
    assert lf.choose([stat(1, 10), stat(2, 12, citation=2)], CITES)["value"] == 12
    assert lf.choose([stat(1, 10), stat(2, 12, citation=2, preferred=False)], CITES)["value"] == 10
    assert lf.choose([stat(1, 10), stat(2, 90, type=lf.STAT_7Q10_REGULATED)], CITES)["value"] == 90
    assert lf.choose([stat(1, 0.0)], CITES)["value"] == 0  # a dry river is a finding, not a gap
    assert lf.choose([stat(1, 10, unit=13), stat(2, None)], CITES) is None


def test_gage_table_keeps_usgs_gages_and_real_report_links():
    bundle = {"citations": list(CITES.values()), "statistics": [stat(1, 5, citation=2)],
              "stations": [{"id": 9, "code": "04069500", "agency": 1}]}
    table = lf.gage_table(bundle)
    assert table["04069500"]["low_flow_cfs"] == 5
    assert table["04069500"]["low_flow_stat"] == "7Q10"
    assert table["04069500"]["low_flow_source_url"].endswith("/stations/04069500")
    assert "low_flow_report_url" not in table["04069500"]
    bundle["stations"][0]["agency"] = 3
    assert lf.gage_table(bundle) == {}


def test_low_flow_above_the_mean_is_removed():
    table = {"a": {"low_flow_cfs": 50}, "b": {"low_flow_cfs": 5}, "c": {"low_flow_cfs": 5}}
    assert lf.drop_impossible(table, {"a": 40, "b": 40}) == ["a"]
    assert set(table) == {"b", "c"}


def test_shipped_files():
    path = wb.OUTPUT
    if not path.exists():
        pytest.skip("water-bodies.json not built")
    d = json.loads(path.read_text())
    rows = d["sites"] + d["overlay_sites"]
    ids = [r["id"] for r in rows]
    assert not any(r["id"].startswith(("EIA-", "GHGRP-", "MIL-", "NPP-", "DOE-")) for r in d["sites"])
    assert d["count"] == len(d["sites"])
    assert len(ids) == len(set(ids))
    assert not set(ids) & set(d["source_metadata"]["not_covered_ids"])
    allowed = {"id", "program", "water_body_mi", "water_body_name", "water_body_kind", "water_body_sqkm",
               "fresh_water_mi", "fresh_water_name", "fresh_water_kind"}
    for r in rows:
        assert set(r) <= allowed
        assert 0 <= r.get("water_body_mi", 0) <= wb.MAX_DISTANCE_MI
        assert ("water_body_mi" in r) == ("water_body_kind" in r)
        assert ("fresh_water_mi" in r) == ("fresh_water_kind" in r)
        assert r.get("fresh_water_kind") != "coast"
        # Fresh water is a subset of all water, so it can never be nearer.
        if "fresh_water_mi" in r:
            assert r["fresh_water_mi"] >= r["water_body_mi"]
