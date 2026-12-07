"""Sprint 45 "Nothing Left Behind": browser tests for CC-215, CC-216, CC-220 and CC-223 to CC-225.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint45.py

Everyone here is a fictional demo profile with a 555-01xx number. Guardian loads the scenario (Elder came home from
hospital two days ago) and sees the hospital medicine list next to Elder's: Furosemide New, Metformin Dose changed,
Atorvastatin Stopped, Vitamin D3 "Not on hospital list", with "Questions? Ask the pharmacist or doctor." She unticks
Atorvastatin and confirms the rest: Furosemide and Metformin show "Changed after hospital" on her Medications page and
Atorvastatin is still taken. Elder is told first that a Yes goes to Guardian, answers Yes to the first demo sign and No
to the others, and keeps "Call the doctor's office" and the 911 link on her home. Guardian sees "Yes at" on the plan.
Elder approves Jordan by text; Guardian sees the welcome text went out and Sam's ride request text, and Sam's demo YES
takes the ride. Guardian is asked whether the year-old advance-care record is still right, confirms it and asks Elder
to add the card line; Elder approves it on her card, which then says only that papers exist and who to call. Caregiver
never sees the hospital tag or the advance-care page. Each screen gets an axe pass.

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
# Monday Dec 7 2026, 10:00 AM Pacific: outside quiet hours, and Caregiver is on shift (8 AM to 2 PM).
MONDAY = datetime.datetime(2026, 12, 7, 10, 0, tzinfo=PT)
# The same morning at 7:30 AM, before Caregiver's shift starts.
EARLY = datetime.datetime(2026, 12, 7, 7, 30, tzinfo=PT)

ASK_LINE = "Questions? Ask the pharmacist or doctor."
TAG = "Changed after hospital"
NOTICE = "If you answer Yes, Guardian is told straight away."
CARD_LINE = "Advance-care papers: yes, call Guardian"
SCENARIO = "Load the Nothing Left Behind scenario"

# Records what would be read aloud, instead of speaking it.
SPEECH = """
window.__spoken = [];
if (window.speechSynthesis) {
  window.speechSynthesis.speak = (u) => { window.__spoken.push(u.text); };
  window.speechSynthesis.cancel = () => {};
}
"""
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s45-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def new_page(when):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                            bypass_csp=True)  # only so axe can be injected, as a11y.py does
        ctx.add_init_script(SPEECH)
        page = ctx.new_page()
        page.clock.set_system_time(when)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return page

    pg = new_page(MONDAY)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        # Let a sheet rise or a notice banner drop in fully: mid-animation text is faded and fails contrast.
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def show_prompt(target):
        """Sprint 42, CC-331: Elder's home shows what is waiting for her one card at a time ("1 of 3"). Step
        through the card with Next, from the first card, until `target` (a locator) shows, and return it."""
        stack = pg.get_by_role("region", name="For you", exact=True)
        expect(stack).to_be_visible()
        back = stack.get_by_role("button", name="Back", exact=True)
        nxt = stack.get_by_role("button", name="Next", exact=True)
        for _ in range(20):
            if not back.count() or back.get_attribute("aria-disabled") == "true":
                break
            back.click(); pg.wait_for_timeout(100)
        for _ in range(20):
            if target.count() or not nxt.count() or nxt.get_attribute("aria-disabled") == "true":
                break
            nxt.click(); pg.wait_for_timeout(100)
        expect(target).to_be_visible()
        return target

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

    def demo(button):
        pg.get_by_role("button", name="Demo mode", exact=False).click()
        pg.get_by_role("button", name=button).click()
        pg.wait_for_timeout(500)

    def toggle(sw, on):
        # A toast can sit over a switch near the bottom of a phone screen; Space on the focused switch can't be covered.
        if sw.is_checked() != on:
            sw.focus()
            sw.press("Space")
        expect(sw).to_be_checked() if on else expect(sw).not_to_be_checked()

    def shift(minutes):
        now = pg.evaluate("Date.now()")
        pg.clock.set_system_time(datetime.datetime.fromtimestamp(now / 1000 + minutes * 60, tz=PT))


    # ---------------- CC-215: the hospital medicine list ----------------

    def hospital_list():
        signin("guardian")
        demo(SCENARIO)
        go("/app/guardian/coming-home")
        sec = pg.get_by_role("region", name="Hospital medicine list")
        expect(sec).to_be_visible()
        lines = sec.get_by_role("list", name="Hospital list compared with Elder's medicines")
        for name, label in [("Furosemide", "New"), ("Metformin", "Dose changed"), ("Atorvastatin", "Stopped"), ("Vitamin D3", "Not on hospital list"), ("Lisinopril", "Same")]:
            expect(lines.locator("li", has_text=name)).to_contain_text(label)
        expect(sec).to_contain_text(ASK_LINE)
        axe("Guardian's coming-home plan with the hospital list")
        sec.get_by_role("checkbox", name="Confirm: Stopped, Atorvastatin").uncheck()
        sec.get_by_role("button", name="Confirm these changes").click()
        expect(sec.get_by_role("status")).to_contain_text("Confirmed by Legal guardian")
        go("/app/guardian/meds")
        main = pg.locator("main")
        expect(main.locator("h2", has_text="Furosemide")).to_contain_text(TAG)
        expect(main.locator("h2", has_text="Metformin")).to_contain_text(TAG)
        expect(main.locator("h2", has_text="Lisinopril")).not_to_contain_text(TAG)
        expect(main.locator("h2", has_text="Atorvastatin")).to_be_visible()
        axe("Guardian's medicines with the hospital tag")

    step("CC-215 Guardian compares the hospital list, confirms only the lines she picks, and sees the 14-day tag", hospital_list)

    # ---------------- CC-216: warning signs ----------------

    def guardian_signs():
        go("/app/guardian/coming-home")
        sec = pg.get_by_role("region", name="Warning signs to watch for")
        answers = sec.get_by_role("list", name="Today's answers")
        expect(answers.locator("li")).to_have_count(3)
        expect(answers).to_contain_text("Not answered yet")
        expect(sec).to_contain_text("Primary care office (demo)")

    step("CC-216 Guardian sees the three demo signs, not answered yet, and the office number", guardian_signs)

    def elder_answers():
        signin("elder")
        card = show_prompt(pg.get_by_role("region", name="Questions about how you feel"))
        expect(card).to_contain_text(NOTICE)
        axe("Elder's home with the warning-sign notice")
        card.get_by_role("button", name="Got it").click()
        card = pg.get_by_role("region", name="Questions about how you feel")
        expect(card).to_contain_text("Today, have you had: Fever over 100.4 F (demo sign)?")
        axe("Elder's home with a warning-sign question")
        card.get_by_role("button", name="Yes", exact=True).click()
        for _ in range(2):
            card = pg.get_by_role("region", name="Questions about how you feel")
            expect(card).to_contain_text("Today, have you had:")
            card.get_by_role("button", name="No", exact=True).click()
        expect(pg.get_by_role("region", name="Questions about how you feel")).to_have_count(0)
        help_ = pg.get_by_role("region", name="You answered Yes today")
        expect(help_).to_contain_text("Guardian has been told.")
        expect(help_.get_by_role("link", name="Call the doctor's office")).to_have_attribute("href", "tel:+14155550130")
        expect(help_.get_by_role("link", name="If it's an emergency, call 911")).to_have_attribute("href", "tel:911")
        axe("Elder's home after a Yes")

    step("CC-216 Elder is told a Yes goes to Guardian, answers each sign, and keeps the office and 911 after a Yes", elder_answers)

    # ---------------- CC-223: Elder approves someone by text ----------------

    def elder_approves_text():
        prompt = show_prompt(pg.get_by_role("region", name="Someone to add by text"))
        expect(prompt).to_contain_text("Texts never say anything about your health.")
        prompt.get_by_role("button", name="Approve").click()
        expect(pg.get_by_role("region", name="Someone to add by text")).to_have_count(0)

    step("CC-223 Elder approves Jordan by text before anything is sent", elder_approves_text)

    def guardian_sees_texts():
        signin("guardian")
        go("/app/guardian/coming-home")
        answers = pg.get_by_role("list", name="Today's answers")
        expect(answers.locator("li", has_text="Fever over 100.4 F")).to_contain_text("Yes at")
        go("/app/guardian/text-members")
        expect(pg.get_by_role("heading", name="Family by text")).to_be_visible()
        jordan = pg.locator("li.nlb-person", has_text="Jordan Lee")
        expect(jordan).to_contain_text("Welcome text sent. Waiting for YES.")
        sam = pg.locator("li.nlb-person", has_text="Sam Rivera")
        expect(sam).to_contain_text("Joined")
        axe("Guardian's family by text")
        sam.get_by_role("button", name=re.compile(r"^Texts \(")).click()
        thread = sam.get_by_role("list", name="Texts with Sam")
        expect(thread).to_contain_text(re.compile(r"Circle Care: Ride, (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 10:30 AM\. Reply YES to take it\."))
        axe("Guardian's family by text with Sam's texts")
        sam.get_by_role("group", name="Demo: a reply from Sam's phone").get_by_role("button", name="YES").click()
        expect(thread).to_contain_text("it's yours")
        sam.get_by_role("group", name="Demo: a reply from Sam's phone").get_by_role("button", name="DONE").click()
        expect(thread).to_contain_text("It's marked done")
        for t in thread.locator("li").all_inner_texts():
            assert "http" not in t and "Metformin" not in t, f"A text carries a link or a health detail: {t}"

    step("CC-223 CC-225 Guardian sees the welcome text went out, and Sam takes and finishes the ride by text", guardian_sees_texts)

    # ---------------- CC-220: advance-care papers ----------------

    def advance_care():
        go("/app/guardian/advance-care")
        expect(pg.get_by_role("heading", name="Advance-care papers")).to_be_visible()
        expect(pg.locator("main")).to_contain_text("Circle Care doesn't keep the papers or explain them.")
        expect(pg.get_by_role("status")).to_contain_text("It's been a year. Is this still right?")
        axe("Guardian's advance-care page")
        pg.get_by_role("button", name="Still right").click()
        expect(pg.locator("main")).not_to_contain_text("It's been a year.")
        pg.get_by_role("button", name="Ask Elder to add it").click()
        expect(pg.locator("main")).to_contain_text("Waiting for Elder to approve.")
        signin("elder")
        go("/app/elder/card")
        prompt = pg.get_by_role("region", name="A line about your advance-care papers")
        expect(prompt).to_contain_text(CARD_LINE)
        axe("Elder's card with the advance-care line to approve")
        prompt.get_by_role("button", name="Approve").click()
        expect(pg.locator("main article")).to_contain_text(CARD_LINE)
        expect(pg.locator("main article")).not_to_contain_text("Blue folder")
        go("/app/elder/advance-care")
        expect(pg.get_by_role("switch", name="Show the advance-care line on my emergency card")).to_be_checked()
        axe("Elder's advance-care page")

    step("CC-220 Guardian confirms the year-old record and asks; the line shows only after Elder approves", advance_care)

    # ---------------- Caregiver sees none of it ----------------

    def caregiver_sees_none():
        signin("caregiver")
        expect(pg.locator("main")).not_to_contain_text(TAG)
        go("/app/caregiver/card")
        expect(pg.locator("main")).to_contain_text(CARD_LINE)
        expect(pg.locator("main")).not_to_contain_text("Blue folder")

    step("CC-215 CC-220 Caregiver never sees the hospital tag; the card shows only the approved line", caregiver_sees_none)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
