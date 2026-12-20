"""Sprint 42 "Market-Ready Polish": browser tests for CC-334, the website's trust facts, plans, questions and footer.

Runs against the production build, like e2e.py (no server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_website.py

Everyone here is a fictional demo profile. On a phone (390 px) and a desktop (1280 px): the Full Circle hero is
unchanged; the four trust facts come straight after it; the plans show Family at $0 during the pilot and the Care teams
price placeholder while src/pages/site/pricing.ts sets no price; the questions open and close from the keyboard and the
SOS answer says to call 911; and every website page ends with a footer whose Product, Pilot and Trust links reach their
pages and which says, exactly once on the page, that everyone shown is a fictional demo profile. Each state gets an
axe pass (WCAG 2.1 A and AA).

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import datetime
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(HERE, "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
# A Wednesday at 4:30 PM in New York, like e2e.py, so the run doesn't depend on when it happens.
T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
WIDTHS = [(390, 844), (1280, 800)]

SITE = ["/", "/how-it-works", "/features", "/who-its-for", "/privacy", "/pilot"]
NOTICE = "Everyone shown is a fictional demo profile."
FACTS = ["Elder decides who sees what", "Every view is logged", "Works on the phone you have", "Made for older eyes"]
QUESTIONS = ["Who can see Elder's information?", "Which phones does it work on?", "What does SOS do?",
             "Can a Caregiver from a home care agency join?", "What does it cost?"]
FOOTER_LINKS = [("Product", "Features", "/features"), ("Product", "How it works", "/how-it-works"), ("Product", "Who it's for", "/who-its-for"),
                ("Pilot", "Join the pilot", "/pilot"), ("Pilot", "Try the demo", "/app"), ("Trust", "Privacy", "/privacy")]
PENDING = "Price shared before launch"
LARGE = 1.22  # the homepage's Larger text scale (--hs in home.css)

# The Care teams price is one constant in pricing.ts. Read it, so the test and the page can't drift apart.
PRICING = open(os.path.join(HERE, "..", "..", "src", "pages", "site", "pricing.ts")).read()
_m = re.search(r'export const CARE_TEAMS_PRICE: string \| null = (?:null|"([^"]*)")', PRICING)
assert _m, "CARE_TEAMS_PRICE is missing from src/pages/site/pricing.ts"
CARE_PRICE = (_m.group(1) or "").strip() or None

errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-website-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(T0)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def size(w, h):
        pg.set_viewport_size({"width": w, "height": h})

    def go(path):
        pg.goto("about:blank")
        pg.goto(B + path)
        pg.locator("footer.lp-footer").wait_for()

    def axe(label, within="document"):
        """axe on the whole page, or only inside one element (a CSS selector) when the rest isn't this story's."""
        pg.wait_for_timeout(400)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run({within}, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def no_sideways_scroll(where):
        w = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert w <= 1, f"{where} scrolls sideways by {w}px"

    def font_px(locator):
        return float(locator.evaluate("el => parseFloat(getComputedStyle(el).fontSize)"))

    # AC5: the hero is exactly as it was, minus the demo note, which the footer now carries.
    def hero_unchanged(w, h):
        def run():
            size(w, h); go("/")
            hero = pg.locator("section.home-hero")
            expect(hero.get_by_role("heading", level=1)).to_contain_text("Care that comes")
            expect(hero.get_by_role("heading", level=1)).to_contain_text("full circle.")
            expect(hero.get_by_text("Now in private pilot")).to_be_visible()
            expect(hero.get_by_text("Elder decides who sees what. Everyone else sees exactly what they need to help.")).to_be_visible()
            expect(hero.get_by_role("link", name="Try the demo")).to_have_attribute("href", "#/app")
            expect(hero.get_by_role("link", name="See how it works")).to_have_attribute("href", "#/how-it-works")
            for t in ["Designed to HIPAA standards", "Elder-controlled sharing", "Every view logged"]:
                expect(hero.get_by_role("listitem").filter(has_text=t)).to_be_visible()
            # Sprint 62, CC-576: every homepage picture's description ends with "(demo data)".
            expect(hero.locator("figure.home-ringfig")).to_have_attribute("aria-label", re.compile(r"Three of four are closed\. \(demo data\)$"))
            expect(hero.locator(".home-big")).to_have_text("3 of 4")
            expect(hero.locator(".home-ring svg.dr").first).to_have_attribute("width", "520")
            expect(hero.get_by_text("fictional demo profile")).to_have_count(0)
        return run

    # AC1: four plain facts right after the hero.
    def facts_after_hero(w, h):
        def run():
            size(w, h); go("/")
            assert pg.locator("section.home-hero + section.home-facts").count() == 1, "the facts don't come straight after the hero"
            facts = pg.get_by_role("region", name="What you can count on")
            facts.scroll_into_view_if_needed()
            expect(facts).to_be_visible()
            box = facts.bounding_box()
            hero_box = pg.locator("section.home-hero").bounding_box()
            assert box["y"] >= hero_box["y"] + hero_box["height"] - 1, "the facts overlap the hero"
            items = facts.get_by_role("listitem")
            expect(items).to_have_count(4)
            for i, t in enumerate(FACTS):
                expect(items.nth(i).get_by_role("heading", level=3)).to_have_text(t)
                expect(items.nth(i).locator("p")).to_have_text(re.compile(r"^[A-Z].{20,}\.$"))
                expect(items.nth(i).locator("svg")).to_have_attribute("aria-hidden", "true")
            tops = [items.nth(i).bounding_box()["y"] for i in range(4)]
            if w >= 1000:
                assert max(tops) - min(tops) < 2, f"at {w}px the four facts should share one row: {tops}"
            else:
                assert tops == sorted(tops) and tops[3] > tops[0], f"at {w}px the facts should stack: {tops}"
            for bad in ["HIPAA", "certified", "compliant"]:
                expect(facts).not_to_contain_text(bad)
            no_sideways_scroll(f"homepage at {w}px")
        return run

    # AC2: Family is $0 during the pilot; Care teams shows the placeholder until the Product Owner sets a price.
    def plans(w, h):
        def run():
            size(w, h); go("/")
            sec = pg.get_by_role("region", name="Free while we're in pilot.")
            sec.scroll_into_view_if_needed()
            expect(sec.get_by_role("article")).to_have_count(2)
            family = pg.get_by_role("article", name="Family", exact=True)
            care = pg.get_by_role("article", name="Care teams", exact=True)
            expect(family).to_contain_text("$0 during the pilot")
            if CARE_PRICE is None:
                expect(care).to_contain_text(PENDING)
            else:
                expect(care).to_contain_text(CARE_PRICE)
                expect(care).not_to_contain_text(PENDING)
            text = sec.inner_text()
            amounts = re.findall(r"\$\s?\d+(?:[.,]\d+)*", text)
            if CARE_PRICE is None:
                assert amounts == ["$0"], f"the plans show amounts nobody set: {amounts}"
            for bad in ["trial", "discount", "% off", "free for life", "HIPAA", "certified"]:
                assert bad.lower() not in text.lower(), f"the plans promise \"{bad}\""
            # Each plan lists what it includes and leads to the pilot page.
            expect(family.get_by_role("listitem")).to_have_count(3)
            expect(care.get_by_role("listitem")).to_have_count(3)
            expect(care.get_by_role("link", name="Ask about the pilot")).to_have_attribute("href", "#/pilot")
            family.get_by_role("link", name="Join the pilot").click()
            expect(pg).to_have_url(B + "/pilot")
            expect(pg.get_by_role("heading", level=1)).to_be_visible()
        return run

    # AC3: the questions open and close from the keyboard, and the SOS answer says to call 911.
    def questions_keyboard(w, h):
        def run():
            size(w, h); go("/")
            qa = pg.get_by_role("region", name="Questions families ask first.")
            buttons = qa.get_by_role("button")
            expect(buttons).to_have_count(len(QUESTIONS))
            for i, q in enumerate(QUESTIONS):
                expect(buttons.nth(i)).to_have_accessible_name(q)
            expect(buttons.nth(0)).to_have_attribute("aria-expanded", "true")
            sos = qa.get_by_role("button", name="What does SOS do?")
            answer = pg.locator("#" + sos.get_attribute("aria-controls"))
            expect(sos).to_have_attribute("aria-expanded", "false")
            expect(answer).to_be_hidden()
            # Tab in from the question before it: the closed answer between them takes no stop.
            qa.get_by_role("button", name=QUESTIONS[1]).focus()
            pg.keyboard.press("Tab")
            expect(sos).to_be_focused()
            ring = pg.evaluate("() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, parseFloat(s.outlineWidth)]; }")
            assert ring[0] != "none" and ring[1] >= 2, f"the focused question has no visible focus ring: {ring}"
            pg.keyboard.press("Enter")
            expect(sos).to_have_attribute("aria-expanded", "true")
            expect(answer).to_be_visible()
            expect(answer).to_contain_text("SOS does not replace calling 911. In an emergency, call 911.")
            pg.keyboard.press("Space")
            expect(sos).to_have_attribute("aria-expanded", "false")
            expect(answer).to_be_hidden()
            pg.keyboard.press("Space")
            expect(sos).to_have_attribute("aria-expanded", "true")
            pg.keyboard.press("Enter")
            expect(sos).to_have_attribute("aria-expanded", "false")
            expect(sos).to_be_focused()
            # Open every answer: each says something, and the page still reads well and fits.
            for i in range(len(QUESTIONS)):
                if buttons.nth(i).get_attribute("aria-expanded") != "true":
                    buttons.nth(i).click()
                panel = pg.locator("#" + buttons.nth(i).get_attribute("aria-controls"))
                expect(panel).to_be_visible()
                expect(panel).not_to_be_empty()
            expect(qa).to_contain_text("Only during their shifts", ignore_case=True)
            expect(qa).to_contain_text("iPhone and Android")
            expect(qa).to_contain_text("the Family plan is $0")
            no_sideways_scroll(f"homepage with every answer open at {w}px")
            axe(f"Homepage with every answer open ({w}px)")
        return run

    # AC4: every website page ends with the footer, which names the demo profiles exactly once on the page.
    def footer_on_every_page(w, h):
        def run():
            size(w, h)
            for path in SITE:
                go(path)
                where = f"{path} at {w}px"
                footer = pg.get_by_role("contentinfo")
                expect(footer).to_have_count(1)
                last = pg.evaluate("() => { const f = document.querySelector('footer.lp-footer'); return !!f && f.parentElement.lastElementChild === f; }")
                assert last, f"{where}: the footer isn't the end of the page"
                expect(pg.get_by_text(NOTICE)).to_have_count(1)
                expect(footer.get_by_text(NOTICE, exact=True)).to_be_visible()
                nav = footer.get_by_role("navigation", name="Footer")
                for col, label, to in FOOTER_LINKS:
                    expect(nav.get_by_role("list", name=col).get_by_role("link", name=label, exact=True)).to_have_attribute("href", "#" + to)
                expect(footer.get_by_role("link", name="Circle Care", exact=True)).to_have_attribute("href", "#/")
                no_sideways_scroll(where)
                if w == 390:
                    axe(f"{path} footer at {w}px", "'footer.lp-footer'")
        return run

    def footer_links_reach_pages(w, h):
        def run():
            size(w, h)
            for col, label, to in FOOTER_LINKS:
                go("/")
                link = pg.get_by_role("contentinfo").get_by_role("list", name=col).get_by_role("link", name=label, exact=True)
                link.scroll_into_view_if_needed()
                link.click()
                expect(pg).to_have_url(B + to)
                if to != "/app":  # the demo's start page belongs to the app; its address is the check here
                    expect(pg.get_by_role("heading", level=1)).to_be_visible()
                    expect(pg.get_by_role("contentinfo").get_by_text(NOTICE)).to_have_count(1)
            go("/privacy")
            pg.get_by_role("contentinfo").get_by_role("link", name="Circle Care", exact=True).click()
            expect(pg).to_have_url(B + "/")
            expect(pg.get_by_role("heading", level=1)).to_contain_text("Care that comes")
        return run

    # The new sections grow with the homepage's Larger text toggle, and fit at 320 px.
    def larger_text_and_narrow():
        size(390, 844); go("/")
        title = pg.locator(".home-fact-title").first
        answer = pg.locator(".home-qa-a:not([hidden]) p").first
        before = font_px(title), font_px(answer)
        pg.get_by_role("button", name="Larger text").click()
        expect(pg.get_by_role("button", name="Standard text")).to_have_attribute("aria-pressed", "true")
        after = font_px(title), font_px(answer)
        for a, z in zip(before, after):
            assert abs(z - a * LARGE) < 0.6, f"Larger text should scale the new sections by {LARGE}: {a}px became {z}px"
        no_sideways_scroll("homepage with Larger text at 390px")
        axe("Homepage with Larger text (390px)")
        pg.get_by_role("button", name="Standard text").click()
        size(320, 640); go("/")
        no_sideways_scroll("homepage at 320px")
        footer = pg.get_by_role("contentinfo")
        footer.scroll_into_view_if_needed()
        for col, label, to in FOOTER_LINKS:
            box = footer.get_by_role("list", name=col).get_by_role("link", name=label, exact=True).bounding_box()
            assert box["x"] >= 0 and box["x"] + box["width"] <= 321, f"{label} runs off a 320px screen"
            assert box["height"] >= 43.5, f"{label} is {box['height']}px tall; footer links should be easy to tap"

    for w, h in WIDTHS:
        step(f"AC5 the Full Circle hero is unchanged ({w}px)", hero_unchanged(w, h))
        step(f"AC1 four plain facts come straight after the hero ({w}px)", facts_after_hero(w, h))
        step(f"AC2 Family is $0 during the pilot; Care teams shows its price or the placeholder ({w}px)", plans(w, h))
        step(f"AC3 the questions open and close from the keyboard; SOS says to call 911 ({w}px)", questions_keyboard(w, h))
        step(f"AC4 every website page ends with the footer and names the demo profiles once ({w}px)", footer_on_every_page(w, h))
        step(f"AC4 the footer's Product, Pilot and Trust links reach their pages ({w}px)", footer_links_reach_pages(w, h))
    step("The new sections follow Larger text and fit at 320px", larger_text_and_narrow)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
