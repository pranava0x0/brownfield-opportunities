"""connectors/owner_privacy.py: a person's name is never published as an owner."""
import json
from pathlib import Path

import pytest

from connectors.owner_privacy import WITHHELD_OWNER, publishable_fuds_owner, publishable_owner

ROOT = Path(__file__).resolve().parents[1]
# Invented names, in the shapes county tax rolls use.
PEOPLE = ["DOE JANE Q", "Roe, Richard & Mary", "JANE DOE TRUSTEE", "DOE FAMILY REVOCABLE TRUST", "ESTATE OF JANE DOE",
          "ROE RICHARD ET AL", "Jane Park", "RICHARD CHURCH", "DOE JANE 1/2 INT"]
ORGANIZATIONS = ["CITY OF EXAMPLE", "Example Holdings LLC", "EXAMPLE STEEL CORP", "Example County Redevelopment Authority",
                 "FIRST BAPTIST OF EXAMPLE", "UNITED STATES OF AMERICA", "EXAMPLE & SONS INC", "Example Housing HRA"]


@pytest.mark.parametrize("name", PEOPLE)
def test_a_persons_name_is_withheld(name: str) -> None:
    assert publishable_owner(name) == WITHHELD_OWNER


@pytest.mark.parametrize("name", ORGANIZATIONS)
def test_an_organization_keeps_its_name(name: str) -> None:
    assert publishable_owner(name) == name


def test_empty_stays_empty_and_the_rule_is_idempotent() -> None:
    assert publishable_owner(None) is None
    assert publishable_owner("  ") is None
    assert publishable_owner(WITHHELD_OWNER) == WITHHELD_OWNER
    for label in ["Private — Jane Doe", "Other — Example Mining Co / Private — Farmland"]:
        once = publishable_fuds_owner(label)
        assert publishable_fuds_owner(once) == once


@pytest.mark.parametrize("label,expected", [
    ("Private — Jane Doe", "Private"),
    ("Private — Residential", "Private — Residential"),
    ("Private — Example Timber Company", "Private — Example Timber Company"),
    ("Other — Richard Roe And Family", "Other"),
    ("Federal — Air Force", "Federal — Air Force"),
    ("State — Of Hawaii", "State — Of Hawaii"),
    ("Local government — City / Private — Jane Doe", "Local government — City / Private"),
    ("Private — Jane Doe / Private — Richard Roe", "Private"),
    ("Jane Doe", "Other"),
    ("NPS", "NPS"),
    ("Private", "Private"),
    (None, None),
])
def test_corps_labels_keep_the_category_and_drop_a_personal_detail(label, expected) -> None:
    assert publishable_fuds_owner(label) == expected


def test_no_shipped_file_names_a_private_individual() -> None:
    parcels = json.loads((ROOT / "docs/data/parcel-owner.json").read_text())["sites"]
    bad = [r["id"] for r in parcels if r.get("current_owner") and publishable_owner(r["current_owner"]) != r["current_owner"]]
    assert bad == [], f"{len(bad)} parcel owner names need withholding"
    fuds = json.loads((ROOT / "docs/data/dod-fuds.json").read_text())["sites"]
    bad = [r["id"] for r in fuds if r.get("current_owner") and publishable_fuds_owner(r["current_owner"]) != r["current_owner"]]
    assert bad == [], f"{len(bad)} defense-site owner labels carry a personal detail"
