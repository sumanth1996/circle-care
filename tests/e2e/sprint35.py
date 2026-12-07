"""Sprint 35 "3-Month Care Check": browser tests for CC-303 to CC-305.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint35.py

Everyone here is a fictional demo profile. The presenter loads the scenario, which moves the clock 90 days on over
three months of dummy data. Guardian's home shows the one reminder in the approved words; the review shows the three
plain counts (4 missed check-ins, 4 help requests, 3 changes noticed) and the footer. Guardian taps Later, which is
offered once, and the reminder comes back 7 days on. Elder answers two of the three questions with large buttons and
skips one, then lets Family member see her answers. Family member answers from his Help board and sees what Elder said. Caregiver, a paid
caregiver, is never asked. Guardian reads the answers, Elder's first, and adds three next steps (the next visit's
question list, a care task for Family member and a family decision), each saying who will see it before it saves. Each screen
gets an axe pass.

Exits with 1 if any scenario fails or the page throws, so CI can gate on it.
"""
import datetime
import os
import sys

from playwright.sync_api import sync_playwright, expect

OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
PT = datetime.timezone(datetime.timedelta(hours=-8))
# Monday Jan 11 2027, 10:00 AM Pacific: outside Guardian's quiet hours (10 PM to 7 AM).
MONDAY = datetime.datetime(2027, 1, 11, 10, 0, tzinfo=PT)
# A week on, when the check asks Guardian once more after Later.
WEEK_ON = MONDAY + datetime.timedelta(days=7)

