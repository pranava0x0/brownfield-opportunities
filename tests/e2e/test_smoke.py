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


def test_ready_filter_keeps_only_sites_an_agency_reported_ready(open_page):
    page = open_page("/#/find/dc?only=ready")
    page.locator("a.cardrow").first.wait_for()
    chips = page.locator("a.cardrow span.chip").all_inner_texts()
    assert any(c.startswith("Ready") for c in chips)
    assert "No cleanup project identified" not in chips      # a former defense site nobody reported ready


def test_non_reuse_filter_requires_both_explicit_negative_statuses(open_page):
    page = open_page("/#/find/dc")
    result = page.evaluate("""async () => {
        const {data} = window.__atlas;
        const {decode} = await import("./engine/columns.mjs");
        const [manifest, bytes] = await Promise.all([data.manifest(), data.bytes("facts.bin")]);
        const facts = decode(bytes, manifest.facts.columns, manifest.sites);
        const worker = new Worker("./app/worker.mjs", {type: "module"});
        try {
          const verdict = await new Promise((resolve, reject) => {
            worker.onmessage = event => event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.result.verdict);
            worker.onerror = event => reject(new Error(event.message));
            worker.postMessage({job: 1, use: "dc", only: "open"});
          });
          let mismatches = 0;
          for (let i = 0; i < verdict.length; i++) {
            const explicit = facts.in_reuse[i] === 0 && facts.fed[i] === 0;
            if (Boolean(verdict[i] & 3) !== explicit) mismatches++;
          }
          return mismatches;
        } finally {
          worker.terminate();
        }
    }""")
    assert result == 0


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


# Text against the nearest opaque background behind it. Text on a photograph is skipped:
# its backdrop is the image, and the caption carries its own dark panel.
CONTRAST_JS = """() => {
  const lum = c => { const a = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const parse = s => { const m = s.match(/[\\d.]+/g).map(Number); return {rgb: m.slice(0, 3), a: m[3] ?? 1}; };
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.95) return c.rgb; } return null; };
  const low = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || !el.offsetParent || el.closest("figure")) continue;
    const cs = getComputedStyle(el), fg = parse(cs.color), bg = bgOf(el);
    if (fg.a < 0.95 || !bg) continue;
    const a = lum(fg.rgb), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) low.push(`${ratio.toFixed(2)} ${el.tagName}.${el.className} "${n.textContent.trim().slice(0, 30)}"`);
  }
  return [...new Set(low)];
}"""


@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("path", ["/#/find/dc", f"/#/site/{DC['fit'][0]['id']}?for=dc", "/#/method"])
def test_text_meets_contrast_in_both_themes(open_page, page, path, theme):
    page.add_init_script(f"localStorage.setItem('theme', '{theme}')")
    open_page(path)
    page.locator("#main .skel").first.wait_for(state="detached")
    assert page.evaluate("document.documentElement.dataset.theme") == theme
    assert page.evaluate(CONTRAST_JS) == []
