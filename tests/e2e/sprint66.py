"""Sprint 66, CC-673: the case study on Circle Care's own site.

From the homepage's "Read the case study" to the page, by link and by the address without a #; its links and picture;
no sideways scrolling at 390 and 1280 px; and axe on both. Then CC-674: the wiki's old front address, served here from
overrides/moved.html, lands on the case study with and without JavaScript, and Back doesn't trap anyone. Every person is a dummy profile. Exits with 1 if any
scenario fails or the page throws, so CI can gate on it. Screenshots are kept in tests/e2e/out/.
"""
import os
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:4173")
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"

OLD = "https://sumanth1996.github.io/circle-care/"
NEW = "https://circlecare.sumanthbalijepalli.com/case-study"
MOVED = open(os.path.join(os.path.dirname(__file__), "..", "..", "overrides", "moved.html"), encoding="utf-8").read()

errs, results = [], []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}")
    except Exception as e:
        results.append(f"FAIL  {name}: {' '.join(str(e).split())[:500]}")
    print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    for width, height in ((390, 844), (1280, 900)):
        ctx = b.new_context(viewport={"width": width, "height": height}, bypass_csp=True)  # only so axe can be injected
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        title = pg.get_by_role("heading", level=1, name="Care, in one circle.")

        def from_homepage():
            pg.goto(BASE + "/#/")
            link = pg.get_by_role("link", name="Read the case study", exact=True)
            link.scroll_into_view_if_needed()
            link.click()
            expect(title).to_be_visible()
            assert pg.url == BASE + "/#/case-study", pg.url
            expect(pg).to_have_title("Case study - Circle Care")

        def by_address():
            pg.goto("about:blank")
            pg.goto(BASE + "/case-study")
            expect(title).to_be_visible()
            assert "#/case-study" in pg.url, pg.url

        def content():
            expect(pg.locator("main h2")).to_have_count(7)
            hrefs = pg.locator("main a").evaluate_all("as => as.map(a => a.getAttribute('href'))")
            assert hrefs == ["#/whats-new", "#/app", "https://github.com/sumanth1996/circle-care"], hrefs
            pic = pg.locator("main figure img")
            pic.scroll_into_view_if_needed()
            pg.wait_for_function("() => { const i = document.querySelector('main figure img'); return i.complete && i.naturalWidth > 0; }")
            wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert wide <= 0, f"scrolls sideways by {wide}px"

        def axe():
            pg.add_script_tag(path=AXE)
            bad = pg.evaluate(f"async () => (await axe.run(document, {WCAG})).violations.map(v => v.id + ': ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', '))")
            assert not bad, bad
            pg.screenshot(path=f"{OUT}/s66-case-study-{width}.png", full_page=True)

        step(f"{width}px: Read the case study opens it on this site", from_homepage)
        step(f"{width}px: the address without # opens it too", by_address)
        step(f"{width}px: seven sections, its links and picture, and no sideways scrolling", content)
        step(f"{width}px: axe finds nothing", axe)
        ctx.close()

    # Neither address is reached for real: the old one answers with this repository's page, the new one with a stand-in.
    for js in (True, False):
        ctx = b.new_context(java_script_enabled=js)
        ctx.route(OLD, lambda r: r.fulfill(content_type="text/html", body=MOVED))
        ctx.route(NEW, lambda r: r.fulfill(content_type="text/html", body="<h1>Care, in one circle.</h1>"))
        ctx.route("https://example.com/", lambda r: r.fulfill(content_type="text/html", body="<h1>Before</h1>"))
        pg = ctx.new_page()

        def redirect():
            pg.goto("https://example.com/")
            pg.goto(OLD, wait_until="commit")
            pg.wait_for_url(NEW)
            expect(pg.get_by_role("heading", name="Care, in one circle.")).to_be_visible()
            pg.go_back(wait_until="commit")
            expect(pg.get_by_role("heading", name="Before")).to_be_visible()

        step(f"the wiki's old front address opens the case study, JavaScript {'on' if js else 'off'}", redirect)
        ctx.close()
    b.close()

if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
