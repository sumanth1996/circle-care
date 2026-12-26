"""Sprint 62: browser tests for the Front Door, Reminders, Spanish and the Printed Hand-off.

The homepage's one Try the demo button in four places and its small copy in the header once the hero has scrolled
away, never both (CC-571, CC-572); How it works with See it (CC-573, CC-574); the promise under the headline (CC-575);
the Demo data tag on every picture (CC-576); Watch 60 seconds as a dialog that Escape closes, or a still with three
captions when motion is reduced (CC-581, CC-582); the Language switch and the Spanish homepage, remembered, with the app
still English (CC-584, CC-585); the keyboard order (CC-586); "Want a reminder for this?" after planning a visit, and the
Ask about reminders switch (CC-577, CC-578); and today's hand-off, printed with no menus (CC-579, CC-580). Every person
is a clearly labelled dummy profile. The rules behind each one are in src/__tests__/sprint62-data.test.ts and
sprint62-ui.test.tsx; this file checks that people can use the screens and that each passes axe. Kept lean: one
scenario per story group, short waits only.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import datetime
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:4173")
B = BASE + "/#"
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
PT = datetime.timezone(datetime.timedelta(hours=-8))
# Monday Dec 21 2026, 10:00 AM Pacific.
MONDAY = datetime.datetime(2026, 12, 21, 10, 0, tzinfo=PT)
NETWORK = ("Failed to fetch", "ERR_INTERNET_DISCONNECTED", "NetworkError", "Failed to load resource", "unsplash", "build-facts")
PROMISE = "The Elder decides who sees what. The family closes the day together."
ASK = "Want a reminder for this?"

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s62-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)
        print("      " + " | ".join(str(e).splitlines()[1:6])[:600], flush=True)
        try: print("      main: " + pg.locator("main").first.aria_snapshot()[:1500].replace("\n", " / "), flush=True)
        except Exception: pass


def page_errors(p):
    p.on("pageerror", lambda e: errs.append(str(e)) if not any(n in str(e) for n in NETWORK) else None)
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" and not any(n in m.text for n in NETWORK) else None)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    opts = dict(timezone_id="America/Los_Angeles", locale="en-US", bypass_csp=True)  # bypass_csp only so axe can be injected
    ctx = b.new_context(viewport={"width": 390, "height": 844}, reduced_motion="no-preference", **opts)
    # window.print opens a dialog in a real browser; here it only counts, as in sprint58.py, so the test can see it.
    ctx.add_init_script("window.print = () => { window.__printed = (window.__printed || 0) + 1; };")
    pg = ctx.new_page()
    pg.clock.set_system_time(MONDAY)
    page_errors(pg)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label, page=None):
        q = page or pg
        q.wait_for_timeout(400)
        q.add_script_tag(path=AXE)
        v = q.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def skip_guide():
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def code_step():
        pg.get_by_role("button", name="Continue").click()
        pg.get_by_label("6-digit code").fill("482913")
        pg.get_by_role("button", name="Sign in").click()

    def toast(text):
        expect(pg.locator(".toast")).to_contain_text(text, timeout=4000)

    def heading(text, level=1):
        expect(pg.get_by_role("heading", level=level, name=text, exact=True)).to_be_visible(timeout=6000)

    def home_title(words):
        # The headline has a line break in it, so its words are checked, not its exact name.
        expect(pg.locator("#home-title")).to_contain_text(words, timeout=6000)

    # ---------------- CC-571 – CC-576, CC-586: the front door ----------------

    def front_door():
        go("/")
        home_title("full circle.")
        hero = pg.locator("section.home-hero")
        # CC-575: the promise is the next thing after the headline.
        expect(hero.locator("h1 + p")).to_have_text(PROMISE)
        # CC-571: the same button in the hero, after the role views, at the close and in the footer.
        demo = pg.locator('main a.hbtn.dark[href="#/app"], footer a.hbtn.dark[href="#/app"]')
        expect(demo).to_have_count(4)
        expect(demo).to_have_text(["Try the demo"] * 4)
        expect(pg.locator("section#views + .s62-demo-row").get_by_role("link", name="Try the demo", exact=True)).to_have_count(1)
        # CC-572: the header copy shows only once the hero has scrolled away, and goes when it's back.
        head = pg.locator("nav.lp-nav [data-testid=header-demo]")
        expect(head).to_have_count(0)
        pg.locator("#views-title").scroll_into_view_if_needed()
        expect(head.get_by_role("link", name="Try the demo", exact=True)).to_be_visible()
        expect(hero.get_by_role("link", name="Try the demo", exact=True)).not_to_be_in_viewport()
        pg.evaluate("window.scrollTo(0, 0)")
        expect(head).to_have_count(0)
        # CC-573: three numbered cards, each with See it.
        how = pg.get_by_role("region", name="How it works", exact=True)
        expect(how.get_by_role("listitem")).to_have_count(3)
        expect(how.get_by_role("heading", level=3)).to_have_text(["Start a circle", "Elder chooses who sees what", "Close the day together"])
        expect(how.get_by_role("link", name="See it", exact=True)).to_have_count(3)
        # CC-576: every picture carries the tag and ends its description with (demo data).
        pics = pg.locator("main [role=img][data-demo-image]")
        n = pics.count()
        assert n >= 4, f"only {n} pictures"
        for i in range(n):
            expect(pics.nth(i)).to_have_attribute("aria-label", re.compile(r" \(demo data\)$"))
            expect(pics.nth(i).locator(".s62-demo-tag")).to_have_text("Demo data")
        expect(pg.locator("main [role=img]:not([data-demo-image])")).to_have_count(0)
        # CC-583: the note before the footer, with its link.
        why = pg.get_by_role("region", name="Why I built this", exact=True)
        expect(why).to_contain_text("Sumanth, Product Owner")
        expect(why.get_by_role("link", name="Read the case study", exact=True)).to_have_attribute("href", "#/case-study")  # Sprint 66: on this site
        # CC-586: the footer links to the accessibility statement.
        expect(pg.get_by_role("contentinfo").get_by_role("link", name="Accessibility", exact=True)).to_have_attribute("href", "#/accessibility")
        axe("Homepage with the front door")

    step("CC-571 – CC-576 One Try the demo in four places, the header copy only past the hero, How it works, the promise and Demo data tags", front_door)

    def keyboard():
        go("/")
        home_title("full circle.")
        seen = []
        for _ in range(16):
            pg.keyboard.press("Tab")
            seen.append(pg.evaluate("""() => { const e = document.activeElement; const s = getComputedStyle(e);
              return [(e.tagName === 'SELECT' ? e.id : (e.getAttribute('aria-label') || e.innerText || e.id || '')).replace(/\\s+/g, ' ').trim(), s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2]; }"""))
        names = [n for n, _ in seen]
        assert names[0] == "Skip to content", names
        for want in ["home-lang", "Larger text", "Try the demo", "See how it works", "Watch 60 seconds"]:
            assert any(want in n for n in names), f"{want} not reached by Tab: {names}"
        assert names.index("home-lang") < [i for i, n in enumerate(names) if "Larger text" in n][0] < names.index("Try the demo"), names
        assert all(ring for _, ring in seen[1:]), f"a focused control has no visible ring: {seen}"

    step("CC-586 Tab reaches the skip link, Language, Larger text, Try the demo, See how it works and Watch in reading order, each with a ring", keyboard)

    # ---------------- CC-581, CC-582: Watch 60 seconds, or a still ----------------

    def walkthrough():
        go("/")
        watch = pg.get_by_role("button", name="Watch 60 seconds", exact=True)
        watch.click()
        dlg = pg.get_by_role("dialog", name="A Guardian's day, in 60 seconds")
        expect(dlg).to_be_visible()
        play = dlg.get_by_role("button", name="Play", exact=True)
        expect(play).to_be_focused()
        expect(dlg.locator(".s62-wt-cap")).to_contain_text("Elder taps I'm OK")
        expect(dlg.locator(".s62-demo-tag")).to_have_text("Demo data")
        expect(dlg.get_by_text("Scene 1 of 6")).to_be_visible()
        axe("Watch 60 seconds, open")
        play.click()
        expect(dlg.get_by_role("button", name="Pause", exact=True)).to_be_visible()
        dlg.get_by_role("button", name="Pause", exact=True).click()
        expect(dlg.get_by_role("button", name="Play", exact=True)).to_be_focused()
        pg.keyboard.press("Escape")
        expect(dlg).to_have_count(0)
        expect(watch).to_be_focused()

    step("CC-581 Watch 60 seconds opens a captioned dialog that waits for Play, pauses, and Escape returns focus to Watch", walkthrough)

    def still():
        rm = b.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce", **opts)
        q = rm.new_page()
        page_errors(q)
        q.goto(B + "/")
        hero = q.locator("section.home-hero")
        expect(hero.get_by_role("heading", level=1)).to_contain_text("full circle.")
        expect(hero.get_by_role("button", name="Watch 60 seconds")).to_have_count(0)
        st = hero.locator("[data-testid=walkthrough-still]")
        expect(st.locator("[role=img]")).to_have_attribute("aria-label", re.compile(r"\(demo data\)$"))
        expect(st.locator(".s62-demo-tag")).to_have_text("Demo data")
        expect(st.locator("ol > li")).to_have_count(3)
        axe("Homepage with motion reduced", q)
        rm.close()

    step("CC-582 With motion reduced, a still picture and three captions take the Watch button's place", still)

    # ---------------- CC-584, CC-585: Español ----------------

    def spanish():
        go("/")
        pick = pg.get_by_label("Language", exact=True)
        expect(pick).to_have_value("en")
        pick.select_option("es")
        expect(pg.locator("html")).to_have_attribute("lang", "es")
        home_title("cierra el círculo.")
        hero = pg.locator("section.home-hero")
        expect(hero.locator("h1 + p")).to_have_text("La persona mayor decide quién ve qué. La familia cierra el día unida.")
        expect(hero.get_by_role("link", name="Probar la demo", exact=True)).to_be_visible()
        expect(pg.locator("#home-lang-note")).to_have_text("Solo la página de inicio está traducida.")
        expect(pg.locator("main [role=img]").first).to_have_attribute("aria-label", re.compile(r"\(datos de demostración\)$"))
        assert pg.evaluate("localStorage.getItem('cc-home-lang')") == "es"
        axe("Homepage in Spanish")
        go("/")
        home_title("cierra el círculo.")
        hero.get_by_role("link", name="Probar la demo", exact=True).click()
        pg.wait_for_url("**/#/app", timeout=5000)
        expect(pg.locator("html")).to_have_attribute("lang", "en")
        expect(pg.get_by_role("button", name=re.compile("guided demo"))).to_be_visible()
        go("/")
        pg.get_by_label("Idioma", exact=True).select_option("en")
        home_title("full circle.")
        expect(pg.locator("html")).to_have_attribute("lang", "en")

    step("CC-584 CC-585 Español shows the Spanish homepage, sets lang, is remembered, and the app stays English", spanish)

    # ---------------- CC-688: the Spanish wording fixes, on small and large screens ----------------

    def spanish_fits():
        c = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", **opts)
        # As on the live site, where the header also has a sign-in link: this copy has no server, so its two answers stand in.
        c.route("**/api/config", lambda r: r.fulfill(json={"env": "staging", "testData": True, "paymentProvider": "simulated", "achFeeCents": 0}))
        c.route("**/api/me", lambda r: r.fulfill(status=401, json={"error": "Sign in first"}))
        c.add_init_script("localStorage.setItem('cc-home-lang', 'es')")
        q = c.new_page()
        for width in (1440, 1024, 390, 320):
            q.set_viewport_size({"width": width, "height": 900})
            q.goto("about:blank"); q.goto(B + "/")
            expect(q.get_by_text("Hoy no hay pendientes para el tutor legal").first).to_be_attached()
            q.evaluate("document.getElementById('views').scrollIntoView()")
            expect(q.get_by_test_id("header-demo")).to_be_visible()
            wide = q.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert wide <= 0, f"{width}px: the page scrolls sideways by {wide}px"
            if width >= 1024:
                nav = q.locator(".lp-links")
                expect(nav.get_by_role("link", name="Programa piloto", exact=True)).to_be_visible()
                expect(q.locator(".lp-signin")).to_have_text("Entrar")
                rows = q.evaluate("""() => {
                    const mid = (e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); };
                    const parts = [...document.querySelector('.lp-nav-inner').children, ...document.querySelectorAll('.lp-links a')];
                    return parts.filter((e) => e.getClientRects().length).map((e) => [e.textContent.trim().slice(0, 24), mid(e), Math.round(e.getBoundingClientRect().height)]);
                }""")
                mids = [m for _, m, _ in rows]
                assert max(mids) - min(mids) <= 4, f"{width}px: the header isn't on one row: {rows}"
                links = [h for name, _, h in rows if name in ("Cómo funciona", "Para quién es", "Programa piloto")]
                assert len(links) == 3 and max(links) <= 30, f"{width}px: a menu link wraps: {rows}"
            q.screenshot(path=f"{OUT}/s66-es-{width}.png", full_page=True)
        c.close()

    step("CC-688 The Spanish header stays on one row at 1440 and 1024 px, and nothing scrolls sideways down to 320 px", spanish_fits)

    # ---------------- CC-574: See it ----------------

    def see_it():
        go("/")
        how = pg.get_by_role("region", name="How it works", exact=True)
        how.get_by_role("listitem").nth(2).get_by_role("link", name="See it", exact=True).click()
        pg.wait_for_url("**/app/sign-in/guardian", timeout=6000)
        code_step()
        pg.wait_for_url("**/app/guardian", timeout=6000)
        skip_guide()
        expect(pg.locator(".g-day-ring")).to_be_visible()

    step("CC-574 See it on Close the day together signs in as the dummy Guardian and opens her day ring", see_it)

    # ---------------- CC-577, CC-578: a reminder for a new visit ----------------

    def plan_visit():
        pg.get_by_role("button", name="Plan a visit").first.click()
        form = pg.get_by_role("form", name="Plan a visit")
        form.get_by_role("button", name=re.compile(r"^Save")).click()
        toast("Visit planned")

    def reminders():
        go("/app/guardian/visits")
        heading("Who's visiting Elder")
        plan_visit()
        card = pg.get_by_test_id("reminder-ask")
        expect(card.get_by_role("heading", name=ASK, exact=True)).to_be_visible()
        expect(card).to_contain_text("alerts")
        axe("Visits with the reminder question")
        card.get_by_role("button", name="Not now", exact=True).click()
        expect(card).to_have_count(0)
        plan_visit()
        card.get_by_role("button", name="Yes, remind me", exact=True).click()
        toast("Reminder set")
        expect(card).to_have_count(0)
        go("/app/guardian/settings")
        sw = pg.get_by_role("switch", name="Ask about reminders")
        expect(sw).to_be_checked()
        sw.click()
        toast("We won't ask about reminders")
        pg.wait_for_timeout(600)  # the demo saves its state a moment after a change
        go("/app/guardian/visits")
        plan_visit()
        pg.wait_for_timeout(400)
        expect(card).to_have_count(0)

    step("CC-577 CC-578 After planning a visit: Not now and Yes, remind me; with the switch off, no question", reminders)

    # ---------------- CC-579, CC-580: today's hand-off, printed ----------------

    def printed():
        go("/app/guardian/schedule")
        pg.locator("main").get_by_role("link", name="Print today's hand-off", exact=True).click()
        heading("Today's hand-off")
        sheet = pg.get_by_test_id("handoff-sheet")
        expect(sheet.locator(".s62-sheet-tag")).to_have_text("Demo data")
        expect(sheet.get_by_role("heading", level=2)).to_have_text(["Who is next", "Open tasks", "What to know"])
        axe("Today's hand-off")
        pg.evaluate("window.__printed = 0")
        pg.get_by_role("button", name="Print", exact=True).click()
        pg.wait_for_function("window.__printed === 1", timeout=4000)
        pg.set_viewport_size({"width": 816, "height": 1056})  # a letter page at 96 dpi
        pg.emulate_media(media="print")
        expect(pg.get_by_role("button", name="Print", exact=True)).to_be_hidden()
        chrome = pg.locator(".app-side, .tabbar, .app-top, .dt-strip, .no-print")
        for i in range(chrome.count()):
            expect(chrome.nth(i)).to_be_hidden()
        h = pg.evaluate("document.querySelector('[data-testid=handoff-sheet]').getBoundingClientRect().height")
        assert h < 1056 - 2 * 53, f"the sheet is {h}px tall, more than one letter page"
        pg.emulate_media(media="screen")
        pg.set_viewport_size({"width": 390, "height": 844})

    step("CC-579 CC-580 Print today's hand-off shows the sheet with Demo data, prints once, and on paper has no menus or buttons", printed)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
