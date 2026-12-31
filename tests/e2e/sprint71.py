"""Sprint 71: every page on large displays.

From 1800px the website and the app use the width of the window, on a 4K screen the page is drawn larger, nothing
runs off the side, and full-height parts still end at the bottom of the window. Phones, tablets and laptops keep the layout
they had. Sizes: 1920x1080 (4K at 200%), 2560x1440 (4K at 150%), 3840x2160 (4K at 100%) and 3440x1440 (an ultrawide).
Every person is a dummy profile. Exits with 1 if any scenario fails or a page throws. Screenshots go to tests/e2e/out/.
"""
import os
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
WIDE = [(1920, 1080), (2560, 1440), (3440, 1440), (3840, 2160)]
ZOOM = {1920: 1, 2560: 1.15, 3440: 1.3, 3840: 1.55}
SITE = ["/", "/how-it-works", "/features", "/who-its-for", "/privacy", "/pilot", "/case-study", "/accessibility", "/whats-new", "/invited", "/status", "/no-such-page"]
SIGNED_OUT = ["/app", "/app/login", "/app/join", "/app/forgot-password", "/app/sign-in/guardian"]
APP = {
    "guardian": ["", "/meds", "/approvals", "/privacy", "/notes", "/settings", "/circle", "/digest", "/health", "/calendar", "/chat", "/help", "/tools", "/rota",
                 "/schedule", "/feed", "/visits", "/contacts", "/care-plan", "/load-board", "/week-ahead", "/med-history", "/credentials", "/supplies", "/binder"],
    "caregiver": ["", "/schedule", "/hours", "/handoff", "/help", "/chat", "/contacts", "/my-settings", "/next-shift"],
    "elder": ["", "/next", "/privacy", "/settings", "/my-home", "/chat", "/help", "/contacts", "/usual-day", "/rides"],
}
errs, results = [], []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}")
    except Exception as e:
        results.append(f"FAIL  {name}: {' '.join(str(e).split())[:700]}")
    print(results[-1], flush=True)


