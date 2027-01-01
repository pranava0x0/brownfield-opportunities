"""Map layers, the photographs of a site page and the maps on the reference pages.
Agency services are answered by the test, so no run depends on another host."""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

pytestmark = pytest.mark.e2e
DOCS = Path(__file__).resolve().parents[2] / "docs"
PHOTOS = json.loads((DOCS / "img" / "index.json").read_text())["sites"]
CORS = {"access-control-allow-origin": "*"}
LINE = {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[-120, 40], [-80, 40]]}, "properties": {"VOLTAGE": 500, "OWNER": "TEST POWER CO"}}


def _answer(page, pattern, features, status=200, body=None):
    asked = []

    def reply(route):
        asked.append(route.request.url)
        route.fulfill(status=status, headers=CORS, content_type="application/json",
                      body=json.dumps(body or {"type": "FeatureCollection", "features": features}))

    page.route(re.compile(pattern), reply)
    return asked


def _map_ready(page):
    # The legend appears as the opening zoom starts; a layer asks again each time the map stops.
    page.wait_for_function("!!window.__map && !document.getElementById('legend').hidden && !window.__map.isMoving()", timeout=20000)


def _press(page, key):
    page.locator(f"[data-layer={key}]").click()


def test_a_layer_is_fetched_only_when_switched_on(open_page, page):
    asked = _answer(page, r"Electric_Power_Transmission_Lines", [LINE])
    small = []
    page.on("request", lambda r: small.append(r.url) if r.url.endswith("points.json") else None)
    open_page("/#/find/dc")
    _map_ready(page)
    page.wait_for_timeout(500)
    assert not asked and not small
    opener = page.get_by_role("button", name="Layers")
    assert opener.get_attribute("aria-expanded") == "false" and not page.locator("#layerlist").is_visible()
    opener.press("Enter")                                      # reachable and usable by keyboard
    page.locator("[data-layer=power]").press("Space")
    page.wait_for_function("window.__map.querySourceFeatures('ref-power').length > 0")
    assert asked and all("VOLTAGE%3E%3D500" in u for u in asked)   # a national view asks for the largest lines
    assert page.locator("[data-layer=power]").get_attribute("aria-pressed") == "true"
    assert page.locator(".layers > button").inner_text() == "Layers (1)"
    page.wait_for_function("document.querySelector('.maplibregl-ctrl-attrib-inner').textContent.includes('HIFLD')")
    assert "FEMA" not in page.locator(".maplibregl-ctrl-attrib-inner").text_content()     # credits only what is drawn
    _press(page, "power")
    assert page.evaluate("window.__map.getLayoutProperty('ref-power', 'visibility')") == "none"
    page.keyboard.press("Escape")
    assert not page.locator("#layerlist").is_visible()


def test_a_layer_tells_the_reader_to_zoom_in(open_page, page):
    asked = _answer(page, r"NFHL", [])
    open_page("/#/find/dc")
    _map_ready(page)
    page.locator(".layers > button").click()
    _press(page, "flood")
    assert "Zoom in to see this" in page.locator("[data-layer=flood]").inner_text()
    assert not asked
    page.evaluate("window.__map.jumpTo({center: [-95.27, 29.75], zoom: 12})")
    page.locator("[data-layer=flood]", has_text="None in this view").wait_for()
    assert asked


def test_a_layer_that_fails_says_so_and_loads_on_the_next_move(open_page, page):
    failed = _answer(page, r"Electric_Power_Transmission_Lines", [], body={"error": {"code": 500, "message": "busy"}})
    open_page("/#/find/dc")
    _map_ready(page)
    page.locator(".layers > button").click()
    _press(page, "power")
    page.locator("[data-layer=power]", has_text="did not load").wait_for(timeout=15000)
    assert len(failed) == 2 * len(set(failed))                 # each cell was asked for twice, then left alone
    page.unroute_all()
    _answer(page, r"Electric_Power_Transmission_Lines", [LINE])
    page.evaluate("window.__map.panBy([40, 0])")
    page.wait_for_function("window.__map.querySourceFeatures('ref-power').length > 0", timeout=15000)


def test_plants_and_layers_survive_a_theme_change(open_page, page):
    open_page("/#/find/dc")
    _map_ready(page)
    page.locator(".layers > button").click()
    _press(page, "plants")
    drawn = "window.__map.getSource('ref-plants') && window.__map.querySourceFeatures('ref-plants').length > 20"
    page.wait_for_function(drawn)
    page.locator("#theme").click()
    # The theme flips at once and the new map style arrives later, so wait for the dark color itself.
    dark = "window.__map.getLayer('site-outline') && window.__map.getPaintProperty('site-outline', 'line-color') === '#ff8a7a'"
    page.wait_for_function(f"{dark} && {drawn}", timeout=15000)


def test_a_click_names_the_line_under_it(open_page, page):
    _answer(page, r"Electric_Power_Transmission_Lines", [LINE])
    open_page("/#/find/dc")
    _map_ready(page)
    page.locator(".layers > button").click()
    _press(page, "power")
    page.locator(".layers > button").click()
    page.evaluate("window.__map.jumpTo({center: [-117.03, 40], zoom: 9})")
    page.wait_for_function("window.__map.loaded() && window.__map.queryRenderedFeatures({layers: ['ref-power']}).length > 0")
    box = page.locator("#map").bounding_box()
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pop = page.locator(".maplibregl-popup-content")
    pop.wait_for()
    assert "500 kV power line" in pop.inner_text() and "TEST POWER CO" in pop.inner_text()


