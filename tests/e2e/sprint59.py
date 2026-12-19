"""Sprint 59: browser tests for Week Ahead, Quiet Members, Shift Preview & Corrections.

The week ahead by day, as each person may see it (CC-541), days that need someone and "I can help" (CC-542), members
who have gone quiet (CC-545) and a friendly hello (CC-546), the next-shift preview the evening before and Guardian's
switch for it (CC-237), and asking for a correction to a record, with the answers (CC-351). Every person is a clearly
labelled dummy profile. The rules behind each one are in src/__tests__/sprint59-data.test.ts; this file checks that
people can use the screens and that each one passes axe.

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
# Thursday Dec 17 2026, 10:00 AM Pacific. The week ahead runs Thu Dec 17 to Wed Dec 23. Family member's demo visit and
# the demo's "Company" help request and Diabetes follow-up are on Saturday Dec 19; Family member covers Sunday's shift;
# Guardian visits on Tuesday Dec 22. Caregiver works Monday to Saturday, 8 AM to 2 PM, so is on shift at 10 AM.
THURSDAY = datetime.datetime(2026, 12, 17, 10, 0, tzinfo=PT)
EVENING = datetime.datetime(2026, 12, 17, 17, 30, tzinfo=PT)
# 25 days on, with nobody but Guardian signing in: Family member and Caregiver have gone quiet.
QUIET = THURSDAY + datetime.timedelta(days=25)
FRIDAY = "2026-12-18"
NETWORK = ("Failed to fetch", "ERR_INTERNET_DISCONNECTED", "NetworkError", "Failed to load resource", "unsplash")

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s59-fail-{len(results)}.png", full_page=True)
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

    def context(when):
        global pg
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                            bypass_csp=True)  # only so axe can be injected, as a11y.py does
        pg = ctx.new_page()
        pg.clock.set_system_time(when)
        page_errors(pg)
        return ctx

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

    def week_day(name):
        return pg.get_by_role("list", name="The next 7 days").locator("li.s59-day").filter(
            has=pg.get_by_role("heading", level=2, name=re.compile(name)))

    # ================= Thursday morning =================

    ctx = context(THURSDAY)

    # ---------------- CC-541: the week ahead ----------------

    def guardian_week():
        signin("guardian")
        go("/app/guardian/week-ahead")
        heading("Week ahead")
        expect(pg.get_by_role("list", name="The next 7 days").locator("li.s59-day")).to_have_count(7)
        expect(week_day("^Today, Thu, Dec 17$")).to_be_visible()
        sat = week_day("Sat, Dec 19$")
        expect(sat).to_contain_text("Family member visiting, 2:00 PM to 4:00 PM")
        expect(sat).to_contain_text("Diabetes follow-up, 11:00 AM")
        expect(sat).to_contain_text("Company")
        expect(sat).not_to_contain_text("Needs someone")
        expect(week_day("Fri, Dec 18$")).to_contain_text("Needs someone")
        axe("Week ahead, Guardian")

    step("CC-541 Guardian opens Week ahead: 7 days with visits, appointments and open tasks by day", guardian_week)

    def others_week():
        signin("family")
        go("/app/family/week-ahead")
        heading("Week ahead")
        sat = week_day("Sat, Dec 19$")
        expect(sat).to_contain_text("Your visit, 2:00 PM to 4:00 PM")
        expect(sat).to_contain_text("Appointment, 11:00 AM")
        expect(sat).not_to_contain_text("Diabetes follow-up")
        axe("Week ahead, Family member")
        signin("caregiver")
        go("/app/caregiver/week-ahead")
        heading("Week ahead")
        expect(week_day("Fri, Dec 18$")).to_contain_text("Your shift, 8:00 AM to 2:00 PM")
        week = pg.get_by_role("list", name="The next 7 days")
        # No visit plan for a paid caregiver, and a request only for Family member stays with them.
        expect(week).not_to_contain_text("visiting")
        expect(week).not_to_contain_text("Company")
        expect(week).not_to_contain_text("No visit planned yet")
        axe("Week ahead, Caregiver")

    step("CC-541 Family member and Caregiver see only what Elder's sharing allows them elsewhere", others_week)

    # ---------------- CC-542: days that need someone ----------------

    def i_can_help():
        signin("guardian")
        go("/app/guardian/help")
        heading("Help board")
        pg.get_by_role("button", name="New request").click()
        dlg = pg.get_by_role("dialog", name="New request")
        dlg.get_by_text("A ride", exact=True).click()
        dlg.get_by_label("Date", exact=True).fill(FRIDAY)
        dlg.get_by_label("Time", exact=True).fill("11:00")
        dlg.get_by_role("button", name="Post", exact=True).click()
        toast("Request posted")
        signin("family")
        go("/app/family/week-ahead")
        fri = week_day("Fri, Dec 18$")
        expect(fri).to_contain_text("Needs someone")
        ride = fri.locator("li.s59-need").filter(has_text="A ride at 11:00 AM isn't taken yet")
        expect(ride).to_be_visible()
        axe("Week ahead with a day that needs someone")
        ride.get_by_role("link", name="I can help").click()
        pg.wait_for_url(re.compile(r".*/app/family\?show=help-[a-z0-9]+$"), timeout=6000)
        card = pg.locator("article.s59-shown")
        expect(card).to_contain_text("From your week ahead")
        card.get_by_role("button", name="I'll do it").click()
        toast("You have this")
        go("/app/family/week-ahead")
        fri = week_day("Fri, Dec 18$")
        expect(fri.locator("li.s59-need").filter(has_text="A ride")).to_have_count(0)
        fri.locator("li.s59-need").filter(has_text="No visit planned yet").get_by_role("link", name="I can help").click()
        pg.wait_for_url(re.compile(r".*/app/family/visits\?day=2026-12-18$"), timeout=6000)
        plan = pg.get_by_role("dialog", name="Plan a visit")
        expect(plan.get_by_label("Day")).to_have_value(FRIDAY)
        plan.get_by_role("button", name=re.compile(r"^Save")).click()
        toast("Visit planned for")
        go("/app/family/week-ahead")
        fri = week_day("Fri, Dec 18$")
        expect(fri).to_contain_text("Your visit")
        expect(fri).not_to_contain_text("Needs someone")

    step("CC-542 A day with an open ride and no visit needs someone; I can help opens the ride's claim, then the visit plan", i_can_help)

    # ---------------- CC-351: corrections ----------------

    def elder_asks():
        signin("elder")
        go("/app/elder/corrections")
        heading("Corrections")
        med = pg.get_by_role("article", name="Medicine: Lisinopril")
        expect(med).to_contain_text("Overdue")
        expect(med).to_contain_text("No answer yet after 30 days.")
        expect(med).to_contain_text("Dummy profile")
        axe("Corrections, Elder, with an overdue request")
        row = pg.get_by_role("list", name="Records you can ask about").locator("li").filter(has_text=re.compile(r"^Note from Caregiver"))
        row.get_by_role("button", name="Ask for a correction").click()
        dlg = pg.get_by_role("dialog", name="Ask for a correction")
        dlg.get_by_label("What's wrong?").fill("Dummy profile: we went to the rose garden, not the lake.")
        axe("Ask for a correction")
        dlg.get_by_role("button", name="Send", exact=True).click()
        toast("Sent to Caregiver")
        expect(pg.get_by_role("article", name=re.compile(r"^Note from Caregiver"))).to_contain_text("Waiting for an answer")

    step("CC-351 Elder sees an overdue request and asks for a correction to a caregiver's note", elder_asks)

    def caregiver_corrects():
        signin("caregiver")
        go("/app/caregiver/corrections")
        heading("Corrections")
        card = pg.get_by_role("article", name=re.compile(r"^Note from Caregiver"))
        expect(card).to_contain_text("we went to the rose garden")
        card.get_by_role("button", name="Correct it").click()
        form = card.get_by_role("form", name="Correct the record")
        form.get_by_label("The corrected words").fill("We walked to the rose garden. Elder loved the roses!")
        axe("Correcting a record")
        form.get_by_role("button", name="Save correction").click()
        toast("Corrected. Elder has been told.")
        signin("elder")
        go("/app/elder/corrections")
        done = pg.get_by_role("article", name=re.compile(r"^Note from Caregiver"))
        expect(done).to_contain_text("Corrected by Caregiver on")
        expect(done).to_contain_text("Original: We tried the new walking route")
        signin("guardian")
        go("/app/guardian/notes")
        expect(pg.get_by_text("We walked to the rose garden. Elder loved the roses!").first).to_be_visible()
        expect(pg.get_by_text(re.compile(r"Original:.*Stow Lake")).first).to_be_visible()
        axe("Notes with a corrected note")

    step("CC-351 The caregiver corrects it; the original stays visible, marked Corrected with who and when", caregiver_corrects)

    def declined_statement():
        signin("guardian")
        go("/app/guardian/corrections")
        card = pg.get_by_role("article", name="Medicine: Lisinopril")
        expect(card).to_contain_text("Overdue")
        card.get_by_role("button", name="Leave it as it is").click()
        form = card.get_by_role("form", name="Say why")
        form.get_by_label("Why it stays as it is").fill("Dummy profile: the pharmacy label says with water.")
        form.get_by_role("button", name="Send answer").click()
        toast("Answer sent to Elder")
        signin("elder")
        go("/app/elder/corrections")
        card = pg.get_by_role("article", name="Medicine: Lisinopril")
        expect(card).to_contain_text("Their reason: Dummy profile: the pharmacy label says with water.")
        card.get_by_role("button", name="Add my statement").click()
        form = card.get_by_role("form", name="Add my statement")
        form.get_by_label("My statement").fill("I take it with breakfast and a glass of water.")
        form.get_by_role("button", name="Save statement").click()
        toast("Your statement is kept with the record")
        expect(card).to_contain_text("Your statement: I take it with breakfast and a glass of water.")
        axe("Corrections, Elder, with a reason and her statement")

    step("CC-351 Guardian leaves a medicine as it is with a reason; Elder reads it and adds her own statement", declined_statement)

    ctx.close()

    # ================= Thursday evening =================

    ctx = context(EVENING)

    def preview():
        signin("caregiver")
        card = pg.get_by_role("region", name="Tomorrow's shift")
        card.scroll_into_view_if_needed()
        expect(card).to_contain_text("8:00 AM to 2:00 PM")
        card.get_by_role("link", name="See tomorrow's tasks").click()
        heading("Next shift")
        tasks = pg.get_by_role("list", name="Tomorrow's tasks")
        expect(tasks).to_contain_text("Breakfast")
        expect(tasks).not_to_contain_text("Drink a glass of water")
        axe("Next shift preview")
        signin("guardian")
        go("/app/guardian/privacy")
        expect(pg.get_by_text(re.compile(r"viewed the next-shift preview for Fri, Dec 18")).first).to_be_visible()

    step("CC-237 From 5 PM the evening before, the caregiver sees tomorrow's task names and times, and the view is logged", preview)

    def preview_off():
        signin("guardian")
        go("/app/guardian/circle")
        heading("Care circle")
        access = pg.get_by_role("group", name="Access settings: Caregiver")
        sw = access.get_by_role("switch", name="Next-shift preview")
        sw.scroll_into_view_if_needed()
        expect(sw).to_be_checked()
        axe("Care circle with a caregiver's access settings")
        sw.click()
        toast("Next-shift preview is off")
        signin("caregiver")
        expect(pg.get_by_role("region", name="Tomorrow's shift")).to_have_count(0)
        go("/app/caregiver/next-shift")
        heading("Next shift")
        expect(pg.get_by_role("status").filter(has_text="Previews of the next shift are off for you.")).to_be_visible()

    step("CC-237 Guardian turns the preview off in the caregiver's access settings, and no preview shows", preview_off)

    ctx.close()

    # ================= Three and a half weeks on =================

    ctx = context(THURSDAY)

    def gone_quiet():
        signin("guardian")  # the demo starts on Thursday
        pg.wait_for_timeout(600)  # the demo saves its state a moment after a change
        pg.clock.set_system_time(QUIET)
        signin("guardian")
        go("/app/guardian/circle")
        heading("Care circle")
        fam = pg.get_by_role("group", name="Gone quiet: Family member")
        fam.scroll_into_view_if_needed()
        expect(fam).to_contain_text("They may just be busy.")
        expect(pg.get_by_role("group", name="Gone quiet: Caregiver")).to_be_visible()
        expect(pg.get_by_role("group", name=re.compile(r"^Gone quiet: (Elder|Guardian)"))).to_have_count(0)
        axe("Care circle with quiet members")
        fam.get_by_role("button", name="Send a friendly hello").click()
        toast("Hello sent")
        expect(fam.get_by_role("button", name="Send a friendly hello")).to_be_disabled()
        expect(fam).to_contain_text("You can send another on Mon, Jan 25.")

    step("CC-545 CC-546 Guardian sees who has gone quiet and sends one friendly hello; the button rests 14 days", gone_quiet)

    def hello_arrives():
        signin("elder")
        go("/app/elder/privacy")
        expect(pg.locator("main")).not_to_contain_text("friendly hello")
        expect(pg.locator("main")).not_to_contain_text("Gone quiet")
        signin("family")
        go("/app/family/alerts")
        note = pg.get_by_text("Guardian says hello and hopes you're well.").first
        expect(note).to_be_visible()
        axe("Family member's alerts with a friendly hello")

    step("CC-546 Only the member gets the hello, in the app; Elder never sees it", hello_arrives)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
