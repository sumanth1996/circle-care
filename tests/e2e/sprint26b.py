"""Sprint 26 part 2 "Safer Doses": browser tests for CC-241, CC-242, CC-245, CC-247 and CC-248.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint26b.py

Everyone here is a fictional demo profile, and the label and warning wording is a proof-of-concept draft marked as
such. Guardian adds an as-needed medicine with the label's limits and records a dose. Elder taps "I took one" too
soon: she's warned in large text, told Guardian will see it, records anyway, and Guardian's lock screen says only "Circle
Care needs your attention". Caregiver on shift sees the limits but can't change them, and sees only the days she worked
in a medicine's history. Family member sees History until Elder pauses sharing. Guardian puts the warning on the next
visit's questions without the medicine's name. The demo scenario's as-needed medicine is labelled as dummy data.
Each screen gets an axe pass, and nothing runs off a narrow screen at Elder's largest text size.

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
# Tuesday Dec 29 2026, 11:00 AM Pacific: daytime, outside quiet hours.
TUESDAY = datetime.datetime(2026, 12, 29, 11, 0, tzinfo=PT)
TIME = r"\d{1,2}:\d\d\s[AP]M"
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s26b-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does

    def watch(page):
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    pg = ctx.new_page()
    pg.clock.set_system_time(TUESDAY)
    watch(pg)

    def go(path, page=None):
        page = page or pg
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        page.goto("about:blank")
        page.goto(B + path)

    def axe(label, page=None):
        page = page or pg
        page.add_script_tag(path=AXE)
        v = page.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def targets(region, label):
        small = region.evaluate("""el => [...el.querySelectorAll('button, a, input, [role=switch]')]
            .filter(x => x.offsetParent !== null && x.type !== 'file')
            .map(x => [x.textContent.trim() || x.getAttribute('aria-label') || x.tagName, x.getBoundingClientRect()])
            .filter(([, r]) => r.height < 44 || r.width < 44).map(([n, r]) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`)""")
        assert not small, f"{label} has targets under 44 px: {small}"

    def signin(persona, page=None):
        page = page or pg
        go(f"/app/sign-in/{persona}", page)
        if persona == "elder":
            page.get_by_role("button", name="Sign in with Face ID").click()
        else:
            page.get_by_role("button", name="Continue").click()
            page.get_by_label("6-digit code").fill("482913")
            page.get_by_role("button", name="Sign in").click()
        page.wait_for_url(f"**/app/{persona}", timeout=5000)
        dlg = page.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def demo(button):
        pg.get_by_role("button", name="Demo mode", exact=False).click()
        pg.get_by_role("button", name=button).click()
        pg.wait_for_timeout(500)

    def lis_row(page=None):
        page = page or pg
        return page.locator("[data-dose^='med-lisinopril@']")

    def no_overflow(loc, label):
        bad = loc.evaluate("""el => [el, ...el.querySelectorAll('*')]
            .filter(x => x instanceof HTMLElement && x.offsetParent !== null)
            .filter(x => x.getBoundingClientRect().right > window.innerWidth + 1)
            .map(x => x.tagName + ' ' + (x.textContent || '').trim().slice(0, 40)).slice(0, 5)""")
        assert not bad, f"{label} runs off the screen: {bad}"

    def card(name):
        return pg.locator("article").filter(has=pg.get_by_role("heading", name=re.compile(rf"^{name}\b")))

    # ---------------- CC-241 ----------------

    def add_prn():
        signin("guardian")
        go("/app/guardian/meds")
        pg.get_by_role("button", name="Add medicine").click()
        form = pg.get_by_role("dialog", name="Add a medicine")
        form.get_by_label("Name").fill("Naproxen")
        form.get_by_label("Strength").fill("220 mg")
        form.get_by_label("What it's for").fill("Pain (demo)")
        form.get_by_role("group", name="When it's taken").get_by_role("button", name="As needed").click()
        expect(form.get_by_label("Time 1")).to_have_count(0)
        expect(form).to_contain_text("Label limits not entered. Circle Care won't warn about timing for this medicine.")
        expect(form).to_contain_text("Dummy profile (demo)")
        form.get_by_label("Hours apart, from the label").fill("8")
        form.get_by_label("Most in 24 hours, from the label").fill("2")
        pg.wait_for_timeout(400)
        axe("The as-needed medicine form")
        form.get_by_role("button", name="Add as needed").click()
        c = card("Naproxen")
        expect(c).to_contain_text("As needed. The label says: at least 8 hours apart, no more than 2 in 24 hours.")
        expect(c).to_contain_text("Copied from the label by Guardian. If you're not sure, ask Elder's pharmacist.")
        expect(c).to_contain_text("Not given yet")
        expect(c).to_contain_text("Dummy profile (demo)")
        # Recorded like any medicine change (CC-37).
        go("/app/guardian/feed")
        expect(pg.get_by_text("Approved: Added Naproxen").first).to_be_visible()

    step("CC-241 Guardian adds an as-needed medicine with the label's limits", add_prn)

    # ---------------- CC-242 ----------------

    def record_dose():
        signin("guardian")
        go("/app/guardian/meds")
        c = card("Naproxen")
        c.get_by_role("button", name="Record dose: Naproxen").click()
        dlg = pg.get_by_role("dialog", name="Record Naproxen")
        expect(dlg).to_contain_text("Not given yet.")
        expect(dlg).not_to_contain_text(re.compile(r"next", re.I))
        pg.wait_for_timeout(400)
        axe("Record dose")
        dlg.get_by_role("button", name="Record dose").click()
        expect(card("Naproxen")).to_contain_text(re.compile(rf"Last given at {TIME} by Guardian"))

    step("CC-242 Guardian records a dose: it shows when it was last given and by whom", record_dose)

    def elder_too_soon():
        signin("elder")
        go("/app/elder/settings")
        pg.get_by_role("radio", name=re.compile("Largest text")).click()
        go("/app/elder")
        region = pg.get_by_role("region", name="Naproxen, as needed")
        expect(region).to_contain_text(re.compile(rf"Last given at {TIME} by Guardian"))
        targets(region, "Elder's as-needed card")
        no_overflow(region, "Elder's as-needed card at the largest text size")
        axe("Elder home with an as-needed medicine")
        region.get_by_role("button", name="I took one").click()
        dlg = pg.get_by_role("dialog", name="Sooner than the label says")
        expect(dlg).to_contain_text(re.compile(rf"The last one was given at {TIME} by Guardian\. The label says at least 8 hours apart\."))
        expect(dlg).to_contain_text("Guardian will see this.")
        targets(dlg.locator(".prn-elder"), "Elder's warning")
        no_overflow(dlg, "Elder's warning at the largest text size")
        pg.wait_for_timeout(400)
        axe("Elder's too-soon warning")
        pg.screenshot(path=f"{OUT}/s26b-elder-warning.png", full_page=True)
        dlg.get_by_role("button", name="Record anyway").click()
        expect(pg.get_by_text(re.compile(rf"Saved\. You took one at {TIME}\.")).first).to_be_visible()
        expect(region).to_contain_text(re.compile(rf"Last given at {TIME} by Elder"))
        signin("guardian")
        go("/app/guardian/alerts")
        alert = pg.get_by_text(re.compile(r"Elder recorded Naproxen at .*sooner than the label says")).first
        expect(alert).to_be_visible()
        expect(pg.get_by_text("Lock screen showed: “Circle Care needs your attention”").first).to_be_visible()

    step("CC-242 Elder taps 'I took one' too soon: warned, records anyway, Guardian is told", elder_too_soon)

    # ---------------- CC-245 ----------------

    def history_guardian():
        signin("guardian")
        go("/app/guardian/meds")
        card("Metformin").get_by_role("button", name="History").click()
        dlg = pg.get_by_role("dialog", name="Metformin history")
        expect(dlg).to_contain_text("Doses, last 14 days")
        expect(dlg.get_by_text(re.compile(rf"^Taken at {TIME} by (Caregiver|Elder)")).first).to_be_visible()
        expect(dlg.get_by_text(re.compile(rf"^Skipped at {TIME} by")).first).to_be_visible()
        expect(dlg).to_contain_text("Changes")
        pg.wait_for_timeout(400)
        axe("Metformin's history")
        pg.set_viewport_size({"width": 320, "height": 700})
        no_overflow(dlg, "History on a narrow screen")
        pg.set_viewport_size({"width": 390, "height": 844})
        dlg.get_by_role("button", name="Close").click()
        card("Naproxen").get_by_role("button", name="History").click()
        dlg = pg.get_by_role("dialog", name="Naproxen history")
        expect(dlg.get_by_text(re.compile(rf"^Taken \(as needed\) at {TIME} by Elder")).first).to_be_visible()
        expect(dlg).to_contain_text("Sooner than the label says")

    step("CC-245 Guardian sees 14 days of one medicine, as-needed doses with their warning", history_guardian)

    def history_caregiver():
        signin("caregiver")
        go("/app/caregiver")
        prn = pg.get_by_role("region", name="As-needed medicines")
        expect(prn).to_contain_text("As needed. The label says: at least 8 hours apart, no more than 2 in 24 hours.")
        expect(prn).to_contain_text("Only Elder or Guardian can change the label limits.")
        pg.get_by_role("region", name="Medicine history").get_by_role("button", name="History: Metformin").click()
        dlg = pg.get_by_role("dialog", name="Metformin history")
        expect(dlg).to_contain_text("Only the days you worked.")
        expect(dlg).not_to_contain_text("Changes")
        pg.wait_for_timeout(400)
        axe("Caregiver's view of a medicine's history")

    step("CC-245 Caregiver on shift sees the limits but can't change them, and only the days she worked", history_caregiver)

    def history_family():
        signin("family")
        go("/app/family/doses")
        pg.get_by_role("region", name="Medicine history").get_by_role("button", name="History: Metformin").click()
        expect(pg.get_by_role("dialog", name="Metformin history")).to_contain_text("Doses, last 14 days")
        pg.wait_for_timeout(400)
        axe("Family member's view of a medicine's history")
        signin("elder")
        go("/app/elder/privacy")
        pg.get_by_role("switch", name="Pause sharing").check(force=True)
        signin("family")
        go("/app/family/doses")
        expect(pg.get_by_role("region", name="Medicine history")).to_have_count(0)
        expect(pg.get_by_role("button", name=re.compile("^History"))).to_have_count(0)
        signin("elder")
        go("/app/elder/privacy")
        pg.get_by_role("switch", name="Pause sharing").uncheck(force=True)

    step("CC-245 Family member sees History only while Elder shares her medicines", history_family)

    # ---------------- CC-247 ----------------

    def ask_at_visit():
        signin("guardian")
        go("/app/guardian/meds")
        card("Naproxen").get_by_role("button", name="History").click()
        dlg = pg.get_by_role("dialog", name="Naproxen history")
        dlg.get_by_role("button", name=re.compile("^Ask at the next visit")).first.click()
        toast = pg.get_by_text(re.compile(r"Added to the questions for")).first
        expect(toast).to_be_visible()
        title = re.search(r"Added to the questions for (.+?), ", toast.text_content()).group(1)
        expect(dlg).to_contain_text("Asked for the next visit by Guardian")
        go("/app/guardian/questions")
        visit = pg.get_by_label("Visit", exact=True)
        visit.select_option(visit.evaluate("(el, t) => [...el.options].find(o => o.text.startsWith(t + ',')).value", title))
        q = pg.get_by_text(re.compile(rf"^On Dec 29 at {TIME}, Elder had an as-needed medicine sooner than its label says\.")).first
        expect(q).to_be_visible()
        expect(q).not_to_contain_text("Naproxen")
        axe("The visit's questions with the warning")

    step("CC-247 Guardian puts the warning on the next visit's questions, without the medicine's name", ask_at_visit)

    # ---------------- CC-248 ----------------

    def scenario():
        signin("guardian")
        demo("Load the Safer Doses scenario")
        go("/app/guardian/meds")
        c = card("Acetaminophen")
        expect(c).to_contain_text("As needed. The label says: at least 4 hours apart, no more than 3 in 24 hours.")
        expect(c).to_contain_text(re.compile(rf"Last given at {TIME} by Family member"))
        expect(c).to_contain_text("Dummy profile (demo)")
        c.get_by_role("button", name="History").click()
        dlg = pg.get_by_role("dialog", name="Acetaminophen history")
        expect(dlg).to_contain_text("Sooner than the label says")
        expect(dlg.get_by_text("Dummy profile (demo)").first).to_be_visible()
        pg.wait_for_timeout(400)
        axe("The scenario's as-needed medicine history")
        pg.screenshot(path=f"{OUT}/s26b-scenario-prn.png", full_page=True)

    step("CC-248 the scenario's as-needed medicine, doses and warning are labelled as dummy data", scenario)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
