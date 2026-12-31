"""The outcome audit page, the elimination chart and the picture slider on a site page."""
from __future__ import annotations

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.mark.parametrize("width", [320, 1280])
def test_audit_reports_counts_and_changes_with_the_distance(open_page, page: Page, width: int) -> None:
    page.set_viewport_size({"width": width, "height": 800})
    open_page("/#/audit")
    expect(page.locator(".audit section")).to_have_count(3)
    solar = page.locator("section#solar")
    expect(solar.locator(".audit-chart tbody tr")).to_have_count(3)
    expect(solar.locator(".audit-miles [aria-pressed=true]")).to_have_text("0.5 mi")
    assert max(solar.locator(".audit-chart td.num b").evaluate_all("list => list.map(e => e.getClientRects().length)")) == 1    # no number breaks across lines
    before = solar.locator(".audit-chart tbody").inner_text()
    solar.get_by_role("button", name="1 mi", exact=True).click()
    assert solar.locator(".audit-chart tbody").inner_text() != before
    expect(solar.locator(".audit-chart caption")).to_contain_text("within 1 mile")
    expect(page.locator("#main")).to_contain_text("cannot show that the screens predict anything")
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")


def test_audit_says_when_its_file_is_missing(page: Page, base_url: str) -> None:
    page.route(lambda url: not url.startswith(base_url), lambda route: route.abort())
    page.route("**/a/audit.json", lambda route: route.fulfill(status=503, body=""))
    page.goto(base_url + "/#/audit")
    expect(page.locator("#main")).to_contain_text("The audit could not load.")
    page.unroute("**/a/audit.json")
    page.get_by_role("button", name="Try again").click()
    expect(page.locator(".audit section").first).to_be_visible()


@pytest.mark.parametrize("width", [320, 1280])
def test_method_draws_one_bar_for_every_use(open_page, page: Page, width: int) -> None:
    page.set_viewport_size({"width": width, "height": 800})
    open_page("/#/method")
    uses = page.evaluate("window.__atlas.data.manifest().then(m => m.uses.length)")
    expect(page.locator(".gonebar")).to_have_count(uses)
    assert page.locator(".gonebar").first.bounding_box()["width"] > 150
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")


def test_slider_lays_the_early_photograph_over_the_recent_one(open_page, page: Page) -> None:
    open_page("/#/site/ACRES-103265")
    page.locator(".hero [data-frame=early]").click()
    over, wipe = page.locator(".hero .over"), page.locator(".hero .wipe")
    expect(over).to_be_visible()
    assert over.get_attribute("src").endswith(".0.avif")
    wipe.focus()
    page.keyboard.press("End")
    assert page.locator(".hero").evaluate("e => e.style.getPropertyValue('--wipe')") == "100%"
    page.locator(".hero [data-frame=close]").click()
    expect(over).to_be_hidden()
    expect(wipe).to_be_hidden()


def test_a_ground_view_that_fails_leaves_the_photograph(open_page, page: Page) -> None:
    open_page("/#/site/ACRES-103265")
    page.locator(".hero [data-frame=ground]").click()
    expect(page.locator(".hero figcaption")).to_contain_text("could not be loaded. The photograph is below.")
    expect(page.locator(".hero .over")).to_be_hidden()
    expect(page.locator(".hero img.base")).to_be_visible()
