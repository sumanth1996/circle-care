"""Sprint 28 "Shift Patterns & Coverage": browser tests for CC-264 to CC-271.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint28.py

Everyone here is a fictional demo profile. Guardian loads the Shift Patterns scenario: Caregiver works weekday mornings,
The evening caregiver (a made-up second caregiver) works evenings two days on and one off, Evening caregiver's first evening went to Caregiver, and
The evening caregiver can't work one evening, which leaves one gap. Guardian sets up a new repeating rota for Family member and sees six
weeks of dates before saving, changes "this and all after" with a before and after table, and asks Family member to
cover the gap; Family member says yes. Caregiver sees the tasks that moved to her, marks a day she can't work with a reason
only she sees, and Guardian sees the day without the reason. Guardian adds a task to the evening list. Elder's home
says who is coming today and reads it aloud. Each screen gets an axe pass.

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
# Tuesday Dec 29 2026, 11:00 AM Pacific: Caregiver is on her weekly shift (8 AM to 2 PM); the rota starts tomorrow.
TUESDAY = datetime.datetime(2026, 12, 29, 11, 0, tzinfo=PT)
errs = []
results = []

# Records what would be read aloud, instead of speaking it.
SPEECH = """
window.__spoken = [];
if (window.speechSynthesis) {
  window.speechSynthesis.speak = (u) => { window.__spoken.push(u.text); };
  window.speechSynthesis.cancel = () => {};
}
"""


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s28-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    ctx.add_init_script(SPEECH)
    pg = ctx.new_page()
    pg.clock.set_system_time(TUESDAY)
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

    def rota():
        go("/app/guardian/rota")
        expect(pg.get_by_role("heading", name="Rota & coverage")).to_be_visible()

    def coverage_status():
        return pg.get_by_role("status").filter(has_text="next 4 weeks")

    # ---------------- CC-271 ----------------

    def scenario():
        signin("guardian")
        demo("Load the Shift Patterns scenario")
        expect(pg.get_by_role("note").filter(has_text="Shift Patterns scenario").first).to_be_visible()
        rota()
        expect(coverage_status()).to_contain_text("1 uncovered shift in the next 4 weeks")
        expect(pg.locator("[data-testid=rota-gap]")).to_have_count(1)
        expect(pg.locator("[data-testid=rota-gap]")).to_contain_text("Soon")
        expect(pg.get_by_text("Dummy profile (demo)").first).to_be_visible()
        expect(pg.get_by_role("heading", name="Repeating rotas")).to_be_visible()
        expect(pg.locator(".list-row").filter(has_text="Evening · Evening caregiver")).to_contain_text("2 days on, 1 off")
        axe("Rota & coverage with the Shift Patterns scenario")
        pg.screenshot(path=f"{OUT}/s28-scenario.png", full_page=True)

    step("CC-271 the Shift Patterns scenario shows one gap, on labelled dummy profiles", scenario)

    # ---------------- CC-268 ----------------

    def day_lines():
        gap_day = pg.locator(".rota-day").filter(has=pg.locator("[data-testid=rota-gap]"))
        expect(gap_day).to_have_attribute("aria-label", re.compile(r"^\w+day, January 2: 1 gap\. Evening, 5:00 PM to 8:00 PM, uncovered\."))

    step("CC-268 a day with a gap reads as one line, gap first", day_lines)

    # ---------------- CC-264 ----------------

    def new_rota():
        rota()
        pg.get_by_role("button", name="New repeating rota").click()
        dlg = pg.get_by_role("dialog", name="New repeating rota")
        dlg.get_by_role("button", name="Days on, days off").click()
        expect(dlg).to_contain_text("Next 6 weeks: 28 shifts")
        expect(dlg.locator("[data-testid=rota-preview]")).to_contain_text("Wed, Dec 30")
        dlg.get_by_label("Shift type").select_option(label="Overnight")
        dlg.get_by_label("Starts").fill("22:00")
        dlg.get_by_label("Ends").fill("06:00")
        dlg.get_by_label("Caregiver").select_option(label="Family member (Grandson)")
        axe("The New repeating rota sheet")
        dlg.get_by_role("button", name="Save rota").click()
        expect(pg.locator(".list-row").filter(has_text="Overnight · Family member")).to_contain_text("2 days on, 1 off")
        expect(pg.locator("[data-testid=rota-shift]").filter(has_text="Overnight").first).to_contain_text("Family member")

    step("CC-264 Guardian sets up a repeating rota for Family member after seeing six weeks of dates", new_rota)

    # ---------------- CC-265 ----------------

    def this_and_after():
        rota()
        pg.get_by_role("button", name=re.compile(r"^Change the .* overnight shift$")).first.click()
        dlg = pg.get_by_role("dialog", name=re.compile(r"^Overnight shift"))
        dlg.get_by_role("button", name="This and all after").click()
        dlg.get_by_label("Starts").fill("21:00")
        table = dlg.get_by_role("table", name="What changes")
        expect(table.locator("tbody tr")).to_have_count(6)
        expect(table.locator("tbody tr").first).to_contain_text("10:00 PM")
        expect(table.locator("tbody tr").first).to_contain_text("9:00 PM")
        axe("The Change shift sheet")
        dlg.get_by_role("button", name="Save change").click()
        expect(pg.locator(".list-row").filter(has_text="Overnight · Family member").first).to_contain_text("9:00 PM to 6:00 AM")

    step("CC-265 Guardian changes this and all later overnight shifts after seeing before and after", this_and_after)

    # ---------------- CC-268 ----------------

    def ask_family():
        rota()
        pg.get_by_role("button", name=re.compile(r"^Ask someone to cover")).click()
        dlg = pg.get_by_role("dialog", name="Ask someone to cover")
        expect(dlg).not_to_contain_text("Evening caregiver")  # The evening caregiver said he can't work that day
        dlg.get_by_text("Family member").click()
        dlg.get_by_role("button", name="Send request").click()
        expect(pg.locator("[data-testid=rota-gap]")).to_contain_text("asked Family member")
        signin("family")
        go("/app/family/shifts")
        req = pg.get_by_role("group", name="Request to cover a shift")
        expect(req).to_contain_text("Evening shift")
        axe("Family member's shifts with a request to cover")
        req.get_by_role("button", name="Yes, I'll cover").click()
        expect(req).to_have_count(0)
        signin("guardian")
        rota()
        expect(coverage_status()).to_contain_text("Every shift is covered for the next 4 weeks.")

    step("CC-268 Guardian asks Family member to cover the gap and he says yes", ask_family)

    # ---------------- CC-266, CC-267 ----------------

    def caregiver_shifts():
        signin("caregiver")
        go("/app/caregiver/schedule")
        expect(pg.get_by_role("heading", name=re.compile("My shifts"))).to_be_visible()
        expect(pg.get_by_text("Moved from Evening caregiver's shift").first).to_be_visible()
        expect(pg.locator("[data-testid=my-shift]").filter(has_text="Evening").first).to_contain_text("Make dinner")
        axe("Caregiver's shifts with tasks that moved to her")
        pg.get_by_role("button", name="Days I can't work").click()
        dlg = pg.get_by_role("dialog", name="Days I can't work")
        dlg.get_by_label("From").fill("2026-12-31")
        dlg.get_by_label("Until").fill("2026-12-31")
        dlg.get_by_label("Reason (optional)").fill("Dentist")
        dlg.get_by_role("button", name="Save 1 day").click()
        expect(pg.get_by_text("Dentist (only you see this)")).to_be_visible()
        signin("guardian")
        rota()
        expect(coverage_status()).to_contain_text("1 uncovered shift")
        expect(pg.get_by_text("Dentist")).to_have_count(0)
        go("/app/guardian/alerts")
        expect(pg.get_by_text("Caregiver can't work on").first).to_be_visible()
        expect(pg.get_by_text("Dentist")).to_have_count(0)

    step("CC-266 CC-267 Caregiver sees moved tasks and marks a day off; Guardian sees the day, not the reason", caregiver_shifts)

    # ---------------- CC-269 ----------------

    def task_lists():
        rota()
        pg.get_by_role("group", name="Shift type").get_by_role("button", name="Evening").click()
        pg.get_by_label("New evening task").fill("Water the plants")
        pg.get_by_role("button", name="Add task").click()
        lst = pg.get_by_role("list", name="Evening shift tasks")
        expect(lst).to_contain_text("Water the plants")
        expect(lst).to_contain_text("Evening medicines (see the medicine schedule)")
        pg.get_by_role("button", name="Move Water the plants up").click()
        expect(lst.locator("li").nth(2)).to_contain_text("Water the plants")
        axe("The evening task list")

    step("CC-269 Guardian adds a task to the evening list and moves it up", task_lists)

    # ---------------- CC-270 ----------------

    def coming_today():
        signin("elder")
        tile = pg.get_by_role("region", name="Coming today")
        # 11 AM: Caregiver's weekly shift (8 AM to 2 PM) is on, so she is here until 2.
        expect(tile).to_contain_text("Caregiver is here")
        expect(tile).to_contain_text("With you until 2:00 PM")
        pg.get_by_role("button", name="Read who is coming today").click()
        pg.wait_for_function("window.__spoken.some(t => t.includes('Caregiver is with you'))", timeout=4000)
        assert "Caregiver is with you until 2 in the afternoon." in pg.evaluate("window.__spoken")
        axe("Elder's home with Coming today")
        pg.screenshot(path=f"{OUT}/s28-coming-today.png", full_page=True)

    step("CC-270 Elder's home says who is coming today and reads it aloud", coming_today)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
