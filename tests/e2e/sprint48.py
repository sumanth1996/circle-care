"""Sprint 48 "Care Plan, Catch-up & Clear Chat": browser tests for the screens added in Sprint 48.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint48.py

Everyone here is a fictional demo profile. Guardian opens Home for the first time today and sees no catch-up card
(CC-417), then names Family member in the chat with the @ picker, from the keyboard, and sends it as important
(CC-421, CC-425). Family member finds it under Mentioned you, says Got it, and taps a quick reply (CC-422, CC-425,
CC-423). Guardian edits the quick replies (CC-424). Forty-five minutes later Guardian's Home shows what's new since
the last visit, and Caught up clears it (CC-417, CC-418). Guardian walks the guided care-plan setup to its summary
(CC-158) and Elder reads her plan and says it's right (CC-159). On Sunday the caregiver, off shift, opens emergency
access with a reason, sees the card and medicines read-only, ends it early, and Elder and Guardian find it in
the privacy log
(CC-348). Each screen gets an axe pass.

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
# Saturday Dec 12 2026, 10:00 AM Pacific: the caregiver is on shift. Sunday she isn't.
SATURDAY = datetime.datetime(2026, 12, 12, 10, 0, tzinfo=PT)
SUNDAY = datetime.datetime(2026, 12, 13, 10, 0, tzinfo=PT)

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s48-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


def new_page(b, when):
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    page = ctx.new_page()
    page.clock.set_system_time(when)
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
    return ctx, page


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx, pg = new_page(b, SATURDAY)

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

    def toast(text):
        expect(pg.get_by_text(text, exact=False).first).to_be_visible(timeout=4000)

    # ---------------- CC-417: first visit, CC-421 and CC-425: mention and important ----------------

    def guardian_mentions():
        signin("guardian")
        expect(pg.get_by_role("heading", name="Since you were last here")).to_have_count(0)
        go("/app/guardian/chat")
        box = pg.get_by_role("combobox")
        box.fill("Hi @Fam")
        picker = pg.get_by_role("listbox", name="Mention someone")
        expect(picker).to_be_visible()
        expect(picker.get_by_role("option")).to_have_count(1)
        expect(picker.get_by_role("option", name=re.compile("Caregiver"))).to_have_count(0)
        expect(box).to_have_attribute("aria-activedescendant", re.compile(r"^mx-opt-"))
        axe("The @ picker")
        box.press("Enter")
        expect(box).to_have_value("Hi @Family member ")
        box.press_sequentially("can you bring the ladder on Sunday?")
        pg.get_by_role("button", name="Important", exact=True).click()
        expect(pg.get_by_role("button", name="Important", exact=True)).to_have_attribute("aria-pressed", "true")
        pg.get_by_role("button", name="Send as important").click()
        log = pg.get_by_role("log", name="Messages")
        expect(log.locator("mark.mx-name", has_text="@Family member").last).to_be_visible()
        expect(log.get_by_role("button", name="0 of 2 confirmed. See who").last).to_be_visible()
        axe("The chat with an important update")

    step("CC-417, CC-421, CC-425 Guardian names Family member from the keyboard and sends it as important", guardian_mentions)

    # ---------------- CC-422, CC-425, CC-423: Family member reads, confirms and replies ----------------

    def family_reads():
        signin("family")
        go("/app/family/chat")
        chip = pg.get_by_role("button", name=re.compile(r"^Mentioned you"))
        expect(chip.get_by_label("1 unread")).to_be_visible()
        chip.click()
        panel = pg.get_by_role("region", name="Mentioned you")
        expect(panel.get_by_text("ladder", exact=False)).to_be_visible()
        axe("Mentioned you")
        panel.get_by_role("button").first.click()
        expect(pg.get_by_role("region", name="Mentioned you")).to_have_count(0)
        expect(pg.get_by_role("button", name=re.compile(r"^Mentioned you")).get_by_label("1 unread")).to_have_count(0)
        got = pg.get_by_role("button", name="Got it: Guardian's important update").last
        got.click()
        expect(pg.get_by_role("log", name="Messages").get_by_role("status").filter(has_text="Confirmed").last).to_be_visible()
        quick = pg.get_by_role("region", name="Quick replies")
        expect(quick.get_by_role("button", name="Edit quick replies")).to_have_count(0)
        quick.get_by_role("button", name="On my way").click()
        expect(pg.get_by_role("log", name="Messages").get_by_text("On my way").last).to_be_visible()

    step("CC-422, CC-425, CC-423 Family member opens the mention, says Got it and sends a quick reply", family_reads)

    def guardian_edits_replies():
        signin("guardian")
        go("/app/guardian/chat")
        pg.get_by_role("log", name="Messages").get_by_role("button", name="1 of 2 confirmed. See who").last.click()
        who = pg.get_by_role("dialog", name="Who confirmed")
        expect(who.get_by_text("Not yet")).to_have_count(1)
        axe("Who confirmed")
        pg.keyboard.press("Escape")
        expect(pg.get_by_role("dialog", name="Who confirmed")).to_have_count(0)
        pg.get_by_role("button", name="Edit quick replies").click()
        sheet = pg.get_by_role("dialog", name="Quick replies")
        sheet.get_by_label("Quick reply 3", exact=True).fill("Gave the " + "x" * 40)
        sheet.get_by_role("button", name="Save quick replies").click()
        expect(sheet.get_by_role("alert")).to_be_visible()
        sheet.get_by_label("Quick reply 3", exact=True).fill("All done here")
        axe("Editing quick replies")
        sheet.get_by_role("button", name="Save quick replies").click()
        toast("Quick replies saved")
        expect(pg.get_by_role("region", name="Quick replies").get_by_role("button", name="All done here")).to_be_visible()

    step("CC-424 Guardian edits the quick replies; a long one is refused", guardian_edits_replies)

    # ---------------- CC-417, CC-418: Since you were last here ----------------

    def catch_up():
        signin("family")
        go("/app/family/chat")
        pg.get_by_role("region", name="Quick replies").get_by_role("button", name="Running 10 min late").click()
        pg.clock.set_system_time(SATURDAY + datetime.timedelta(minutes=45))
        signin("guardian")
        card = pg.get_by_role("region", name="Since you were last here")
        expect(card).to_be_visible()
        expect(card.get_by_role("link", name=re.compile(r"unread message"))).to_be_visible()
        axe("Since you were last here")
        card.get_by_role("button", name="Caught up").click()
        expect(pg.get_by_role("status").filter(has_text="You're caught up")).to_be_visible()
        go("/app/guardian")
        expect(pg.get_by_role("region", name="Since you were last here")).to_have_count(0)

    step("CC-417, CC-418 Guardian sees what's new after 45 minutes away, and Caught up clears it", catch_up)

    # ---------------- CC-158, CC-159: care plan ----------------

    def care_plan():
        go("/app/guardian")
        pg.get_by_role("link", name=re.compile(r"^Care plan: \d of 6 set up")).click()
        pg.wait_for_url("**/app/guardian/care-plan", timeout=5000)
        expect(pg.get_by_role("heading", name="Care plan", level=1)).to_be_visible()
        steps = pg.get_by_role("list", name="Steps")
        expect(steps.get_by_role("button", name=re.compile(r"^Step 1,"))).to_have_attribute("aria-current", "step")
        axe("Care plan, step 1")
        pg.get_by_role("button", name="Done, next step").click()
        expect(steps.get_by_role("button", name=re.compile(r"^Step 2,"))).to_have_attribute("aria-current", "step")
        pg.get_by_role("button", name="Skip for now").click()
        steps.get_by_role("button", name="Summary").click()
        expect(pg.get_by_role("heading", name="Summary")).to_be_visible()
        axe("Care plan summary")

    step("CC-158 Guardian walks the guided care-plan setup to its summary", care_plan)

    def elder_reviews():
        signin("elder")
        review = pg.get_by_role("region", name="Your care plan")
        expect(review).to_be_visible()
        review.get_by_role("button", name="Read my plan").click()
        sheet = pg.get_by_role("dialog", name="Your care plan")
        expect(sheet.get_by_role("button", name="I'd like a change")).to_be_visible()
        axe("Elder reads her care plan")
        sheet.get_by_role("button", name="This is right").click()
        toast("Thank you. We saved that you agreed")

    step("CC-159 Elder reads her plan in plain words and says it's right", elder_reviews)

    ctx.close()

    # ---------------- CC-348: break-glass emergency access ----------------

    ctx, pg = new_page(b, SUNDAY)

    def emergency_access():
        signin("caregiver")
        pg.get_by_role("button", name="Emergency access").click()
        sheet = pg.get_by_role("dialog", name="Emergency access")
        open_btn = sheet.get_by_role("button", name="Open emergency access")
        expect(open_btn).to_be_disabled()
        axe("Emergency access sheet")
        sheet.get_by_label("Paramedics are asking").check()
        open_btn.click()
        pg.wait_for_url("**/app/caregiver/emergency-access", timeout=5000)
        expect(pg.get_by_role("heading", name="Elder's emergency information")).to_be_visible()
        expect(pg.get_by_role("status").filter(has_text="Closes in 60 minutes")).to_be_visible()
        expect(pg.get_by_role("heading", name="Medicines")).to_be_visible()
        axe("Emergency information, read-only")
        pg.get_by_role("button", name="End now").click()
        pg.wait_for_url("**/app/caregiver", timeout=5000)
        expect(pg.get_by_role("button", name="Emergency access")).to_be_visible()

    step("CC-348 An off-shift caregiver opens emergency access with a reason and ends it early", emergency_access)

    def elder_sees_log():
        signin("elder")
        go("/app/elder/privacy")
        log = pg.get_by_role("region", name="Emergency access")
        expect(log.get_by_text("Paramedics are asking", exact=False)).to_be_visible()
        expect(log.get_by_text("Ended early", exact=False)).to_be_visible()
        axe("Elder's privacy page with the emergency access log")
        signin("guardian")
        go("/app/guardian/privacy")
        expect(pg.get_by_role("region", name="Emergency access").get_by_text("Paramedics are asking", exact=False)).to_be_visible()

    step("CC-348 Elder and Guardian find the use in their privacy logs", elder_sees_log)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
