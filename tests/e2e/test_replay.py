"""Open the historical replay through the atlas navigation."""
from playwright.sync_api import Page, Request, expect
import pytest

pytestmark = pytest.mark.e2e


@pytest.mark.parametrize("width", [320, 1280])
def test_replay_steps_and_selection(open_page, page: Page, width: int) -> None:
    page.set_viewport_size({"width": width, "height": 800})
    outcome_requests: list[str] = []

    def log_request(request: Request) -> None:
        if request.url.endswith("/data/reuse-outcomes.json"):
            outcome_requests.append(request.url)

    page.on("request", log_request)
    open_page("/#/find/solar")
    replay = page.get_by_role("link", name="Reuse", exact=True)
    replay.click()
    expect(replay).to_have_attribute("aria-current", "page")
    expect(page.get_by_role("heading", name="Did Illinois coal sites go solar?")).to_be_visible()
    rows = page.get_by_role("list", name="Coal hosts").get_by_role("button")
    expect(rows).to_have_count(6)
    expect(page.get_by_role("img", name="Illinois county boundaries")).to_be_visible()
    expect(page.locator(".replay-map path")).to_have_count(102)
    expect(page.locator(".replay-pick")).to_have_count(0)

    marker = page.get_by_role("button", name="Newton, Jasper County")
    marker.click()
    expect(marker).to_have_attribute("aria-pressed", "true")
    evidence = page.get_by_role("region", name="Selected host evidence")
    expect(evidence.get_by_text("Jasper County, IL · FIPS 17079")).to_be_visible()
    expect(evidence.get_by_role("link", name="Open atlas site")).to_have_count(0)

    slider = page.get_by_role("slider", name="Evidence timeline")
    slider.press("ArrowRight")
    expect(slider).to_have_attribute("aria-valuetext", "December 2022 predictions")
    expect(page.locator(".replay-pick[data-pick=true]")).to_have_count(3)
    expect(evidence.get_by_text("Rank 4 of 6.")).to_be_visible()
    expect(evidence.get_by_role("heading", name="Current utility solar screen")).to_have_count(0)
    assert outcome_requests == []

    page.get_by_role("button", name="Reveal outcomes").click()
    expect(page.get_by_role("status")).to_contain_text("2 of 3 picks confirmed operating by the deadline")
    expect(evidence.get_by_role("heading", name="Operating after the deadline")).to_be_visible()
    expect(evidence.get_by_text("Mar 2026", exact=True)).to_be_visible()
    expect(evidence.get_by_text("2025", exact=True)).to_be_visible()
    evidence.get_by_text("Dated sources", exact=True).click()
    expect(evidence.get_by_role("link", name="Vistra Q1 2026 Form 10-Q filed with the SEC")).to_be_visible()
    expect(rows.filter(has_text="Newton")).to_contain_text("Late")
    expect(rows.filter(has_text="Newton")).to_contain_text("Not picked")
    expect(rows.filter(has_text="Kincaid")).to_contain_text("Terminated")
    expect(marker).to_have_attribute("data-result", "late")
    expect(evidence.get_by_role("heading", name="Current utility solar screen")).to_be_visible()
    expect(evidence.get_by_text("Outside the screen")).to_be_visible()
    expect(evidence.get_by_text("The atlas measured 16.9 mi", exact=False)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert len(outcome_requests) == 1
    baseline = page.get_by_role("region", name="Benchmark comparison")
    expect(baseline).to_contain_text("All 6 hosts tie on proximity.")
    expect(baseline.get_by_text("2 / 3", exact=True)).to_be_visible()
    expect(baseline.get_by_text("1 / 3", exact=True)).to_have_count(2)

    rows.filter(has_text="Kincaid").click()
    expect(evidence.get_by_role("heading", name="Kincaid")).to_be_visible()
    expect(evidence.get_by_role("heading", name="Terminated")).to_be_visible()
    expect(evidence.get_by_text("The atlas has no usable acreage on record", exact=False)).to_be_visible()
    expect(evidence.get_by_text("The atlas measured 16.9 mi", exact=False)).to_have_count(0)

    page.get_by_role("button", name="April 2022 awards").click()
    expect(evidence.get_by_role("heading", name="Terminated")).to_have_count(0)
    expect(evidence.get_by_role("heading", name="Current utility solar screen")).to_have_count(0)
    expect(page.locator(".replay-result")).to_have_count(0)
    page.get_by_role("button", name="Reveal outcomes").click()
    expect(evidence.get_by_role("heading", name="Terminated")).to_be_visible()
    site_link = evidence.get_by_role("link", name="Open atlas site")
    expect(site_link).to_have_attribute("href", "#/site/EIA-876?for=solar")
    site_link.click()
    expect(page.locator("#main h1")).to_contain_text("Kincaid")
    assert len(outcome_requests) == 1


def test_replay_retries_a_failed_reveal(open_page, page: Page) -> None:
    outcome_url = "**/data/reuse-outcomes.json"
    page.route(outcome_url, lambda route: route.abort())
    open_page("/#/replay")
    page.get_by_role("button", name="Reveal outcomes").click()
    expect(page.get_by_role("status")).to_have_text("The outcome records could not load.")
    expect(page.locator(".replay-result")).to_have_count(0)
    page.unroute(outcome_url)
    page.get_by_role("button", name="Retry outcomes").click()
    expect(page.get_by_role("status")).to_contain_text("2 of 3 picks confirmed operating")


@pytest.mark.parametrize("width", [320, 390, 430])
def test_mobile_search_stays_usable_with_replay_navigation(open_page, page: Page, width: int) -> None:
    page.set_viewport_size({"width": width, "height": 800})
    open_page("/#/replay")
    expect(page.get_by_role("link", name="Reuse", exact=True)).to_be_visible()
    search = page.get_by_role("combobox", name="Search sites by name or town")
    expect(search).to_be_visible()
    assert search.bounding_box()["width"] == 36
    search.click()
    assert search.bounding_box()["width"] > 220
    search.fill("Kincaid")
    expect(page.get_by_role("option", name="Kincaid Generation LLC", exact=False)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth") <= width
