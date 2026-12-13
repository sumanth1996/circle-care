"""Sprint 49 "Contacts, Medicine History & Safe Undo": browser tests for the screens added in Sprint 49.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint49.py

Everyone here is a fictional demo profile. Guardian adds a contact and Family member sees only what Elder lets
them see (CC-406, CC-407). Guardian searches and gets only what they're allowed to see (CC-412, CC-419). Guardian
deletes a note and restores it from Recently deleted (CC-429, CC-430). Guardian opens Medicine history (CC-411)
and prepares a doctor's report from the calendar (CC-118). Elder keeps the eye doctor's visits to themselves and
Guardian's calendar stops showing them (CC-109). Guardian picks when updates arrive (CC-445) and sees the time zone
setting (CC-441). Guardian turns on a calendar feed and the private link opens the feed (CC-388, CC-390). The
caregiver answers the weekly check-in (CC-148). Elder taps Read aloud on Home and taps again to stop (CC-447).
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
# Saturday Dec 12 2026, 10:00 AM Pacific: the weekly check-in is open and the caregiver is on shift.
SATURDAY = datetime.datetime(2026, 12, 12, 10, 0, tzinfo=PT)

# A pretend voice, so Read aloud shows, and a record of what would be read and how fast.
SPEECH = """
window.__said = [];
window.SpeechSynthesisUtterance = function (text) { this.text = text; this.rate = 1; };
const synth = { speak: (u) => window.__said.push({ text: u.text, rate: u.rate }), cancel: () => { window.__cancels = (window.__cancels || 0) + 1; },
  pause: () => {}, resume: () => {}, getVoices: () => [{ name: "Demo voice", lang: "en-US" }],
  speaking: false, pending: false, paused: false, addEventListener: () => {}, removeEventListener: () => {} };
Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
"""

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s49-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    ctx.add_init_script(SPEECH)
    pg = ctx.new_page()
    pg.clock.set_system_time(SATURDAY)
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

    def switch(name, on):
        sw = pg.get_by_role("switch", name=name)
        sw.evaluate("e => e.scrollIntoView({ block: 'center' })")
        sw.set_checked(on)
        expect(sw).to_be_checked(checked=on)

    # ---------------- CC-406, CC-407: the contacts book ----------------

    def guardian_adds_contact():
        signin("guardian")
        go("/app/guardian/contacts")
        expect(pg.get_by_role("heading", name="Contacts", exact=True)).to_be_visible()
        expect(pg.get_by_text("Eye clinic (demo)")).to_be_visible()
        expect(pg.get_by_role("link", name=re.compile(r"^Call Fog City Pharmacy \(demo\)"))).to_have_attribute("href", "tel:+14155550161")
        axe("Contacts")
        pg.get_by_role("button", name="Add a contact").click()
        dlg = pg.get_by_role("dialog", name="Add a contact")
        dlg.get_by_label("Name").fill("Dental office (demo)")
        dlg.get_by_label("Phone").fill("+1 (415) 555-0177")
        axe("Add a contact")
        dlg.get_by_role("button", name="Save contact").click()
        expect(pg.get_by_role("dialog", name="Add a contact")).to_have_count(0)
        expect(pg.get_by_text("Dental office (demo)")).to_be_visible()

    step("CC-406, CC-407 Guardian adds a contact and phone numbers are call links", guardian_adds_contact)

    def family_sees_shared_contacts():
        signin("family")
        go("/app/family/contacts")
        expect(pg.get_by_text("Fog City Pharmacy (demo)")).to_be_visible()
        expect(pg.get_by_text("Eye clinic (demo)")).to_have_count(0)
        expect(pg.get_by_role("button", name="Add a contact")).to_have_count(0)

    step("CC-406 Family member sees shared contacts only, and can't add one", family_sees_shared_contacts)

    # ---------------- CC-412, CC-419: search ----------------

    def guardian_searches():
        signin("guardian")
        go("/app/guardian/search")
        pg.get_by_role("searchbox").fill("pharmacy")
        hits = pg.get_by_role("region", name=re.compile(r"^Contacts"))
        expect(hits.get_by_role("link", name=re.compile("Fog City Pharmacy"))).to_be_visible()
        expect(pg.get_by_role("status")).to_have_text(re.compile(r"\d+ results?"))
        axe("Search")
        pg.get_by_role("searchbox").fill("zzqx")
        expect(pg.get_by_text("Nothing you can see matches", exact=False)).to_be_visible()

    step("CC-412, CC-419 Guardian searches across the circle", guardian_searches)

    def family_search_hides_private():
        signin("family")
        go("/app/family/search")
        pg.get_by_role("searchbox").fill("Eye clinic")
        expect(pg.get_by_role("link", name=re.compile("Eye clinic"))).to_have_count(0)

    step("CC-419 Family member's search never shows a Guardian-only contact", family_search_hides_private)

    # ---------------- CC-429, CC-430: delete and restore ----------------

    def delete_and_restore():
        signin("guardian")
        go("/app/guardian/notes")
        first = pg.get_by_role("button", name=re.compile(r"^Delete ")).first
        title = first.get_attribute("aria-label")[len("Delete "):]
        first.click()
        dlg = pg.get_by_role("dialog", name="Delete this note?")
        axe("Delete this note?")
        dlg.get_by_role("button", name="Delete", exact=True).click()
        toast("Moved to Recently deleted")
        go("/app/guardian/recently-deleted")
        restore = pg.get_by_role("button", name=f"Restore {title}")
        expect(restore).to_be_visible()
        axe("Recently deleted")
        restore.click()
        toast("Restored. The note is back.")
        expect(pg.get_by_text("Nothing deleted in the last 30 days.")).to_be_visible()
        go("/app/guardian/notes")
        expect(pg.get_by_role("button", name=f"Delete {title}")).to_be_visible()

    step("CC-429, CC-430 Guardian deletes a note and restores it", delete_and_restore)

    # ---------------- CC-411 and CC-118 ----------------

    def med_history_and_report():
        signin("guardian")
        go("/app/guardian/med-history")
        expect(pg.get_by_role("heading", name="Medicine history")).to_be_visible()
        axe("Medicine history")
        go("/app/guardian/calendar")
        # The calendar lists one day at a time: pick the next day with a doctor visit.
        day = pg.locator("button.cal-cell:not(.past)[aria-label*='Doctor visit']").first
        day.evaluate("e => e.scrollIntoView({ block: 'center' })")
        day.click()
        link = pg.get_by_role("link", name="Prepare report").first
        link.evaluate("e => e.scrollIntoView({ block: 'center' })")
        link.click()
        expect(pg.get_by_role("heading", name="Current medicines")).to_be_visible()
        expect(pg.get_by_role("button", name="Print or save as PDF")).to_be_visible()
        axe("Doctor report")

    step("CC-411, CC-118 Medicine history and a doctor's report from the calendar", med_history_and_report)

    # ---------------- CC-109: Elder keeps one clinic's visits private ----------------

    def elder_keeps_clinic_private():
        def guardian_finds_eye_exam(found):
            signin("guardian")
            go("/app/guardian/search")
            pg.get_by_role("searchbox").fill("Eye exam")
            hit = pg.get_by_role("link", name=re.compile("Eye exam"))
            if found:
                expect(hit.first).to_be_visible()
            else:
                expect(pg.get_by_text("Nothing you can see matches", exact=False)).to_be_visible()
                expect(hit).to_have_count(0)

        guardian_finds_eye_exam(True)
        signin("elder")
        go("/app/elder/my-visits")
        axe("My doctor visits")
        switch("Keep visits at Eye doctor to myself", True)
        expect(pg.get_by_text("Only you").first).to_be_visible()
        guardian_finds_eye_exam(False)
        signin("elder")
        go("/app/elder/my-visits")
        switch("Keep visits at Eye doctor to myself", False)
        guardian_finds_eye_exam(True)

    step("CC-109 Elder keeps the eye doctor's visits to themselves, then shares them again", elder_keeps_clinic_private)

    # ---------------- CC-445, CC-441: when updates arrive, my time zone ----------------

    def guardian_settings():
        signin("guardian")
        go("/app/guardian/settings")
        group = pg.get_by_role("radiogroup", name="When updates arrive")
        group.evaluate("e => e.scrollIntoView({ block: 'center' })")
        group.get_by_role("radio", name=re.compile("^Once a day")).check()
        toast("Updates: Once a day")
        expect(pg.get_by_text("Next batch", exact=False)).to_be_visible()
        expect(pg.get_by_label("Time zone").first).to_be_visible()
        axe("Settings with updates and time zone")
        group.get_by_role("radio", name=re.compile("^Right away")).check()

    step("CC-445, CC-441 Guardian picks when updates arrive and sees the time zone setting", guardian_settings)

    # ---------------- CC-388, CC-390: calendar feed ----------------

    def calendar_feed():
        signin("guardian")
        go("/app/guardian/calendar-feed")
        axe("Calendar feed")
        pg.get_by_role("button", name="Turn on my feed").click()
        link = pg.get_by_label(re.compile("Your private link")).input_value()
        assert "#/app/calendar-feed/" in link, f"the feed link can't open in this app: {link}"
        pg.goto("about:blank")
        pg.goto(link)
        expect(pg.get_by_label("Feed contents")).to_contain_text("BEGIN:VCALENDAR")
        axe("The feed")
        go("/app/guardian/calendar-feed")
        pg.get_by_role("button", name="Turn off").click()
        toast("Feed turned off")
        pg.goto("about:blank")
        pg.goto(link)
        expect(pg.get_by_text("This link doesn't work.", exact=False)).to_be_visible()

    step("CC-388, CC-390 Guardian's private feed link opens the feed, and stops once turned off", calendar_feed)

    # ---------------- CC-148: the caregiver's weekly check-in ----------------

    def caregiver_checkin():
        signin("caregiver")
        card = pg.get_by_role("link", name="Your weekly check-in. Four questions, just for you")
        card.evaluate("e => e.scrollIntoView({ block: 'center' })")
        card.click()
        expect(pg.get_by_role("heading", name="Your weekly check-in")).to_be_visible()
        groups = pg.get_by_role("radiogroup")
        for i in range(groups.count()):
            groups.nth(i).get_by_role("radio").nth(2).check(force=True)
        axe("Weekly check-in")
        pg.get_by_role("button", name="Save my answers").click()
        toast("Saved. Thank you for looking after yourself too.")

    step("CC-148 The caregiver answers the weekly check-in", caregiver_checkin)

    # ---------------- CC-447: read aloud ----------------

    def elder_reads_aloud():
        signin("elder")
        btn = pg.get_by_role("button", name=re.compile(r"^Read aloud: ")).first
        btn.evaluate("e => e.scrollIntoView({ block: 'center' })")
        box = btn.bounding_box()
        assert box and box["width"] >= 48 and box["height"] >= 48, f"Read aloud is smaller than 48px: {box}"
        name = btn.get_attribute("aria-label")[len("Read aloud: "):]
        btn.click()
        stop = pg.get_by_role("button", name=f"Stop reading {name}")
        expect(stop).to_have_attribute("aria-pressed", "true")
        said = pg.evaluate("window.__said")
        assert said and all(s["rate"] == 0.8 for s in said), f"not read at 0.8: {said}"
        before = pg.evaluate("window.__cancels || 0")
        stop.click()
        expect(pg.get_by_role("button", name=f"Read aloud: {name}")).to_have_attribute("aria-pressed", "false")
        assert pg.evaluate("window.__cancels || 0") > before, "the second tap didn't stop reading"
        axe("Elder Home with Read aloud")

    step("CC-447 Elder taps Read aloud, it reads at 0.8, and a second tap stops it", elder_reads_aloud)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
