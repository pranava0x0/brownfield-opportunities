"""National comparison follows the published screen and stays within the phone viewport."""
from __future__ import annotations

import pytest
from playwright.sync_api import expect


@pytest.mark.parametrize("width", [320, 390])
def test_compare_matches_national_rank_and_switches_uses(open_page, base_url, width: int) -> None:
    page = open_page("/")
    page.set_viewport_size({"width": width, "height": 740})
    page.goto(f"{base_url}/#/compare/dc")
    expect(page.get_by_role("heading", name="Compare top sites")).to_be_visible()
    assert page.get_by_label("Reuse type").locator("option").count() == 23
    for key in ("dc", "housing"):
        rank = page.request.get(f"{base_url}/a/rank/{key}.json").json()
        expected = [row["id"] for row in rank["fit"][:4]]
        cards = page.locator(".compare-card")
        expect(cards).to_have_count(len(expected))
        expect(cards.first).to_have_attribute("data-site", expected[0])
        assert cards.evaluate_all("cards => cards.map(card => card.dataset.site)") == expected
        count = page.locator(".compare-counts li").last
        expect(count).to_contain_text(f'{rank["counts"]["fit"]:,}')
        cards.first.get_by_text("Land details", exact=True).click()
        expect(cards.first.get_by_text("Parcel availability unconfirmed.")).to_be_visible()
        expect(cards.first.get_by_role("link", name="Site evidence and map")).to_have_attribute(
            "href", f'#/site/{expected[0]}?for={key}'
        )
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        if key == "dc":
            expect(page.get_by_label("Evidence", exact=True)).to_have_value("land")
            page.get_by_label("Evidence", exact=True).select_option("power")
            expect(cards.get_by_text("Power details", exact=True)).to_have_count(len(expected))
            expect(cards.locator(".compare-fact")).to_have_count(len(expected))
            expect(cards.first.get_by_text("Parcel availability unconfirmed.")).to_have_count(0)
            page.get_by_label("Evidence", exact=True).select_option("all")
            expect(cards.first.get_by_text("Why it fits")).to_be_visible()
            page.get_by_label("Reuse type").select_option("housing")
            page.wait_for_url("**/#/compare/housing")


def test_comparison_uses_only_dated_local_aerials(open_page, base_url) -> None:
    page = open_page("/#/compare/solar")
    expect(page.locator(".compare-card")).to_have_count(4)
    chips = page.request.get(f"{base_url}/img/index.json").json()["sites"]
    cards = page.locator(".compare-card")
    ids = cards.evaluate_all("cards => cards.map(card => card.dataset.site)")
    for i, site_id in enumerate(ids):
        chip = chips.get(site_id, {})
        card = cards.nth(i)
        if chip.get("d") and not chip.get("none"):
            expect(card.locator("time")).to_have_attribute("datetime", chip["d"])
            assert card.locator("img").get_attribute("src").startswith("img/s/")
        else:
            expect(card.locator("img")).to_have_count(0)


def test_comparison_reports_missing_site_detail(open_page, base_url) -> None:
    page = open_page("/")
    page.route(f"{base_url}/a/detail/*.json", lambda route: route.abort())
    page.goto(f"{base_url}/#/compare/dc")
    expect(page.get_by_text("The site evidence record could not load.")).to_have_count(4)
    expect(page.get_by_role("link", name="Site evidence and map")).to_have_count(4)


@pytest.mark.parametrize("width", [320, 390, 1344])
def test_comparison_aligns_aerials_and_keeps_map_by_counts(open_page, width: int) -> None:
    page = open_page("/#/compare/solar")
    page.set_viewport_size({"width": width, "height": 900})
    page.reload()
    images = page.locator(".compare-card .compare-photo img")
    expect(images).to_have_count(4)
    bounds = images.evaluate_all(
        "images => images.map(img => { const r = img.getBoundingClientRect(); return [r.top, r.bottom]; })"
    )
    assert len({top for top, _ in bounds}) == (1 if width == 1344 else 2)
    assert max(bottom for _, bottom in bounds) < 900
    if width == 1344:
        assert page.locator(".compare-page").bounding_box()["width"] == 1180
    expect(page.locator(".compare-cohort summary", has_text="Map national screening results")).to_be_visible()
