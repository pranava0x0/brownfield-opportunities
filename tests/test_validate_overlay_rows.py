"""scripts/validate_data.py checks `overlay_sites` rows, not only `sites`."""
import json

from scripts import validate_data as vd


def _run(tmp_path, monkeypatch, rows):
    (tmp_path / "overlay-substations.json").write_text(json.dumps({"sites": [], "overlay_sites": rows}))
    monkeypatch.setattr(vd, "DATA", tmp_path)
    corpus = vd.Corpus()
    return {f.check: f for check in (vd.c_schema, vd.c_id_unique, vd.c_numeric_ranges) for f in check(corpus)}


def test_good_overlay_rows_are_counted_and_pass(tmp_path, monkeypatch):
    out = _run(tmp_path, monkeypatch, [{"id": "EIA-1", "substation_kv": 115},
                                       {"id": "MIL-1", "program": "military"}])
    assert [out[k].level for k in ("schema", "id-unique", "numeric-ranges")] == ["PASS"] * 3
    assert out["schema"].checked == 2


def test_bad_overlay_rows_fail_each_check(tmp_path, monkeypatch):
    out = _run(tmp_path, monkeypatch, [{"id": "EIA-1", "substation_kv": 9999}, {"id": "EIA-1", "typo": 1},
                                       {"id": "EIA-2", "program": "bogus"}])
    assert [out[k].level for k in ("schema", "id-unique", "numeric-ranges")] == ["FAIL"] * 3
    assert out["schema"].bad == 2


def test_a_listed_file_that_is_missing_fails(monkeypatch):
    corpus = vd.Corpus()
    assert [f.level for f in vd.c_roster_files(corpus)] == ["PASS"]
    monkeypatch.setattr(vd, "OVERLAY_FILES", vd.OVERLAY_FILES + ["gone.json"])
    found = next(iter(vd.c_roster_files(corpus)))
    assert (found.level, found.bad, found.examples) == ("FAIL", 1, ["gone.json"])
