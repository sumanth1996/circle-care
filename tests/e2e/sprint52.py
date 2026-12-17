"""Sprint 52 "Christmas Privacy Pack, Visit Swaps & Errand Runs": browser tests for the screens added in Sprint 52.

Leaving the circle, vaccines, Elder's usual day, meals and sleep, a hospital stay, falls, spare keys, pasting an
appointment, swapping a visit and errand runs. The rules behind each one are covered in
src/__tests__/sprint52-data.test.ts; this file checks that people can use the screens and that each one passes axe.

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
# Wednesday Dec 16 2026, 10:00 AM Pacific.
WEDNESDAY = datetime.datetime(2026, 12, 16, 10, 0, tzinfo=PT)

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s52-fail-{len(results)}.png", full_page=True)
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

    # ---------------- CC-439, CC-440: vaccines ----------------

    def vaccines():
        signin("guardian")
        go("/app/guardian/vaccines")
        heading("Vaccines")
        expect(pg.get_by_text("not medical advice", exact=False).first).to_be_visible()
        pg.get_by_role("button", name="Add a vaccine").click()
        form = pg.get_by_role("form", name="Add a vaccine")
        form.get_by_label("Vaccine", exact=True).fill("Flu")
        form.get_by_label("Given on").fill("2026-10-02")
        form.get_by_label("Next one due (optional)").fill("2027-10-01")
        form.get_by_role("button", name="Save").click()
        toast("Vaccine written down")
        expect(pg.get_by_test_id("vaccine").filter(has_text="Flu")).to_be_visible()
        axe("Vaccines")

    step("CC-439, CC-440 Guardian writes down a vaccine", vaccines)

    # ---------------- CC-443, CC-444: Elder's usual day ----------------

    def usual_day():
        signin("elder")
        go("/app/elder/usual-day")
        heading("My usual day")
        pg.get_by_label("About when").fill("07:30")
        pg.get_by_label("What usually happens").fill("Tea in the blue mug, then the crossword")
        pg.get_by_role("button", name="Add this line").click()
        line = pg.get_by_test_id("usual-line").filter(has_text="crossword")
        expect(line).to_be_visible()
        share = line.get_by_role("button", name="Only me")
        share.click()
        expect(line.get_by_role("button", pressed=True)).to_be_visible()
        axe("My usual day")
        signin("caregiver")
        go("/app/caregiver/usual-day")
        heading("Elder's usual day")
        expect(pg.get_by_test_id("usual-line").filter(has_text="crossword")).to_be_visible()

    step("CC-443, CC-444 Elder shares a line of her usual day with the caregiver", usual_day)

    # ---------------- CC-479, CC-480, CC-517, CC-518: meals and sleep ----------------

    def meals_sleep():
        signin("caregiver")
        go("/app/caregiver/meals-sleep")
        heading("Meals, drinks and sleep")
        pg.get_by_role("radiogroup", name="Meal").get_by_role("radio", name="Lunch").click()
        pg.get_by_label("Cups to drink").fill("2")
        pg.get_by_role("button", name="Log lunch").click()
        toast("Lunch logged")
        pg.get_by_role("button", name="Log last night").click()
        toast("Sleep logged")
        axe("Meals, drinks and sleep")

    step("CC-479, CC-480, CC-517, CC-518 Caregiver logs lunch and last night's sleep", meals_sleep)

    # ---------------- CC-501, CC-502: hospital stay ----------------

    def hospital():
        signin("guardian")
        go("/app/guardian/hospital")
        heading("Hospital stay")
        form = pg.get_by_role("form", name="Hospital stay")
        form.get_by_label("She went in on").fill("2026-12-15")
        form.get_by_label("Ward (only Elder and the people she allows see this)").fill("Ward 4")
        form.get_by_label("Visiting hours and what to bring (everyone sees this)").fill("Afternoons, bring her glasses")
        form.get_by_role("button", name="Start the stay").click()
        toast("Stay started. Reminders are paused.")
        expect(pg.get_by_test_id("stay-banner").first).to_be_visible()
        axe("Hospital stay")
        signin("family")
        go("/app/family/hospital")
        banner = pg.get_by_test_id("stay-banner").first
        expect(banner).to_contain_text("Afternoons")
        expect(banner).not_to_contain_text("Ward 4")
        signin("guardian")
        go("/app/guardian/hospital")
        pg.get_by_role("button", name="She's home").click()
        pg.get_by_role("button", name="Just end the stay").click()
        expect(pg.get_by_test_id("stay-banner")).to_have_count(0)

    step("CC-501, CC-502 Hospital stay pauses reminders and hides the ward from family", hospital)

    # ---------------- CC-503, CC-504: falls ----------------

    def fall_log():
        signin("family")
        go("/app/family/falls")
        heading("Falls")
        form = pg.get_by_role("form", name="Write down a fall")
        form.get_by_label("Where").fill("Kitchen")
        form.get_by_label("Who was told").fill("Guardian")
        form.get_by_role("button", name="Write it down").click()
        toast("No one was alerted")
        expect(pg.get_by_test_id("fall")).to_have_count(0)  # family can write but not read the list
        axe("Falls (family)")
        signin("guardian")
        go("/app/guardian/falls")
        row = pg.get_by_test_id("fall").filter(has_text="Kitchen")
        expect(row).to_be_visible()
        row.get_by_role("button", name="Add to visit prep").click()
        expect(row.get_by_text("On visit prep")).to_be_visible()

    step("CC-503, CC-504 Family writes down a fall; Guardian adds it to visit prep", fall_log)

    # ---------------- CC-507, CC-508: spare keys ----------------

    def spare_keys():
        signin("elder")
        go("/app/elder/spare-keys")
        holders = pg.get_by_role("group", name="Who has a spare key")
        holders.get_by_label("Family member").check()
        go("/app/elder/spare-keys")
        expect(pg.get_by_role("group", name="Who has a spare key").get_by_label("Family member")).to_be_checked()
        axe("Spare keys")
        signin("family")
        go("/app/family/spare-keys")
        expect(pg.get_by_test_id("my-key")).to_be_visible()
        expect(pg.get_by_test_id("key-list")).to_have_count(0)

    step("CC-507, CC-508 Elder picks who holds a spare key", spare_keys)

    # ---------------- CC-389: paste an appointment ----------------

    def paste_appointment():
        signin("guardian")
        go("/app/guardian/calendar")
        pg.get_by_role("button", name="Add appointment").click()
        pg.get_by_role("button", name="Paste a confirmation").click()
        pg.get_by_label(re.compile("Paste the confirmation text")).fill(
            "Your appointment with Dr. Reyes is on Jan 8, 2027 at 2:30 pm at Riverside Family Clinic.")
        pg.get_by_role("button", name="Read it").click()
        result = pg.get_by_test_id("paste-result")
        expect(result).to_contain_text("Reyes")
        expect(result).to_contain_text(re.compile("2:30"))
        axe("Paste an appointment")

    step("CC-389 Paste an appointment confirmation into the calendar", paste_appointment)

    # ---------------- CC-513, CC-514: visit swaps ----------------

    def visit_swaps():
        signin("family")
        go("/app/family/visit-swaps")
        heading("Swap a visit")
        pg.get_by_role("button", name="Ask someone to take it").first.click()
        pg.get_by_role("button", name="Ask", exact=True).click()
        toast("Asked")
        axe("Swap a visit")
        signin("guardian")
        go("/app/guardian/visit-swaps")
        ask = pg.get_by_test_id("swap-ask").first
        expect(ask).to_be_visible()
        ask.get_by_role("button", name="I'll take it").click()
        toast("It's your visit now")
        expect(pg.get_by_test_id("swap-ask")).to_have_count(0)

    step("CC-513, CC-514 Family asks for cover on a visit; Guardian takes it", visit_swaps)

    # ---------------- CC-515, CC-516: errand runs ----------------

    def errand_runs():
        signin("family")
        go("/app/family/errands")
        heading("Errand runs")
        start = pg.get_by_role("region", name="Start a run")
        start.get_by_label("Taking requests until").fill("12:00")
        start.get_by_role("button", name="Tell the circle").click()
        toast("The circle can add things now")
        run = pg.get_by_test_id("errand-run").first
        expect(run).to_be_visible()
        axe("Errand runs")
        signin("caregiver")
        go("/app/caregiver/errands")
        run = pg.get_by_test_id("errand-run").first
        run.get_by_label("Something to pick up").fill("Price $4 milk")
        run.get_by_role("button", name="Add", exact=True).click()
        expect(run.get_by_role("alert")).to_be_visible()
        run.get_by_label("Something to pick up").fill("Oat milk")
        run.get_by_role("button", name="Add", exact=True).click()
        expect(run).to_contain_text("Oat milk")

    step("CC-515, CC-516 Family starts an errand run; the caregiver adds to it", errand_runs)

    # ---------------- CC-437, CC-438: leaving the circle (last, it changes who is in the circle) ----------------

    def leave_circle():
        signin("family")
        go("/app/family/my-settings")
        sec = pg.get_by_role("region", name="Leave the circle")
        sec.get_by_role("button", name="Leave the circle").click()
        dlg = pg.get_by_role("dialog", name=re.compile("Leave Elder's circle"))
        expect(dlg).to_be_visible()
        expect(dlg.get_by_role("button", name="Stay in the circle")).to_be_focused()
        axe("Leave the circle")
        dlg.get_by_role("button", name="Leave the circle").click()
        signin("guardian")
        go("/app/guardian/circle-changes")
        heading("Circle changes")
        back = pg.get_by_test_id("hand-back").first
        expect(back).to_contain_text("left the circle")
        axe("Circle changes")
        back.get_by_role("button", name="Got it").click()
        expect(pg.get_by_test_id("hand-back")).to_have_count(0)

    step("CC-437, CC-438 Family leaves the circle; Guardian gets their jobs back", leave_circle)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
