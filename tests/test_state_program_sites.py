"""State cleanup programs against the atlas: what counts as the same site, and what is never published."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_state_program_sites as sp  # noqa: E402

LAYER = sp.STATE_LAYERS["VA"]
ATLAS = [{"id": "ACRES-1", "name": "Klaff Junkyard", "address": "501 BRIDGE STREET", "lat": 36.58, "lon": -79.39},
         {"id": "ACRES-2", "name": "Former School Site", "address": None, "lat": 36.59, "lon": -79.39}]


def feature(key="VRP1", name="Klaff Junk Yard", status="Certificate Issued", street="501 Bridge St", x=-79.39, y=36.581, detail="Refer to Certificate Status"):
    return {"attributes": {"SITE_NUMBER": key, "SITE_NAME": name, "PRIMARY_STATUS": status, "SECONDARY_STATUS": detail, "STREET1": street, "CITY": "Danville", "ZIP": "24541"}, "geometry": {"x": x, "y": y}}


@pytest.mark.parametrize("a,b,same", [
    ({"address": "123 East Main Street"}, {"address": "123 E. Main St"}, True),
    ({"address": "Main Street", "name": "Alpha"}, {"address": "Main St", "name": "Beta"}, False),          # no house number
    ({"name": "Former School Site"}, {"name": "The Site"}, False),                                      # nothing distinctive left
    ({"name": "Old Dominion Shopping Center"}, {"name": "Dominion Shopping Center"}, False),            # one shared word
    ({"name": "American Viscose Plant"}, {"name": "Former American Viscose Corp."}, True),
    ({"name": None}, {"name": None}, False)])
def test_same_site(a, b, same):
    assert sp.same_site(a, b) is same


def test_match_needs_the_same_site_and_half_a_mile():
    row = {"name": "x", "address": "501 Bridge St", "lat": 36.581, "lon": -79.39}
    assert sp.match(row, ATLAS)["id"] == "ACRES-1"
    assert sp.match({**row, "lat": 36.589}, ATLAS) is None                 # 0.62 miles away
    assert sp.match({**row, "lat": None}, ATLAS) is None


def test_repeated_rows_become_one_site_with_its_latest_standing():
    rows = sp.program_rows([feature(status="Terminated", detail="Inactivity"), feature(), feature(key="VRP2", x="NaN", y="NaN"), feature(key=None)], "VA", LAYER)
    by = {r["id"]: r for r in rows}
    assert set(by) == {"VA-VRP1", "VA-VRP2"}
    assert by["VA-VRP1"]["status"] == "Certificate Issued" and by["VA-VRP1"]["detail"] is None
    assert by["VA-VRP2"]["lat"] is None and by["VA-VRP2"]["lon"] is None


def test_a_person_is_not_named():
    assert sp.site_name("J. Doe Estate/Auto Salvage", "9 Elm St", "VRP9") == "9 Elm St"
    assert sp.site_name("Doe Residence", None, "VRP9") == "Site VRP9"
    assert sp.site_name("Hallmark Real Estate", "1 A St", "VRP9") == "Hallmark Real Estate"


def test_a_missing_site_on_both_lists_counts_once():
    epa = sp.epa_rows([{"BF_PROPERTY_ID": 7, "BF_PROPERTY_NAME": "Weldon Mills", "LOCATION_ADDRESS": "1 Mill Rd", "LATITUDE": "36.7", "LONGITUDE": "-77.5", "BF_READY_FOR_REUSE_IND": "Y"},
                       {"BF_PROPERTY_ID": 1, "BF_PROPERTY_NAME": "Klaff", "LATITUDE": None, "LONGITUDE": None}, {"BF_PROPERTY_ID": 8}], "VA")
    state = sp.program_rows([feature(), feature(key="VRP3", name="Weldon Mills", street=None, x=-77.5, y=36.7), feature(key="VRP4", name="Elsewhere", street="2 B St")], "VA", LAYER)
    by = {r["id"]: r for r in sp.join(state, epa, ATLAS)}
    assert by["ACRES-1"]["atlas_id"] == "ACRES-1" and by["VA-VRP1"]["atlas_id"] == "ACRES-1"
    assert by["VA-VRP3"]["same_as"] == "ACRES-7" and "atlas_id" not in by["ACRES-7"]
    assert not {"atlas_id", "same_as"} & set(by["VA-VRP4"])
    assert by["ACRES-7"]["status"] == "Reported ready for reuse"


def test_the_shipped_file_points_only_at_atlas_sites():
    rows = json.loads(sp.OUTPUT.read_text())["sites"]
    atlas = {s["id"] for s in sp.atlas_sites("VA")}
    assert len({r["id"] for r in rows}) == len(rows) > 1500
    assert all(r["atlas_id"] in atlas for r in rows if "atlas_id" in r)
    assert not [r["id"] for r in rows if r["list"] == "epa" and r["id"] in atlas and "atlas_id" not in r]
