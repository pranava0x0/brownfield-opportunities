"""Regressions: the skip link, late and failed loads, bad addresses, a window that widens."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

pytestmark = pytest.mark.e2e
A = Path(__file__).resolve().parents[2] / "docs" / "a"
DC = json.loads((A / "rank" / "dc.json").read_text())
STATE = max(DC["by_state"], key=lambda s: DC["by_state"][s][0])
HOME = "What could this land become?"


def test_skip_link_moves_focus_and_stays_on_the_page(open_page):
    page = open_page("/#/method")
    page.locator("a.skip").focus()
    page.keyboard.press("Enter")
    page.wait_for_function("document.activeElement.id === 'main'")
    page.wait_for_timeout(300)                              # time for a route change that should not happen
    assert page.evaluate("location.hash") == "#/method"
    assert page.locator("#main h1").inner_text() == "How the atlas works"


def test_slow_finder_does_not_take_over_a_newer_view(open_page, page):
    held = []
    page.route("**/a/rank/dc.json", lambda route: held.append(route))   # a state view asks for it after the worker answers
    open_page(f"/#/find/dc?state={STATE}")
    for _ in range(200):
        if held:
            break
        page.wait_for_timeout(50)
    assert held
    page.evaluate(f"location.hash = '#/site/{DC['fit'][0]['id']}'")
    page.locator("#main h1", has_text=DC["fit"][0]["n"]).wait_for()
    held[0].continue_()
    page.wait_for_timeout(500)
    assert page.evaluate("window.__atlas.map.wanted.kind") == "site"


def test_a_stray_percent_sign_is_not_fatal(open_page):
    page = open_page("/#/find/%")
    assert page.locator("#main h1").inner_text() == HOME
    page.evaluate("location.hash = '#/site/%E0%A4'")
    page.locator("#main h1", has_text="No site with that id").wait_for()


def test_a_view_that_fails_after_the_first_load_says_so(open_page, page):
    page.route("**/app/method.mjs", lambda route: route.abort())
    open_page("/#/find/dc")
    page.evaluate("location.hash = '#/method'")
    page.locator("#main h1", has_text="The site data did not load").wait_for()


def test_widening_the_window_draws_the_map(open_page, page):
    page.set_viewport_size({"width": 700, "height": 800})
    open_page("/#/find/dc")
    page.locator("a.cardrow").first.wait_for()
    assert page.evaluate("!window.__map")
    page.set_viewport_size({"width": 1280, "height": 800})
    page.wait_for_function("!!window.__map", timeout=10000)


@pytest.mark.parametrize("key", ["constructor", "__proto__"])
def test_an_inherited_name_is_not_a_site(open_page, key):
    page = open_page(f"/#/site/{key}")
    assert page.locator("#main h1").inner_text() == "No site with that id"


def test_an_inherited_name_is_not_a_state_or_a_use(open_page):
    page = open_page("/#/find/dc?state=constructor")
    page.locator("a.cardrow").first.wait_for()
    assert [c for c in page.locator("a.cardrow h3").all_inner_texts()][0] == DC["fit"][0]["n"]
    page.evaluate(f"location.hash = '#/site/{DC['fit'][0]['id']}?for=constructor'")
    page.locator("#main a.back").wait_for()
    assert page.locator("#main a.back").inner_text().strip() == "All sites"


def test_a_failed_ranking_worker_is_replaced(open_page, page):
    blocked = []

    def once(route):
        if blocked:
            route.continue_()
        else:
            blocked.append(route.request.url)
            route.abort()

    page.context.route("**/app/worker.mjs", once)
    open_page(f"/#/find/dc?state={STATE}")
    page.get_by_role("button", name="Try again").click()
    page.locator("a.cardrow").first.wait_for()
    assert blocked


def test_a_failed_map_start_is_tried_again(open_page, page):
    blocked = []

    def once(route):
        if blocked:
            route.continue_()
        else:
            blocked.append(route.request.url)
            route.abort()

    page.route("**/a/geo.bin", once)                        # only the map reads it on the page itself
    open_page("/#/find/dc")
    page.locator("#maphint", has_text="could not load").wait_for()
    page.evaluate("location.hash = '#/find/solar'")
    page.wait_for_function("!!window.__map", timeout=10000)


def test_a_late_site_failure_does_not_take_over_a_newer_view(open_page, page):
    held = []
    page.route("**/a/detail/*.json", lambda route: held.append(route))
    open_page("/#/method")
    page.evaluate(f"location.hash = '#/site/{DC['fit'][0]['id']}'")
    for _ in range(200):
        if held:
            break
        page.wait_for_timeout(50)
    assert held
    page.evaluate("location.hash = '#/method'")
    page.locator("#main h1", has_text="How the atlas works").wait_for()
    held[0].abort()
    page.wait_for_timeout(500)
    assert page.locator("#main h1").inner_text() == "How the atlas works"


def test_a_failed_fact_download_in_the_worker_is_tried_again(open_page, page):
    blocked = []

    def once(route):
        if blocked:
            route.continue_()
        else:
            blocked.append(route.request.url)
            route.abort()

    page.context.route("**/a/facts.bin", once)              # only the worker reads it in a state view
    open_page(f"/#/find/dc?state={STATE}")
    page.get_by_role("button", name="Try again").click()
    page.locator("a.cardrow").first.wait_for()
    assert blocked


def test_only_web_addresses_from_data_become_links(open_page, page):
    bad = "javascript:void(0)"

    def site(route):
        group = route.fetch().json()
        for record in group.values():
            record["url"] = bad
        route.fulfill(json=group)

    def manifest(route):
        body = route.fetch().json()
        for use in body["uses"]:
            for gate in use["gates"]:
                if gate.get("source"):
                    gate["source"]["url"] = bad
        route.fulfill(json=body)

    page.route("**/a/detail/*.json", site)
    page.route("**/a/manifest.json", manifest)
    open_page(f"/#/site/{DC['fit'][0]['id']}")
    page.get_by_text("page for this site").wait_for()
    assert page.locator(f"#main a[href='{bad}']").count() == 0
    page.evaluate("location.hash = '#/method'")
    page.locator("#main h1", has_text="How the atlas works").wait_for()
    assert page.locator(f"#main a[href='{bad}']").count() == 0


def test_a_failed_map_module_download_is_tried_again(open_page, page):
    blocked = []

    def once(route):
        if blocked:
            route.continue_()
        else:
            blocked.append(route.request.url)
            route.abort()

    page.route("**/app/map.mjs", once)
    open_page("/#/find/dc")
    page.locator("#maphint", has_text="could not load").wait_for()
    page.evaluate("location.hash = '#/find/solar'")
    page.wait_for_function("!!window.__map", timeout=10000)


def test_a_half_built_map_is_cleared_before_the_next_try(open_page, page):
    page.add_init_script("""const real = CSSStyleDeclaration.prototype.getPropertyValue; window.__breakLayers = true;
      CSSStyleDeclaration.prototype.getPropertyValue = function (name) {
        if (window.__breakLayers && name === '--fit') throw new Error('layers failed');   // after the map exists
        return real.call(this, name); };""")
    open_page("/#/find/dc")
    page.locator("#maphint", has_text="could not load").wait_for()
    page.evaluate("window.__breakLayers = false; location.hash = '#/find/solar'")
    page.wait_for_function("!!window.__map", timeout=10000)
    assert page.locator("#map canvas").count() == 1


def test_a_requirement_label_and_its_tag_are_separate_words(open_page):
    # Copied text and screen readers ran the two together: "...designationatlas threshold".
    page = open_page("/#/find/dc")
    page.wait_for_selector(".step .tag")
    joined = page.evaluate("""() => [...document.querySelectorAll('.step .what')]
      .filter(el => el.querySelector('.tag')).map(el => el.textContent)
      .filter(text => !/\\s(atlas threshold)/.test(text))""")
    assert joined == []


def test_an_acronym_keeps_its_capitals_in_the_unchecked_list(open_page):
    # "NRC licensing" was printed as "nRC licensing".
    page = open_page("/#/find/large")
    note = page.locator("#main p.small.muted", has_text="Not checked for this use").inner_text()
    assert "NRC licensing" in note and "nRC" not in note


def test_the_state_picker_shows_a_state_with_no_sites(open_page):
    # The page said "Sites in Hawaii" while the picker said "All states".
    page = open_page("/#/find/large?state=HI")
    page.locator("#main", has_text="Hawaii").wait_for()
    assert page.locator('select[aria-label="State"]').input_value() == "HI"


def test_opening_a_site_by_keyboard_keeps_focus_in_the_page(open_page):
    # The card that was focused is removed with the list, and focus fell back to the body.
    page = open_page("/#/find/dc")
    card = page.locator("#main a[href^='#/site/']").first
    card.focus()
    page.keyboard.press("Enter")
    page.wait_for_function("location.hash.startsWith('#/site/') && document.querySelector('#main h1')")
    page.wait_for_function("document.activeElement.id === 'main'")


def test_the_list_and_map_switch_comes_before_the_results_for_a_keyboard(open_page):
    # On a phone it took 39 presses of Tab to reach the switch, past every result.
    page = open_page("/#/find/large")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_selector("#main a.cardrow")
    page.locator("#theme").focus()
    page.keyboard.press("Tab")
    assert page.evaluate("document.activeElement.closest('.viewswitch') !== null")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    page.wait_for_function("document.body.dataset.show === 'map'")
    box = page.locator("#map").bounding_box()
    assert box and box["width"] > 300 and box["height"] > 300

