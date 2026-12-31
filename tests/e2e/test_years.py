"""The run of dated pictures on a site page, and the page that collects them."""
import re

from playwright.sync_api import Page, expect


def test_the_slider_steps_through_the_years_of_a_site(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    box = page.locator(".pictures .tl")
    expect(box.locator(".tl-year")).to_have_text("2025")
    assert box.bounding_box()["y"] < 400, "the pictures come right after the name"
    box.locator("input").focus()
    page.keyboard.press("Home")
    expect(box.locator(".tl-year")).to_have_text("1939")
    expect(box.locator("figcaption a")).to_have_attribute("href", re.compile("^https://"))
    page.keyboard.press("ArrowRight")
    expect(box.locator(".tl-year")).to_have_text("1951")
    expect(box.locator("img")).to_have_attribute("src", re.compile(r"\.1951\.avif$"))
    assert box.locator("input").get_attribute("aria-valuetext") == "1951"


def test_play_runs_and_a_drag_stops_it(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    box = page.locator(".tl")
    play = box.locator(".tl-play")
    play.click()                                          # from the newest picture, Play starts over
    expect(play).to_have_text("Pause")
    expect(box.locator(".tl-year")).to_have_text("1951", timeout=5000)
    box.locator("input").focus()
    page.keyboard.press("End")
    expect(play).to_have_text("Play")


def test_play_waits_for_the_first_picture(open_page, page: Page) -> None:
    held: list = []
    page.route(re.compile(r"D01RI0029\.1939\.avif"), lambda r: held.append(r))
    open_page("/#/site/FUDS-D01RI0029")
    page.locator(".pictures .tl-play").click()
    page.wait_for_timeout(2500)
    expect(page.locator(".pictures .tl-year")).to_have_text("1939")
    assert held
    for r in held:
        r.continue_()
    expect(page.locator(".pictures .tl-year")).to_have_text("1951", timeout=5000)


def test_the_satellite_frame_is_a_second_run(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    page.locator(".pictures [data-frame=sat]").click()
    box = page.locator(".pictures .tl")
    expect(box.locator("img")).to_have_attribute("src", re.compile("^img/t/"))
    expect(box.locator("figcaption")).to_contain_text("Copernicus")
    box.locator("input").focus()
    page.keyboard.press("Home")
    expect(box.locator("figcaption")).to_contain_text("Landsat")


def test_compare_sets_the_oldest_picture_against_the_newest(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    page.locator(".pictures [data-frame=early]").click()
    expect(page.locator(".hero .over")).to_have_attribute("src", re.compile(r"img/h/.*\.1939\.avif$"))
    expect(page.locator(".hero figcaption")).to_contain_text("Right: 2025")
    page.locator(".pictures [data-frame=near]").click()
    expect(page.locator(".hero")).to_have_count(0)
    expect(page.locator(".pictures .tl-year")).to_have_text("2025")
    expect(page.locator(".pictures .tabs [aria-pressed=true]")).to_have_count(1)


def test_the_ground_view_never_shows_the_old_aerial_while_it_loads(open_page, page: Page) -> None:
    open_page("/#/site/FUDS-D01RI0029")
    page.route(re.compile("3DEPElevation"), lambda r: None)                   # an answer that never comes
    page.locator(".pictures [data-frame=early]").click()
    page.wait_for_function("document.querySelector('.hero .over').naturalWidth > 0")
    page.locator(".pictures [data-frame=ground]").click()
    expect(page.locator(".hero figcaption")).to_contain_text("bare ground")
    assert page.locator(".hero .over").evaluate("e => e.naturalWidth") == 0


def test_a_site_with_satellite_pictures_only_opens_on_its_photograph(open_page, page: Page) -> None:
    open_page("/#/site/MD3210021355")
    expect(page.locator(".pictures [data-frame=close]")).to_have_attribute("aria-pressed", "true")
    expect(page.locator(".hero img.base")).to_have_attribute("src", re.compile("^img/s/"))
    page.locator(".pictures [data-frame=sat]").click()
    expect(page.locator(".pictures .tl img")).to_have_attribute("src", re.compile("^img/t/"))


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
