"""Sprint 33 "Phone Check-in": browser tests for CC-285 to CC-287.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint33.py

Everyone here is a fictional demo profile, and every number is a dummy 555-01XX number. Nothing is ever dialled: the
call plays on a simulated call screen in the app. One demo week, Monday to Friday, with Elder's check-in window 8 to
10 AM:
- Monday: Guardian sets up an 8:30 call. A real-looking number and a time outside the window are refused. Nothing
  rings until Elder says yes on her home; then the call rings, she answers and presses 1, and she's checked in.
  Family member sees that a call is set up, with the number masked, and not whether Elder answered.
- Tuesday: Elder presses 2 and Guardian gets "Elder asked you to call".
- Wednesday: nobody answers at 8:30 or 8:45. Guardian gets no alert until the usual missed check-in alert at 10:16.
- Thursday: the call can't connect. Elder checks in in the app and Guardian gets the all-clear.
- Friday: Elder presses 9, and the 8:45 call doesn't ring.
Each screen gets an axe pass.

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


def day(d, h, m, s=0):
    """A time in the demo week of Monday Jan 11, 2027 (d=0) to Friday Jan 15 (d=4), Pacific."""
    return datetime.datetime(2027, 1, 11 + d, h, m, s, tzinfo=PT)


NUMBER = "(415) 555-0142"
MASKED = "(•••) •••-••42"
SIM = "Simulated call, no phone is dialled"
NUMBER_ERROR = "Only demo numbers from 555-0100 to 555-0199 work here. Nothing is ever dialled."
RINGING = "Your check-in call is ringing"
CALL_ME = "Elder asked you to call"
ALL_CLEAR = "Elder checked in. All clear."
MISSED = "Elder hasn't checked in today"
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s33-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


def watch(page):
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    # 7 AM on Monday: the demo starts with no check-in today and no call set up.
    pg.clock.set_system_time(day(0, 7, 0))
    watch(pg)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again and the
        # rules engine runs at the new time.
        pg.wait_for_timeout(300)
        pg.goto("about:blank")
        pg.goto(B + path)

    def at(t, path):
        pg.wait_for_timeout(300)
        pg.goto("about:blank")
        pg.clock.set_system_time(t)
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

    def ringing():
        return pg.get_by_role("region", name=RINGING)

    def answer_and_press(key, says, check_a11y=False):
        """Elder answers the ringing call on her home and presses a key on the simulated call screen."""
        expect(ringing()).to_be_visible()
        expect(ringing()).to_contain_text(SIM)
        ringing().get_by_role("button", name="Answer").click()
        call = pg.get_by_role("dialog", name="Check-in call")
        expect(call).to_be_visible()
        expect(call.get_by_role("note")).to_have_text(SIM)
        expect(call.locator(".pc-call-line")).to_contain_text("Press 1 if you're fine.")
        if check_a11y:
            axe("The simulated call screen")
        call.get_by_role("button", name=f"Press {key}").click()
        expect(call.locator(".pc-call-line")).to_have_text(says)
        call.get_by_role("button", name="Close").click()
        expect(call).to_have_count(0)

    def call_page():
        return pg.get_by_role("region", name=re.compile(r"^Every day at"))

    def todays_calls():
        return pg.get_by_role("region", name="Today's calls")

    def alerts():
        return pg.locator("main")

    # ---------------- Monday: setup, Elder's yes, press 1 (CC-285, CC-286) ----------------

    def guardian_sets_up():
        signin("guardian")
        go("/app/guardian/check-in-call")
        expect(pg.get_by_role("heading", level=1)).to_have_text("Daily check-in call")
        expect(pg.get_by_text("nothing is ever dialled", exact=False).first).to_be_visible()
        form = pg.get_by_role("form", name="Set up the check-in call")
        axe("Guardian's check-in call setup")
        # CC-285 criterion 4: only dummy numbers.
        form.get_by_label("Phone number (demo numbers only)").fill("(415) 867-5309")
        form.get_by_label("Time of the call").fill("08:30")
        form.get_by_role("button", name="Save and ask Elder").click()
        expect(form.get_by_role("alert")).to_have_text(NUMBER_ERROR)
        # CC-285 criterion 1: the call and its retry must be inside Elder's window.
        form.get_by_label("Phone number (demo numbers only)").fill(NUMBER)
        form.get_by_label("Time of the call").fill("10:30")
        form.get_by_role("button", name="Save and ask Elder").click()
        expect(form.get_by_role("alert")).to_contain_text("Pick a time from 8:00 AM to 9:44 AM")
        form.get_by_label("Time of the call").fill("08:30")
        form.get_by_role("button", name="Save and ask Elder").click()
        expect(call_page()).to_be_visible()
        expect(call_page()).to_contain_text("Every day at 8:30 AM")
        expect(call_page().locator(".badge")).to_have_text("Waiting for Elder's yes")
        # CC-285 criterion 3: masked in the list, in full only when Guardian asks.
        expect(pg.locator(".pc-number")).to_have_text(MASKED)
        pg.get_by_role("button", name="Show number").click()
        expect(pg.locator(".pc-number")).to_have_text(NUMBER)
        pg.get_by_role("button", name="Hide").click()
        expect(pg.locator(".pc-number")).to_have_text(MASKED)
        # Nothing to demo until Elder says yes.
        expect(pg.get_by_role("region", name="Demo controls (dummy data)")).to_have_count(0)
        axe("Guardian's check-in call, waiting for Elder")

    step("CC-285 Guardian sets up an 8:30 call; a real number and a time outside the window are refused; the number is masked", guardian_sets_up)

    def nothing_rings_until_yes():
        at(day(0, 8, 30, 10), "/app/sign-in/elder")
        signin("elder")
        # CC-285 criterion 1: 8:30 has come, but Elder hasn't said yes.
        expect(ringing()).to_have_count(0)
        prompt = show_prompt(pg.get_by_role("region", name="A daily check-in call?"))
        expect(prompt).to_contain_text("Calls start only when you say yes.")
        axe("Elder's home, asked about the call")
        prompt.get_by_role("button", name="Yes, call me").click()
        expect(prompt).to_have_count(0)
        # Her yes, inside the 8:30 call's quarter hour: it rings.
        expect(ringing()).to_be_visible()
        axe("Elder's home, the call ringing")

    step("CC-285 Nothing rings at 8:30 until Elder says yes herself on her home; then the call rings", nothing_rings_until_yes)

    def elder_presses_1():
        answer_and_press("1", "Thank you. Your check-in is saved. Have a good day.", check_a11y=True)
        expect(ringing()).to_have_count(0)
        expect(pg.get_by_text(re.compile(r"You checked in at 8:30\sAM"))).to_be_visible()
        expect(pg.get_by_role("region", name="Daily check-in")).to_have_count(0)
        signin("guardian")
        go("/app/guardian/check-in-call")
        expect(call_page().locator(".badge")).to_have_text("On")
        expect(todays_calls()).to_contain_text("Elder pressed 1: checked in")
        expect(pg.get_by_role("region", name="Demo controls (dummy data)")).to_be_visible()

    step("CC-286 Elder answers, presses 1 and is checked in, the same as the app; Guardian sees she pressed 1", elder_presses_1)

    def family_sees_masked():
        signin("family")
        go("/app/family/check-in-call")
        expect(pg.locator(".pc-number")).to_have_text(MASKED)
        expect(pg.get_by_role("button", name="Show number")).to_have_count(0)
        expect(todays_calls()).to_have_count(0)
        expect(pg.get_by_text("Only Elder and Guardian see whether Elder answered.")).to_be_visible()
        expect(pg.get_by_role("button", name="Turn off calls")).to_have_count(0)
        expect(pg.get_by_text("555-0142")).to_have_count(0)
        axe("Family member's check-in call page")

    step("CC-285 Family member sees the call with the number masked, and not whether Elder answered", family_sees_masked)

    # ---------------- Tuesday: press 2 (CC-286) ----------------

    def elder_presses_2():
        at(day(1, 8, 30, 10), "/app/sign-in/elder")
        signin("elder")
        answer_and_press("2", "Thank you. We'll ask Guardian to call you.")
        # She's fine: she checks in in the app too, so Tuesday's window closes cleanly.
        pg.get_by_role("region", name="Daily check-in").get_by_role("button", name="I'm OK").click()
        signin("guardian")
        go("/app/guardian/alerts")
        alert = alerts().get_by_role("button").filter(has_text=f"“{CALL_ME}”")
        expect(alert).to_have_count(1)
        expect(alert).to_contain_text("Elder pressed 2 on her check-in call. Please give her a call.")
        for word in ["medicine", "Lisinopril", "Metformin", "reading", "blood pressure"]:
            expect(alert).not_to_contain_text(word)
        # She checked in after answering, so no all-clear: nothing was missed.
        expect(alerts().get_by_text(ALL_CLEAR)).to_have_count(0)

    step("CC-286 Elder presses 2 and Guardian gets \"Elder asked you to call\", naming no medicine or reading", elder_presses_2)

    # ---------------- Wednesday: two unanswered calls (CC-287) ----------------

    def unanswered_twice():
        at(day(2, 8, 30, 10), "/app/sign-in/elder")
        signin("elder")
        expect(ringing()).to_be_visible()
        # Two minutes on, nobody has answered.
        at(day(2, 8, 33), "/app/elder")
        expect(pg.get_by_role("heading", level=1)).to_be_visible()
        expect(ringing()).to_have_count(0)
        # The one retry, 15 minutes after the first call.
        at(day(2, 8, 45, 10), "/app/elder")
        expect(ringing()).to_be_visible()
        at(day(2, 8, 48), "/app/elder")
        expect(pg.get_by_role("heading", level=1)).to_be_visible()
        expect(ringing()).to_have_count(0)
        # 9 AM: Guardian has had no alert about it.
        at(day(2, 9, 0), "/app/sign-in/guardian")
        signin("guardian")
        go("/app/guardian/check-in-call")
        expect(todays_calls().get_by_role("listitem")).to_have_count(2)
        expect(todays_calls().get_by_role("listitem").filter(has_text="(retry)")).to_contain_text("No answer")
        go("/app/guardian/alerts")
        expect(pg.get_by_role("heading", level=1)).to_be_visible()
        expect(alerts().get_by_text(re.compile(MISSED))).to_have_count(0)
        expect(alerts().get_by_text(re.compile(r"didn't answer|no answer|unanswered|couldn't connect|missed (a|the|her) call", re.I))).to_have_count(0)
        # The only alert about a call is Tuesday's "Elder asked you to call".
        expect(alerts().get_by_text(re.compile(r"check-in call", re.I))).to_have_count(1)
        # 15 minutes after the window closes: the usual missed check-in alert, once, and still nothing about the calls.
        at(day(2, 10, 16, 30), "/app/guardian/alerts")
        expect(alerts().get_by_text(re.compile(MISSED))).to_have_count(1)
        expect(alerts().get_by_text(re.compile(r"check-in call", re.I))).to_have_count(1)

    step("CC-287 Unanswered at 8:30 and 8:45: no alert of its own, then the usual missed check-in alert at 10:16", unanswered_twice)

    # ---------------- Thursday: can't connect, then the all-clear (CC-287) ----------------

    def failed_then_all_clear():
        at(day(3, 8, 0), "/app/guardian/check-in-call")
        demo = pg.get_by_role("region", name="Demo controls (dummy data)")
        demo.get_by_role("button", name="Next call can't connect").click()
        expect(pg.locator(".toast")).to_contain_text("The next call won't connect")
        at(day(3, 8, 30, 10), "/app/sign-in/elder")
        signin("elder")
        expect(pg.get_by_role("heading", level=1)).to_be_visible()
        expect(ringing()).to_have_count(0)
        pg.get_by_role("region", name="Daily check-in").get_by_role("button", name="I'm OK").click()
        expect(pg.get_by_text(re.compile(r"You checked in at 8:30\sAM"))).to_be_visible()
        signin("guardian")
        go("/app/guardian/alerts")
        expect(alerts().get_by_text(ALL_CLEAR)).to_have_count(1)
        go("/app/guardian/check-in-call")
        expect(todays_calls().get_by_role("listitem")).to_have_count(1)
        expect(todays_calls()).to_contain_text("Couldn't connect (counts as no answer)")
        # No more calls that day: the 8:45 retry doesn't ring.
        at(day(3, 8, 45, 10), "/app/guardian/check-in-call")
        expect(todays_calls().get_by_role("listitem")).to_have_count(1)

    step("CC-287 A call that can't connect counts as unanswered; Elder checks in in the app and Guardian gets the all-clear", failed_then_all_clear)

    # ---------------- Friday: press 9 (CC-285) ----------------

    def elder_presses_9():
        at(day(4, 8, 30, 10), "/app/sign-in/elder")
        signin("elder")
        answer_and_press("9", "Your check-in calls are off. You can turn them on again in the app.")
        at(day(4, 8, 45, 10), "/app/elder")
        expect(pg.get_by_role("heading", level=1)).to_be_visible()
        expect(ringing()).to_have_count(0)
        pg.get_by_role("link", name="My check-in call").click()
        expect(pg.get_by_role("heading", level=1)).to_have_text("My check-in call")
        expect(call_page().locator(".badge")).to_have_text("Off")
        expect(call_page()).to_contain_text("Turned off by you on a call.")
        expect(call_page().get_by_role("button", name="Yes, start my calls")).to_be_visible()
        expect(pg.locator(".pc-number")).to_have_text(MASKED)
        axe("Elder's check-in call page")
        signin("guardian")
        go("/app/guardian/check-in-call")
        expect(call_page()).to_contain_text("Turned off by Elder on a call.")
        expect(todays_calls().get_by_role("listitem")).to_have_count(1)

    step("CC-285 Elder presses 9: the calls stop the same day, and only she can turn them on again", elder_presses_9)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
