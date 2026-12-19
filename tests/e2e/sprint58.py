"""Sprint 58: browser tests for Calm Saves, On-call Evenings & Fair Shares.

A note typed while offline stays in the box and saves with Try again (CC-551, CC-552), on-call evenings and swaps
(CC-537, CC-538), the month recap and its print layout (CC-549, CC-550), the holiday invite card and its link (CC-555,
CC-556), whose turn on a new task and turning suggestions off (CC-547, CC-548), tasks while visiting and ticking them at
check-in (CC-543, CC-544), how loud alerts are on the setup list (CC-553), a test alert in quiet hours (CC-539, CC-540)
and the homepage line about held alerts (CC-554). Every person is a clearly labelled dummy profile. The rules behind
each one are in src/__tests__/sprint58-data.test.ts; this file checks that people can use the screens and that each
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
# Thursday Dec 17 2026, 10:00 AM Pacific. Family member's demo visit is on Saturday Dec 19, and so is the demo's
# "Company" help request; the demo's holiday is Saturday Dec 26; last month is November.
THURSDAY = datetime.datetime(2026, 12, 17, 10, 0, tzinfo=PT)
SATURDAY = datetime.datetime(2026, 12, 19, 15, 0, tzinfo=PT)
LATE = datetime.datetime(2026, 12, 17, 23, 0, tzinfo=PT)  # inside the demo's quiet hours, 10 PM to 7 AM
VISIT_DAY = "2026-12-19"
FAMILY = "m-family"
# window.print opens a dialog in a real browser; here it only counts, so the test can see it was asked for.
PRINT_STUB = "window.print = () => { window.__printed = (window.__printed || 0) + 1; };"
NETWORK = ("Failed to fetch", "ERR_INTERNET_DISCONNECTED", "NetworkError", "Failed to load resource", "unsplash")

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s58-fail-{len(results)}.png", full_page=True)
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
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    ctx.add_init_script(PRINT_STUB)
    pg = ctx.new_page()
    pg.clock.set_system_time(THURSDAY)
    page_errors(pg)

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

    def evening(name):
        return pg.get_by_role("list", name="On-call evenings").locator("li").filter(has_text=name).first

    # ---------------- CC-551, CC-552: calm saves ----------------

    def offline_note():
        signin("guardian")
        go("/app/guardian/notes")
        heading("Notes & documents")
        box = pg.get_by_label("New note", exact=True)
        box.fill("Dummy profile note: the porch light is fixed.")
        ctx.set_offline(True)
        banner = pg.locator(".s58-offline")
        expect(banner).to_contain_text("You're offline and saving is paused.")
        pg.get_by_role("button", name="Post note").click()
        err = pg.locator(".s58-save-err")
        expect(err).to_contain_text("Your note didn't save.")
        expect(box).to_have_value("Dummy profile note: the porch light is fixed.")
        axe("Notes while offline, with the save error")
        ctx.set_offline(False)
        expect(banner).to_have_count(0)
        expect(box).to_have_value("Dummy profile note: the porch light is fixed.")
        err.get_by_role("button", name="Try again").click()
        toast("Note posted")
        expect(pg.locator(".s58-saved")).to_contain_text("Saved")
        expect(box).to_have_value("")
        expect(pg.locator(".s58-save-err")).to_have_count(0)

    step("CC-551 CC-552 A note typed offline stays in the box, the banner closes once online, and Try again saves it", offline_note)

    def second_failure():
        go("/app/guardian/notes")
        heading("Notes & documents")
        pg.evaluate("sessionStorage.setItem('cc-fail-save', '2')")
        box = pg.get_by_label("New note", exact=True)
        box.fill("Dummy profile note: the gate code card is in the drawer.")
        pg.get_by_role("button", name="Post note").click()
        err = pg.locator(".s58-save-err")
        expect(err).to_contain_text("didn't save")
        expect(err).not_to_contain_text("Reference code")
        err.get_by_role("button", name="Try again").click()
        expect(err.locator(".s58-ref-code")).to_have_text(re.compile(r"^E-[2-9A-HJKMNP-Z]{6}$"))
        expect(box).to_have_value("Dummy profile note: the gate code card is in the drawer.")
        err.get_by_role("button", name="Try again").click()
        toast("Note posted")
        expect(pg.locator(".s58-save-err")).to_have_count(0)

    step("CC-552 A second failure shows its reference code, and the next try saves", second_failure)

    # ---------------- CC-537, CC-538: on-call evenings ----------------

    def elder_card():
        signin("elder")
        card = pg.get_by_role("region", name="On call tonight")
        expect(card).to_contain_text("Family member")
        expect(card).to_contain_text("This is not an emergency service. In an emergency, call 911.")
        axe("Elder's home with On call tonight")

    step("CC-537 Elder's home shows who is on call tonight, by role, with the emergency line", elder_card)

    def swap_night():
        signin("family")
        go("/app/family/on-call")
        heading("On call")
        expect(pg.get_by_text("This is not an emergency service. In an emergency, call 911.").first).to_be_visible()
        evening("Tonight").get_by_role("button", name="Offer this night").click()
        toast("Offered to the circle")
        expect(evening("Tonight")).to_contain_text("Offered to the circle")
        axe("On call, Family member with an offer")
        signin("caregiver")
        go("/app/caregiver/on-call")
        heading("On call")
        evening("Tonight").get_by_role("button", name="Take this night").click()
        toast("You're on call tonight")
        expect(evening("Tonight")).to_contain_text("You")
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text(re.compile(r"Caregiver took the on-call evening on .* from Family member\.")).first).to_be_visible()
        go("/app/guardian/on-call")
        heading("On call")
        expect(evening("Tonight")).to_contain_text("Caregiver")
        row = pg.get_by_role("list", name="On-call evenings").locator("li").nth(4)
        row.get_by_label("Who is on call").select_option(label="Family member")
        toast("Family member is on call")
        axe("On call, Guardian's rota")

    step("CC-537 CC-538 Family member offers tonight, Caregiver takes it, Guardian is told and sets another evening", swap_night)

    # ---------------- CC-549, CC-550: month recap ----------------

    def month_recap():
        signin("guardian")
        go("/app/guardian/recaps")
        heading("Past recaps")
        pg.locator("main").get_by_role("link", name="Month recap", exact=True).click()
        heading("Month recap")
        art = pg.locator("article.s58-recap")
        expect(art.get_by_role("heading", level=2)).to_contain_text("November 2026")
        expect(art.get_by_role("table")).to_contain_text("Family member")
        expect(art.get_by_role("columnheader", name="Tasks finished")).to_be_visible()
        expect(art).to_contain_text("Dummy profile")
        axe("Month recap")
        art.get_by_role("button", name="Print or save").click()
        toast("Opening print")
        assert pg.evaluate("window.__printed || 0") >= 1, "Print or save should open the print dialog"
        pg.emulate_media(media="print")
        expect(pg.locator(".s58-print-head")).to_be_visible()
        expect(pg.locator(".s58-print-head")).to_contain_text("Dummy profile")
        expect(art.get_by_role("button", name="Print or save")).to_be_hidden()
        pg.emulate_media(media="screen")

    step("CC-549 CC-550 Guardian opens Recaps, then Month recap, and prints the same counts with the dummy-profile label", month_recap)

    # ---------------- CC-555, CC-556: holiday invite ----------------

    def invite_card():
        signin("guardian")
        go("/app/guardian/visits")
        heading("Who's visiting Elder")
        pg.get_by_role("button", name="Make an invite card").click()
        dlg = pg.get_by_role("dialog", name="Holiday invite card")
        card = dlg.get_by_role("article", name="Invite card")
        expect(card.get_by_role("list", name="Open holiday days")).to_contain_text("Family holiday")
        expect(card).to_contain_text("Open")
        expect(dlg).to_contain_text("Circle Care doesn't send this.")
        axe("Holiday invite card")
        dlg.get_by_role("button", name="Copy link").click()
        toast("Link copied")
        expect(dlg.locator(".s58-link-text")).to_contain_text(f"/app/invite/{FAMILY}?to=holiday")

    step("CC-555 Guardian makes a holiday invite card with the open days and copies the link herself", invite_card)

    def invite_link():
        signin("family")
        go(f"/app/invite/{FAMILY}?to=holiday")
        pg.wait_for_url(re.compile(r".*/app/family/visits\?plan=holiday$"), timeout=6000)
        plan = pg.get_by_role("region", name="Holiday visit plan")
        expect(plan.get_by_role("list", name="Open holiday days")).to_contain_text("Family holiday")
        expect(plan).to_contain_text("Open")
        axe("Holiday visit plan from the invite link")
        go("/app/invite/m-no-such-person?to=holiday")
        expect(pg.get_by_role("status").filter(has_text="expired or was reset")).to_be_visible()
        expect(pg.get_by_role("button", name="Ask Guardian for a new link")).to_be_visible()
        axe("An expired holiday invite link")
        go(f"/app/invite/{FAMILY}?to=https://example.com")
        pg.wait_for_timeout(800)
        assert "/app/invite/" in pg.url and "example.com" not in pg.url.split("?")[0], f"an unknown target must not lead anywhere: {pg.url}"

    step("CC-556 The link takes a member straight to the holiday plan; an expired one asks calmly for a new link", invite_link)

    # ---------------- CC-547, CC-548: whose turn ----------------

    def new_request(kind, date):
        pg.get_by_role("button", name="New request").click()
        dlg = pg.get_by_role("dialog", name="New request")
        dlg.get_by_text(kind, exact=True).click()
        dlg.get_by_label("Date", exact=True).fill(date)
        dlg.get_by_label("Time", exact=True).fill("11:00")
        return dlg

    def whose_turn():
        signin("guardian")
        go("/app/guardian/help")
        heading("Help board")
        dlg = new_request("Help with my phone", VISIT_DAY)
        turn = dlg.get_by_role("group", name="Whose turn?")
        expect(turn.get_by_role("radio", name="Caregiver", exact=True)).to_be_checked()
        expect(turn).to_contain_text("Suggested: has finished the fewest circle tasks lately.")
        expect(turn).not_to_contain_text(re.compile(r"\d"))
        axe("New request with whose turn")
        turn.get_by_role("radio", name="Family member", exact=True).check()
        dlg.get_by_role("button", name="Post", exact=True).click()
        toast("Request posted")
        card = pg.get_by_role("article", name="Phone help", exact=True)
        expect(card).to_contain_text("Asked of Family member first.")
        dlg = new_request("A ride", VISIT_DAY)
        dlg.get_by_role("button", name="Post", exact=True).click()
        toast("Request posted")
        signin("family")
        expect(pg.get_by_role("article", name="Phone help", exact=True)).to_contain_text("Guardian thought it might be your turn.")

    step("CC-547 A new task pre-picks whose turn it is, and Guardian's own pick is the one kept", whose_turn)

    def suggestions_off():
        signin("caregiver")
        go("/app/caregiver/help")
        card = pg.get_by_role("article", name="Phone help", exact=True)
        expect(card).not_to_contain_text("Asked of")
        expect(card).not_to_contain_text("your turn")
        card.get_by_role("button", name="I'll do it").click()
        toast("You have this")
        go("/app/caregiver/my-settings")
        heading("My settings")
        sw = pg.get_by_role("switch", name="Include me in suggestions")
        expect(sw).to_be_checked()
        sw.click()
        toast("You won't be suggested for tasks")
        axe("My settings with Include me in suggestions")
        signin("guardian")
        go("/app/guardian/help")
        pg.get_by_role("button", name="New request").click()
        turn = pg.get_by_role("dialog", name="New request").get_by_role("group", name="Whose turn?")
        expect(turn.get_by_role("radio", name="Caregiver", exact=True)).not_to_be_checked()
        pg.keyboard.press("Escape")

    step("CC-548 Others never see the pick or any count, and a member who turns suggestions off isn't suggested", suggestions_off)

    # ---------------- CC-543, CC-544: while you're there ----------------

    def while_there():
        signin("family")
        sec = pg.get_by_role("list", name=re.compile(r"^While you're there, Sat, Dec 19"))
        expect(sec).to_be_visible()
        taken = sec.locator("li").filter(has_text="Phone help")
        expect(taken).to_contain_text("Taken by Caregiver")
        expect(taken.get_by_role("button")).to_have_count(0)
        for name in ["Company", "Ride"]:
            sec.locator("li").filter(has_text=re.compile(f"^{name}")).get_by_role("button", name="Add to my visit").click()
            toast("Added to your visit")
        expect(sec.locator("li").filter(has_text=re.compile("^Company"))).to_contain_text("On your visit")
        expect(pg.get_by_text("Nothing else is needed that day. Enjoy the visit.").first).to_be_visible()
        axe("Family member's board with While you're there")
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.get_by_text(re.compile(r"^Family member has this: Company")).first).to_be_visible()

    step("CC-543 Family member adds open tasks to a visit; a taken one shows who has it; then nothing else is needed", while_there)

    def check_in():
        pg.clock.set_system_time(SATURDAY)
        signin("family")
        go("/app/family/visit-tasks")
        heading("While you're there")
        form = pg.get_by_role("form", name=re.compile(r"^Check in: Your visit, Sat, Dec 19"))
        form.get_by_label("Company").check()
        axe("Visit check-in with bundled tasks")
        form.get_by_role("button", name="Save check-in").click()
        toast("1 back on the board")
        go("/app/family")
        expect(pg.get_by_role("article", name="Ride", exact=True).get_by_role("button", name="I'll do it")).to_be_visible()

    step("CC-544 At check-in Family member ticks one task; the other goes back on the board, open", check_in)

    # ---------------- CC-554: homepage ----------------

    def homepage_line():
        go("/")
        line = pg.locator(".s58-held-line")
        line.scroll_into_view_if_needed()
        expect(line).to_contain_text("Routine updates are held during quiet hours, and urgent ones still come through.")
        expect(line.get_by_role("link", name="See the alert settings in the demo")).to_be_visible()
        axe("Homepage with the quiet hours line")

    step("CC-554 The homepage alerts section says what quiet hours hold, linked to the demo's settings", homepage_line)

    # ---------------- CC-553: how loud alerts are ----------------

    def setup_level():
        signin("guardian")
        pg.get_by_role("button", name="Demo mode", exact=False).click()
        pg.get_by_role("button", name="Load the New Account scenario").click()
        pg.wait_for_timeout(500)
        go("/app/guardian")
        card = pg.get_by_role("region", name="Set up Elder's circle")
        step_li = card.locator("li.setup-step").filter(has_text="How loud should alerts be?")
        expect(step_li).to_contain_text("Updates once a day, with quiet hours on.")
        expect(step_li.get_by_role("button", name="Skip for now")).to_be_visible()
        axe("Setup list with how loud alerts are")
        # The step closes once picked, so a click, not check(): check() would look for the radio again after it has gone.
        step_li.get_by_role("radio", name=re.compile("^Balanced")).click()
        toast("Alerts: Balanced")
        expect(step_li).to_have_class(re.compile(r"\bdone\b"))
        go("/app/guardian/settings")
        group = pg.get_by_role("radiogroup", name="How loud alerts are")
        group.evaluate("e => e.scrollIntoView({ block: 'center' })")
        expect(group.get_by_role("radio", name=re.compile("^Balanced"))).to_be_checked()
        expect(pg.get_by_role("radiogroup", name="When updates arrive").get_by_role("radio", name=re.compile("^A few times a day"))).to_be_checked()

    step("CC-553 A new account picks how loud alerts are on the setup list, and Settings shows the same", setup_level)

    # ---------------- Late evening: quiet hours and Nobody yet ----------------

    late = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US", bypass_csp=True)
    pg = late.new_page()
    pg.clock.set_system_time(LATE)
    page_errors(pg)

    def test_alert():
        signin("guardian")
        go("/app/guardian/settings")
        sec = pg.locator("#alert-level")
        sec.scroll_into_view_if_needed()
        sec.get_by_role("button", name="Send me a test").click()
        expect(sec.get_by_role("status").filter(has_text=re.compile(r"would wait until 7:00\sAM in the morning"))).to_be_visible()
        axe("Test alert in quiet hours")
        sec.get_by_role("button", name="Send anyway").click()
        banner = sec.get_by_role("alert")
        expect(banner).to_contain_text("Test")
        expect(banner).to_contain_text("Nothing is wrong.")
        axe("Test alert banner")
        banner.get_by_role("button", name="I can see it").click()
        expect(sec.get_by_role("alert")).to_have_count(0)
        # A test nobody saw: a minute later, coming back to Settings shows what to check.
        sec.get_by_role("button", name="Send me a test").click()
        sec.get_by_role("button", name="Send anyway").click()
        expect(sec.get_by_role("alert")).to_be_visible()
        pg.wait_for_timeout(600)  # the demo saves its state a moment after a change
        pg.clock.set_system_time(LATE + datetime.timedelta(minutes=2))
        go("/app/guardian")
        go("/app/guardian/settings")
        expect(pg.get_by_text("The test didn't show?")).to_be_visible()
        expect(pg.locator(".s58-checklist li")).to_have_count(4)

    step("CC-539 CC-540 In quiet hours a test says it would wait until morning, Send anyway shows it, and an unseen test brings a checklist", test_alert)

    def nobody_yet():
        signin("guardian")
        go("/app/guardian/on-call")
        heading("On call")
        evening("Tonight").get_by_label("Who is on call").select_option(label="Not set")
        toast("Evening cleared")
        expect(evening("Tonight")).to_contain_text("Nobody yet")
        axe("On call with nobody tonight")

    step("CC-537 With no one on call tonight after 5 PM, the evening reads Nobody yet", nobody_yet)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
