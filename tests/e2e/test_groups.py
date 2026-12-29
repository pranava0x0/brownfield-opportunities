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
@pytest.mark.parametrize("group", ["nuclear", "materials", "industry", "data", "doe"])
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


def test_size_and_type_filters_narrow_the_list_and_stay_in_the_address(open_page):
    page = open_page("/#/find/solar")
    page.locator("a.cardrow").first.wait_for()
    page.get_by_label("Site type").select_option("superfund")
    page.locator(".funnel", has_text="listed as superfund site").wait_for()
    page.get_by_label("Smallest size").select_option("500")
    page.locator(".funnel", has_text="of 500 acres or more").wait_for()
    assert "kind=superfund" in page.url and "acres=500" in page.url
    assert all("Superfund site" in t for t in page.locator("a.cardrow p.where").all_inner_texts())
    acres = page.evaluate("""async () => {
        const r = await fetch("a/manifest.json").then(x => x.json()), ids = [...document.querySelectorAll("a.cardrow")].map(a => decodeURIComponent(a.hash.split("/")[2].split("?")[0]));
        return Promise.all(ids.map(id => window.__atlas.data.detail(id).then(s => s.land))); }""")
    assert acres and min(acres) >= 500


def test_a_made_up_type_or_size_in_the_address_is_ignored(open_page):
    page = open_page("/#/find/solar?kind=constructor&acres=7")
    page.locator("a.cardrow").first.wait_for()
    assert page.get_by_label("Site type").input_value() == "" and page.get_by_label("Smallest size").input_value() == ""


def _download(page) -> list[dict[str, str]]:
    import csv
    with page.expect_download() as got:
        page.get_by_role("button", name="as CSV").click()
    text = Path(got.value.path()).read_text(encoding="utf-8-sig")
    return list(csv.DictReader(text.splitlines()))


def test_the_csv_holds_the_whole_ranked_list_in_the_published_order(open_page):
    want = json.loads((A / "rank" / "large.json").read_text())
    page = open_page("/#/find/large")
    page.locator("a.cardrow").first.wait_for()
    rows = _download(page)
    assert len(rows) == want["counts"]["fit"]
    assert [r["Site id"] for r in rows][:len(want["fit"])] == [x["id"] for x in want["fit"]]
    assert [r["Name"] for r in rows][:5] == [x["n"] for x in want["fit"][:5]]


def test_the_csv_follows_the_filters_and_passes_the_screen_limit(open_page):
    page = open_page("/#/find/micro?kind=superfund&acres=20")
    page.locator("a.cardrow").first.wait_for()
    shown = int(page.get_by_role("tab", name="Ranked").inner_text().split()[-1].replace(",", ""))
    rows = _download(page)
    assert len(rows) == shown > 200
    assert all(r["Site type"] == "Superfund site" and float(r["Acres used"]) >= 20 for r in rows)
