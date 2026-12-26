"""Sprint 67: the walkthrough and the two doors on a phone.

CC-689: with Watch 60 seconds open, nothing lies over its Close button, and its panel is solid in light and dark mode, in
English and Spanish, and with Larger text. CC-690: Start a circle and I was invited fit inside the window on the homepage and
the sign-in page, and still sit side by side on a laptop. CC-691: the sign-in page promises no email. Every person is a dummy
profile. Exits with 1 if any scenario fails or the page throws, so CI can gate on it. Screenshots go to tests/e2e/out/.
"""
import os
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"

errs, results = [], []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}")
    except Exception as e:
        results.append(f"FAIL  {name}: {' '.join(str(e).split())[:500]}")
    print(results[-1], flush=True)


# What a finger would touch at five places on the button: its middle, and just inside each edge.
COVERED = """(b) => {
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return [[x, y], [x, r.top + 3], [x, r.bottom - 3], [r.left + 6, y], [r.right - 6, y]]
        .map(([px, py]) => document.elementFromPoint(px, py))
        .filter((e) => !e || !b.contains(e)).map((e) => e ? e.className || e.tagName : 'outside the window');
}"""
# Each door's left and right edge, beside the width of the window.
DOORS = """() => ({ wide: document.documentElement.clientWidth,
    doors: [...document.querySelectorAll('.two-doors .door')].map((d) => { const r = d.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top)]; }) })"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def page(width, height=844, scheme="light", lang="en", large=False):
        c = b.new_context(viewport={"width": width, "height": height}, reduced_motion="no-preference", color_scheme=scheme)
        # This copy of the site has no accounts server, so its two answers stand in, as in sprint62.py.
        c.route("**/api/config", lambda r: r.fulfill(json={"env": "staging", "testData": True, "paymentProvider": "simulated", "achFeeCents": 0}))
        c.route("**/api/me", lambda r: r.fulfill(status=401, json={"error": "Sign in first"}))
        c.add_init_script(f"localStorage.setItem('cc-home-lang', '{lang}'); localStorage.setItem('cc-home-large-text', '{int(large)}')")
        q = c.new_page()
        q.on("pageerror", lambda e: errs.append(str(e)))
        return c, q

    def walkthrough(width, scheme, lang, large):
        def run():
            c, q = page(width, scheme=scheme, lang=lang, large=large)
            q.goto(B + "/")
            if lang == "es":
                expect(q.locator("html")).to_have_attribute("lang", "es")
            watch = q.locator(".s62-watch")
            watch.click()
            dlg = q.get_by_role("dialog")
            expect(dlg).to_be_visible()
            q.wait_for_timeout(500)  # the first scene's card has slid in
            q.screenshot(path=f"{OUT}/s67-walkthrough-{width}-{scheme}-{lang}{'-large' if large else ''}.png")
            shut = dlg.locator(".s62-wt-close")
            covered = shut.evaluate(COVERED)
            assert not covered, f"something lies over Close: {covered}"
            paint = dlg.evaluate("(d) => { const s = getComputedStyle(d); return [s.backgroundColor, s.backgroundImage, s.opacity]; }")
            assert paint == ["rgb(255, 255, 255)" if scheme == "light" else "rgb(28, 28, 30)", "none", "1"], f"the panel isn't solid: {paint}"
            size = float(dlg.locator(".s62-wt-cap").evaluate("(e) => parseFloat(getComputedStyle(e).fontSize)"))
            assert (size > 18) == large, f"the caption is {size}px with Larger text {'on' if large else 'off'}"
            shut.click()
            expect(dlg).to_have_count(0)
            expect(watch).to_be_focused()
            c.close()
        return run

    for args in ((320, "light", "en", False), (390, "light", "en", False), (390, "dark", "es", False), (390, "light", "es", True), (500, "light", "en", False), (1280, "light", "en", False)):
        step(f"CC-689 {args[0]}px, {args[1]}, {args[2]}{', Larger text' if args[3] else ''}: nothing covers Close and the panel is solid", walkthrough(*args))

    def doors(path, lang="en"):
        def run():
            for width in (320, 390, 430, 500, 1280):
                c, q = page(width, lang=lang)
                q.goto(B + path)
                expect(q.get_by_test_id("door-invited")).to_be_visible()
                if lang == "es":
                    expect(q.locator("html")).to_have_attribute("lang", "es")
                got = q.evaluate(DOORS)
                assert len(got["doors"]) == 2, got
                for left, right, _ in got["doors"]:
                    assert left >= 0 and right <= got["wide"], f"{width}px: a door runs from {left} to {right} in a window {got['wide']} wide"
                if width == 1280 and path == "/":
                    assert got["doors"][0][2] == got["doors"][1][2], f"the doors aren't side by side on a laptop: {got}"
                q.get_by_test_id("door-invited").scroll_into_view_if_needed()
                q.screenshot(path=f"{OUT}/s67-doors-{'home' if path == '/' else 'sign-in'}-{width}-{lang}.png")
                c.close()
        return run

    step("CC-690 The homepage's two doors fit the window from 320 to 1280 px", doors("/"))
    step("CC-690 They fit in Spanish too", doors("/", "es"))
    step("CC-690 The sign-in page's two doors fit too", doors("/app/login"))

    def no_email():
        c, q = page(390)
        q.goto(B + "/app/login")
        expect(q.get_by_text("After 5 wrong passwords, sign-in is paused for 15 minutes to protect your account.", exact=True)).to_be_visible()
        expect(q.get_by_text("email you")).to_have_count(0)
        c.close()

    step("CC-691 The sign-in page promises no email after 5 wrong passwords", no_email)
    b.close()

if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
