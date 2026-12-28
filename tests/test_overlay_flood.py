"""Pure logic of scripts/build_overlay_flood.py. No network."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts import build_overlay_flood as bf  # noqa: E402


def test_a_mapped_point_keeps_zone_and_flag():
    assert bf.row_for("EIA-1", "AE", True) == {"id": "EIA-1", "flood_zone": "AE", "in_sfha": True}
    assert bf.row_for("EIA-1", "X", False) == {"id": "EIA-1", "flood_zone": "X", "in_sfha": False}


def test_an_unmapped_point_is_unknown_not_outside():
    assert bf.row_for("EIA-1", None, None) == {"id": "EIA-1"}


def test_a_zone_without_a_flag_keeps_the_flag_unknown():
    assert bf.row_for("EIA-1", "D", None) == {"id": "EIA-1", "flood_zone": "D"}


def test_merge_keeps_unanswered_rows_and_new_answers_win():
    prior = [{"id": "B", "flood_zone": "X"}, {"id": "C", "flood_zone": "X"}]
    rows, carried = bf.merge_rows(prior, [{"id": "C", "flood_zone": "AE"}, {"id": "A"}])
    assert rows == [{"id": "A"}, {"id": "B", "flood_zone": "X"}, {"id": "C", "flood_zone": "AE"}]
    assert carried == 1


def test_a_limited_run_keeps_the_rows_it_did_not_reach(tmp_path, monkeypatch):
    out = tmp_path / "flood.json"
    out.write_text(json.dumps({"overlay_sites": [{"id": "B", "flood_zone": "X"}]}))
    monkeypatch.setattr(bf, "prefer_ipv4", lambda: None)
    monkeypatch.setattr(bf, "load_sites", lambda data: [("A", 1.0, 1.0, True), ("B", 2.0, 2.0, True)])
    monkeypatch.setattr(bf.InfraProximity, "_query_flood_zone", lambda self, *a, **k: ("AE", True))
    assert bf.main(["--output", str(out), "--limit", "1"]) == 0
    payload = json.loads(out.read_text())
    assert [r["id"] for r in payload["overlay_sites"]] == ["A", "B"]
    meta = payload["source_metadata"]
    assert (meta["sites_asked"], meta["sites_answered"], meta["rows_carried_forward"]) == (1, 1, 1)
    assert list(tmp_path.iterdir()) == [out]
