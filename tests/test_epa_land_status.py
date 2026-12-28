"""Pure-logic tests for scripts/build_epa_land_status.py."""
from __future__ import annotations

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "build_epa_land_status", Path(__file__).resolve().parent.parent / "scripts" / "build_epa_land_status.py")
els = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(els)

CORPUS = [
    {"id": "ACRES-100", "program": "brownfield", "lat": 1.0, "lon": 1.0},
    {"id": "ACRES-200", "program": "brownfield", "lat": 9.0, "lon": 9.0},
    {"id": "CTD000000001", "program": "superfund", "lat": 1.0, "lon": 1.0},
    {"id": "FUDS-100", "program": "fuds", "lat": None, "lon": None},
]
INDEX = els.program_index(CORPUS)


def land(program: str, site_id: str, **kw: object) -> dict:
    base = {"Program": program, "SiteID": site_id, "Acreage": 0, "Landfill": " ", "AML": " ", "GHI": 0, "WS80m": 0}
    return {**base, **kw}


def test_id_mapping_is_scoped_by_program() -> None:
    assert INDEX == {"brownfield": {"100": "ACRES-100", "200": "ACRES-200"},
                     "superfund": {"CTD000000001": "CTD000000001"}}
    rows = [land("BROWNFIELDS", "100", Acreage=2.5), land("SUPERFUND", "ctd000000001", Landfill="Y"),
            land("RCRA", "CTD000000001", Acreage=9), land("BROWNFIELDS", "999", Acreage=1)]
    assert els.land_records(rows, INDEX) == [
        {"id": "ACRES-100", "program": "brownfield", "epa_acres": 2.5},
        {"id": "CTD000000001", "program": "superfund", "landfill": True},
    ]


def test_zero_acreage_is_unknown_and_huge_brownfield_is_flagged() -> None:
    assert els.land_records([land("BROWNFIELDS", "100")], INDEX) == []
    rec = els.land_records([land("BROWNFIELDS", "100", Acreage=60000)], INDEX)[0]
    assert rec["epa_acres"] == 60000 and rec["epa_acres_flag"] == "implausible"


def test_flag_merge_keeps_no_distinct_from_absent() -> None:
    assert els.merge_flag(["", None, " "]) is None
    assert els.merge_flag(["N"]) == "N"
    assert els.merge_flag(["U", "N", "Y"]) == "Y"
    assert els.merge_ready(["Y", "N"]) == "N"
    assert els.merge_ready(["", "Y"]) == "Y"


def test_cleanup_records_join_and_new_ids() -> None:
    bf = [{"BF_PROPERTY_ID": 100.0, "BF_READY_FOR_REUSE_IND": "N", "BF_IC_CODE": "U",
           "BF_IC_PR_IND": "Y", "BF_IC_GC_IND": "N", "BF_CLEANUP_IND": ""},
          {"BF_PROPERTY_ID": 200.0, "BF_READY_FOR_REUSE_IND": "", "BF_IC_CODE": ""},
          {"BF_PROPERTY_ID": 555.0}]
    sf = [{"EPA_ID": "CTD000000001", "SF_READY_FOR_REUSE_IND": "", "SF_IC_IND": "3"}]
    records, new_ids = els.cleanup_records(bf, sf, INDEX)
    assert new_ids == ["555"]
    assert records[0] == {"id": "ACRES-100", "program": "brownfield", "ready": "N", "controls": "U",
                          "control_types": ["proprietary"]}
    assert records[1] == {"id": "ACRES-200", "program": "brownfield"}
    assert records[2] == {"id": "CTD000000001", "program": "superfund", "sf_ic_code": "3"}


def test_oz2_output_is_positives_only() -> None:
    tracts = els.load_polygon_index()
    tracts.add_polygon([[[0, 0], [0, 2], [2, 2], [2, 0], [0, 0]]], ("01001000100", True))
    assert els.oz2_records(CORPUS, tracts) == [
        {"id": s, "program": p, "oz2": True, "oz2_tract": "01001000100", "oz2_rural": True}
        for s, p in (("ACRES-100", "brownfield"), ("CTD000000001", "superfund"))]


def test_empty_input() -> None:
    assert els.land_records([], INDEX) == []
    assert els.cleanup_records([], [], INDEX) == ([], [])
    assert els.oz2_records([], els.load_polygon_index()) == []
