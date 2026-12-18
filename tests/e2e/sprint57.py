"""Sprint 57: browser tests for Know Where Things Are.

Everyday aids (CC-505, CC-506), where papers are kept (CC-528, CC-529), past evening recaps (CC-526, CC-527) and the
homepage "Is this for me?" and week stories (CC-534, CC-535). Empty-state examples (CC-536) are covered by
src/__tests__/sprint57-ui.test.tsx, since the demo's seeded lists are never empty. The rules behind each one are in
src/__tests__/sprint57-data.test.ts; this file checks that people can use the screens and that each one passes axe.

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
# Thursday Dec 17 2026, 10:00 AM Pacific.
THURSDAY = datetime.datetime(2026, 12, 17, 10, 0, tzinfo=PT)

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s57-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)
        print("      " + " | ".join(str(e).splitlines()[1:6])[:600], flush=True)
        try: print("      main: " + pg.locator("main").first.aria_snapshot()[:1500].replace("\n", " / "), flush=True)
        except Exception: pass


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(THURSDAY)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def signin(persona):
        go(f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913")
            pg.get_by_role("button", name="Sign in").click()
        pg.wait_for_url(f"**/app/{persona}", timeout=5000)
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def toast(text):
        expect(pg.get_by_text(text, exact=False).first).to_be_visible(timeout=4000)

    def heading(text):
        expect(pg.get_by_role("heading", level=1, name=text)).to_be_visible(timeout=6000)

    def aids_list():
        return pg.get_by_role("list", name="Everyday aids")

    # ---------------- CC-505, CC-506: everyday aids ----------------

    def elder_aids():
        signin("elder")
        go("/app/elder/aids")
        heading("My everyday aids")
        lst = aids_list()
        expect(lst).to_contain_text("Reading glasses")
        expect(lst).to_contain_text("Walking cane")
        axe("Everyday aids, Elder")
        pg.get_by_label("What is it?").fill("Pill organiser")
        pg.get_by_label("Where is it kept?").fill("Kitchen counter, by the kettle")
        pg.get_by_role("button", name="Add aid").click()
        toast("Pill organiser added")
        expect(lst).to_contain_text("Pill organiser")
        row = lst.locator("li").filter(has_text="Pill organiser")
        row.get_by_role("button", name="Hide from circle").click()
        toast("now shows only to you and Guardian")
        expect(row).to_contain_text("Only Elder and Guardian")

    step("CC-505 Elder adds an everyday aid and hides it from the circle", elder_aids)

    def guardian_reminder():
        signin("guardian")
        go("/app/guardian/aids")
        heading("Elder's everyday aids")
        lst = aids_list()
        expect(lst).to_contain_text("Walking cane")
        row = lst.locator("li").filter(has_text="Reading glasses")
        row.get_by_role("button", name="Set reminder").click()
        form = pg.get_by_role("form", name="Reminder for Reading glasses")
        form.get_by_label("Every how many days?").fill("14")
        axe("Reminder form for an aid")
        form.get_by_role("button", name="Save reminder").click()
        toast("Reminder set")
        expect(row).to_contain_text("Every 14 days")

    step("CC-506 Guardian sets a reminder rhythm on an aid", guardian_reminder)

    def family_aids():
        signin("family")
        go("/app/family/aids")
        heading("Elder's everyday aids")
        lst = aids_list()
        expect(lst).to_contain_text("Reading glasses")
        expect(lst).not_to_contain_text("Walking cane")
        axe("Everyday aids, Family")

    step("CC-505 Family does not see an aid Elder hid", family_aids)

    # ---------------- CC-528, CC-529: where papers are kept ----------------

    def elder_papers():
        signin("elder")
        go("/app/elder/papers")
        heading("Where papers are kept")
        axe("Where papers are kept, Elder")
        where = pg.get_by_label("Where is it kept?")
        where.fill("Card number 4111 2222 3333")
        expect(pg.locator(".s57-warn")).to_be_visible()
        where.fill("Grey folder, top drawer of the desk")
        expect(pg.locator(".s57-warn")).to_have_count(0)
        pg.get_by_role("button", name="Add", exact=True).click()
        toast("Only Guardian sees it until you change it")
        lst = pg.get_by_role("list", name="Where papers are kept")
        expect(lst).to_contain_text("Grey folder, top drawer of the desk")

    step("CC-528 Elder adds where a paper is kept, and numbers get a warning", elder_papers)

    def guardian_papers():
        signin("guardian")
        go("/app/guardian/papers")
        heading("Where papers are kept")
        locked = pg.get_by_role("radiogroup").filter(has=pg.locator("button[disabled]"))
        expect(locked.first).to_be_visible()
        expect(pg.get_by_text("Elder chose this, so it stays as she set it.").first).to_be_visible()
        axe("Where papers are kept, Guardian")

    step("CC-529 Guardian cannot change who sees a paper Elder set", guardian_papers)

    def family_papers():
        signin("family")
        go("/app/family/papers")
        heading("Where papers are kept")
        main = pg.locator("main")
        expect(main).to_contain_text("Shared with the whole circle")
        expect(main).not_to_contain_text("hall safe")
        expect(pg.get_by_role("button", name="Add", exact=True)).to_have_count(0)
        axe("Where papers are kept, Family")

    step("CC-529 Family sees only papers shared with the circle", family_papers)

    # ---------------- CC-526, CC-527: past evening recaps ----------------

    def past_recaps():
        signin("guardian")
        go("/app/guardian/recaps")
        heading("Past recaps")
        art = pg.locator("article.s57-recap")
        expect(art).to_contain_text("Doses")
        axe("Past recaps, yesterday")
        btn = pg.get_by_role("button", name=re.compile("Add to visit prep|On visit prep"))
        if btn.is_enabled():
            btn.click()
            toast("Added to visit prep")
            expect(pg.get_by_role("button", name="On visit prep")).to_be_visible()
        else:
            expect(pg.locator("#s57-visit-note")).to_be_visible()
        go("/app/guardian/recaps?date=2026-12-13")
        expect(pg.get_by_role("status").filter(has_text="No recap for this day")).to_be_visible()
        axe("Past recaps, a day with none")

    step("CC-526 CC-527 Guardian opens a past recap and adds it to visit prep", past_recaps)

    # ---------------- CC-534, CC-535: homepage ----------------

    def for_me():
        go("/")
        sec = pg.locator("#for-me")
        sec.scroll_into_view_if_needed()
        sec.get_by_role("button", name="Is this for me?").click()
        expect(sec).to_contain_text("Question 1 of 3")
        axe("Is this for me, first question")
        sec.get_by_role("button", name="For my parent or a relative").click()
        sec.get_by_role("button", name="I make most of the decisions").click()
        sec.get_by_role("button", name="Keeping everyone in step").click()
        pg.wait_for_url(re.compile(r".*/app\?role=guardian.*"), timeout=6000)
        explore = pg.get_by_role("button", name=re.compile("^Explore as"))
        expect(explore).to_be_visible(timeout=6000)
        axe("Role tour opened on the matched role")
        explore.click()
        pg.wait_for_url(re.compile(r".*/app/(sign-in/)?guardian.*"), timeout=6000)

    step("CC-534 Three answers open the demo as Guardian with the role tour", for_me)

    def week_stories():
        go("/")
        sec = pg.locator("#week")
        sec.scroll_into_view_if_needed()
        expect(sec.get_by_role("link", name=re.compile("^See it in the demo as"))).to_have_count(3)
        expect(sec.get_by_text("Dummy profile demo").first).to_be_visible()
        axe("Homepage with the week stories")

    step("CC-535 The homepage shows three week stories, each linked to the demo", week_stories)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
