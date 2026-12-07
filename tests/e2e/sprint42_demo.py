"""Sprint 42 "Market-Ready Polish": browser tests for the demo slice, CC-333 and CC-337.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_demo.py

Everyone here is a fictional demo profile. The demo start page (/app) shows a five-step closing ring, the five steps
and the four people. The guided demo is walked end to end on a phone: Elder presses SOS, Guardian answers I'm on my
way, the dose goes missed by itself (no presenter button), Caregiver marks it given and the shift ends with a hand-off.
At every step the coach card names the step and the person, and exactly one control is highlighted. Exit and Escape
end the tour; each role button enters that person's app; every demo screen says everyone is a fictional demo profile
and nothing leaves the demo. On the sign-in page, Show toggles the password and its name, an empty Sign in says what
each field is missing, and the "Just looking?" card's full-size Try the demo button opens the demo start page.

The sign-in checks never submit a real sign-in, so they run on the static build too: E2E_BASE is optional here.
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
# A Wednesday at 4:30 PM: Caregiver is on shift, and the 8 AM Lisinopril was given, so step 3 has a dose to miss.
T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
NOTICE = "Everyone here is a fictional demo profile. Nothing leaves the demo."
HOMEPAGE_NOTE = "Everyone shown is a fictional demo profile."
STEPS = ["Elder presses SOS", "Guardian answers I'm on my way", "A dose is missed", "Caregiver marks it given", "The shift ends with a hand-off"]
ROLES = [("Elder", "elder", "Elder"), ("Caregiver", "caregiver", "Caregiver"), ("Guardian", "guardian", "Guardian"), ("Family member", "family", "Family member")]
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-demo-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


def url(path):
    return re.compile(re.escape("#" + path) + "$")


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def new_page(**opts):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                            bypass_csp=True, **opts)  # bypass_csp only so axe can be injected, as a11y.py does
        q = ctx.new_page()
        q.clock.set_system_time(T0)
        q.on("pageerror", lambda e: errs.append(str(e)))
        q.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return q

    pg = new_page()

    def go(path):
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label, page=None):
        q = page or pg
        q.wait_for_timeout(400)
        q.add_script_tag(path=AXE)
        v = q.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def coach():
        return pg.get_by_role("dialog", name="Guided demo")

    def marked(pattern, kind="press"):
        """The one highlighted control, checked by its name the way a person reads it."""
        t = pg.locator(f"[data-demo-target='{kind}']")
        expect(t).to_have_count(1, timeout=6000)
        expect(pg.locator("[data-demo-target]")).to_have_count(1)
        name = t.evaluate("el => (el.getAttribute('aria-label') || el.innerText || '').replace(/\\s+/g, ' ').trim()")
        assert re.search(pattern, name, re.I), f"highlighted {name!r}, expected {pattern}"
        return t

    def on_step(n, who):
        c = coach()
        expect(c).to_contain_text(f"Step {n} of 5", timeout=8000)
        expect(c).to_contain_text(f"You're {who}")
        expect(c.get_by_role("heading", name=STEPS[n - 1])).to_be_visible()
        expect(c.locator(f"[data-ring='{n - 1}/5']")).to_have_count(1)
        expect(c).to_contain_text(NOTICE)
        return c

    def start_tour():
        go("/app")
        pg.get_by_role("button", name="Start the guided demo").click()
        expect(pg).to_have_url(url("/app/elder"))
        expect(coach()).to_be_visible()

    # ---------- CC-333 AC1, AC5: the demo start page ----------
    def start_page():
        go("/app")
        expect(pg.locator("main.welcome")).to_be_visible()
        expect(pg.get_by_role("heading", name="See a full day of care in three minutes", level=1)).to_be_visible()
        ring = pg.get_by_role("img", name="Five steps, about three minutes. None done yet.")
        expect(ring).to_be_visible()
        expect(ring).to_have_attribute("data-ring", "0/5")
        expect(ring.locator("circle[stroke-linecap], g[stroke-linecap='round']")).not_to_have_count(0)
        steps = pg.get_by_role("list", name="The five steps").get_by_role("listitem")
        expect(steps).to_have_count(5)
        for i, s in enumerate(STEPS):
            expect(steps.nth(i)).to_contain_text(s)
        expect(pg.get_by_role("button", name="Start the guided demo")).to_be_visible()
        for name, _, _ in ROLES:
            expect(pg.get_by_role("button", name=name, exact=True)).to_be_visible()
        expect(pg.get_by_text(NOTICE)).to_be_visible()
        # The older demo note and the sign-up sheet stay (Sprint 38).
        expect(pg.locator(".welcome-demo-note")).to_contain_text("Fictional demo data, stored only in this browser.")
        expect(pg.get_by_role("button", name="Start a new care circle")).to_be_visible()
        assert pg.evaluate("document.documentElement.scrollWidth") <= 391, "the start page scrolls sideways"
        axe("Demo start page")
    step("Start page: five-step ring, the five steps, four role buttons, the notice", start_page)

    # ---------- CC-333 AC2, AC3, AC5: the whole guided demo ----------
    def guided_tour():
        start_tour()
        c = on_step(1, "Elder")
        expect(c.get_by_role("img", name="Five steps, about three minutes. None done yet.")).to_be_visible()
        expect(c.get_by_role("heading", name=STEPS[0])).to_be_focused()  # keyboard users land on the coach
        axe("Coach on Elder's home")
        marked(r"^SOS").click()
        expect(pg).to_have_url(url("/app/elder/sos"))
        hold = marked(r"hold")
        hold.hover(); pg.mouse.down(); pg.wait_for_timeout(2300); pg.mouse.up()
        expect(pg.get_by_text("Sending for help in")).to_be_visible()
        marked(r"^Send now$").click()
        expect(c).to_contain_text("SOS sent. Guardian and Caregiver are alerted.")

        expect(pg).to_have_url(url("/app/guardian/sos"), timeout=8000)
        c = on_step(2, "Guardian")
        marked(r"^I'm on my way$").click()
        expect(c).to_contain_text("Elder's phone now says Guardian is coming.")

        # AC3: step 3 starts on Guardian's home with the dose already late. Nobody opened the presenter controls.
        expect(pg).to_have_url(url("/app/guardian"), timeout=8000)
        c = on_step(3, "Guardian")
        expect(pg.locator("#main").get_by_text("Lisinopril not confirmed").first).to_be_visible()
        marked(r"Lisinopril", kind="look")
        expect(pg.get_by_role("dialog", name="Demo mode")).to_have_count(0)
        c.get_by_role("button", name="Continue to Caregiver").click()

        expect(pg).to_have_url(url("/app/caregiver"), timeout=8000)
        c = on_step(4, "Caregiver")
        # Caregiver Today (CC-332) shows the late dose in its Now card, or as a row, each with Mark given.
        given = marked(r"^Mark given$")
        expect(given.locator("xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' cg-now ') or contains(concat(' ', normalize-space(@class), ' '), ' dose-row ')][1]")).to_contain_text("Lisinopril")
        given.click()
        expect(c).to_contain_text("Marked given. The dose alert is closed.")

        c = on_step(5, "Caregiver")
        marked(r"^End shift").click()
        expect(pg).to_have_url(url("/app/caregiver/handoff"))
        expect(pg.get_by_text("Drafted from your shift")).to_be_visible()
        marked(r"^Send hand-off").click()
        expect(c).to_contain_text("Hand-off sent. Caregiver is checked out.")

        # The finish card, on Guardian's home, with Explore on your own and Restart.
        expect(pg).to_have_url(url("/app/guardian"), timeout=8000)
        expect(c.get_by_role("heading", name="That's a day of care")).to_be_visible()
        expect(c.get_by_role("img", name="All 5 steps done.")).to_be_visible()
        expect(pg.locator("[data-demo-target]")).to_have_count(0)
        expect(c.get_by_role("button", name="Restart")).to_be_visible()
        axe("Finish card")
        c.get_by_role("button", name="Explore on your own").click()
        expect(coach()).to_have_count(0)
        expect(pg.locator(".dt-strip")).to_contain_text(NOTICE)
        go("/app")
        expect(pg.get_by_role("img", name="All 5 steps done.")).to_have_attribute("data-ring", "5/5")
        expect(pg.get_by_text("You've finished the guided demo.")).to_be_visible()
    step("Guided demo: all five steps, one highlighted control each, step 3 on its own, finish card", guided_tour)

    def restart():
        start_tour()
        coach().get_by_role("button", name="Exit tour").click()
        go("/app")
        pg.get_by_role("button", name="Start the guided demo").click()
        on_step(1, "Elder")
        # A fresh copy of the demo: no SOS from the last run is waiting.
        expect(pg.get_by_text("Help is on the way")).to_have_count(0)
        # Leave no tour running, so the next test finds "Start the guided demo" (a running tour offers Continue).
        coach().get_by_role("button", name="Exit tour").click()
        expect(coach()).to_have_count(0)
    step("Starting again begins at step 1 with fresh demo data", restart)

    def exit_and_escape():
        start_tour()
        c = coach()
        c.get_by_role("button", name="Exit tour").click()
        expect(coach()).to_have_count(0)
        expect(pg.locator("[data-demo-target]")).to_have_count(0)
        expect(pg.get_by_text("Guided demo closed.")).to_be_visible()
        expect(pg.locator(".dt-strip")).to_contain_text(NOTICE)
        go("/app")
        expect(pg.get_by_role("img", name="Five steps, about three minutes. None done yet.")).to_be_visible()
        # Keyboard: the coach takes focus, its buttons are reachable with Tab, and Escape ends the tour.
        pg.get_by_role("button", name="Start the guided demo").click()
        c = coach()
        expect(c.get_by_role("heading", name=STEPS[0])).to_be_focused()
        pg.keyboard.press("Tab")
        expect(c.get_by_role("button", name="Exit tour")).to_be_focused()
        pg.keyboard.press("Escape")
        expect(coach()).to_have_count(0)
        expect(pg.locator("[data-demo-target]")).to_have_count(0)
    step("Exit tour and Escape end the guided demo", exit_and_escape)

    def wrong_person():
        start_tour()
        # Switching person by hand mid-step: the coach says whose screen it is and takes you back.
        pg.get_by_role("button", name="Demo mode", exact=False).click()
        pg.get_by_role("dialog", name="Demo mode").locator(".list").first.locator(".list-row").nth(1).click()  # Elder, Caregiver, ...
        expect(pg).to_have_url(url("/app/caregiver"))
        c = coach()
        expect(c).to_contain_text("This step happens on Elder's screen.")
        expect(pg.locator("[data-demo-target]")).to_have_count(0)
        c.get_by_role("button", name="Go to Elder").click()
        expect(pg).to_have_url(url("/app/elder"))
        marked(r"^SOS")
        pg.keyboard.press("Escape")
    step("On the wrong person's screen the coach offers Go to that person", wrong_person)

    # ---------- CC-333 AC4, AC5: explore as one person ----------
    def role_buttons():
        q = new_page()
        q.goto(B + "/app")
        # A guided demo under way ends when a visitor picks a person.
        q.get_by_role("button", name="Start the guided demo").click()
        expect(q.get_by_role("dialog", name="Guided demo")).to_be_visible()
        for name, persona, short in ROLES:
            q.goto(B + "/app")
            q.get_by_role("button", name=name, exact=True).click()
            if persona != "elder":
                expect(q).to_have_url(url(f"/app/sign-in/{persona}"))
                expect(q.locator(".dt-strip")).to_contain_text(NOTICE)
                q.get_by_role("button", name="Continue").click()
                q.get_by_label("6-digit code").fill("482913")
                q.get_by_role("button", name="Sign in").click()
            expect(q).to_have_url(url(f"/app/{persona}"), timeout=8000)
            d = q.get_by_role("dialog", name="Getting started")
            q.wait_for_timeout(600)
            if d.count(): d.get_by_role("button", name="Skip").click()
            expect(q.get_by_role("button", name=re.compile(rf"Viewing as {re.escape(short)}\b"))).to_be_visible()
            expect(q.locator(".dt-strip")).to_contain_text(NOTICE)
            expect(q.get_by_role("dialog", name="Guided demo")).to_have_count(0)
        q.context.close()
    step("Elder, Caregiver, Guardian and Family member each open their app with demo data", role_buttons)

    def homepage_note_once():
        go("/")
        expect(pg.get_by_text(HOMEPAGE_NOTE)).to_have_count(1)
        expect(pg.get_by_text(NOTICE)).to_have_count(0)
    step("The homepage keeps its own demo note, once", homepage_note_once)

    def reduced_motion():
        q = new_page(reduced_motion="reduce")
        q.goto(B + "/app")
        q.get_by_role("button", name="Start the guided demo").click()
        c = q.get_by_role("dialog", name="Guided demo")
        expect(c).to_be_visible()
        expect(q.locator("[data-demo-target]")).to_have_count(1, timeout=6000)
        anim = q.evaluate("[document.querySelector('.dt-coach'), document.querySelector('[data-demo-target]')].map(e => getComputedStyle(e).animationName)")
        assert anim == ["none", "none"], f"animations under reduced motion: {anim}"
        q.context.close()
    step("Reduced motion: the coach and the highlight don't animate", reduced_motion)

    # ---------- CC-337: sign in ----------
    def show_password():
        go("/app/login")
        pw = pg.get_by_label("Password")
        expect(pw).to_have_count(1)  # the Show button is not labelled Password
        expect(pw).to_have_attribute("type", "password")
        pw.fill("blue-heron-sunrise-42")
        show = pg.get_by_role("button", name="Show password")
        expect(show).to_contain_text("Show")
        show.click()
        expect(pw).to_have_attribute("type", "text")
        hide = pg.get_by_role("button", name="Hide password")
        expect(hide).to_contain_text("Hide")
        expect(pg.get_by_role("status").filter(has_text="Your password is shown.")).to_have_count(1)
        hide.click()
        expect(pw).to_have_attribute("type", "password")
        expect(pg.get_by_role("status").filter(has_text="Your password is hidden.")).to_have_count(1)
        expect(pw).to_have_value("blue-heron-sunrise-42")
        axe("Sign in")
    step("Show shows the password and reads Hide, and says so to screen readers", show_password)

    def empty_submit():
        go("/app/login")
        pg.get_by_role("button", name="Sign in", exact=True).click()
        email, pw = pg.get_by_label("Email"), pg.get_by_label("Password")
        expect(pg.locator(".field-error")).to_have_count(2)
        expect(email).to_have_attribute("aria-invalid", "true")
        expect(email).to_have_attribute("aria-describedby", "li-email-err")
        expect(pg.locator("#li-email-err")).to_have_text("Enter your email")
        expect(pw).to_have_attribute("aria-invalid", "true")
        expect(pw).to_have_attribute("aria-describedby", "li-password-err")
        expect(pg.locator("#li-password-err")).to_have_text("Enter your password")
        expect(email).to_be_focused()
        email.fill("someone@example.com")
        pg.get_by_role("button", name="Sign in", exact=True).click()
        expect(pg.locator(".field-error")).to_have_count(1)
        expect(pw).to_be_focused()
        axe("Sign in with field messages")
    step("An empty Sign in says what each field is missing", empty_submit)

    def just_looking():
        go("/app/login")
        card = pg.get_by_role("region", name="Just looking?")
        expect(card).to_be_visible()
        form, box = pg.locator("form").bounding_box(), card.bounding_box()
        assert box["y"] >= form["y"] + form["height"], "the Just looking? card isn't under the form"
        link = card.get_by_role("link", name="Try the demo")
        lb = link.bounding_box()
        assert lb["height"] >= 55.5, f"Try the demo is {lb['height']}px tall, not full button size"
        assert lb["width"] >= box["width"] - 48, "Try the demo doesn't fill the card"
        link.click()
        expect(pg).to_have_url(url("/app"))
        expect(pg.get_by_role("heading", name="See a full day of care in three minutes")).to_be_visible()
    step("Just looking? card: a full-size Try the demo opens the demo start page", just_looking)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
