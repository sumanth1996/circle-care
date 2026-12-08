"""Sprint 44 "Living Logo": browser tests for CC-354, CC-355 and CC-356.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint44_logo.py

The Circle Care logo is the same mark everywhere, and now it moves. Where it appears, the ring draws itself, the three
dots travel into place and each glows once, then it rests as the logo always looked. A logo that first comes into
view lower down the page (the website footer) turns once when it's scrolled to. Hover or keyboard focus on the link it
sits in turns it once more. Only the screen-download wait keeps it turning, and the privacy cover breathes slowly from
the whole logo, never half drawn. With reduced motion on, nothing moves and the soft glow stays. The tab icon
(icon.svg) turns once where a browser plays tab icons and rests as the old icon.

Everyone here is a fictional demo profile. Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import os
import re
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:4173")
B = BASE + "/#"
errs = []
results = []
pg = None

# Records every state each logo passes through: where it is, its kind, its play state, and what its dots and ring
# are animating at that moment. A state that lasts under two seconds would be easy to miss with a plain look.
RECORDER = """
(() => {
  window.__logo = [];
  window.__where = (el) => {
    const h = el && el.closest('.lp-brand, .foot-home, .app-brand, .route-wait, .privacy-shield, [role=dialog], main');
    if (!h) return '?';
    if (h.getAttribute('role') === 'dialog') return 'dialog';
    return (h.getAttribute('class') || h.tagName.toLowerCase()).split(' ')[0];
  };
  const snap = () => document.querySelectorAll('svg.cc-logo').forEach((el) => {
    const seat = el.querySelector('.cc-seat'), ring = el.querySelector('.cc-ring');
    if (!seat || !ring) return;
    const row = [window.__where(el), el.getAttribute('data-logo-motion'), el.getAttribute('data-logo-play') || 'rest',
      getComputedStyle(seat).animationName, getComputedStyle(ring).animationName].join('|');
    if (!window.__logo.includes(row)) window.__logo.push(row);
  });
  new MutationObserver(snap).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-logo-play'] });
})();
"""
STYLE = """([sel, prop]) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; }"""


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s44-logo-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def new_page(**opts):
        # bypass_csp only so the checks below can wait on the page, as the other suites do: the site's CSP blocks eval.
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                            bypass_csp=True, **opts)
        ctx.add_init_script(RECORDER)
        q = ctx.new_page()
        q.on("pageerror", lambda e: errs.append(str(e)))
        q.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return q

    pg = new_page()

    def go(path, page=None):
        q = page or pg
        q.goto("about:blank")
        q.goto(B + path)

    def style(sel, prop="animationName", page=None):
        return (page or pg).evaluate(STYLE, [sel, prop])

    def rows(page=None):
        return (page or pg).evaluate("window.__logo")

    def key(sel, page=None):
        return (page or pg).evaluate("sel => window.__where(document.querySelector(sel))", sel)

    def saw(row, page=None, timeout=6000):
        q = page or pg
        try:
            q.wait_for_function("row => window.__logo.includes(row)", arg=row, timeout=timeout)
        except Exception as e:
            if "Timeout" not in str(e):
                raise
            raise AssertionError(f"the logo never showed {row!r}; it showed {rows(q)}")

    def drew_in_then_rested(sel, page=None, sliding=False):
        """The logo at sel drew itself in once (ring draw, dots gather) and then rested as the still mark.
        A logo on a sheet that slides up may still be below the fold when it mounts: then it turns once when it's in."""
        q = page or pg
        expect(q.locator(sel)).to_have_count(1, timeout=10000)
        k = key(sel, q)
        if sliding:
            try:
                q.wait_for_function("k => window.__logo.some(r => r === k + '|intro|intro|cc-gather|cc-draw' || r === k + '|intro|greet|cc-turn|none')", arg=k, timeout=6000)
            except Exception as e:
                if "Timeout" not in str(e):
                    raise
                raise AssertionError(f"the logo didn't move when it appeared; it showed {rows(q)}")
        else:
            saw(f"{k}|intro|intro|cc-gather|cc-draw", q)
        q.wait_for_function("s => !document.querySelector(s).hasAttribute('data-logo-play')", arg=sel, timeout=4000)
        saw(f"{k}|intro|rest|none|none", q, timeout=1000)
        assert style(sel + " .cc-seat", "transform", q) == "none", "the dots didn't come back to their places"
        assert style(sel + " .cc-ring", "strokeDasharray", q) == "none", "the ring isn't whole at rest"
        return k

    # ---------- CC-354: the website header draws in once, rests, and turns again on hover and keyboard focus ----------
    def website_header():
        go("/")
        sel = ".lp-brand svg.cc-logo"
        drew_in_then_rested(sel)
        # The glow stays at rest: each dot keeps its soft halo.
        expect(pg.locator(sel + " .cc-halo")).to_have_count(4)
        assert style(sel + " .cc-halo", "opacity") == "0.4", "the glow isn't there at rest"
        pg.wait_for_timeout(900)
        assert pg.locator(sel).get_attribute("data-logo-play") is None, "the logo played again by itself"
        pg.screenshot(path=f"{OUT}/s44-logo-header.png", clip={"x": 0, "y": 0, "width": 390, "height": 90})
    step("Website header: the logo draws itself in once, then rests as the same mark with its glow", website_header)

    def hover_and_focus():
        go("/")
        sel = ".lp-brand svg.cc-logo"
        expect(pg.locator(sel)).to_have_count(1, timeout=10000)  # mounted, so its place can be named
        saw(f"{key(sel)}|intro|rest|none|none", timeout=6000)
        pg.locator(".lp-brand").hover()
        pg.wait_for_function("s => getComputedStyle(document.querySelector(s)).animationName === 'cc-turn-again'", arg=sel + " .cc-seat", timeout=3000)
        assert style(sel + " .cc-core") == "cc-beat-again", "the centre didn't beat on hover"
        assert style(sel + " .cc-halo") == "cc-flare-again", "the glow didn't flare on hover"
        pg.mouse.move(380, 830)
        pg.wait_for_function("s => getComputedStyle(document.querySelector(s)).animationName === 'none'", arg=sel + " .cc-seat", timeout=3000)
        # Keyboard: Tab to the logo link and it turns the same way.
        go("/")
        expect(pg.locator(sel)).to_have_count(1, timeout=10000)  # mounted, so its place can be named
        saw(f"{key(sel)}|intro|rest|none|none", timeout=6000)
        for _ in range(8):
            pg.keyboard.press("Tab")
            if pg.evaluate("!!document.activeElement && document.activeElement.classList.contains('lp-brand')"):
                break
        assert pg.evaluate("document.activeElement.classList.contains('lp-brand')"), "couldn't reach the logo link with Tab"
        pg.wait_for_function("s => getComputedStyle(document.querySelector(s)).animationName === 'cc-turn-again'", arg=sel + " .cc-seat", timeout=3000)
    step("Website header: hover or Tab to the logo and it turns once more", hover_and_focus)

    # ---------- CC-354: the footer logo turns when it's scrolled into view ----------
    def footer_greets():
        go("/")
        sel = ".foot-home svg.cc-logo"
        expect(pg.locator(sel)).to_have_count(1, timeout=10000)
        k = key(sel)
        saw(f"{k}|intro|rest|none|none", timeout=4000)
        assert f"{k}|intro|greet|cc-turn|none" not in rows(), "the footer logo turned before anyone scrolled to it"
        pg.locator(".foot-home").scroll_into_view_if_needed()
        saw(f"{k}|intro|greet|cc-turn|none")
        pg.wait_for_function("s => !document.querySelector(s).hasAttribute('data-logo-play')", arg=sel, timeout=4000)
        assert style(sel + " .cc-seat", "transform") == "none", "the footer dots didn't come back to their places"
    step("Website footer: the logo waits until it's scrolled into view, turns once, then rests", footer_greets)

    # ---------- CC-354: demo start, sign-in and join pages ----------
    def account_pages():
        for path in ["/app", "/app/login", "/app/join"]:
            go(path)
            drew_in_then_rested("main svg.cc-logo[width='56']")
    step("Demo start, sign-in and join pages: the big logo draws itself in, then rests", account_pages)

    # ---------- CC-354, CC-355: inside the app, the Getting started tour, the header and the privacy cover ----------
    def signed_in():
        go("/app/sign-in/elder")
        pg.get_by_role("button", name="Sign in with Face ID").click()
        tour = pg.get_by_role("dialog", name="Getting started")
        expect(tour).to_be_visible(timeout=10000)
        drew_in_then_rested("[role=dialog] svg.cc-logo", sliding=True)
        tour.get_by_role("button", name="Skip").click()
        expect(tour).to_have_count(0)
        drew_in_then_rested(".app-brand svg.cc-logo")
    step("Signed-in app: the tour's logo and the app header logo draw in, then rest", signed_in)

    def privacy_cover():
        # Still signed in as Elder from the last step. Leaving the app shows the cover over Elder's screen.
        pg.evaluate("window.dispatchEvent(new Event('pagehide'))")
        sel = ".privacy-shield svg.cc-logo"
        expect(pg.locator(sel)).to_be_visible(timeout=3000)
        expect(pg.locator(sel)).to_have_attribute("data-logo-motion", "calm")
        assert pg.locator(sel).get_attribute("data-logo-play") is None, "the cover's logo played its intro"
        # The whole logo from the first frame: the ring isn't drawing and the dots aren't travelling.
        assert style(sel + " .cc-ring") == "none" and style(sel + " .cc-seat") == "none", "the cover's logo isn't whole"
        assert style(sel + " .cc-core") == "cc-breathe", "the cover's logo isn't breathing"
        assert style(sel + " .cc-core", "animationIterationCount") == "infinite"
        assert float(style(sel + " .cc-core", "animationDuration").rstrip("s")) >= 3, "the cover breathes too fast"
        pg.evaluate("window.dispatchEvent(new Event('pageshow'))")
        expect(pg.locator(".privacy-shield")).to_have_count(0)
    step("Privacy cover: the whole logo breathes slowly while the app is hidden", privacy_cover)

    # ---------- CC-355: the screen-download wait is the one place the logo keeps turning ----------
    def loading_screen():
        q = new_page(service_workers="block")
        try:
            html = q.context.request.get(BASE + "/").text()
            first = set(re.findall(r'(?:src|href)="(/assets/[^"]+\.js)"', html))
            assert first, "couldn't find the first download in index.html"
            held = []

            def hold(route):
                if urlparse(route.request.url).path in first:
                    route.continue_()
                else:
                    held.append(route)
            q.route(re.compile(r"/assets/[^?#]+\.js"), hold)
            q.goto(B + "/app/login", wait_until="commit")
            wait = q.get_by_role("status", name="Opening the page")
            expect(wait).to_be_visible(timeout=10000)
            sel = ".route-wait svg.cc-logo"
            expect(q.locator(sel)).to_have_attribute("data-logo-motion", "loop")
            assert q.locator(sel).get_attribute("data-logo-play") is None
            q.wait_for_timeout(2200)  # longer than an intro: it's still turning
            assert style(sel + " .cc-seat", page=q) == "cc-turn", "the waiting logo isn't turning"
            assert style(sel + " .cc-seat", "animationIterationCount", q) == "infinite"
            assert style(sel + " .cc-core", page=q) == "cc-breathe"
            q.unroute_all(behavior="ignoreErrors")
            for r in held:
                r.continue_()
            expect(q.locator(".route-wait")).to_have_count(0, timeout=15000)
            expect(q.locator("main svg.cc-logo[width='56']")).to_have_count(1, timeout=10000)
        finally:
            q.context.close()
    step("Loading a screen: the waiting logo keeps turning until the screen opens", loading_screen)

    # ---------- CC-354, CC-355: reduced motion ----------
    def reduced_motion():
        q = new_page(reduced_motion="reduce")
        try:
            go("/", q)
            sel = ".lp-brand svg.cc-logo"
            expect(q.locator(sel)).to_have_count(1, timeout=10000)
            k = key(sel, q)
            playing = [r for r in rows(q) if r.startswith(k + "|") and r.split("|")[3:] != ["none", "none"]]
            assert not playing, f"the logo moved with reduced motion on: {playing}"
            for part in [".cc-ring", ".cc-core", ".cc-seat", ".cc-dot", ".cc-halo"]:
                assert style(sel + " " + part, page=q) == "none", f"{part} moves with reduced motion on"
            assert style(sel + " .cc-halo", "opacity", q) == "0.4", "the glow went away with reduced motion on"
            q.locator(".lp-brand").hover()
            q.wait_for_timeout(300)
            assert style(sel + " .cc-seat", page=q) == "none", "hover turns the logo with reduced motion on"
        finally:
            q.context.close()
    step("Reduced motion: the logo stays still everywhere and keeps its glow", reduced_motion)

    # ---------- CC-356: the tab icon ----------
    def tab_icon():
        go("/")
        assert pg.locator("link[rel=icon]").get_attribute("href") == "/icon.svg"
        svg = pg.context.request.get(BASE + "/icon.svg").text()
        assert "@keyframes turn" in svg and "prefers-reduced-motion" in svg, "icon.svg doesn't animate, or ignores reduced motion"
        assert "infinite" not in svg, "the tab icon would never stop moving"
        q = pg.context.new_page()
        try:
            q.goto(BASE + "/icon.svg")
            assert q.evaluate("getComputedStyle(document.querySelector('.seat')).animationName") == "turn"
            # It plays once: every animation finishes, and at rest the glow is hidden again, so it's the old icon.
            q.wait_for_function("document.getAnimations().length > 0 && document.getAnimations().every(a => a.playState === 'finished')", timeout=5000)
            assert q.evaluate("[...document.querySelectorAll('.halo')].every(h => getComputedStyle(h).opacity === '0')"), "the icon's glow stays on"
        finally:
            q.close()
    step("Tab icon: turns once where the browser plays it, and rests as the old icon", tab_icon)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
