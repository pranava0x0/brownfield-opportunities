"""The Best reuse page of a state: rows, order, filters, the lists beside it, errors and phone width."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

pytestmark = pytest.mark.e2e
A = Path(__file__).resolve().parents[2] / "docs" / "a"
VA = json.loads((A / "place" / "VA.json").read_text())


def names(page):
    page.locator(".placerow h3").first.wait_for()
    return page.locator(".placerow h3").all_inner_texts()


def expect(key):
    rows = [s for s in VA["sites"] if s["k"] == "fit" and key(s)]
    return [s["n"] for s in sorted(rows, key=key)[:25]]


def test_page_opens_from_the_finder_and_lists_sites_in_order(open_page):
    page = open_page("/#/find/dc")
    page.get_by_role("link", name="Best reuse for every Virginia site").click()
    page.locator("#main h1", has_text="Best reuse in Virginia").wait_for()
    assert names(page) == expect(lambda s: s.get("o"))
    assert f"All {VA['counts']['sites']}" in page.locator("p.lede").inner_text()


def test_each_row_shows_both_views_and_opens_to_the_reasons(open_page):
    page = open_page("/#/place/VA")
    row = page.locator("details.placerow").first
    text = row.locator("summary").inner_text()
    assert "Land" in text and "Community" in text
    row.locator("summary").click()
    assert row.locator(".bar").count() == len(VA["factors"])
    row.get_by_role("link", name="Open the site page").click()
    page.locator("h2", has_text="What could go here").wait_for()


def test_order_and_filters_change_the_list_and_the_address(open_page):
    page = open_page("/#/place/VA")
    page.get_by_label("Order").select_option("community")
    assert names(page) == expect(lambda s: (s.get("m") or {}).get("rk"))
    assert "sort=community" in page.url
    page.goto("about:blank")
    page = open_page("/#/place/VA?use=dc&idle=1")
    page.get_by_role("status").wait_for()
    n = sum(1 for s in VA["sites"] if s["k"] == "fit" and "in use" not in s["x"] and "dc" in (s["s"]["u"], (s.get("m") or {}).get("u")))
    assert page.get_by_role("status").inner_text().split()[0] == str(n)


@pytest.mark.parametrize("tab,label", [("open", "Needs evidence"), ("none", "Nothing fits"), ("tracked", "Not in the atlas")])
def test_the_other_lists_hold_what_the_ranked_one_leaves_out(open_page, tab, label):
    page = open_page("/#/place/VA")
    page.get_by_role("tab", name=label).click()
    page.wait_for_function("n => document.querySelector('[role=status]')?.textContent.startsWith(n)", arg=f"{VA['counts'][tab]:,} ")
    assert page.locator(".placerow").count() > 0 and page.locator("details.placerow").count() == 0


def test_an_unknown_state_a_failed_load_and_an_empty_filter_say_so(open_page, page):
    assert "No page for that state" in open_page("/#/place/ZZ").locator("#main h1").inner_text()
    open_page("/#/place/VA?county=Wise%20County&kind=nuclear&tab=none")
    page.locator("p.empty").wait_for()
    fresh = page.context.new_page()
    fresh.route("**/a/place/VA.json", lambda r: r.abort())
    fresh.goto(page.url.split("#")[0] + "#/place/VA")
    fresh.locator("h1", has_text="did not load").wait_for()
    fresh.unroute("**/a/place/VA.json")
    fresh.get_by_role("button", name="Try again").click()
    fresh.locator(".placerow").first.wait_for()


@pytest.mark.parametrize("path", ["/#/place/VA", "/#/place/VA?tab=tracked"])
def test_nothing_is_wider_than_a_phone(open_page, page, path):
    page.set_viewport_size({"width": 375, "height": 740})
    open_page(path)
    page.locator(".placerow").first.wait_for()
    page.evaluate("document.querySelectorAll('details').forEach(d => { d.open = true; })")
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
