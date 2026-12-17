"""Sprint 55 "Holiday Together": browser tests for the screens added in Sprint 55.

Elder's wish list with a claim and Guardian's suggestion, calm checks while planning a visit (a clash with Elder's
appointment and her quiet day), "Not today" with the visitor's calm note and the countdown message, the photo of the
day, and Our year together with dates to remember, the reading voice and conversation starters. The rules behind each
one are covered in src/__tests__/sprint55-data.test.ts; this file checks that people can use the screens and that each
one passes axe.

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
        try: pg.screenshot(path=f"{OUT}/s55-fail-{len(results)}.png", full_page=True)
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

    # ---------------- CC-369, CC-370: the wish list ----------------

    def wish_list():
        signin("elder")
        go("/app/elder/wishes")
        heading("My wish list")
        pg.get_by_label("What would you like?").fill("Warm slippers")
        pg.get_by_role("button", name="Add to my list").click()
        toast("Added to your wish list")
        pg.locator("li", has_text="A night light for the hallway").get_by_role("button", name="No thanks").click()
        toast("Taken off your list")
        axe("My wish list, Elder")
        signin("family")
        go("/app/family/wishes")
        heading("Elder's wish list")
        pg.locator("li", has_text="Warm slippers").get_by_role("button", name="I'll get this").click()
        toast("It's yours to get")
        expect(pg.locator("li", has_text="Warm slippers").get_by_text("You're getting this")).to_be_visible()
        axe("Wish list, Family")
        signin("guardian")
        go("/app/guardian/wishes")
        expect(pg.locator("li", has_text="Warm slippers").get_by_text("Taken", exact=True)).to_be_visible()
        expect(pg.get_by_text("Elder kept the list as it is.", exact=False)).to_be_visible()
        axe("Wish list, Guardian")
        signin("elder")
        go("/app/elder/wishes")
        expect(pg.locator("li", has_text="Warm slippers")).to_be_visible()
        expect(pg.get_by_text("Taken", exact=True)).to_have_count(0)
        expect(pg.get_by_text("You're getting this")).to_have_count(0)

    step("CC-369, CC-370 Elder adds a wish, family claims it, Elder never sees who; No thanks to a suggestion", wish_list)

    # ---------------- CC-449, CC-450: calm checks while planning ----------------

    def plan_checks():
        signin("family")
        go("/app/family/visits")
        heading("Who's visiting Elder")
        pg.get_by_role("button", name="Plan a visit").first.click()
        dlg = pg.get_by_role("dialog")
        dlg.get_by_label("Day").fill("2026-12-24")
        dlg.get_by_label("From").fill("10:30")
        dlg.get_by_label("To").fill("12:00")
        expect(dlg.get_by_text("Eye exam", exact=False)).to_be_visible()
        axe("Visit form with a clash")
        dlg.get_by_role("button", name="Save anyway").click()
        toast("Visit planned")
        expect(pg.get_by_text("Clash: Eye exam", exact=False).first).to_be_visible()
        pg.get_by_role("button", name="Plan a visit").first.click()
        dlg = pg.get_by_role("dialog")
        dlg.get_by_label("Day").fill("2026-12-26")
        dlg.get_by_label("From").fill("14:00")
        dlg.get_by_label("To").fill("15:00")
        expect(dlg.get_by_text("Saturday is Elder's quiet day.", exact=False)).to_be_visible()
        expect(dlg.get_by_role("button", name=re.compile("^Use "))).to_be_visible()
        dlg.get_by_role("button", name="Save anyway").click()
        toast("Visit planned")
        expect(pg.get_by_text("Quiet day", exact=True).first).to_be_visible()
        axe("Visit plan with clash and quiet day marks")

    step("CC-449, CC-450 Family plans over Elder's appointment and quiet day, and saves anyway", plan_checks)

    # ---------------- CC-472, CC-522, CC-523: countdown message and Not today ----------------

    def not_today():
        signin("family")
        go("/app/family/visits")
        pg.get_by_role("button", name="Plan a visit").first.click()
        dlg = pg.get_by_role("dialog")
        dlg.get_by_label("Day").fill("2026-12-18")
        dlg.get_by_label("From").fill("15:00")
        dlg.get_by_label("To").fill("16:00")
        dlg.get_by_role("button", name="Save visit").click()
        toast("Visit planned")
        signin("elder")
        pg.get_by_role("button", name="Not tomorrow").click()
        toast("Visits held tomorrow")
        expect(pg.get_by_text("Visits are held tomorrow.")).to_be_visible()
        # Tomorrow is held, so the countdown moves on to the next visit, with its message.
        expect(pg.get_by_text("Bringing the photo album", exact=False)).to_be_visible(timeout=6000)
        axe("Elder home with visits held")
        pg.get_by_role("button", name="Hide message").click()
        toast("Message hidden")
        expect(pg.get_by_text("Bringing the photo album", exact=False)).to_have_count(0)
        signin("family")
        note = pg.locator("section.s55-held-note")
        expect(note.get_by_role("heading", name="Elder would like a quiet day")).to_be_visible(timeout=6000)
        expect(note.get_by_role("link", name="Send a message", exact=True)).to_be_visible()
        expect(note.get_by_role("link", name="Call", exact=True)).to_be_visible()
        axe("Family home with the calm note")
        signin("elder")
        pg.get_by_role("button", name="Visits are fine again").click()
        toast("Visits are back on tomorrow")
        expect(pg.get_by_role("button", name="Not tomorrow")).to_be_visible()

    step("CC-472, CC-522, CC-523 Elder holds tomorrow's visits, the visitor gets a calm note, Elder hides a message", not_today)

    # ---------------- CC-487, CC-488: photo of the day ----------------

    def photo_of_day():
        signin("family")
        go("/app/family/photos")
        heading("Photo of the day")
        pg.locator("label.s55-pick-item").nth(1).click()
        pg.get_by_label("Caption (optional)").fill("Sunday by the water")
        pg.get_by_role("button", name="Share photo").click()
        toast("Shared to Elder's home")
        axe("Photo of the day, Family")
        signin("elder")
        tile = pg.locator("section.s55-photo")
        expect(tile.get_by_role("heading", name="Photo of the day")).to_be_visible(timeout=6000)
        tile.get_by_role("button", name="Next", exact=True).click()
        expect(tile.get_by_text("Sunday by the water")).to_be_visible()
        axe("Elder home with the photo of the day")
        tile.get_by_role("button", name="Keep", exact=True).click()
        toast("Kept in your favourites")
        expect(pg.get_by_role("heading", name="Favourites")).to_be_visible()
        pg.locator("section.s55-photo").get_by_role("button", name="Hide", exact=True).click()
        toast("Photo hidden")

    step("CC-487, CC-488 Family shares a photo; Elder steps to it, keeps it and hides another", photo_of_day)

    # ---------------- CC-372, CC-396, CC-397, CC-448, CC-532, CC-533 ----------------

    def year_and_dates():
        signin("elder")
        go("/app/elder/year")
        heading("Our year together")
        pg.get_by_label("Everyone in the circle sees it at the top", exact=False).fill("Thank you all for a lovely year.")
        pg.get_by_role("button", name="Add to recap").click()
        toast("Added to the recap")
        axe("Our year together, Elder")
        go("/app/elder/settings")
        pg.get_by_role("radio", name="Slow", exact=True).click()
        toast("Saved")
        expect(pg.get_by_role("button", name="Try it", exact=True)).to_be_visible()
        axe("Elder settings with the reading voice")
        signin("family")
        go("/app/family/year")
        expect(pg.get_by_text("Thank you all for a lovely year.")).to_be_visible()
        axe("Our year together, Family")
        go("/app/family/dates")
        heading("Dates to remember")
        pg.get_by_role("switch", name="Remind me 3 days before").check(force=True)
        toast("Date notes on")
        pg.get_by_label("Whose date").fill("Cousin Ada")
        pg.get_by_label("Month").select_option("3")
        pg.locator("#rd-day").select_option("9")  # the label text also holds the 31 option names
        pg.get_by_role("button", name="Add date").click()
        toast("Date added")
        expect(pg.get_by_text("March 9")).to_be_visible()
        axe("Dates to remember, Family")
        signin("caregiver")
        expect(pg.get_by_role("heading", name="Things to talk about today")).to_be_visible(timeout=6000)
        expect(pg.get_by_text("Speak slowly, one idea at a time.")).to_be_visible()

    step("CC-372, CC-396, CC-397, CC-448, CC-532, CC-533 Year recap, reading voice, dates and starters", year_and_dates)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
