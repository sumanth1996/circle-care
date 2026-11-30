"""Sprint 34 "Plan B & Family Decisions": browser tests for CC-297 to CC-302.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint34.py

Everyone here is a fictional demo profile. Sarah tries to make Ana her Plan B (a paid caregiver is refused), then
asks James. James and Maggie each say yes, and only then is James listed. Sarah taps "I can't right now"; nobody
answers in 30 minutes, so Sarah sees "James couldn't take over". The second time James takes over: Maggie's home
shows he's looking after things, a missed dose goes to him, and opening her alerts only asks Sarah "Are you back?".
Sarah taps I'm back, gets one short summary, and James is thanked.

Sarah then asks the family where Maggie should spend the winter (1 option, then a 4th, is refused). Maggie adds
James in her Privacy Center and gives her view first; James picks; Ana, on shift, never sees it. Sarah records the
decision with a why and a follow-up task for James, and Maggie reopens it in one tap. Each screen gets an axe pass.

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
# Monday Jan 11 2027, 10:00 AM Pacific: Ana is on her weekly shift (8 AM to 2 PM).
MONDAY = datetime.datetime(2027, 1, 11, 10, 0, tzinfo=PT)
# 35 minutes on: James hasn't answered the first request, so it has lapsed.
LAPSED = datetime.datetime(2027, 1, 11, 10, 35, tzinfo=PT)
PAID = "Only family can be Plan B. A paid caregiver's access stays limited to their shifts."
WINTER = "Where should Maggie spend the winter?"
OPTIONS = ["At home with more help", "With Sarah in Portland", "Sunrise Senior Living for the winter"]
MAGGIE_SAID = re.compile(r"Maggie's view\s*" + re.escape(OPTIONS[0]))
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s34-fail-{len(results)}.png", full_page=True)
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

    def toggle(sw, on):
        # A toast can sit over a switch near the bottom of a phone screen, so a click may land on the toast.
        # Space on the focused switch is what a keyboard user does, and nothing can cover it.
        if sw.is_checked() != on:
            sw.focus()
            sw.press("Space")
        expect(sw).to_be_checked() if on else expect(sw).not_to_be_checked()

    def your_plan_b():
        return pg.get_by_role("region", name="Your Plan B")

    def decision():
        return pg.get_by_role("article", name=WINTER)

    # ---------------- CC-300 ----------------

    def sarah_picks():
        signin("guardian")
        go("/app/guardian/plan-b")
        expect(pg.get_by_role("heading", name="If you can't be reached")).to_be_visible()
        form = pg.get_by_role("form", name="Choose Plan B")
        form.get_by_role("radio", name="Ana", exact=True).check()
        expect(form.get_by_role("alert")).to_have_text(PAID)
        expect(form.get_by_role("button", name="Ask them")).to_be_disabled()
        axe("Plan B with a paid caregiver picked")
        form.get_by_role("radio", name="James", exact=True).check()
        expect(form.get_by_role("alert")).to_have_count(0)
        form.get_by_role("button", name="Ask James").click()
        expect(your_plan_b()).to_contain_text("Waiting for James and Maggie to say yes")
        axe("Plan B waiting for both yeses")

    step("CC-300 A paid caregiver can't be Plan B; Sarah asks James, and both he and Maggie are asked", sarah_picks)

    def james_accepts():
        signin("family")
        card = pg.get_by_role("link", name="Sarah asked you to be her Plan B")
        expect(card).to_be_visible()
        card.click()
        pg.wait_for_url("**/app/family/plan-b")
        req = pg.get_by_role("region", name="Sarah's request")
        expect(req).to_contain_text("Nothing changes in what you can see.")
        axe("James's Plan B request")
        req.get_by_role("button", name="Yes, I'll be Plan B").click()
        expect(req).to_contain_text("You said yes. Waiting for Maggie.")
        signin("guardian")
        go("/app/guardian/plan-b")
        expect(your_plan_b()).to_contain_text("James said yes. Maggie hasn't answered.")

    step("CC-300 James says yes, but he isn't listed until Maggie says yes too", james_accepts)

    def maggie_says_yes():
        signin("elder")
        ask = pg.get_by_role("region", name="Sarah's Plan B")
        expect(ask).to_contain_text("Sarah would like James to take over if she can't be reached. Is that OK with you?")
        expect(ask.get_by_role("button", name="Read this to me")).to_be_visible()
        axe("Maggie's Plan B question")
        ask.get_by_role("button", name="Yes, that's OK").click()
        expect(pg.get_by_role("region", name="Sarah's Plan B")).to_have_count(0)
        signin("guardian")
        go("/app/guardian/plan-b")
        expect(your_plan_b()).to_contain_text("James is your Plan B")
        expect(your_plan_b()).to_contain_text("James and Maggie both said yes.")
        axe("Sarah's Plan B, ready")
        pg.screenshot(path=f"{OUT}/s34-plan-b-ready.png", full_page=True)

    step("CC-300 Maggie says yes with large buttons and read aloud; then James is Sarah's Plan B", maggie_says_yes)

    # ---------------- CC-301 ----------------

    def nobody_answers():
        your_plan_b().get_by_role("button", name="I can't right now").click()
        expect(your_plan_b()).to_contain_text("Asked James to take over")
        pg.clock.set_system_time(LAPSED)
        go("/app/guardian/plan-b")
        # The note is a live status message, so it is found by that role rather than as a region.
        fail = pg.get_by_role("status", name="Plan B couldn't take over")
        expect(fail).to_contain_text("James couldn't take over", timeout=20000)
        expect(fail).to_contain_text("Your alerts are still with you.")
        expect(your_plan_b()).to_contain_text("James is your Plan B")
        axe("Sarah told that James couldn't take over")
        fail.get_by_role("button", name="Got it").click()
        expect(pg.get_by_role("status", name="Plan B couldn't take over")).to_have_count(0)

    step("CC-301 Sarah taps I can't right now; with no answer in 30 minutes it stays with her, and she's told", nobody_answers)

    def james_takes_over():
        your_plan_b().get_by_role("button", name="I can't right now").click()
        signin("family")
        card = pg.get_by_role("link", name="Sarah needs you to take over")
        expect(card).to_be_visible()
        card.click()
        pg.wait_for_url("**/app/family/plan-b")
        ask = pg.get_by_role("region", name="Take over from Sarah")
        expect(ask).to_contain_text("Sarah can't answer right now. Can you take over?")
        axe("James asked to take over")
        ask.get_by_role("button", name="Yes, I'll take over").click()
        expect(pg.get_by_role("region", name="Taking over from Sarah")).to_contain_text("You've taken over for Sarah")
        axe("James has taken over")
        signin("elder")
        cover = pg.get_by_role("region", name="Who is looking after things")
        expect(cover).to_contain_text("James is looking after things for now, until Sarah is back.")
        expect(cover.get_by_role("link", name="Call James")).to_be_visible()
        axe("Maggie's home while James has taken over")

    step("CC-301 The second time James says yes; Maggie's home shows he's looking after things", james_takes_over)

    def alerts_go_to_james():
        signin("guardian")
        expect(pg.get_by_role("region", name="Plan B", exact=True)).to_contain_text("James has taken over your alerts")
        demo("Simulate a missed dose")
        go("/app/guardian/alerts")
        back = pg.get_by_role("region", name="Are you back?")
        expect(back).to_contain_text("James has your alerts until you say you're back.")
        axe("Sarah's alerts while James has taken over")
        back.get_by_role("button", name="Not yet").click()
        expect(pg.get_by_role("region", name="Are you back?")).to_have_count(0)
        go("/app/guardian/plan-b")
        expect(your_plan_b()).to_contain_text("James has taken over your alerts")
        signin("family")
        go("/app/family/plan-b")
        expect(pg.get_by_role("heading", name="Alerts while you've taken over")).to_be_visible(timeout=10000)
        expect(pg.locator(".away-alert").filter(has_text="overdue").first).to_be_visible()
        axe("James's Plan B page with Sarah's alerts")
        pg.screenshot(path=f"{OUT}/s34-taken-over.png", full_page=True)

    step("CC-302 A missed dose goes to James; opening her alerts only asks Sarah \"Are you back?\"", alerts_go_to_james)

    # ---------------- CC-302 ----------------

    def hand_back():
        signin("guardian")
        go("/app/guardian/plan-b")
        your_plan_b().get_by_role("button", name="I'm back").click()
        summ = pg.get_by_role("region", name="While Plan B covered")
        expect(summ).to_contain_text("While James covered")
        expect(summ).to_contain_text(re.compile(r"\d+ alerts? went to James"))
        axe("Sarah's summary after Plan B")
        summ.get_by_role("button", name="Got it").click()
        expect(pg.get_by_role("region", name="While Plan B covered")).to_have_count(0)
        expect(your_plan_b()).to_contain_text("James is your Plan B")
        signin("family")
        go("/app/family/plan-b")
        expect(pg.get_by_role("region", name="Last time you took over")).to_contain_text("Thank you for taking over. Sarah is back.")
        axe("James thanked after handing back")

    step("CC-302 Sarah taps I'm back: her alerts return, she gets one summary, and James is thanked", hand_back)

    # ---------------- CC-297 ----------------

    def sarah_asks():
        signin("guardian")
        go("/app/guardian/family-decisions")
        expect(pg.get_by_role("heading", name="Family decisions")).to_be_visible()
        pg.get_by_role("button", name="Ask the family").click()
        form = pg.get_by_role("form", name="Ask the family")
        form.get_by_label("Question", exact=True).fill(WINTER)
        form.get_by_label("Option 1", exact=True).fill(OPTIONS[0])
        form.get_by_role("button", name="Post").click()
        expect(form.get_by_role("alert")).to_have_text("Add 2 or 3 options.")
        form.get_by_label("Option 2", exact=True).fill(OPTIONS[1])
        form.get_by_role("button", name="Add an option").click()
        form.get_by_label("Option 3", exact=True).fill(OPTIONS[2])
        form.get_by_role("button", name="Add an option").click()
        expect(form.get_by_role("alert")).to_have_text("Add 2 or 3 options.")
        expect(form.get_by_label("Option 4", exact=True)).to_have_count(0)
        axe("Asking the family")
        form.get_by_role("button", name="Post").click()
        d = decision()
        expect(d).to_contain_text("Maggie hasn't said yet")
        expect(d.get_by_role("status")).to_contain_text("Give Maggie a chance to say first.")
        axe("A family decision waiting for Maggie")

    step("CC-297 Sarah asks the family; 1 option, or a 4th, gets \"Add 2 or 3 options\"", sarah_asks)

    def only_maggie_and_sarah():
        signin("family")
        go("/app/family/family-decisions")
        expect(pg.get_by_text("Maggie hasn't added you to family decisions.")).to_be_visible()
        expect(decision()).to_have_count(0)
        signin("caregiver")
        go("/app/caregiver/family-decisions")
        expect(pg.get_by_text("Maggie hasn't added you to family decisions.")).to_be_visible()
        expect(decision()).to_have_count(0)

    step("CC-297 By default James and Ana, on shift, see no decisions", only_maggie_and_sarah)

    # ---------------- CC-298 ----------------

    def maggie_first():
        signin("elder")
        prompt = pg.get_by_role("region", name="A family decision needs your view")
        expect(prompt).to_contain_text("Sarah would like your view on a family decision.")
        axe("Maggie's home with a decision to give her view on")
        go("/app/elder/privacy")
        toggle(pg.get_by_role("switch", name="James sees family decisions"), True)
        expect(pg.get_by_role("switch", name="Ana sees family decisions")).not_to_be_checked()
        go("/app/elder")
        pg.get_by_role("link", name="Give my view").click()
        pg.wait_for_url("**/app/elder/family-decisions")
        d = decision()
        expect(d.get_by_role("button", name="Read this to me")).to_be_visible()
        expect(d.get_by_role("button", name="Talk to me in person")).to_be_visible()
        expect(d.get_by_role("button", name="Not sure yet")).to_be_visible()
        axe("Maggie's view of the decision")
        d.get_by_role("button", name=OPTIONS[0]).click()
        expect(d).to_contain_text(f"You said: {OPTIONS[0]}")

    step("CC-298 Maggie adds James in her Privacy Center, then gives her view first with large buttons", maggie_first)

    def james_picks():
        signin("family")
        go("/app/family/family-decisions")
        d = decision()
        expect(d).to_contain_text(MAGGIE_SAID)
        d.get_by_role("group", name="Your pick").get_by_role("button", name=OPTIONS[1]).click()
        expect(d.get_by_role("listitem").filter(has_text="James")).to_have_text(f"James: {OPTIONS[1]}")
        expect(d).not_to_contain_text(re.compile(r"\d+ (votes?|picks?)|winning|%", re.I))
        axe("James's view of the decision")
        signin("caregiver")
        go("/app/caregiver/family-decisions")
        expect(decision()).to_have_count(0)

    step("CC-298 James sees Maggie's view at the top and picks; picks show names, never totals", james_picks)

    # ---------------- CC-299 ----------------

    def sarah_decides():
        signin("guardian")
        go("/app/guardian/family-decisions")
        d = decision()
        expect(d).to_contain_text(f"James: {OPTIONS[1]}")
        d.get_by_role("button", name="Mark decided").click()
        form = d.get_by_role("form", name="Mark decided")
        form.get_by_role("radio", name=OPTIONS[0]).check()
        form.get_by_label("Why", exact=True).fill("Maggie wants to stay home, and the agency can add mornings.")
        form.get_by_role("button", name="Add a follow-up").click()
        form.get_by_label("Follow-up 1", exact=True).fill("Call the home-care agency about mornings")
        form.get_by_label("Who does follow-up 1").select_option(label="James")
        form.get_by_label("When for follow-up 1").fill("2027-01-14")
        expect(form.get_by_text("Care tasks are seen by", exact=False)).to_be_visible()
        axe("Marking a decision decided")
        form.get_by_role("button", name="Save decision").click()
        rec = d.get_by_role("region", name="Decision record")
        expect(rec).to_contain_text(OPTIONS[0])
        expect(rec).to_contain_text(MAGGIE_SAID)
        expect(rec).to_contain_text("Call the home-care agency about mornings, James, Thu, Jan 14")
        expect(rec).to_contain_text("A family note, not a legal or medical record.")
        axe("The decision record")
        pg.screenshot(path=f"{OUT}/s34-decision-record.png", full_page=True)
        signin("family")
        go("/app/family/alerts")
        expect(pg.get_by_text("From a family decision: Call the home-care agency about mornings", exact=False).first).to_be_visible()

    step("CC-299 Sarah records the decision with a why and a follow-up task for James", sarah_decides)

    def maggie_reopens():
        signin("elder")
        go("/app/elder/family-decisions")
        d = decision()
        expect(d).to_contain_text(f"The family decided: {OPTIONS[0]}")
        axe("Maggie's view of a decided decision")
        d.get_by_role("button", name="Reopen").click()
        expect(d.get_by_role("button", name="Talk to me in person")).to_be_visible()
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text(f"Maggie reopened “{WINTER}”.", exact=False).first).to_be_visible()

    step("CC-299 Maggie reopens the decision in one tap, and Sarah is told", maggie_reopens)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
