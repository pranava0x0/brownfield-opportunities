"""The run of dated pictures on a site page, and the page that collects them."""
import re

from playwright.sync_api import Page, expect


def test_the_slider_steps_through_the_years_of_a_site(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    box = page.locator(".tl")
    box.scroll_into_view_if_needed()
    expect(box.locator(".tl-year")).to_have_text("1939")
    expect(box.locator("figcaption a")).to_have_attribute("href", re.compile("^https://"))
    box.locator("input").focus()
    page.keyboard.press("ArrowRight")
    expect(box.locator(".tl-year")).to_have_text("1951")
    expect(box.locator("img")).to_have_attribute("src", re.compile(r"\.1951\.avif$"))
    assert box.locator("input").get_attribute("aria-valuetext") == "1951"


def test_play_runs_and_a_drag_stops_it(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    box = page.locator(".tl")
    play = box.locator(".tl-play")
    play.click()
    expect(play).to_have_text("Pause")
    expect(box.locator(".tl-year")).to_have_text("1951", timeout=5000)
    box.locator("input").focus()
    page.keyboard.press("End")
    expect(play).to_have_text("Play")


def test_the_satellite_frame_is_a_second_run(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    box = page.locator(".tl")
    box.get_by_role("button", name="Satellite").click()
    expect(box.locator("img")).to_have_attribute("src", re.compile("^img/t/"))
    expect(box.locator("figcaption")).to_contain_text("Landsat")


def test_filters_narrow_the_page_and_a_bad_one_says_so(open_page, page: Page) -> None:
    open_page("/#/years")
    every = page.locator("[role=status]").inner_text()
    page.get_by_label("Oldest picture").select_option("1945")
    page.wait_for_url(re.compile(r"era=1945"))
    expect(page.locator("[role=status]")).not_to_have_text(every)
    assert all(int(y) < 1945 for y in page.locator(".tl-bar span:nth-of-type(1)").all_inner_texts())
    open_page("/#/years?state=ZZ")
    expect(page.locator(".empty")).to_contain_text("No site matches")


def test_the_page_fits_a_phone(open_page, page: Page) -> None:
    page.set_viewport_size({"width": 390, "height": 800})
    open_page("/#/years")
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    assert page.locator(".top nav a").first.evaluate("e => e.getClientRects().length && e.offsetHeight") < 40
