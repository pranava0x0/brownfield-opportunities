"""The page works on the shipped data: list, state filter, site page, method, old links, phone width."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

pytestmark = pytest.mark.e2e
A = Path(__file__).resolve().parents[2] / "docs" / "a"
DC = json.loads((A / "rank" / "dc.json").read_text())


def test_list_shows_the_published_ranking(open_page):
    page = open_page("/#/find/dc")
    page.locator("a.cardrow").first.wait_for()
    shown = page.locator("a.cardrow h3").all_inner_texts()
    assert shown and shown == [x["n"] for x in DC["fit"][:len(shown)]]


def test_state_filter_ranks_in_the_browser(open_page):
    state = max(DC["by_state"], key=lambda s: DC["by_state"][s][0])
    page = open_page(f"/#/find/dc?state={state}")
    page.locator("a.cardrow").first.wait_for()          # needs the worker, both .bin files and index.json
    assert f"{DC['by_state'][state][0]:,} fit" in page.locator("p.split").inner_text()
    assert all(f"{state} ·" in t for t in page.locator("a.cardrow p.where").all_inner_texts())


def test_site_page_opens_from_a_card_and_from_an_old_link(open_page):
    first = DC["fit"][0]
    page = open_page("/#/find/dc")
    page.locator("a.cardrow").first.click()
    page.locator("#main h1", has_text=first["n"]).wait_for()
    page = open_page(f"/?site={first['id']}")
    page.locator("#main h1", has_text=first["n"]).wait_for()


@pytest.mark.parametrize("path", ["/#/find/dc", f"/#/site/{DC['fit'][0]['id']}", "/#/method"])
def test_nothing_is_wider_than_a_phone(open_page, page, path):
    page.set_viewport_size({"width": 375, "height": 740})
    open_page(path)
    page.locator("#main .skel").first.wait_for(state="detached")
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