# CC-303: the wording Sumanth approved on Nov 30, 2026.
REMINDER = "Time for Elder's 3-month check. A short look back, about 2 minutes."
HEADING = "Elder's last 3 months"
UNDER = "Just counts, no judgments. Days Elder wasn't sharing aren't counted."
LINES = [
    "4 missed check-ins: days Elder didn't answer her daily check-in.",
    "4 help requests: times someone in the circle asked for help.",
    "3 changes noticed: things the circle noted, like a change in eating or sleep.",
]
FOOTER = "These counts can't tell you how Elder is. If something worries you, talk with Elder and her care team. In an emergency, call 911."
AFTER_LATER = "We'll remind you once more in 7 days."
DEMO = "Demo: dummy data, clock moved ahead 90 days."
WELL = "My garden is blooming again."
HELP = "A ride to church on Sundays."
HARDER = "Getting there on weekdays."
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s35-fail-{len(results)}.png", full_page=True)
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

    def show_prompt(name):
        """CC-331: Elder's home shows what is waiting for her one card at a time ("1 of 3"). Step through the card
        with Next, from the first card, until the prompt called `name` shows, and return it."""
        target = pg.get_by_role("region", name=name)
        stack = pg.get_by_role("region", name="For you", exact=True)
        expect(stack).to_be_visible()
        back = stack.get_by_role("button", name="Back", exact=True)
        nxt = stack.get_by_role("button", name="Next", exact=True)
        for _ in range(10):
            if not back.count() or back.get_attribute("aria-disabled") == "true":
                break
            back.click(); pg.wait_for_timeout(100)
        for _ in range(10):
            if target.count() or not nxt.count() or nxt.get_attribute("aria-disabled") == "true":
                break
            nxt.click(); pg.wait_for_timeout(100)
        expect(target).to_be_visible()
        return target

    def home_card():
        return pg.get_by_role("region", name="3-month check", exact=True)

    # ---------------- CC-303 ----------------

    def reminder_and_counts():
        signin("guardian")
        demo("Load the 3-Month Care Check scenario")
        go("/app/guardian")
        card = home_card()
        expect(card).to_contain_text(REMINDER)
        expect(card).to_contain_text(DEMO)
        axe("Guardian's home with the 3-month reminder")
        card.get_by_role("link", name="Start").click()
        pg.wait_for_url("**/app/guardian/care-check")
        expect(pg.get_by_role("heading", name=HEADING)).to_be_visible()
        expect(pg.get_by_text(UNDER)).to_be_visible()
        counts = pg.get_by_role("region", name="Counts", exact=True)
        items = counts.get_by_role("listitem")
        expect(items).to_have_count(3)
        for i, line in enumerate(LINES):
            expect(items.nth(i)).to_have_text(line)
        expect(pg.get_by_text(FOOTER)).to_be_visible()
        expect(pg.get_by_text(DEMO).first).to_be_visible()
        expect(pg.get_by_role("button", name="Continue")).to_be_visible()
        axe("Guardian's 3-month review, counts")
        pg.screenshot(path=f"{OUT}/s35-counts.png", full_page=True)

    step("CC-303 Demo: Guardian's one reminder and the three plain counts, in the approved words", reminder_and_counts)

    def later_once():
        pg.get_by_role("button", name="Later").click()
        expect(pg.get_by_role("status").filter(has_text=AFTER_LATER).first).to_be_visible()
        expect(pg.get_by_role("button", name="Later")).to_have_count(0)
        go("/app/guardian")
        expect(home_card()).to_have_count(0)
        pg.clock.set_system_time(WEEK_ON)
        go("/app/guardian")
        expect(home_card()).to_contain_text(REMINDER, timeout=20000)
        go("/app/guardian/care-check")
        expect(pg.get_by_role("button", name="Continue")).to_be_visible()
        expect(pg.get_by_role("button", name="Later")).to_have_count(0)

    step("CC-303 Later is offered once; the reminder comes back 7 days on", later_once)

    # ---------------- CC-304 ----------------

    def elder_answers():
        signin("elder")
        # The demo moved on 90 days, so her morning medicines may lead the stack; she steps to the questions (CC-331).
        prompt = show_prompt("Three questions from Guardian")
        expect(prompt).to_contain_text("Guardian would like to hear how things are going.")
        axe("Elder's home with Guardian's three questions")
        prompt.get_by_role("link", name="Answer the questions").click()
        pg.wait_for_url("**/app/elder/care-check")
        qs = pg.get_by_role("group", name="The three questions")
        expect(qs.get_by_role("button")).to_have_count(3)
        expect(pg.get_by_role("button", name="Read this to me")).to_be_visible()
        axe("Elder's three questions")
        qs.get_by_role("button", name="What's going well?").click()
        q = pg.get_by_role("region", name="What's going well?")
        q.get_by_label("Your answer").fill(WELL)
        axe("Elder answering a question")
        q.get_by_role("button", name="Save").click()
        # It moves on to the next question; Elder skips it.
        q2 = pg.get_by_role("region", name="What's getting harder?")
        expect(q2).to_be_visible()
        q2.get_by_role("button", name="Skip").click()
        q3 = pg.get_by_role("region", name="What would help?")
        q3.get_by_label("Your answer").fill(HELP)
        q3.get_by_role("button", name="Save").click()
        mine = pg.get_by_role("region", name="Your answers", exact=True)
        expect(mine).to_contain_text(WELL)
        expect(mine).to_contain_text(HELP)
        expect(mine).not_to_contain_text("What's getting harder?")
        # Guardian only, until Elder picks Family member too.
        sees = pg.get_by_role("region", name="Who sees your answers")
        expect(sees.get_by_role("switch", name="Guardian sees my answers")).to_be_checked()
        family = sees.get_by_role("switch", name="Family member sees my answers")
        expect(family).not_to_be_checked()
        expect(sees.get_by_role("switch", name="Caregiver sees my answers")).to_have_count(0)
        toggle(family, True)
        axe("Elder's answers and who sees them")
        pg.screenshot(path=f"{OUT}/s35-elder.png", full_page=True)

    step("CC-304 Elder answers with large buttons, skips one, and picks Family member to see her answers", elder_answers)

    def family_answers():
        signin("family")
        card = pg.get_by_role("region", name="Guardian's 3-month check")
        expect(card).to_contain_text("Guardian and Elder will see your answers.")
        axe("Family member's Help board with the 3-month check")
        card.get_by_role("link", name="Answer").click()
        pg.wait_for_url("**/app/family/care-check")
        form = pg.get_by_role("form", name="Your answers")
        form.get_by_label("What's getting harder?").fill(HARDER)
        form.get_by_role("button", name="Save answers").click()
        expect(pg.get_by_role("status").filter(has_text="Answers saved").first).to_be_visible()
        said = pg.get_by_role("region", name="Elder's answers")
        expect(said).to_contain_text(WELL)
        axe("Family member's 3-month check")

    step("CC-304 Family member answers from his Help board and sees what Elder chose to share", family_answers)

    def caregiver_not_asked():
        signin("caregiver")
        go("/app/care-check")
        pg.wait_for_url("**/app/caregiver")
        expect(pg.get_by_role("link", name="3-month check")).to_have_count(0)
        expect(pg.get_by_text(WELL)).to_have_count(0)

    step("CC-304 Caregiver, a paid caregiver, is never asked and sees no answers", caregiver_not_asked)

    # ---------------- CC-305 ----------------

    def guardian_reads_and_plans():
        signin("guardian")
        go("/app/guardian/care-check")
        pg.get_by_role("button", name="Continue").click()
        said = pg.get_by_role("region", name="What Elder and the circle said")
        answers = said.get_by_role("article")
        expect(answers).to_have_count(2)
        expect(answers.nth(0)).to_have_attribute("aria-label", "Elder's answers")
        expect(answers.nth(0)).to_contain_text(WELL)
        expect(answers.nth(0)).to_contain_text(HELP)
        expect(answers.nth(1)).to_have_attribute("aria-label", "Family member's answers")
        expect(answers.nth(1)).to_contain_text(HARDER)
        axe("Guardian reads the circle's answers")

        steps = pg.get_by_role("form", name="Add a next step")
        steps.get_by_label("Next step", exact=True).fill("Ask about in-home help")
        expect(steps.get_by_role("note")).to_contain_text("It goes on the next visit's question list, which")
        steps.get_by_role("button", name="Add step").click()
        expect(pg.get_by_role("listitem").filter(has_text="Ask about in-home help")).to_contain_text("On the question list for Check-up (demo)")

        steps.get_by_label("Next step", exact=True).fill("Set up a weekly call with Elder")
        steps.get_by_role("button", name="Care task").click()
        steps.get_by_label("Who", exact=True).select_option(label="Family member")
        day = steps.get_by_label("Day", exact=True)
        today = datetime.date.fromisoformat(day.get_attribute("min"))
        day.fill((today + datetime.timedelta(days=3)).isoformat())
        expect(steps.get_by_role("note")).to_contain_text("It becomes a care task, which")
        steps.get_by_role("button", name="Add step").click()
        expect(pg.get_by_role("listitem").filter(has_text="Set up a weekly call with Elder")).to_contain_text("Care task for Family member")

        steps.get_by_label("Next step", exact=True).fill("Should we try a day program?")
        steps.get_by_role("button", name="Decide together").click()
        steps.get_by_label("Option 1", exact=True).fill("Try it for a month")
        steps.get_by_label("Option 2", exact=True).fill("Not yet")
        expect(steps.get_by_role("note")).to_contain_text("It opens a family decision, with Elder asked first.")
        steps.get_by_role("button", name="Add step").click()
        expect(pg.get_by_role("listitem").filter(has_text="Should we try a day program?")).to_contain_text("A family decision, Elder asked first")
        axe("Guardian's next steps")
        pg.screenshot(path=f"{OUT}/s35-next-steps.png", full_page=True)

        pg.get_by_role("button", name="Finish the check").click()
        pg.wait_for_url("**/app/guardian")
        expect(home_card()).to_have_count(0)

    step("CC-305 Guardian reads Elder's answers first and adds three next steps, each saying who sees it", guardian_reads_and_plans)

    def steps_landed():
        signin("family")
        go("/app/family")
        expect(pg.get_by_role("region", name="Guardian's 3-month check")).to_have_count(0)
        signin("elder")
        go("/app/elder/family-decisions")
        expect(pg.get_by_text("Should we try a day program?").first).to_be_visible()
        go("/app/elder/privacy")
        expect(pg.get_by_role("switch", name="Family member sees my 3-month check answers")).to_be_checked()
        axe("Elder's Privacy Center with the 3-month check")

    step("CC-305 The decision reaches Elder first, and her choice shows in her Privacy Center", steps_landed)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
