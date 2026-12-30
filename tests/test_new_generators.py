"""scripts/build_new_generators.py: which EIA rows become a plant in the outcome audit."""
from __future__ import annotations

import json
from pathlib import Path

from scripts.build_new_generators import collect, planned_plants

ROOT = Path(__file__).resolve().parents[1]
ROW = {"Plant ID": 7, "Plant Name": " Solar One ", "Plant State": "OH", "Technology": "Solar Photovoltaic", "Operating Year": 2023,
       "Latitude": 40.1, "Longitude": -83.2, "Nameplate Capacity (MW)": 4}


def test_units_of_one_plant_kind_and_year_are_one_row():
    rows, skipped = collect([ROW, {**ROW, "Nameplate Capacity (MW)": 1.5}, {**ROW, "Operating Year": 2024}, {**ROW, "Technology": "Batteries"}])
    assert skipped == 0
    assert [(r["kind"], r["year"], r["mw"]) for r in rows] == [("battery", 2023, 4), ("solar", 2023, 5.5), ("solar", 2024, 4)]
    assert rows[0]["name"] == "Solar One"


def test_other_technologies_and_older_plants_are_left_out_and_incomplete_rows_are_counted():
    rows, skipped = collect([{**ROW, "Technology": "Onshore Wind Turbine"}, {**ROW, "Operating Year": 2021}, {**ROW, "Latitude": " "},
                             {**ROW, "Longitude": None}, {**ROW, "Operating Year": None}, {**ROW, "Nameplate Capacity (MW)": 0}, {}])
    assert rows == [] and skipped == 4


def test_planned_plants_are_listed_once_and_only_for_the_audited_kinds():
    assert planned_plants([ROW, ROW, {**ROW, "Plant ID": 3}, {**ROW, "Plant ID": 9, "Technology": "Nuclear"}, {**ROW, "Plant ID": None}]) == [3, 7]


def test_published_file_has_unique_located_plants_inside_its_window():
    d = json.loads((ROOT / "docs/data/new-generators.json").read_text())
    keys = [(p["plant_id"], p["kind"], p["year"]) for p in d["records"]]
    assert d["count"] == len(keys) == len(set(keys)) > 3000
    last = int(d["through"][:4])
    assert all(d["first_year"] <= p["year"] <= last and p["mw"] > 0 and 13 < p["lat"] < 72 and p["name"] for p in d["records"])
