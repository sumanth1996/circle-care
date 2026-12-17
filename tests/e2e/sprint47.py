"""Sprint 47 "Thanks, Previews and a Steadier Site": browser tests for the screens added in Sprint 47.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint47.py

Everyone here is a fictional demo profile. Family member visited yesterday and checks in after the visit; Elder
keeps Guardian's waiting visit note private (CC-364, CC-365). Guardian thanks Family member for the groceries and
the button turns to Thanked; Family member reads both notes on their own shelf (CC-386, CC-387). Guardian ticks what
they can help with and Elder sees who can help (CC-391). Guardian notes 15 minutes on a call and sees it on My week
(CC-367). Guardian links a pharmacy from the demo directory (CC-107). Elder turns on two-step sign-in from the home
card (CC-379), shares the emergency card and finds it in the disclosure log (CC-352), and previews what Family member
sees: an action is refused with a toast and Escape leaves the preview (CC-383, CC-385). One broken screen shows the
calm error card while the menu stays, and Try again brings it back (CC-381, CC-468). The demo role switcher keeps the page
(CC-405) and the role tour closes on Escape and gives focus back (CC-404). Each screen gets an axe pass.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import datetime
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
PT = datetime.timezone(datetime.timedelta(hours=-8))
# Saturday Dec 12 2026, 10:00 AM Pacific. Family member visited yesterday afternoon; Guardian two days ago.
SATURDAY = datetime.datetime(2026, 12, 12, 10, 0, tzinfo=PT)

errs = []
results = []
# While the error-screen scenario breaks a screen on purpose, React reports that caught error to the console.
expect_break = {"on": False}


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s47-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(SATURDAY)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text and not (expect_break["on"] and "Test break" in m.text) else None)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        # Let a sheet rise or a toast drop in fully: mid-animation text is faded and fails contrast.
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

    def no_overflow(loc, label):
        bad = loc.evaluate("""el => [el, ...el.querySelectorAll('*')]
            .filter(x => x instanceof HTMLElement && x.offsetParent !== null)
            .filter(x => x.getBoundingClientRect().right > window.innerWidth + 1)
            .map(x => x.tagName + ' ' + (x.textContent || '').trim().slice(0, 40)).slice(0, 5)""")
        assert not bad, f"{label} runs off the screen: {bad}"

    def min_text(loc, px, label):
        small = loc.evaluate("""(el, px) => [el, ...el.querySelectorAll('*')]
            .filter(x => x instanceof HTMLElement && x.offsetParent !== null)
            .filter(x => [...x.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
            .filter(x => parseFloat(getComputedStyle(x).fontSize) < px - 0.01)
            .map(x => (x.textContent || '').trim().slice(0, 30) + ' ' + getComputedStyle(x).fontSize).slice(0, 5)""", px)
        assert not small, f"{label} has text under {px}px: {small}"

    def toast(text):
        expect(pg.get_by_text(text, exact=False).first).to_be_visible(timeout=4000)

    def region(name):
        return pg.get_by_role("region", name=name)

    # ---------------- CC-364, CC-365: visit check-ins ----------------

    def family_checks_in():
        signin("family")
        go("/app/family/visit-checkins")
        expect(pg.get_by_role("heading", name="Visit check-ins")).to_be_visible()
        fill = region("Check in after your visit")
        fill.get_by_role("button", name="Check in").click()
        form = pg.get_by_role("form", name=re.compile(r"^Check-in for your visit"))
        expect(form.get_by_role("button", name="Save for Elder")).to_be_disabled()
        form.get_by_role("group", name="Meals and food at home").get_by_role("button", name="All fine").click()
        form.get_by_role("group", name="Home upkeep").get_by_role("button", name="Noticed something").click()
        axe("Family member's visit check-in form")
        form.get_by_role("button", name="Save for Elder").click()
        toast("Saved. Only Elder sees it until she decides")
        expect(region("Check in after your visit")).to_have_count(0)
        expect(region("Notes you can read")).to_contain_text("Family member's visit")
        axe("Family member's visit check-ins")

    step("CC-364 Family member checks in after yesterday's visit", family_checks_in)

    def elder_decides():
        signin("elder")
        go("/app/elder")
        expect(pg.get_by_role("link", name=re.compile(r"notes from visits|A note from a visit"))).to_be_visible()
        go("/app/elder/visit-checkins")
        expect(pg.get_by_role("heading", name="Notes from visits")).to_be_visible()
        waiting = region("Waiting for your choice")
        expect(waiting.get_by_role("article")).to_have_count(2)
        axe("Elder's visit notes")
        waiting.get_by_role("article", name="Visit note from Guardian").get_by_role("button", name="Keep private").click()
        toast("Kept private")
        expect(region("Waiting for your choice").get_by_role("article")).to_have_count(1)
        expect(region("Already decided")).to_contain_text("Guardian's visit")

    step("CC-365 Elder sees both notes first and keeps Guardian's private", elder_decides)

    # ---------------- CC-386, CC-387: thanks ----------------

    def guardian_thanks():
        signin("guardian")
        go("/app/guardian/help")
        done = region("Done")
        done.get_by_role("button", name="Say thanks").click()
        sheet = pg.get_by_role("dialog", name="Say thanks to Family member")
        expect(sheet.get_by_role("radio").first).to_be_checked()
        axe("Say thanks sheet")
        sheet.get_by_role("radio", name="Thank you for being there. It means a lot.").check()
        sheet.get_by_role("button", name="Send thanks").click()
        toast("Thanks sent. Only Family member sees your note")
        expect(region("Done").get_by_role("button", name=re.compile(r"^Thanked"))).to_be_disabled()
        expect(region("Done").get_by_role("button", name="Say thanks")).to_have_count(0)

    step("CC-386 Guardian thanks Family member for the groceries, once", guardian_thanks)

    def family_shelf():
        signin("family")
        go("/app/family/thanks")
        shelf = pg.get_by_role("list", name="Thank-you notes, newest first")
        expect(shelf.get_by_role("listitem")).to_have_count(2)
        expect(shelf.get_by_role("listitem").first).to_contain_text("Thank you for being there. It means a lot.")
        expect(shelf.get_by_role("listitem").first).to_contain_text("From Guardian")
        axe("Family member's thanks shelf")
        signin("caregiver")
        go("/app/caregiver/help")
        mark = region("Done").get_by_text("Thanked")
        expect(mark.first).to_be_visible()
        expect(region("Done")).not_to_contain_text("It means a lot")

    step("CC-387 Family member reads both notes on their own shelf; Caregiver sees only a mark", family_shelf)

    # ---------------- CC-391: what I can help with ----------------

    def help_profile():
        signin("guardian")
        go("/app/guardian/profile")
        expect(pg.get_by_role("heading", name="My profile")).to_be_visible()
        pg.get_by_role("checkbox", name="Meals").check()
        pg.get_by_role("checkbox", name="Saturday morning").check()
        axe("Guardian's help profile")
        pg.get_by_role("button", name="Save", exact=True).click()
        toast("Saved. The circle can see it")
        signin("elder")
        go("/app/elder")
        pg.get_by_role("link", name=re.compile(r"Who can help with what")).click()
        expect(pg.get_by_role("heading", name="Who can help with what")).to_be_visible()
        row = pg.locator(".list-row").filter(has_text="Guardian")
        expect(row).to_contain_text("Meals")
        expect(pg.get_by_role("checkbox")).to_have_count(0)
        axe("Elder's who can help page")

    step("CC-391 Guardian says what they can help with and Elder sees it", help_profile)

    # ---------------- CC-367: I spent time on this ----------------

    def spent_time():
        signin("guardian")
        go("/app/guardian/my-week")
        expect(pg.locator("#ct-total")).to_have_text("Nothing yet")
        go("/app/guardian/calls")
        pg.get_by_role("button", name="I spent time on this").first.click()
        pick = pg.get_by_role("group", name="I spent time on this")
        pick.get_by_role("button", name="15 min").click()
        expect(pg.get_by_role("status").filter(has_text="Noted 15 min.")).to_be_visible()
        axe("Call log with the minutes noted")
        go("/app/guardian/my-week")
        expect(pg.locator("#ct-total")).to_have_text("15 min")
        expect(pg.locator(".ct-bars")).to_contain_text("Phone calls")
        axe("Guardian's week")

    step("CC-367 Guardian notes 15 minutes on a call and sees it on My week", spent_time)

    # ---------------- CC-107: a medicine's pharmacy ----------------

    def pharmacy():
        go("/app/guardian/meds")
        pg.get_by_role("button", name=re.compile(r"pharmacy for ")).first.click()
        sheet = pg.get_by_role("dialog", name=re.compile(r"^Pharmacy for "))
        sheet.get_by_label("Search by name or street").fill("Harbor")
        expect(sheet.get_by_text("1 found in the demo directory")).to_be_visible()
        axe("Pharmacy search")
        sheet.get_by_role("button", name=re.compile(r"Harbor Lane Drugstore")).click()
        toast("Harbor Lane Drugstore linked to")
        expect(pg.get_by_role("link", name="Call Harbor Lane Drugstore").first).to_be_visible()

    step("CC-107 Guardian links a pharmacy from the demo directory", pharmacy)

    # ---------------- CC-379: two-step sign-in offer ----------------

    def two_step():
        signin("elder")
        card = region("Keep your account safe")
        expect(card).to_be_visible()
        axe("Elder's home with the two-step offer")
        card.get_by_role("button", name="Turn on").click()
        sheet = pg.get_by_role("dialog", name="Set up two-step sign-in")
        expect(sheet.get_by_role("button", name="Turn on")).to_be_disabled()
        sheet.get_by_label("The 6-digit code it shows").fill("123456")
        sheet.get_by_role("button", name="Turn on").click()
        codes = pg.get_by_role("dialog", name="Your recovery codes")
        expect(codes).to_contain_text("demo-1111")
        axe("Recovery codes")
        codes.get_by_role("button", name="I've kept them safe").click()
        expect(region("Keep your account safe")).to_have_count(0)
        expect(pg.get_by_text("SOS", exact=True).first).to_be_visible()

    step("CC-379 Elder turns on two-step sign-in from the home card", two_step)

    # ---------------- CC-352: who received my information ----------------

    def disclosure_log():
        go("/app/elder/privacy")
        expect(region("Who received my information")).to_contain_text("Nothing has left Circle Care yet")
        go("/app/elder/card")
        pg.get_by_role("button", name="Share", exact=True).click()
        sheet = pg.get_by_role("dialog", name="Share the emergency card")
        expect(sheet.get_by_label("Who is it for?")).to_be_visible()
        axe("Who is it for")
        sheet.get_by_role("button", name="Share").click()
        toast("Card ready to share. In this demo nothing is sent")
        go("/app/elder/privacy")
        log = region("Who received my information")
        expect(log).to_contain_text("Elder shared the emergency card")
        axe("Elder's disclosure log")
        signin("guardian")
        go("/app/guardian/privacy")
        expect(region("Who received my information")).to_have_count(0)

    step("CC-352 Elder shares the card and finds it in her disclosure log; Guardian sees no log", disclosure_log)

    # ---------------- CC-383, CC-385: see what they see ----------------

    def preview():
        signin("elder")
        go("/app/elder/privacy")
        pg.get_by_role("button", name="See what they see, Family member").click()
        pg.wait_for_url("**/app/elder/preview/**", timeout=5000)
        banner = region("Preview")
        expect(banner).to_contain_text("Previewing as Family member (Family member)")
        expect(pg.get_by_text(re.compile(r"Not shared with Family member:"))).to_be_visible()
        axe("Previewing as Family member")
        # The section's own action, not Elder's Stop sharing this (Sprint 49, CC-384), which is real.
        pg.locator(".pv-sec").first.get_by_role("button").filter(has_not_text="Stop sharing").click()
        toast("Preview only. Nothing was saved and Family member wasn't notified.")
        pg.keyboard.press("Escape")
        pg.wait_for_url("**/app/elder/privacy", timeout=5000)
        expect(region("Preview")).to_have_count(0)

    step("CC-383 CC-385 Elder previews Family member's view; an action is refused and Escape leaves", preview)

    # ---------------- CC-381: one calm error screen ----------------

    def error_screen():
        signin("guardian")
        expect_break["on"] = True
        try:
            pg.evaluate("sessionStorage.setItem('cc-break-screen', '/app/guardian/meds')")
            go("/app/guardian/meds")
            card = pg.get_by_role("alert").filter(has_text="This page didn't load")
            expect(card).to_be_visible()
            expect(card).not_to_contain_text("Test break")
            expect(pg.get_by_role("link", name="Circle Care home")).to_be_visible()
            axe("The calm error screen")
            card.get_by_role("button", name="Try again").click()  # Sprint 50, CC-468: was Reload
            expect(pg.get_by_role("alert").filter(has_text="This page didn't load")).to_have_count(0)
            expect(pg.get_by_role("heading", level=1).first).to_be_visible()
            pg.wait_for_timeout(300)
        finally:
            expect_break["on"] = False
            pg.evaluate("sessionStorage.removeItem('cc-break-screen')")

    step("CC-381 A broken screen shows the calm card, the menu stays and Try again recovers", error_screen)

    # ---------------- CC-405, CC-404: role switcher and role tour ----------------

    def role_switch():
        go("/app/guardian/visit-checkins")
        group = pg.get_by_role("group", name="Switch person")
        expect(group.get_by_role("button", name="Guardian")).to_have_attribute("aria-pressed", "true")
        expect(pg.get_by_text("You're Guardian")).to_be_visible()
        group.get_by_role("button", name="Family member").click()
        pg.wait_for_url("**/app/family/visit-checkins", timeout=5000)
        expect(pg.get_by_role("group", name="Switch person").get_by_role("button", name="Family member")).to_have_attribute("aria-pressed", "true")
        pg.get_by_role("group", name="Switch person").get_by_role("button", name="Elder").click()
        pg.wait_for_url("**/app/elder/visit-checkins", timeout=5000)
        axe("Elder's visit notes after a switch")

    step("CC-405 The demo role switcher keeps the page", role_switch)

    def role_tour():
        go("/app")
        start = pg.get_by_role("button", name="Take the role tour")
        start.click()
        dlg = pg.get_by_role("dialog")
        expect(dlg).to_be_visible()
        expect(dlg.get_by_role("heading", level=2)).to_be_focused()
        axe("Role tour")
        dlg.get_by_role("button", name="Next").click()
        for _ in range(6):
            pg.keyboard.press("Tab")
            inside = pg.evaluate("!!document.activeElement.closest('[role=dialog]')")
            assert inside, "focus left the role tour"
        pg.keyboard.press("Escape")
        expect(pg.get_by_role("dialog")).to_have_count(0)
        expect(pg.get_by_role("button", name="Take the role tour")).to_be_focused()

    step("CC-404 The role tour keeps focus inside, closes on Escape and gives focus back", role_tour)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