def test_a_superfund_page_draws_its_recorded_boundary(open_page, page):
    ring = [[-81.55, 39.98], [-81.53, 39.98], [-81.53, 39.99], [-81.55, 39.98]]
    asked = _answer(page, r"FAC_Superfund_Site_Boundaries", [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]}, "properties": {}}])
    open_page("/#/site/OHD980794630")
    _map_ready(page)
    page.wait_for_function("window.__map.querySourceFeatures('site-outline').length > 0")
    assert len(asked) == 1 and "EPA_ID%3D%27OHD980794630%27" in asked[0]


def test_a_site_page_shows_the_close_the_early_and_the_wide_frame(open_page, page):
    assert PHOTOS["OHD980794630"]["d0"]
    page.route(re.compile("NAIP_plus"), lambda r: r.fulfill(path=str(DOCS / "img/s/OHD980794630.avif"), content_type="image/avif"))
    open_page("/#/site/OHD980794630")
    img = page.locator(".hero img.base")
    loaded = "document.querySelector('.hero img.base').complete && document.querySelector('.hero img.base').naturalWidth > 0"
    page.wait_for_function(loaded)
    assert img.get_attribute("src").endswith("OHD980794630.avif")
    page.locator("[data-frame=early]").click()
    assert page.locator(".hero img.over").get_attribute("src").endswith("OHD980794630.0.avif")
    assert img.get_attribute("src").endswith("OHD980794630.avif"), "the recent photograph stays underneath"
    page.locator("[data-frame=wide]").click()
    page.wait_for_function(loaded)
    assert "NAIP_plus" in img.get_attribute("src") and "4.1 mi across" in page.locator(".hero figcaption").inner_text()
    assert page.locator(".hero button[aria-pressed=true]").count() == 1
    assert page.locator("svg.locator").get_attribute("aria-label") == "Location in Ohio"


def test_the_wide_frame_is_wider_than_a_stored_photograph_of_a_site_without_a_size(open_page, page):
    assert PHOTOS["FUDS-B08CO0488"]["m"] == 8000
    open_page("/#/site/FUDS-B08CO0488")
    page.locator("[data-frame=wide]").click()
    assert "20 mi across" in page.locator(".hero figcaption").inner_text()


def test_one_archive_picture_is_compared_with_the_photograph(open_page, page):
    open_page("/#/site/NJD049860836")
    page.locator("[data-frame=early]").click()
    over = page.locator(".hero img.over")
    over.wait_for()
    assert over.get_attribute("src") == "img/h/NJD049860836.1930.avif"
    assert "about 1930" in page.locator(".hero figcaption").inner_text()


def test_a_late_error_leaves_the_caption_of_the_picture_on_screen(open_page, page):
    held = []
    page.route(re.compile("3DEPElevation"), lambda r: held.append(r))
    page.route(re.compile("NAIP_plus"), lambda r: r.fulfill(path=str(DOCS / "img/s/OHD980794630.avif"), content_type="image/avif"))
    open_page("/#/site/OHD980794630")
    page.locator("[data-frame=ground]").click()
    page.wait_for_timeout(200)
    page.locator("[data-frame=wide]").click()
    assert held
    page.evaluate("document.querySelector('.hero img.over').addEventListener('error', () => window.__late = true)")
    held[0].abort()
    page.wait_for_function("window.__late")
    assert "mi across" in page.locator(".hero figcaption").inner_text()


def test_a_frame_that_fails_says_so_and_another_still_opens(open_page, page):
    open_page("/#/site/OHD980794630")                           # outside hosts are refused, so the wide frame fails
    page.locator("[data-frame=wide]").click()
    page.locator(".hero .nophoto").wait_for()
    page.locator("[data-frame=close]").click()
    page.locator(".hero img.base").wait_for()
    assert not page.locator(".hero .nophoto").is_visible()


def test_an_alaska_site_asks_the_usgs(open_page, page):
    with page.expect_request(re.compile(r"basemap\.nationalmap\.gov.*export")):
        open_page("/#/site/MIL-fort-wainwright-ak")
    assert "USGS imagery" in page.locator(".hero figcaption").text_content()


@pytest.mark.parametrize("topic", ["nuclear", "materials", "industry", "data", "doe"])
def test_reference_pages_map_their_rows(open_page, page, topic):
    open_page(f"/#/topic/{topic}")
    page.locator(".usmap svg").first.wait_for()
    dot = page.locator(".usmap .dots circle").first
    dot.dispatch_event("click")
    points = json.loads((DOCS / "a" / "points.json").read_text())["points"]
    assert any(p["t"] in page.locator(".usmap figcaption").first.inner_text() for p in points if p["g"] == topic)


def test_nothing_with_a_map_is_wider_than_a_phone(open_page, page):
    page.set_viewport_size({"width": 375, "height": 740})
    wide = "document.documentElement.scrollWidth - innerWidth"
    open_page("/#/topic/nuclear")
    page.locator(".usmap").first.wait_for()
    assert page.evaluate(wide) <= 0
    open_page("/#/find/dc")
    page.locator("[data-show=map]").click()
    _map_ready(page)
    page.locator(".layers > button").click()
    box = page.locator("#layerlist").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 375 and page.evaluate(wide) <= 0


@pytest.mark.parametrize("answer", ["never", "fails"])
def test_a_site_page_does_not_wait_for_the_state_map(open_page, page, answer):
    page.set_viewport_size({"width": 375, "height": 740})            # no map pane, so only the locator asks
    asked = []
    page.route("**/data/us-states.json", lambda r: (asked.append(1), r.abort() if answer == "fails" else None))
    open_page("/#/site/OHD980794630")
    page.locator("#main h2", has_text="What could go here").wait_for(timeout=5000)
    assert asked and page.locator("svg.locator").count() == 0
    if answer == "fails":
        page.locator("span.locator").wait_for(state="detached")
