"""Sprint 41, Caregiver slice: browser tests for CC-149 "Ask the circle for help" and CC-152 "Timesheet from check-in
and check-out".

Runs against the production build, like e2e.py (the static preview is enough; no accounts server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint41_caregiver.py

Everyone here is a fictional demo profile and every time is dummy data. On a phone (390 x 844) at 8:10 AM on
Wednesday, October 21, 2026, Caregiver is on her 8 AM to 2 PM shift. She asks the circle to cover Help with shower,
with a short note; the sheet says who will see it. Family member sees the ask on his Help board and takes it. Back on
Today, the task has left her list and shows under Covered by the circle, with Family member. On My hours, this week
shows today's shift as still going and can't be sent. Last week shows Thursday's check-out as missing; she adds it with
a reason, the row says Corrected, and she sends the week to Guardian, which locks it. Guardian sees "Hours from
Caregiver, week of October 11" under Approvals, read only, with nothing to approve. CC-152 is hours only: no screen
here shows pay or money. Each screen gets an axe pass.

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
EDT = datetime.timezone(datetime.timedelta(hours=-4))
# Wednesday Oct 21 2026, 8:10 AM: Caregiver checked in at 8:02. Help with shower (9:30) is still to do.
MORNING = datetime.datetime(2026, 10, 21, 8, 10, tzinfo=EDT)
TASK = "Help with shower"
ASK_TITLE = f"Care task: {TASK}"
NOTE = "I need to leave at noon today."
MONEY = re.compile(r"\b(pay|paid|payment|payroll|rate|rates|wage|wages|salary|invoice|overtime|earnings)\b|\$", re.I)
errs = []
results = []
pg = None


def why(e):
    # The first line of a failed expect says only "expected to be visible"; add the locator it waited for.
    lines = [l.strip() for l in str(e).splitlines() if l.strip()]
    wait = next((l for l in lines if l.startswith("- waiting for") or l.startswith("waiting for")), "")
    return (lines[0][:300] if lines else repr(e)) + (f" ({wait[:200]})" if wait else "")


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s41-caregiver-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {why(e)}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(MORNING)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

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

    def region(name):
        return pg.get_by_role("region", name=name, exact=True)

    def no_money():
        assert not MONEY.search(pg.locator("main").inner_text()), "the page mentions pay or money"

    # ---------------- CC-149: Ask the circle for help ----------------

    def ask():
        signin("caregiver")
        expect(pg.get_by_role("heading", name="Today with Elder", level=1)).to_be_visible()
        row = region("Next").locator(".list-row", has_text=TASK)
        expect(row).to_be_visible()
        row.get_by_role("button", name=f"Ask the circle to cover this: {TASK}").click()
        dlg = pg.get_by_role("dialog", name="Ask the circle to cover")
        expect(dlg).to_contain_text(TASK)
        expect(dlg).to_contain_text("Today at 9:30")
        # AC2: it goes to the people Guardian picked; until she picks, everyone she could pick for help.
        expect(dlg).to_contain_text("Family member will see it, and Guardian and Elder.")
        dlg.get_by_label("Note for the circle (optional)").fill(NOTE)
        expect(dlg).to_contain_text(f"{len(NOTE)} of 280 characters")
        axe("Ask the circle sheet")
        dlg.get_by_role("button", name="Send to the circle").click()
        expect(pg.get_by_text("Asked the circle. Guardian has been told.")).to_be_visible()
        expect(row).to_contain_text("You asked the circle. No one has it yet.")
        expect(row.get_by_role("button", name=f"Ask the circle to cover this: {TASK}")).to_have_count(0)
        expect(row.get_by_role("button", name="Take it back")).to_be_visible()
        axe("Caregiver Today with an open ask")

    step("CC-149 AC1 AC2 On shift, Caregiver asks the circle to cover a task, with a note; it goes to the people picked", ask)

    def take():
        signin("family")
        card = pg.get_by_role("article", name=ASK_TITLE)
        expect(card).to_be_visible()
        expect(card).to_contain_text(NOTE)
        card.get_by_role("button", name="I'll do it").click()
        expect(pg.get_by_text("You have this. Guardian has been told.")).to_be_visible()
        expect(pg.get_by_role("article", name=ASK_TITLE).get_by_role("button", name="I'll do it")).to_have_count(0)
        axe("Family member's Help board after taking the ask")

    step("CC-149 AC3 Family member takes the ask from his Help board", take)

    def covered():
        signin("caregiver")
        expect(pg.get_by_role("heading", name="Today with Elder", level=1)).to_be_visible()
        cov = region("Covered by the circle")
        expect(cov).to_contain_text(TASK)
        expect(cov).to_contain_text("With Family member")
        # The task left her own list: it isn't under Now, Next or Later any more.
        expect(pg.locator(".list-row .list-title", has_text=TASK)).to_have_count(0)
        axe("Caregiver Today with a covered task")

    step("CC-149 AC3 The task moves to Family member; Caregiver sees who has it", covered)

    # ---------------- CC-152: Timesheet from check-in and check-out ----------------

    def this_week():
        go("/app/caregiver/hours")
        expect(pg.get_by_role("heading", name="My hours", level=1)).to_be_visible()
        expect(pg.locator(".hrs-nav-week")).to_contain_text("This week")
        table = region("Hours, Oct 18 to 24")
        for day in ("Sun, Oct 18", "Mon, Oct 19", "Tue, Oct 20", "Wed, Oct 21", "Thu, Oct 22", "Fri, Oct 23", "Sat, Oct 24"):
            expect(table).to_contain_text(day)
        expect(table).to_contain_text("On shift")
        expect(table).to_contain_text("Week total")
        send = pg.get_by_role("button", name="Send to Guardian")
        expect(send).to_be_disabled()
        expect(pg.get_by_text("Check out first.")).to_be_visible()
        expect(pg.get_by_text("Only you and Guardian see your hours.")).to_be_visible()
        no_money()
        axe("My hours, this week")

    step("CC-152 AC1 AC6 My hours shows each day of this week, with today's shift still going", this_week)

    def missing_and_fix():
        pg.get_by_role("button", name="Earlier week").click()
        expect(pg.locator(".hrs-nav-week")).to_contain_text("Last week")
        table = region("Hours, Oct 11 to 17")
        expect(table).to_contain_text("Check-out missing")
        expect(pg.get_by_text("Add the missing check-out first.")).to_be_visible()
        expect(pg.get_by_role("button", name="Send to Guardian")).to_be_disabled()
        axe("My hours, a week with a missing check-out")
        pg.get_by_role("button", name="Add check-out").click()
        dlg = pg.get_by_role("dialog", name="Correct a time")
        expect(dlg.get_by_label("Check-out time")).to_have_value("14:00")
        expect(dlg.get_by_role("button", name="Save correction")).to_be_disabled()
        dlg.get_by_label("Forgot to check in or out").check()
        axe("Correct a time sheet")
        dlg.get_by_role("button", name="Save correction").click()
        expect(pg.get_by_text("Check-out corrected")).to_be_visible()
        expect(table).not_to_contain_text("Check-out missing")
        expect(table).to_contain_text("Corrected")
        expect(table).to_contain_text("Forgot to check in or out")
        # Thursday 8:02 AM to 2:00 PM, and Friday and Saturday 8:02 AM to 2:05 PM.
        expect(pg.locator(".hrs-head .hrs-sum")).to_contain_text("18 h 4 min")

    step("CC-152 AC2 AC3 A missing check-out is flagged, and she adds it with a reason", missing_and_fix)

    def send_week():
        send = pg.get_by_role("button", name="Send to Guardian")
        expect(send).to_be_enabled()
        send.click()
        expect(pg.get_by_text("Sent to Guardian. This week is now locked.")).to_be_visible()
        expect(pg.get_by_text(re.compile("A sent week is locked"))).to_be_visible()
        expect(pg.get_by_role("button", name="Correct a time")).to_have_count(0)
        no_money()
        axe("My hours, a sent week")

    step("CC-152 AC4 She sends the week to Guardian, which locks it", send_week)

    def guardian_sees():
        signin("guardian")
        go("/app/guardian/approvals")
        expect(pg.get_by_role("heading", name="Hours from caregivers")).to_be_visible()
        week = pg.get_by_role("article", name="Hours from Caregiver, week of October 11")
        expect(week).to_be_visible()
        expect(week).to_contain_text("18 h 4 min")
        expect(week).to_contain_text("Corrected")
        expect(week).to_contain_text("Read only.")
        expect(week.get_by_role("button", name=re.compile("approve|dispute", re.I))).to_have_count(0)
        assert not MONEY.search(week.inner_text()), "the sent week mentions pay or money"
        axe("Guardian's Approvals with a sent week")
        pg.screenshot(path=f"{OUT}/s41-guardian-hours.png", full_page=True)

    step("CC-152 AC4 AC5 Guardian sees the sent week under Approvals, read only", guardian_sees)

    ctx.close()
    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