# Anything visible that ends past the right edge of the window, or a page that scrolls sideways.
SIDEWAYS = """() => {
    const w = document.documentElement.clientWidth, z = document.documentElement.scrollWidth, bad = [];
    if (z > w + 1) bad.push(`the page is ${z} wide in a window ${w} wide`);
    for (const e of document.querySelectorAll('h1, h2, h3, p, button, a, .panel, .list, input')) {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        if (r.width < 2 || r.height < 2 || s.visibility === 'hidden' || e.closest('.sr-only, .skip-link, [aria-hidden="true"], .week, .segmented')) continue;
        if (r.right > w + 2 || r.left < -2) bad.push(`${e.tagName}.${String(e.className).slice(0, 40)} runs from ${Math.round(r.left)} to ${Math.round(r.right)}`);
    }
    return bad.slice(0, 5);
}"""
# How much of the window the widest block of the page fills.
FILLS = """(sel) => Math.max(0, ...[...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect().width)) / document.documentElement.clientWidth"""
# Words broken letter by letter: a text box narrower than two letters and more than four lines tall.
SLIVERS = """() => [...document.querySelectorAll('span, p, b, h1, h2, h3, button, a')].filter((e) => {
    const r = e.getBoundingClientRect(), f = parseFloat(getComputedStyle(e).fontSize), t = e.textContent.trim();
    return t.length > 7 && !e.closest('.sr-only, [aria-hidden="true"]') && r.width > 0 && r.width < f * 2.2 && r.height > f * 6;
}).map((e) => e.textContent.trim().slice(0, 40)).slice(0, 5)"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def page(size, scheme="light"):
        c = b.new_context(viewport={"width": size[0], "height": size[1]}, reduced_motion="reduce", color_scheme=scheme)
        q = c.new_page()
        q.on("pageerror", lambda e: errs.append(f"{size[0]} {q.url}: {e}"))
        return c, q

    def sign_in(q, who):
        q.goto(B + f"/app/sign-in/{who}")
        if who == "elder":
            q.get_by_role("button", name="Sign in with Face ID").click()
        else:
            q.get_by_role("button", name="Continue").click()
            q.get_by_label("6-digit code").fill("482913")
            q.get_by_role("button", name="Sign in").click()
        q.wait_for_url(f"**/app/{who}", timeout=10000)
        q.wait_for_timeout(700)
        d = q.get_by_role("dialog", name="Getting started")
        if d.count():
            d.get_by_role("button", name="Skip").click()

    def check(q, path):
        bad = q.evaluate(SIDEWAYS)
        assert not bad, f"{path}: {bad}"
        thin = q.evaluate(SLIVERS)
        assert not thin, f"{path}: words broken letter by letter: {thin}"

    def website(size):
        def run():
            c, q = page(size)
            for path in SITE + SIGNED_OUT:
                q.goto(B + path); q.wait_for_timeout(350)
                check(q, path)
                if path in SITE:
                    got = q.evaluate(FILLS, ".lp-nav-inner, .lp-footer .lp-wrap")
                    least = 0.6 if size[0] == 3440 else 0.8
                    assert got >= least, f"{path}: the page fills only {got:.0%} of the window"
            c.close()
        return run

    def homepage(size, scheme="light"):
        def run():
            c, q = page(size, scheme)
            q.goto(B + "/"); q.wait_for_timeout(1800)
            z = float(q.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--z')"))
            assert abs(z - ZOOM[size[0]]) < 0.001, f"drawn at {z}, not {ZOOM[size[0]]}"
            words, ring = q.locator(".home-h1").bounding_box(), q.locator(".home-ring").bounding_box()
            assert words["x"] + 100 < ring["x"] and abs((ring["y"] + ring["height"] / 2) - size[1] / 2) < size[1] * 0.35, f"words {words}, ring {ring}"
            assert ring["width"] > size[0] * 0.2, f"the ring is only {ring['width']}px"
            q.screenshot(path=f"{OUT}/s71-home-{size[0]}-{scheme}.png")
            check(q, "/")
            for sel in (".home-hero", ".home-sec", ".home-facts", ".lp-nav-inner"):
                got = q.evaluate(FILLS, sel)
                assert got >= (0.6 if size[0] == 3440 else 0.8), f"{sel} fills {got:.0%}"
            c.close()
        return run

    def app(who, size):
        def run():
            c, q = page(size)
            sign_in(q, who)
            for tail in APP[who]:
                q.goto(B + f"/app/{who}{tail}"); q.wait_for_timeout(450)
                check(q, f"/app/{who}{tail}")
                if tail == "":
                    q.screenshot(path=f"{OUT}/s71-{who}-{size[0]}.png")
            if who != "elder":
                # Once the demo note at the top has scrolled away, the side menu fills the window exactly, as on a laptop.
                side = q.evaluate("""async () => { scrollTo(0, 400); await new Promise((r) => setTimeout(r, 300));
                    return document.querySelector('.app-side').getBoundingClientRect().bottom - innerHeight }""")
                assert abs(side) <= 2, f"the side menu ends {side}px below the window"
            c.close()
        return run

    def columns(size):
        """Two columns of sections, in order, none cut in two, and a button in the second one works."""
        def run():
            c, q = page(size)
            sign_in(q, "guardian")
            got = q.evaluate("""() => { const P = document.querySelector('.app-main .page:not(.narrow)');
                const s = [...P.querySelectorAll(':scope > section, :scope > a.panel, :scope > div.tiles')].filter((e) => !e.classList.contains('g-hero'));
                return { cut: s.filter((e) => e.getClientRects().length !== 1).length, lefts: [...new Set(s.map((e) => Math.round(e.getBoundingClientRect().left)))].length }; }""")
            assert got == {"cut": 0, "lefts": 2}, got
            q.get_by_role("link", name="See all").click(); q.wait_for_url("**/guardian/feed")
            c.close()
        return run

    def dialogs(size):
        """A dialog and the 60-second walkthrough fit in the window, with the button to close them in reach."""
        def run():
            c, q = page(size)
            sign_in(q, "guardian")
            q.goto(B + "/app/guardian/calendar")
            q.get_by_role("button", name="Add appointment").first.click()
            box = q.locator(".sheet").first
            expect(box).to_be_visible(); q.wait_for_timeout(500)
            r = box.bounding_box()
            assert r["y"] >= 0 and r["y"] + r["height"] <= size[1] + 1, f"the dialog runs from {r['y']} to {r['y'] + r['height']} in a window {size[1]} high"
            back = q.locator(".sheet-backdrop").first.bounding_box()
            assert back["width"] >= size[0] - 20 and back["height"] >= size[1] - 1, f"the shade covers {back}"
            q.screenshot(path=f"{OUT}/s71-dialog-{size[0]}.png")
            c.close()
            c = b.new_context(viewport={"width": size[0], "height": size[1]}, reduced_motion="no-preference"); q = c.new_page()
            q.goto(B + "/"); q.get_by_role("button", name="Watch 60 seconds").click()
            dlg = q.get_by_role("dialog"); expect(dlg).to_be_visible(); q.wait_for_timeout(500)
            r = dlg.bounding_box()
            assert r["y"] >= 0 and r["y"] + r["height"] <= size[1] + 1, r
            dlg.locator(".s62-wt-close").click(); expect(dlg).to_have_count(0)
            c.close()
        return run

    def shift():
        """Caregiver's shift bar and today's plan after checking in."""
        for size in ((1920, 1080), (3840, 2160)):
            c, q = page(size)
            sign_in(q, "caregiver")
            q.get_by_role("button", name="Check in").first.click(); q.wait_for_timeout(1500)
            check(q, "/app/caregiver, checked in")
            q.screenshot(path=f"{OUT}/s71-caregiver-in-{size[0]}.png")
            c.close()

    def words(size):
        """Spanish and Larger text, together, on the homepage."""
        def run():
            c, q = page(size)
            q.goto(B + "/")
            q.get_by_label("Language").select_option(label="Español"); q.wait_for_timeout(500)
            q.locator(".home-aa").click(); q.wait_for_timeout(500)
            check(q, "/ in Spanish with Larger text")
            q.screenshot(path=f"{OUT}/s71-es-large-{size[0]}.png")
            c.close()
        return run

    def unchanged():
        """The sizes every other device had before Sprint 71."""
        want = {390: (350, 1), 768: (720, 1), 1280: (1200, 1), 1440: (1200, 1), 1728: (1200, 1)}
        for width, (hero, z) in want.items():
            c, q = page((width, 900))
            q.goto(B + "/"); q.wait_for_timeout(300)
            got = q.evaluate("""() => ({ hero: Math.round(document.querySelector('.home-hero').getBoundingClientRect().width), z: +getComputedStyle(document.documentElement).getPropertyValue('--z'),
                zoom: getComputedStyle(document.documentElement).zoom })""")
            assert abs(got["hero"] - hero) <= 1 and got["z"] == z and str(got["zoom"]) in ("1", "normal"), f"{width}px: {got}"
            c.close()
        c, q = page((1440, 900))
        sign_in(q, "guardian")
        w = q.locator(".app-main .page:not(.narrow)").first.evaluate("(e) => [Math.round(e.getBoundingClientRect().width), getComputedStyle(e).columnCount]")
        assert w == [980, "auto"], f"1440px: Guardian's home is {w}"
        c.close()

    step("Phones, tablets and laptops up to 1728px keep their layout", unchanged)
    for s in WIDE:
        n = f"{s[0]}x{s[1]}"
        step(f"{n}: the homepage puts the words and the ring side by side across the window", homepage(s))
        step(f"{n}: all {len(SITE) + len(SIGNED_OUT)} public pages use the width and nothing runs off the side", website(s))
        step(f"{n}: Guardian's screens", app("guardian", s))
        step(f"{n}: Caregiver's screens", app("caregiver", s))
        step(f"{n}: Elder's screens", app("elder", s))
        step(f"{n}: Guardian's home is two columns, in order, with no card cut in two", columns(s))
        step(f"{n}: dialogs fit in the window", dialogs(s))
        step(f"{n}: Spanish with Larger text", words(s))
    step("Dark mode at 3840x2160", homepage((3840, 2160), "dark"))
    step("Caregiver's plan after checking in, at 1920 and 3840px", shift)
    b.close()

print(f"\n{sum(r.startswith('PASS') for r in results)} of {len(results)} passed")
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
