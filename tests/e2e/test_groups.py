"""Use groups: nuclear by reactor size, critical materials, their reference pages, and restored site facts."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

pytestmark = pytest.mark.e2e
A = Path(__file__).resolve().parents[2] / "docs" / "a"
MANIFEST = json.loads((A / "manifest.json").read_text())


def test_nuclear_and_critical_materials_are_tabs_of_their_own(open_page):
    page = open_page("/#/find/dc")
    page.locator(".groups button").first.wait_for()
    assert page.locator(".groups button").all_inner_texts() == [g["label"] for g in MANIFEST["groups"]]
    page.get_by_role("button", name="Nuclear", exact=True).click()
    page.locator(".usehead h2", has_text="Microreactor").wait_for()
    assert [t.split("\n")[0] for t in page.locator(".uses button").all_inner_texts()] == ["Microreactor", "Small modular reactor", "Large reactor"]
    page.get_by_role("button", name="Critical materials", exact=True).click()
    page.locator(".usehead h2", has_text="Critical minerals processing").wait_for()


def test_energy_shows_its_estimated_gigawatts(open_page):
    page = open_page("/#/find/coal")
    page.locator("a.cardrow").first.wait_for()
    names = page.locator(".uses button").all_inner_texts()
    assert names[0].startswith("Coal plant reuse") and all("GW" in n for n in names)


@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("group", ["nuclear", "materials", "industry", "data"])
def test_reference_page_opens_and_fits_a_phone(open_page, page, group, theme):
    from tests.e2e.test_smoke import CONTRAST_JS
    page.add_init_script(f"localStorage.setItem('theme', '{theme}')")
    page.set_viewport_size({"width": 375, "height": 740})
    open_page(f"/#/topic/{group}")
    page.locator("article.topic").wait_for()
    want = json.loads((A / "topic" / f"{group}.json").read_text())
    assert page.locator("details.use").count() == len(want["sections"])
    page.evaluate("document.querySelectorAll('details.use').forEach(d => { d.open = true; })")
    assert page.locator("article.topic tbody tr").count() == sum(len(s["rows"]) for s in want["sections"])
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
    assert page.evaluate(CONTRAST_JS) == []


def test_an_unknown_reference_page_says_so(open_page):
    page = open_page("/#/topic/constructor")
    page.locator("h1", has_text="No page with that name").wait_for()


@pytest.mark.parametrize("site,texts", [
    ("MIL-fort-campbell-ky", ["Army microreactor program", "0.37 g", "Environmental records nearby"]),
    ("NPP-clinton-il", ["State law allows only small modular reactors", "Early site permit approved"]),
    ("EIA-3122", ["What is planned here", "Coal capacity", "Coal plant reuse"]),
    ("GHGRP-1007491", ["Last report to EPA", "Parent company"]),
])
def test_curated_facts_are_on_the_site_page(open_page, site, texts):
    page = open_page(f"/#/site/{site}")
    page.locator("#main h2", has_text="Before you rely on this").wait_for()
    body = page.locator("#main").inner_text()
    assert [t for t in texts if t not in body] == []


def test_county_and_city_records_are_on_the_site_page(open_page):
    local = json.loads((A.parent / "data" / "local-records.json").read_text())["sites"]
    site = next(s for s in local if s["facts"])
    page = open_page(f"/#/site/{site['id']}")
    page.locator("#main h2", has_text="County, city and state records").wait_for()
    assert site["facts"][0]["summary"] in page.locator("#main").inner_text()
