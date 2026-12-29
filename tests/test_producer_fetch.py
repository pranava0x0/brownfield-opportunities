"""The full fetch path of the two largest producers: every page is read, the
duplicate and the unusable rows go, and boundary areas land on the right record."""
from __future__ import annotations

import argparse

import pytest

from connectors import dod_fuds, epa_acres


def _serve(connector, monkeypatch, layers: dict[str, list[dict]]):
    """Answer each query URL from a list, honouring resultOffset and resultRecordCount."""
    asked: list[int] = []

    def get(url, params, use_cache=True, **_):
        rows = layers[url]
        start, size = int(params["resultOffset"]), int(params["resultRecordCount"])
        asked.append(start)
        return {"features": rows[start:start + size]}

    monkeypatch.setattr(connector, "http_get_json", get)
    return asked


def _acres(pid, name, state="OH", lat=40.0):
    return {"attributes": {"PROPERTY_ID": pid, "PROPERTY_NAME": name, "LABEL_STATE": state, "COUNTY": "Stark"},
            "geometry": {"x": -81.0, "y": lat}}


@pytest.mark.parametrize("count", [4, 5])          # a full last page, and a short one
def test_acres_reads_every_page_and_sorts_by_state_then_name(tmp_path, monkeypatch, count):
    monkeypatch.setattr(epa_acres, "PAGE_SIZE", 2)
    c = epa_acres.EpaAcres(cache_dir=tmp_path)
    rows = [_acres(1, "Zinc works"), _acres(2, "Mill", "AL"), _acres(3, "Annex"), _acres(4, "No point", lat=None), _acres(5, "Yard")][:count]
    rows[3]["attributes"].update(LATITUDE_MEASURE=None, LONGITUDE_MEASURE=None)
    asked = _serve(c, monkeypatch, {epa_acres.QUERY_URL: rows})
    out = c.fetch_records(argparse.Namespace(limit=None), use_cache=True)
    assert asked == [0, 2, 4]
    assert [r["name"] for r in out] == ["Mill", "Annex"] + (["Yard"] if count == 5 else []) + ["Zinc works"]


def _fuds(pid, name):
    return {"attributes": {"DODFUDSPROPERTYIDPK": pid, "FEATURENAME": name, "STATE": "oh"}, "geometry": {"x": -81.0, "y": 40.0}}


def _box(pid, lon, lat, size=0.01):
    ring = [[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]]
    return {"attributes": {"DODFUDSPROPERTYIDPK": pid}, "geometry": {"rings": [ring]}}


def test_fuds_reads_every_page_drops_the_repeat_and_joins_boundaries(tmp_path, monkeypatch):
    monkeypatch.setattr(dod_fuds, "PAGE_SIZE", 2)
    c = dod_fuds.DodFuds(cache_dir=tmp_path)
    layers = {dod_fuds.POINT_QUERY_URL: [_fuds("A", "Range"), _fuds("A", "Range"), _fuds("B", "Depot")],
              dod_fuds.POLYGON_QUERY_URL: [_box("A", -82.0, 41.0), _box("X", 0, 45), _box("A", -82.02, 41.0)]}
    _serve(c, monkeypatch, layers)
    out = {r["id"]: r for r in c.fetch_records(argparse.Namespace(limit=None), use_cache=True)}
    assert sorted(out) == ["FUDS-A", "FUDS-B"]
    # Two 0.01-degree boxes at 41 N: 1,105.4 m x 840.2 m each, 229.5 acres.
    assert out["FUDS-A"]["acreage"] == pytest.approx(2 * 229.5, rel=0.01)
    assert (out["FUDS-A"]["lat"], out["FUDS-A"]["lon"]) == (41.005, -82.005)
    assert out["FUDS-B"].get("acreage") is None and out["FUDS-B"]["lat"] == 40.0
