"""National map: the compare page loads and filters screening points on demand."""
import json
import re
from pathlib import Path

from playwright.sync_api import Page, Request, expect
import pytest

pytestmark = pytest.mark.e2e


def test_national_map_loads_on_demand_and_switches_status(open_page, page: Page) -> None:
    page.set_viewport_size({"width": 375, "height": 800})
    source = Path(__file__).resolve().parents[2] / "docs/a/rank/solar.json"
    counts = json.loads(source.read_text())["counts"]
    verdict_requests: list[str] = []

    def log_request(request: Request) -> None:
        if request.url.endswith("/rank/solar.bin"):
            verdict_requests.append(request.url)

    page.on("request", log_request)
    open_page("/#/compare/solar")
    summary = page.get_by_text("Map national screening results", exact=True)
    expect(summary).to_be_visible()
    assert verdict_requests == []

    summary.click()
    screen_map = page.locator("details.compare-map")
    for label, key in [("Fits", "fit"), ("Needs evidence", "open"), ("Ruled out", "out")]:
        button = screen_map.get_by_role("button", name=label, exact=True)
        button.click()
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(screen_map.get_by_role("img")).to_have_accessible_name(
            re.compile(rf"^{label} across the United States\. .+ of {counts[key]:,} sites shown\.$"))
        expect(screen_map.locator(f'path[data-kind="{key}"]')).to_have_attribute(
            "d", re.compile("^M"))

    assert page.evaluate("document.documentElement.scrollWidth") <= 375
    assert len(verdict_requests) == 1
