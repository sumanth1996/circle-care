"""Sprint 29 "Noticed a Change": browser tests for CC-257 to CC-263.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint29.py

Everyone here is a fictional demo profile. Guardian loads the Noticed a Change scenario: on Health she sees plain counts
("Eating: noticed on 3 days", who noted them), a settled mood note and the eating count already on the next visit's
questions. She adds the sleeping count to the visit and marks the sleeping note settled. Caregiver, on shift, sees
yesterday's change at the top of the last hand-off, gets the health-detail hint when her note names a medicine, and
notes a change in eating. Family member notes a change after his own visit. At 6:30 PM Guardian's recap has one line for each,
and the 7 PM notice never names them. Elder reads every note in large text, takes Family member off her list, and Family member sees
no notes; Guardian is told. Each screen gets an axe pass.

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
# Tuesday Jan 12 2027, 10:00 AM Pacific: Caregiver is on her shift (8 AM to 2 PM) and Monday's hand-off is still unread.
TUESDAY = datetime.datetime(2027, 1, 12, 10, 0, tzinfo=PT)
EVENING = datetime.datetime(2027, 1, 12, 18, 30, tzinfo=PT)
SEVEN = datetime.datetime(2027, 1, 12, 19, 5, tzinfo=PT)
FOOTER = "These are notes from Elder's circle, not a medical check. If you're worried, call Elder's doctor's office. In an emergency, call 911."
PICK = "Pick what you noticed, or choose Nothing new."
AREAS = ["Eating", "Sleeping", "Getting around", "Mood", "Memory or confusion", "Something else"]
ALARM = re.compile(r"\b(risk|decline|symptom|worse|trend)\b|[↑↓]", re.I)
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s29-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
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

    def toggle(sw, on):
        # A toast can sit over a switch near the bottom of a phone screen, so a click may land on the toast.
        # Space on the focused switch is what a keyboard user does, and nothing can cover it.
        if sw.is_checked() != on:
            sw.focus()
            sw.press("Space")
        expect(sw).to_be_checked() if on else expect(sw).not_to_be_checked()

    def changes():
        return pg.get_by_role("region", name="Changes noticed")

    def pick(region, label):
        btn = region.get_by_role("button", name=label, exact=True)
        btn.click()
        expect(btn).to_have_attribute("aria-pressed", "true")

    # ---------------- CC-263 and CC-259 ----------------

    def guardian_counts():
        signin("guardian")
        demo("Load the Noticed a Change scenario")
        expect(pg.get_by_role("note").filter(has_text="Noticed a Change scenario").first).to_be_visible()
        go("/app/guardian/health")
        c = changes()
        expect(c).to_contain_text("Eating: noticed on 3 days")
        expect(c).to_contain_text("Noted by Caregiver (2 days) and Family member (1 day)")
        expect(c).to_contain_text("Sleeping: noticed on 1 day")
        expect(c).not_to_contain_text("Mood: noticed")
        expect(c).to_contain_text("On the visit list")
        expect(c).to_contain_text("Settled (1)")
        expect(c).to_contain_text(FOOTER)
        assert not ALARM.search(c.inner_text()), "the counts use a trend or alarm word"
        axe("Guardian's Changes noticed, this week")
        pick(c, "Last 2 weeks")
        expect(c).to_contain_text("Eating: noticed on 3 days")
        pick(c, "This week")
        pg.screenshot(path=f"{OUT}/s29-changes-noticed.png", full_page=True)

    step("CC-263 CC-259 The scenario loads with the demo label; Guardian sees plain counts, who noted them, and the footer", guardian_counts)

    # ---------------- CC-260 ----------------

    def ask_at_visit():
        c = changes()
        c.get_by_role("button", name="Ask at the visit about sleeping").click()
        expect(c.get_by_text("On the visit list")).to_have_count(2)
        go("/app/guardian/questions")
        sel = pg.get_by_label("Visit", exact=True)
        # On a Tuesday the next doctor visit is Thursday's eye exam.
        sel.select_option(sel.locator("option", has_text="Eye exam").get_attribute("value"))
        expect(pg.get_by_role("listitem", name=re.compile(r"^Caregiver noticed a change in sleeping on 1 day \("))).to_be_visible()
        expect(pg.get_by_role("listitem", name=re.compile(r"^Caregiver and Family member noticed a change in eating on 3 days \("))).to_be_visible()
        axe("The visit questions with two noticed changes")

    step("CC-260 Ask at the visit puts the sleeping count on the next doctor visit's questions", ask_at_visit)

    # ---------------- CC-261 ----------------

    def settle():
        go("/app/guardian/health")
        c = changes()
        c.get_by_text(re.compile(r"^See the notes")).click()
        note = c.get_by_role("listitem").filter(has_text="Said she was up very early.")
        note.get_by_role("button", name="Settled", exact=True).click()
        note.get_by_label("Why it's settled (optional)").fill("Slept well the last two nights.")
        axe("Marking a change note settled")
        note.get_by_role("button", name="Mark settled").click()
        expect(c).not_to_contain_text("Sleeping: noticed")
        expect(c).to_contain_text("Eating: noticed on 3 days")
        c.get_by_text("Settled (2)").click()
        expect(c.get_by_text(re.compile(r"Settled by Guardian on \w{3} \d{1,2}: Slept well the last two nights\."))).to_be_visible()
        expect(c.get_by_text(re.compile(r"Settled by Guardian on \w{3} \d{1,2}: She missed her garden club"))).to_be_visible()

    step("CC-261 Guardian marks the sleeping note settled with a reason; it leaves the counts and shows as settled", settle)

    # ---------------- CC-257 ----------------

    def caregiver_hand_off():
        signin("caregiver")
        top = pg.get_by_role("note", name="Noticed at this hand-off")
        expect(top).to_contain_text("Noticed a change: Eating")
        expect(top).to_contain_text("Only had soup at lunch.")
        axe("Caregiver's Today with the last hand-off's change at the top")
        go("/app/caregiver/handoff")
        r = pg.get_by_role("region", name="Did you notice a change?")
        expect(r.get_by_role("button", name="Nothing new")).to_have_attribute("aria-pressed", "true")
        pick(r, "Noticed a change")
        for a in AREAS: expect(r.get_by_role("button", name=a, exact=True)).to_be_visible()
        pg.get_by_role("button", name="Send hand-off and check out").click()
        expect(r.get_by_role("alert")).to_have_text(PICK)
        pick(r, "Eating")
        r.get_by_label("A short note", exact=False).fill("Didn't want her Lisinopril with breakfast.")
        axe("Caregiver's hand-off with a change picked")
        pg.get_by_role("button", name="Send hand-off and check out").click()
        hint = pg.get_by_role("dialog", name="This looks like a health detail")
        expect(hint.get_by_role("button", name="Save anyway")).to_be_visible()
        axe("The health-detail hint on a change note")
        hint.get_by_role("button", name="Edit", exact=True).click()
        expect(pg.get_by_role("dialog", name="This looks like a health detail")).to_have_count(0)
        r.get_by_label("A short note", exact=False).fill("Left half of her breakfast.")
        pg.get_by_role("button", name="Send hand-off and check out").click()
        pg.wait_for_url("**/app/caregiver", timeout=5000)

    step("CC-257 Caregiver sees yesterday's change at the top, gets the hint for a medicine, and notes a change in eating", caregiver_hand_off)

    def family_after_visit():
        signin("family")
        r = pg.get_by_role("region", name=re.compile(r"^After your visit on"))
        expect(r).to_contain_text("Did you notice a change in Elder?")
        axe("Family member asked after his visit")
        pick(r, "Noticed a change")
        pick(r, "Mood")
        r.get_by_label("A short note", exact=False).fill("Quiet, but she enjoyed the crossword.")
        r.get_by_role("button", name="Save").click()
        expect(pg.get_by_role("region", name=re.compile(r"^After your visit on"))).to_have_count(0)
        mine = pg.get_by_role("region", name="Your change notes")
        expect(mine).to_contain_text("Quiet, but she enjoyed the crossword.")
        expect(mine).to_contain_text("Didn't want dinner.")
        axe("Family member's change notes")

    step("CC-257 Family member notes a change the same way after his own visit", family_after_visit)

    # ---------------- CC-262 ----------------

    def recap():
        pg.clock.set_system_time(EVENING)
        signin("guardian")
        card = pg.locator("#recap")
        expect(card).to_contain_text("Caregiver noticed a change today: eating", timeout=10000)
        expect(card).to_contain_text("Family member noticed a change today: mood")
        axe("Guardian's evening recap with change notes")
        pg.screenshot(path=f"{OUT}/s29-recap.png", full_page=True)
        pg.clock.set_system_time(SEVEN)
        go("/app/guardian/alerts")
        expect(pg.get_by_text("Your evening recap is ready.").first).to_be_visible(timeout=10000)
        expect(pg.locator("body")).not_to_contain_text("noticed a change")

    step("CC-262 The recap has one line for Caregiver and one for Family member; the 7 PM notice never names the change", recap)

    # ---------------- CC-258 ----------------

    def elder_decides():
        signin("elder")
        pg.get_by_role("link", name="Notes about me").click()
        pg.wait_for_url("**/app/elder/change-notes")
        expect(pg.get_by_role("heading", name="Notes about me")).to_be_visible()
        # Six from the scenario, Caregiver's from today's hand-off and Family member's from his visit.
        expect(pg.get_by_role("article")).to_have_count(8)
        expect(pg.get_by_role("article").first.get_by_role("button", name="Read this to me")).to_be_visible()
        axe("Elder's Notes about me")
        go("/app/elder/privacy")
        sec = pg.get_by_role("region", name="Changes people notice about me")
        expect(sec.get_by_role("switch", name="Guardian sees change notes")).to_be_checked()
        expect(sec.get_by_role("switch", name="Caregiver sees change notes")).to_be_checked()
        axe("Elder's change-notes choice")
        toggle(sec.get_by_role("switch", name="Family member sees change notes"), False)
        signin("family")
        expect(pg.get_by_role("region", name="Your change notes")).to_have_count(0)
        expect(pg.get_by_role("region", name=re.compile(r"^After your visit on"))).to_have_count(0)
        expect(pg.locator("body")).not_to_contain_text("Didn't want dinner.")
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text("Elder stopped sharing change notes with Family member.").first).to_be_visible()

    step("CC-258 Elder reads every note, takes Family member off her list, Family member sees none, and Guardian is told", elder_decides)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
