"""Sprint 38 "Fine Print": browser tests for CC-315.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint38.py

Everyone here is a fictional demo profile. The website's footer disclaimer, photo credits and demo note (on the
homepage hero until Sprint 42 moved it to the footer, CC-334), the pilot form's demo note and the app welcome screen's
demo note are measured in the browser on a phone and a desktop:
each is fine print, 12px on a 16px line in secondary grey, the way apple.com and Google set theirs. On the homepage
the Larger text toggle makes fine print grow with the page and stay smaller than the body text. At 320px the footer
fits with no sideways scroll, and each state gets an axe pass.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import os
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
SITE = ["/", "/how-it-works", "/features", "/who-its-for", "/privacy", "/pilot"]
GREY = "rgb(110, 110, 115)"  # --faint, #6e6e73: apple.com's fine-print grey
LARGE = 1.22  # the homepage's Larger text scale (--hs in home.css)
errs = []
results = []

# Size, line height, colour and box of every element matching a selector, measured the way the reader sees it.
MEASURE = r"""(sel) => [...document.querySelectorAll(sel)].map((el) => {
  const s = getComputedStyle(el), r = el.getBoundingClientRect();
  return { size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight), color: s.color, left: r.left, right: r.right,
           height: r.height, text: el.innerText.trim().slice(0, 60) };
})"""


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s38-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def go(path):
        pg.goto("about:blank")
        pg.goto(B + path)
        pg.locator("footer.lp-footer, main.welcome").first.wait_for()

    def axe(label):
        pg.wait_for_timeout(500)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def measure(sel):
        found = pg.evaluate(MEASURE, sel)
        assert found, f"nothing matches {sel}"
        return found

    def fine(sel, where, size=12.0):
        for m in measure(sel):
            assert abs(m["size"] - size) < 0.1, f"{where}: \"{m['text']}\" is {m['size']}px, not {size}px"
            assert abs(m["line"] - size * 4 / 3) < 0.2, f"{where}: \"{m['text']}\" has a {m['line']}px line, not {size * 4 / 3:.1f}px"
            assert m["color"] == GREY, f"{where}: \"{m['text']}\" is {m['color']}, not the fine-print grey {GREY}"

    def body_size():
        return float(pg.evaluate("parseFloat(getComputedStyle(document.body).fontSize)"))

    def set_large(on):
        name = "Standard text" if on else "Larger text"
        btn = pg.get_by_role("button", name="Larger text").or_(pg.get_by_role("button", name="Standard text"))
        if btn.get_attribute("aria-pressed") != ("true" if on else "false"):
            btn.click()
        expect(pg.get_by_role("button", name=name)).to_have_attribute("aria-pressed", "true" if on else "false")

    # AC1: the footer disclaimer and photo credits on every website page, phone and desktop.
    def footer_every_page(width, height):
        def run():
            pg.set_viewport_size({"width": width, "height": height})
            for path in SITE:
                go(path)
                where = f"{path} at {width}px"
                fine("footer .foot-disclaimer", where)
                fine("footer .foot-credits", where)
                expect(pg.locator("footer .foot-disclaimer")).to_contain_text("Circle Care is a product concept.")
                credits = pg.locator("footer .foot-credits a")
                assert credits.count() >= 9, f"{where}: {credits.count()} photo credits, expected 9"
                expect(credits.first).to_be_visible()
                assert body_size() > 12, f"{where}: body text {body_size()}px isn't larger than fine print"
        return run
    step("Footer disclaimer and photo credits are 12px fine print on every site page (phone)", footer_every_page(390, 844))
    step("Footer disclaimer and photo credits are 12px fine print on every site page (desktop)", footer_every_page(1280, 800))

    # AC1 and AC2: on the homepage the footer no longer takes the 17px paragraph size, and the demo note matches it.
    # CC-334 (Sprint 42) moved the demo note from the hero into the footer: it is .foot-demo-note now, not .home-demo-note.
    def homepage_standard():
        pg.set_viewport_size({"width": 1280, "height": 800})
        go("/")
        set_large(False)
        fine("footer .foot-demo-note", "homepage footer demo note")
        expect(pg.locator("footer .foot-demo-note")).to_have_text("Everyone shown is a fictional demo profile.")
        fine("footer .fine-print", "homepage footer")
        # CC-325: the exact size from the Full Circle canvas, not just "17px or more" (textsizes.py checks every role).
        lede = measure(".home-lede")[0]["size"]
        assert abs(lede - 21) <= 0.5, f"the homepage intro line is {lede}px; the design size is 21px"
        axe("Homepage (standard text)")
    step("Homepage: demo note and footer are fine print, body text stays large", homepage_standard)

    # AC3: Larger text grows fine print with the page; it stays smaller than the body text.
    def homepage_larger_text():
        pg.set_viewport_size({"width": 390, "height": 844})
        go("/")
        set_large(True)
        fine("footer .foot-demo-note", "homepage footer demo note, Larger text", 12 * LARGE)
        fine("footer .fine-print", "homepage footer, Larger text", 12 * LARGE)
        para = measure(".home-close .home-sub")[0]["size"]
        assert para > 12 * LARGE + 4, f"with Larger text, body text ({para}px) should stay well above fine print"
        axe("Homepage (Larger text)")
        set_large(False)
        fine("footer .fine-print", "homepage footer, back to standard text")
    step("Homepage: Larger text grows fine print to about 15px and back", homepage_larger_text)

    # AC4: the pilot form and the app's welcome screen.
    def pilot_and_welcome():
        pg.set_viewport_size({"width": 390, "height": 844})
        go("/pilot")
        fine("form .fine-print", "pilot form")
        expect(pg.locator("form .fine-print")).to_contain_text("Demo: your answers stay in this browser.")
        axe("Join the pilot")
        go("/app")
        fine(".welcome-demo-note", "app welcome screen")
        expect(pg.locator(".welcome-demo-note")).to_contain_text("Fictional demo data, stored only in this browser.")
        expect(pg.get_by_role("button", name="Start a new care circle")).to_be_visible()
        axe("App welcome screen")
    step("Pilot form and app welcome screen demo notes are fine print", pilot_and_welcome)

    # AC5: at 320px the footer fits, with no sideways scroll, and every credit link can still be reached.
    def narrow_320():
        pg.set_viewport_size({"width": 320, "height": 640})
        for path in ["/", "/privacy", "/pilot"]:
            go(path)
            w = pg.evaluate("document.documentElement.clientWidth")
            sw = pg.evaluate("document.documentElement.scrollWidth")
            assert sw <= w + 1, f"{path} scrolls sideways at 320px ({sw}px wide)"
            for m in measure("footer .fine-print"):
                assert m["left"] >= -1 and m["right"] <= w + 1, f"{path}: \"{m['text']}\" runs off the screen"
            fine("footer .fine-print", f"{path} at 320px")
            last = pg.locator("footer .foot-credits a").last
            last.scroll_into_view_if_needed()
            expect(last).to_be_visible()
        axe("Pilot at 320px")
    step("At 320px the footer fits with no sideways scroll", narrow_320)

    pg.set_viewport_size({"width": 390, "height": 844})
    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
