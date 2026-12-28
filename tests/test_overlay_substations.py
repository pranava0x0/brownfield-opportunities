"""Pure logic of scripts/build_overlay_substations.py. No network."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts import build_overlay_substations as bo  # noqa: E402


def test_a_hit_in_range_gives_distance_voltage_and_asset():
    row = bo.row_for("EIA-1", (2.34, {"kv": 230.0, "asset_id": "osm:way/9"}))
    assert row == {"id": "EIA-1", "substation_mi": 2.3, "substation_kv": 230.0, "substation_asset_id": "osm:way/9"}


def test_nothing_in_range_is_a_bare_row():
    assert bo.row_for("EIA-1", None) == {"id": "EIA-1"}
    assert bo.row_for("EIA-1", (bo.MAX_DISTANCE_MI + 1, {"kv": 115})) == {"id": "EIA-1"}


def test_street_level_voltage_is_withheld_but_the_distance_stands():
    assert bo.row_for("EIA-1", (0.5, {"kv": 0.6})) == {"id": "EIA-1", "substation_mi": 0.5}
    assert bo.row_for("EIA-1", (0.5, None)) == {"id": "EIA-1", "substation_mi": 0.5}


def test_tiles_cover_negative_longitudes_without_gaps():
    assert bo.tile_of(40.0, -80.0) == (13, -27)
    assert bo.tile_of(41.99, -80.01) == (13, -27)
    assert bo.tile_of(42.0, -81.0) == (14, -27)
    # The margin reaches the 100-mile search radius at the top of the lower 48.
    assert bo.MARGIN_DEG * 69 >= bo.MAX_DISTANCE_MI


def test_a_failed_tile_keeps_its_prior_row(tmp_path, monkeypatch):
    out = tmp_path / "substations.json"
    out.write_text(json.dumps({"overlay_sites": [{"id": "B", "substation_mi": 3.0}]}))
    monkeypatch.setattr(bo, "prefer_ipv4", lambda: None)
    monkeypatch.setattr(bo, "load_sites", lambda data: [("A", 40.0, -80.0, True), ("B", 20.0, -100.0, True)])
    node = {"type": "node", "id": 1, "lat": 40.0, "lon": -80.0, "tags": {}}
    monkeypatch.setattr(bo, "fetch_tile", lambda tile, use_cache: [node] if tile == bo.tile_of(40.0, -80.0) else None)
    assert bo.main(["--output", str(out)]) == 0
    payload = json.loads(out.read_text())
    assert [(r["id"], r["substation_mi"]) for r in payload["overlay_sites"]] == [("A", 0.0), ("B", 3.0)]
    meta = payload["source_metadata"]
    assert (meta["rows_carried_forward"], meta["sites_not_measured"]) == (1, 0)
