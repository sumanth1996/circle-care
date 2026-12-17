"""Sprint 54 "House Notes, Welcome Guide & Life Story": browser tests for the screens added in Sprint 54.

House notes with a Family-only note, Elder's life story, the care binder Elder approves before it prints, Guardian's
welcome note and the guide a new member sees, and the key info review on Guardian's Home. The rules behind each one
(and visit trends, who fits a help ask and restoring a note version) are covered in src/__tests__/sprint54-data.test.ts;
this file checks that people can use the screens and that each one passes axe.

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
WEDNESDAY = datetime.datetime(2026, 12, 17, 10, 0, tzinfo=PT)

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s54-fail-{len(results)}.png", full_page=True)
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
    pg.clock.set_system_time(WEDNESDAY)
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

    # ---------------- CC-413, CC-414: house notes ----------------

    def house_notes():
        signin("guardian")
        go("/app/guardian/house-notes")
        heading("House notes")
        pg.locator("#hn-new-room").select_option("kitchen")
        pg.get_by_label("The note").fill("The good scissors live in the drawer by the sink.")
        pg.get_by_role("checkbox", name=re.compile("Family only")).check()
        pg.get_by_role("button", name="Add note").click()
        toast("House note added")
        expect(pg.get_by_text("The good scissors live in the drawer by the sink.")).to_be_visible()
        axe("House notes, Guardian")
        signin("caregiver")
        go("/app/caregiver/house-notes")
        heading("House notes")
        expect(pg.get_by_text("The toaster lever sticks", exact=False)).to_be_visible()
        expect(pg.get_by_text("The good scissors", exact=False)).to_have_count(0)
        axe("House notes, Caregiver")

    step("CC-413, CC-414 Guardian adds a Family-only house note; Caregiver doesn't see it", house_notes)

    # ---------------- CC-371: life story ----------------

    def life_story():
        signin("family")
        go("/app/family/life-story")
        heading("Elder's life story")
        pg.get_by_label("Title").fill("The red bicycle")
        pg.get_by_label("The story").fill("She rode it to school every day for six years.")
        pg.get_by_role("button", name="Send to Elder").click()
        toast("Sent to Elder to approve")
        axe("Life story, Family")
        signin("elder")
        go("/app/elder/life-story")
        heading("My life story")
        card = pg.get_by_test_id(re.compile("^life-")).filter(has_text="The red bicycle")
        card.get_by_role("button", name="Approve").click()
        dlg = pg.get_by_role("dialog")
        dlg.get_by_role("checkbox").first.check()
        axe("Who sees this part")
        dlg.get_by_role("button", name="Approve and share").click()
        toast("Approved and shared")
        axe("My life story")

    step("CC-371 Family adds a part of Elder's story; Elder approves it", life_story)

    # ---------------- CC-393, CC-394: care binder ----------------

    def care_binder():
        signin("guardian")
        go("/app/guardian/binder")
        heading("Care binder")
        pg.get_by_role("button", name="Ask Elder").click()
        toast("Asked Elder")
        axe("Care binder, Guardian")
        signin("elder")
        go("/app/elder/binder")
        heading("Care binder")
        pg.get_by_role("button", name=re.compile("^Approve Contacts")).click()
        axe("Care binder, Elder")
        signin("guardian")
        go("/app/guardian/binder")
        heading("Care binder")
        expect(pg.get_by_role("button", name="Print binder")).to_be_visible()

    step("CC-393, CC-394 Guardian asks, Elder approves contacts, and the binder can print", care_binder)

    # ---------------- CC-415, CC-416: welcome note and guide ----------------

    def welcome_guide():
        signin("guardian")
        go("/app/guardian/welcome-note")
        heading("Welcome note")
        pg.get_by_label("Your welcome").fill("So glad you're here. Mom loves a crossword.")
        pg.get_by_role("button", name="Save welcome note").click()
        toast("Welcome note saved")
        pg.get_by_role("button", name="See what they see").click()
        dlg = pg.get_by_role("dialog")
        expect(dlg.get_by_text("So glad you're here.", exact=False)).to_be_visible()
        axe("Welcome guide preview")
        dlg.get_by_role("button", name="Next").click()
        dlg.get_by_role("button", name="Next").click()
        dlg.get_by_role("button", name="Finish").click()
        expect(pg.get_by_role("dialog")).to_have_count(0)

    step("CC-415, CC-416 Guardian writes a welcome note and walks the guide", welcome_guide)

    # ---------------- CC-409, CC-410: key info review ----------------

    def key_review():
        signin("guardian")
        card = pg.get_by_test_id("key-review")
        expect(card).to_be_visible(timeout=6000)
        axe("Guardian home with the key info review")
        card.get_by_role("button", name="Still correct: Emergency card").click()
        toast("marked still correct")
        expect(pg.get_by_test_id("key-review")).to_have_count(0)
        go("/app/guardian/card")
        expect(pg.get_by_text("Checked on", exact=False).first).to_be_visible()

    step("CC-409, CC-410 Guardian confirms the emergency card is still correct", key_review)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
