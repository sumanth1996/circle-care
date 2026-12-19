"""Sprint 60: browser tests for Running Late, Waiting On & Quick Add.

Quick add filling the new request form, with its hint and member suggestions (CC-565, CC-566); a visitor running late
and saying how long they can stay (CC-557, CC-561), with one calm note to the circle; Elder's home showing the new
arrival time (CC-558) and the leaving-soon note in the closing ring (CC-562); a task waiting on someone with a
check-back day (CC-559, CC-560); and adding Circle Care to a phone's home screen from the first-sign-in card, the website
footer and the Help menu (CC-569, CC-570). Every person is a clearly labelled dummy profile. The rules behind each one
are in src/__tests__/sprint60-data.test.ts; this file checks that people can use the screens and that each passes axe.
Kept lean: one scenario per story group, short waits only.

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
# Thursday Dec 17 2026, noon Pacific. The visit is today at 3:00 PM; the errand is due Friday at 9:00 AM.
THURSDAY = datetime.datetime(2026, 12, 17, 12, 0, tzinfo=PT)
# The visitor checks in at 12:30 PM and can stay an hour, so 1:20 PM is ten minutes before they leave.
ARRIVE = datetime.datetime(2026, 12, 17, 12, 30, tzinfo=PT)
TEN_TO_GO = datetime.datetime(2026, 12, 17, 13, 20, tzinfo=PT)
FRIDAY = datetime.datetime(2026, 12, 18, 10, 0, tzinfo=PT)
NETWORK = ("Failed to fetch", "ERR_INTERNET_DISCONNECTED", "NetworkError", "Failed to load resource", "unsplash")

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s60-fail-{len(results)}.png", full_page=True)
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
        pg.wait_for_timeout(500)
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

    def new_request():
        pg.get_by_role("button", name="New request").click()
        return pg.get_by_role("dialog", name="New request")

    def times():
        return pg.get_by_role("group", name=re.compile(r"^Your times, Visit you took"))

    def visitors():
        return pg.get_by_role("region", name="Your visitors", exact=True)

    # ================= Thursday =================

    ctx = context(THURSDAY)

    # ---------------- CC-565, CC-566: quick add ----------------

    def quick_add():
        signin("guardian")
        go("/app/guardian/help")
        heading("Help board")
        dlg = new_request()
        box = dlg.get_by_role("combobox", name="Quick add")
        hint = dlg.locator("#s60-qa-hint")
        for w in ["tomorrow", "9am", "Mon", "@name"]:
            expect(hint).to_contain_text(w)
        title = dlg.get_by_label("Title (optional)")
        box.fill("Water the plants @Bob")
        expect(title).to_have_value("Water the plants @Bob")
        expect(dlg.get_by_label("Date", exact=True)).to_have_value("2026-12-18")
        box.fill("Visit with Elder today 3pm @Fam")
        options = dlg.get_by_role("listbox", name="People in this circle")
        expect(options.get_by_role("option", name="@Family member")).to_be_visible()
        expect(box).to_have_attribute("aria-expanded", "true")
        expect(box).to_have_attribute("aria-activedescendant", "s60-qa-opt-0")
        axe("Quick add with a member suggestion")
        box.press("Enter")
        expect(box).to_have_value("Visit with Elder today 3pm @Family member ")
        expect(options).to_be_hidden()
        expect(title).to_have_value("Visit with Elder")
        expect(dlg.get_by_label("Date", exact=True)).to_have_value("2026-12-17")
        expect(dlg.get_by_label("Time", exact=True)).to_have_value("15:00")
        expect(dlg.get_by_role("radio", name="A visit", exact=True)).to_be_checked()
        expect(dlg.get_by_role("group", name="Whose turn?").get_by_role("radio", name="Family member", exact=True)).to_be_checked()
        dlg.get_by_role("button", name="Post", exact=True).click()
        toast("Request posted")
        expect(pg.get_by_role("article", name="Visit with Elder", exact=True)).to_be_visible()

    step("CC-565 CC-566 Quick add fills title, day, time, kind and whose turn; @ lists circle members; an unknown @name stays text", quick_add)

    # ---------------- CC-557, CC-561: running late and how long I can stay ----------------

    def running_late():
        signin("family")
        pg.get_by_role("article", name="Visit with Elder", exact=True).get_by_role("button", name="I'll do it").click()
        toast("You have this")
        t = times()
        t.scroll_into_view_if_needed()
        expect(t).to_contain_text("Arriving at 3:00 PM")
        stay = t.get_by_role("group", name="How long can you stay?")
        stay.get_by_role("radio", name="1 hour", exact=True).check()
        expect(t.get_by_role("status")).to_have_text("You'll leave around 4:00 PM")
        t.get_by_role("button", name="Running late").click()
        t.get_by_role("group", name="How late will you be?").get_by_role("button", name="30 minutes").click()
        toast("The circle will see you're coming at 3:30 PM")
        expect(t).to_contain_text("Arriving at 3:30 PM")
        expect(t.get_by_role("status")).to_have_text("You'll leave around 4:30 PM")
        axe("A visit with a new time and a length")
        t.get_by_role("button", name="Running late").click()
        t.get_by_role("group", name="How late will you be?").get_by_role("button", name="1 hour", exact=True).click()
        toast("Your new time is 4:00 PM. No extra note was sent.")
        expect(t).to_contain_text("Arriving at 4:00 PM")
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text("Family member is now coming at 4:00 PM.").first).to_be_visible()
        expect(pg.get_by_text(re.compile(r"is now coming at 3:30 PM"))).to_have_count(0)

    step("CC-557 CC-561 Running late updates the time with one calm note; How long can you stay shows when I'll leave", running_late)

    # ---------------- CC-558, CC-570: Elder's home ----------------

    def elder_arrival():
        signin("elder")
        v = visitors()
        v.scroll_into_view_if_needed()
        expect(v).to_contain_text("Family member is coming at 4:00 PM")
        expect(v.locator("s")).to_contain_text("3:00 PM")
        expect(v.get_by_role("status")).to_have_text("Family member is coming at 4:00 PM.")
        # CC-570 AC3: her first sign-in card sits low on the page; SOS stays in its bar.
        card = pg.get_by_role("region", name="Add Circle Care to your home screen")
        card.scroll_into_view_if_needed()
        expect(card.get_by_role("button", name="Show me how")).to_be_visible()
        expect(pg.get_by_role("link", name="SOS. Get help now")).to_be_in_viewport()
        axe("Elder's home with a new arrival time and the home screen card")
        pg.clock.set_system_time(ARRIVE)
        signin("family")
        times().get_by_role("button", name="I'm here").click()
        toast("Checked in. Enjoy the visit.")
        pg.wait_for_timeout(600)  # the demo saves its state a moment after a change
        signin("elder")
        expect(visitors()).to_have_count(0)

    step("CC-558 CC-570 Elder's home shows the new time once, until the visitor checks in; her card never covers SOS", elder_arrival)

    # ---------------- CC-562: leaving soon ----------------

    def leaving_soon():
        pg.clock.set_system_time(TEN_TO_GO)
        pg.emulate_media(reduced_motion="reduce")
        signin("elder")
        v = visitors()
        v.scroll_into_view_if_needed()
        expect(v).to_contain_text("Family member leaves at 1:30 PM")
        expect(v.get_by_role("status")).to_have_text("Family member leaves at 1:30 PM.")
        expect(v.locator(".s60-leave-ring")).to_contain_text("min")
        still = pg.evaluate("() => [...document.querySelectorAll('.s60-leave-ring, .s60-leave-ring *')].every(e => getComputedStyle(e).animationName === 'none')")
        assert still, "the leaving-soon ring animates with reduced motion"
        axe("Elder's home with the leaving-soon note")
        pg.emulate_media(reduced_motion="no-preference")
        signin("family")
        times().get_by_role("button", name="I've left").click()
        toast("Thanks for visiting")
        pg.wait_for_timeout(600)
        signin("elder")
        expect(visitors()).to_have_count(0)

    step("CC-562 In the last 15 minutes Elder sees when the visitor leaves, in the ring; it clears when they leave", leaving_soon)

    # ---------------- CC-559, CC-560: waiting on someone ----------------

    def waiting_on():
        signin("guardian")
        go("/app/guardian/help")
        dlg = new_request()
        dlg.get_by_role("combobox", name="Quick add").fill("Pick up groceries tomorrow 9am")
        dlg.get_by_role("button", name="Post", exact=True).click()
        toast("Request posted")
        card = pg.get_by_role("article", name="Pick up groceries", exact=True)
        card.get_by_role("button", name="Waiting on", exact=True).click()
        sheet = pg.get_by_role("dialog", name="Waiting on someone")
        sheet.get_by_label("Waiting on", exact=True).fill("Pharmacy")
        sheet.get_by_label("Check back on (optional)").fill("2026-12-18")
        axe("Waiting on someone")
        sheet.get_by_role("button", name="Save", exact=True).click()
        pg.get_by_role("dialog", name="This looks like a health detail").get_by_role("button", name="Save anyway").click()
        toast("Waiting on Pharmacy")
        expect(pg.get_by_role("heading", level=2, name="Waiting on someone")).to_be_visible()
        expect(card).to_contain_text("Waiting on Pharmacy")
        expect(card).to_contain_text("Check back on Fri, Dec 18")
        expect(card).not_to_contain_text("Overdue")
        axe("Help board with a task waiting on someone")

    step("CC-559 Guardian marks a task as waiting on someone, after the chat's health-word check, with a check-back day", waiting_on)

    def check_back():
        pg.clock.set_system_time(FRIDAY)
        signin("guardian")
        go("/app/guardian/help")
        card = pg.get_by_role("article", name="Pick up groceries", exact=True)
        expect(card).to_contain_text("Check back today")
        expect(pg.get_by_role("heading", level=2, name="Waiting on someone")).to_have_count(0)
        card.get_by_role("button", name="Back to open").click()
        # The card's history line also says "Back to open", so look for the toast itself.
        expect(pg.locator(".toast")).to_contain_text("Back to open", timeout=4000)
        expect(card).not_to_contain_text("Waiting on Pharmacy")
        expect(card).to_contain_text("Overdue")

    step("CC-560 CC-559 On its check-back day the task is back with Check back today; Back to open returns it, overdue", check_back)

    ctx.close()

    # ================= First sign-in on a phone =================

    ctx = context(THURSDAY)

    def home_screen():
        signin("guardian")
        card = pg.get_by_role("region", name="Add Circle Care to your home screen")
        card.scroll_into_view_if_needed()
        axe("Guardian's home with the home screen card")
        card.get_by_role("button", name="Show me how").click()
        sheet = pg.get_by_role("dialog", name="Add to home screen")
        tabs = sheet.get_by_role("tablist", name="Your phone")
        ios = tabs.get_by_role("tab", name="iPhone (Safari)")
        expect(ios).to_have_attribute("aria-selected", "true")
        expect(sheet.get_by_role("list", name="Steps for iPhone (Safari)")).to_contain_text("Tap the Share button")
        ios.focus()
        pg.keyboard.press("ArrowRight")
        expect(tabs.get_by_role("tab", name="Android (Chrome)")).to_have_attribute("aria-selected", "true")
        expect(sheet.get_by_role("list", name="Steps for Android (Chrome)").get_by_role("listitem")).to_have_count(5)
        axe("Add to home screen steps")
        sheet.get_by_role("button", name="Done").click()
        card.get_by_role("button", name="Not now", exact=True).click()
        expect(card).to_have_count(0)
        pg.wait_for_timeout(300)
        go("/app/guardian")
        helpbtn = pg.get_by_role("button", name=re.compile("^Help"))
        expect(helpbtn).to_be_visible()
        expect(pg.get_by_role("region", name="Add Circle Care to your home screen")).to_have_count(0)
        helpbtn.click()
        pg.get_by_role("menuitem", name="Add to home screen").click()
        expect(pg.get_by_role("dialog", name="Add to home screen")).to_be_visible()
        pg.keyboard.press("Escape")
        expect(pg.get_by_role("dialog", name="Add to home screen")).to_have_count(0)
        go("/")
        btn = pg.get_by_role("contentinfo").get_by_role("button", name="Add to home screen")
        btn.scroll_into_view_if_needed()
        btn.click()
        expect(pg.get_by_role("dialog", name="Add to home screen")).to_be_visible()
        axe("Add to home screen from the website footer")
        pg.keyboard.press("Escape")
        expect(btn).to_be_focused()

    step("CC-570 CC-569 After the first sign-in a card offers the steps; Not now hides it; the footer and Help menu open them", home_screen)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
