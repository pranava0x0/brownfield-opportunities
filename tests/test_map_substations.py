"""Tiles, filters and failure handling of scripts/build_map_substations.py. No network."""
import json
import re

import pytest

from scripts import build_map_substations as ms


def _el(i, volts, **kw):
    return {"type": "node", "id": i, "lat": 40.0, "lon": -80.0, "tags": {"voltage": volts, **kw.pop("tags", {})}, **kw}


def test_tiles_cover_each_region_without_overlap():
    tiles = ms.tiles()
    for (s, w, n, e), _ in ms.REGIONS:
        inside = [t for t in tiles if t[0] >= s and t[2] <= n and t[1] >= w and t[3] <= e]
        assert sum((t[2] - t[0]) * (t[3] - t[1]) for t in inside) == pytest.approx((n - s) * (e - w))


def test_tiles_without_a_site_are_left_out():
    assert ms.with_sites([(24.0, -125.0, 26.0, -120.0)]) == []           # open Pacific
    assert ms.with_sites([(39.0, -82.0, 41.0, -80.0)])                   # Ohio


def test_the_query_matches_100_kv_and_up_only():
    pattern = re.search(r'"voltage"~"([^"]+)"', ms.query((1, 2, 3, 4))).group(1)
    assert all(re.search(pattern, v) for v in ("100000", "230000", "69000;138000"))
    assert not any(re.search(pattern, v) for v in ("69000", "0", "", "12470"))


def test_rows_keep_electric_substations_once_and_drop_bad_values():
    way = {"type": "way", "id": 1, "center": {"lat": 41.0, "lon": -81.0}, "tags": {"voltage": "345000;138000"}}
    seen = set()
    rows = ms.rows_from([_el(1, "138000"), _el(1, "138000"), way, _el(2, "69000"), _el(3, None), _el(4, "13800000"),
                         _el(5, "230000", tags={"substation": "gas"}), {"type": "way", "id": 9, "tags": {"voltage": "230000"}}], seen)
    assert rows == [[-80.0, 40.0, 138], [-81.0, 41.0, 345]]
    assert ms.rows_from([_el(1, "138000")], seen) == []                    # the next tile repeats an edge point


def test_a_failed_tile_leaves_the_old_file_alone(monkeypatch, tmp_path):
    out = tmp_path / "map.json"
    out.write_text(json.dumps({"rows": ["old"]}))

    def fetch(bbox, refresh):
        raise ValueError("incomplete")

    monkeypatch.setattr(ms, "fetch", fetch)
    monkeypatch.setattr("sys.argv", ["x", "--output", str(out)])
    assert ms.main() == 1
    assert json.loads(out.read_text()) == {"rows": ["old"]}
