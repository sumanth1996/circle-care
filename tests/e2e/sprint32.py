"""Sprint 32 "Covered Breaks & Training": browser tests for CC-279 to CC-284.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint32.py

Everyone here is a fictional demo profile. Guardian adds the steps the care team showed her to "Help with shower"
(a plain http link is refused first). Caregiver, on shift, and Family member each ask to be shown how; the question lands on the
next doctor visit's list with both names, and Elder shares it with everyone on the list. Guardian records that Caregiver
was shown, and Family member sees the record but can't change it. Guardian sets a weekly break on Wednesdays with Family member to
ask; Family member takes it from his Help board. On Wednesday afternoon Family member gets Guardian's alerts while she's off, and
Guardian gets one short summary after. The next week nobody takes it, so Guardian hears the evening before, moves it
and then skips it. Each screen gets an axe pass.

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
# Monday Dec 28 2026, 10:00 AM Pacific: Caregiver is on her weekly shift (8 AM to 2 PM). The diabetes follow-up is
# Wednesday at 11, so it's the next doctor visit.
MONDAY = datetime.datetime(2026, 12, 28, 10, 0, tzinfo=PT)
# Wednesday Dec 30: Guardian's break runs 2 PM to 5 PM.
DURING = datetime.datetime(2026, 12, 30, 14, 30, tzinfo=PT)
AFTER = datetime.datetime(2026, 12, 30, 17, 10, tzinfo=PT)
# Tuesday Jan 5, 6:10 PM: nobody has taken Wednesday's break, so Guardian hears about it.
EVE = datetime.datetime(2027, 1, 5, 18, 10, tzinfo=PT)
TASK = "Help with shower"
QUESTION = f"Can someone show us how to do this? Task: {TASK}"
STEPS = "1. Lock the shower chair brakes. 2. Test the water on your wrist first. 3. Stay within reach the whole time."
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s32-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(MONDAY)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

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

    def follow_up_list():
        # The questions page opens on the soonest visit (today's refill); the training question is on the doctor visit.
        sel = pg.get_by_label("Visit", exact=True)
        sel.select_option(sel.locator("option", has_text="Diabetes follow-up").first.get_attribute("value"))
        return pg.get_by_role("listitem", name=QUESTION)

    def week_row(when):
        return pg.get_by_role("article", name=f"Break {when}")

    # ---------------- CC-282 ----------------

    def add_steps():
        signin("guardian")
        go("/app/guardian/tasks")
        expect(pg.get_by_role("heading", name="Care tasks")).to_be_visible()
        axe("Care tasks")
        pg.get_by_role("list", name="Care tasks").get_by_role("link", name=re.compile(f"^{TASK}")).click()
        expect(pg.get_by_role("heading", name=TASK)).to_be_visible()
        pg.get_by_role("button", name="Add steps").click()
        form = pg.get_by_role("form", name="Steps for this task")
        form.get_by_label("Steps", exact=True).fill(STEPS)
        form.get_by_label("Link", exact=True).fill("http://example.org/shower-video")
        form.get_by_role("button", name="Save steps").click()
        expect(form.get_by_role("alert")).to_have_text("Links need to start with https://")
        form.get_by_label("Link", exact=True).fill("https://example.org/shower-video")
        form.get_by_role("button", name="Save steps").click()
        expect(pg.get_by_text("Added by Guardian", exact=False)).to_be_visible()
        expect(pg.get_by_text("Lock the shower chair brakes", exact=False)).to_be_visible()
        expect(pg.get_by_text("Guardian added these steps. Circle Care doesn't check them.", exact=False)).to_be_visible()
        link = pg.get_by_role("link", name="example.org/shower-video")
        expect(link).to_have_attribute("target", "_blank")
        expect(link).to_have_attribute("rel", re.compile(r"\bnoopener\b"))
        axe("A care task with Guardian's steps")
        pg.screenshot(path=f"{OUT}/s32-task-steps.png", full_page=True)

    step("CC-282 Guardian adds steps to a care task; only an https link is taken, and it opens outside the app", add_steps)

    # ---------------- CC-283 ----------------

    def caregiver_asks():
        signin("caregiver")
        # CC-332: the shower is done by 10 AM, so its row waits under Done today's Show all.
        pg.get_by_role("region", name="Done today").get_by_role("button", name=re.compile("^Show all")).click()
        pg.get_by_role("link", name=f"How to do {TASK}").click()
        expect(pg.get_by_role("heading", name=TASK)).to_be_visible()
        expect(pg.get_by_text("Lock the shower chair brakes", exact=False)).to_be_visible()
        pg.get_by_role("button", name="I'd like training on this").click()
        expect(pg.get_by_role("status").filter(has_text="You asked to be shown how")).to_be_visible()
        axe("Caregiver's view of the task after asking for training")

    step("CC-283 Caregiver, on shift, opens the task from her day and asks to be shown how", caregiver_asks)

    def family_asks():
        signin("family")
        go("/app/family/tasks/t-bath")
        pg.get_by_role("button", name="I'd like training on this").click()
        expect(pg.get_by_role("status").filter(has_text="You asked to be shown how")).to_be_visible()
        go("/app/family/questions")
        item = follow_up_list()
        expect(item).to_contain_text("Asked by Caregiver and Family member")
        expect(item).to_contain_text("Only Elder, Guardian and who asked see this")
        axe("Family member's question list with the training question")

    step("CC-283 Family member asks too; one question on the next doctor visit names both of them", family_asks)

    def elder_shares():
        signin("elder")
        go("/app/elder/questions")
        item = follow_up_list()
        expect(item).to_contain_text("Asked by Caregiver and Family member")
        item.get_by_role("button", name="Share").click()
        expect(item).to_contain_text("Elder shared this with everyone on the list")
        axe("Elder's question list after sharing")

    step("CC-283 Elder shares the training question with everyone on the list", elder_shares)

    # ---------------- CC-284 ----------------

    def record_shown():
        signin("guardian")
        go("/app/guardian/tasks/t-bath")
        expect(pg.get_by_text("Asked to be shown: Caregiver, Family member")).to_be_visible()
        pg.get_by_role("button", name="Record who was shown").click()
        form = pg.get_by_role("form", name="Record who was shown how")
        form.get_by_label("Who was shown").select_option(label="Caregiver")
        axe("Recording who was shown how")
        form.get_by_role("button", name="Save record").click()
        expect(pg.get_by_role("list", name="Shown how")).to_contain_text("Shown how: Caregiver, Mon, Dec 28")
        expect(pg.get_by_text("Asked to be shown: Family member")).to_be_visible()
        signin("family")
        go("/app/family/tasks/t-bath")
        expect(pg.get_by_role("list", name="Shown how")).to_contain_text("Shown how: Caregiver, Mon, Dec 28")
        expect(pg.get_by_text("Only Guardian records who was shown how.")).to_be_visible()
        expect(pg.get_by_role("button", name="Record who was shown")).to_have_count(0)
        axe("Family member's view of the training record")

    step("CC-284 Guardian records that Caregiver was shown how; Family member can read the record, not change it", record_shown)

    # ---------------- CC-279 ----------------

    def set_break():
        signin("guardian")
        go("/app/guardian/breaks")
        expect(pg.get_by_role("heading", name="Your weekly break")).to_be_visible()
        form = pg.get_by_role("form", name="Weekly break")
        form.get_by_label("Day", exact=True).select_option(label="Wednesday")
        expect(form.get_by_label("Ask Family member")).to_be_checked()
        expect(form.get_by_label("Ask Caregiver")).to_have_count(0)  # a paid caregiver isn't offered
        form.get_by_label("Break starts").fill("17:00")
        form.get_by_label("Break ends").fill("14:00")
        form.get_by_role("button", name="Save break").click()
        expect(form.get_by_role("alert")).to_have_text("Your break needs to end after it starts, on the same day.")
        form.get_by_label("Break starts").fill("14:00")
        form.get_by_label("Break ends").fill("17:00")
        form.get_by_label("Note for them").fill("I'll have my phone on.")
        axe("The weekly break form")
        form.get_by_role("button", name="Save break").click()
        expect(pg.get_by_role("region", name="Your break", exact=True)).to_contain_text("Wednesdays, 2:00 PM to 5:00 PM")
        row = week_row("Wed, Dec 30, 2:00 PM to 5:00 PM")
        expect(row).to_contain_text("No one has it yet")
        axe("Guardian's weekly break")
        go("/app/guardian/calendar")
        expect(pg.locator("[role=gridcell][aria-label*=\"Guardian's break 2:00 PM to 5:00 PM\"]")).to_have_count(1)

    step("CC-279 Guardian sets a weekly break, asks Family member only, and it shows on her calendar with the time alone", set_break)

    def family_takes_it():
        signin("family")
        card = pg.get_by_role("article", name="Guardian's break")
        expect(card).to_contain_text("I'll have my phone on.")
        axe("Family member's Help board with Guardian's break")
        card.get_by_role("button", name="I'll cover it").click()
        banner = pg.get_by_role("link", name="You're covering Guardian's break")
        expect(banner).to_contain_text("Wed, Dec 30, 2:00 PM to 5:00 PM")
        banner.click()
        pg.wait_for_url("**/app/family/breaks")
        expect(pg.get_by_role("heading", name="Breaks you've taken")).to_be_visible()
        axe("Family member's breaks")
        signin("guardian")
        go("/app/guardian/breaks")
        expect(week_row("Wed, Dec 30, 2:00 PM to 5:00 PM")).to_contain_text("Family member has it")

    step("CC-279 Family member takes the break from his Help board, and Guardian sees he has it", family_takes_it)

    # ---------------- CC-280 ----------------

    def covering():
        pg.clock.set_system_time(DURING)
        signin("guardian")
        expect(pg.get_by_role("region", name="Your break", exact=True)).to_contain_text("Family member is covering your break until 5:00 PM")
        axe("Guardian's home while Family member covers her break")
        demo("Simulate a missed dose")
        signin("family")
        expect(pg.get_by_role("link", name="Covering Guardian's break")).to_contain_text("until 5:00 PM")
        go("/app/family/breaks")
        expect(pg.get_by_role("region", name="Covering now")).to_contain_text("You're covering Guardian's break until 5:00 PM")
        expect(pg.get_by_role("heading", name="Alerts while you cover")).to_be_visible(timeout=10000)
        expect(pg.locator(".away-alert").filter(has_text="overdue").first).to_be_visible()
        axe("Family member's breaks while he covers")
        pg.screenshot(path=f"{OUT}/s32-covering.png", full_page=True)

    step("CC-280 While Guardian's break runs, her alerts that Family member can see go to him too", covering)

    def summary():
        pg.clock.set_system_time(AFTER)
        signin("guardian")
        sum_ = pg.get_by_role("region", name="While you were on your break")
        expect(sum_).to_contain_text("Family member covered Wed, Dec 30, 2:00 PM to 5:00 PM.")
        expect(sum_).to_contain_text(re.compile(r"\d+ alerts? went to Family member"))
        axe("Guardian's summary after her break")
        sum_.get_by_role("button", name="Got it").click()
        expect(pg.get_by_role("region", name="While you were on your break")).to_have_count(0)
        signin("family")
        go("/app/family/breaks")
        expect(pg.get_by_role("region", name="Your last break cover")).to_contain_text("Thank you for covering Guardian's break, Wed, Dec 30.")
        axe("Family member's thank-you after the break")

    step("CC-280 When the break ends Guardian gets one short summary, and Family member is thanked", summary)

    # ---------------- CC-281 ----------------

    def nobody_took_it():
        pg.clock.set_system_time(EVE)
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text("No one has picked up your break tomorrow, 2:00 PM to 5:00 PM.", exact=False).first).to_be_visible()
        go("/app/guardian/breaks")
        row = week_row("Wed, Jan 6, 2:00 PM to 5:00 PM")
        expect(row.get_by_role("status")).to_have_text("No one has picked this up. Keep it, move it or skip this week.")
        axe("Guardian's break with no one to cover it")
        row.get_by_role("button", name="Move", exact=True).click()
        move = row.get_by_role("form", name="Move this week's break")
        move.get_by_label("New day").fill("2027-01-06")
        move.get_by_label("New start").fill("10:00")
        move.get_by_label("New end").fill("12:00")
        move.get_by_role("button", name="Move this week").click()
        moved = week_row("Wed, Jan 6, 10:00 AM to 12:00 PM")
        expect(moved).to_contain_text("moved this week")
        expect(pg.get_by_role("region", name="Your break", exact=True)).to_contain_text("Wednesdays, 2:00 PM to 5:00 PM")
        moved.get_by_role("button", name="Skip this week").click()
        expect(moved).to_have_count(0)
        expect(pg.get_by_role("region", name="Your break", exact=True)).to_contain_text("Wednesdays, 2:00 PM to 5:00 PM")
        axe("Guardian's break after skipping a week")

    step("CC-281 The evening before an untaken break Guardian hears about it, moves that week, then skips it", nobody_took_it)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
