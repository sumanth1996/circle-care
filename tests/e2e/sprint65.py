"""Sprint 65: browser tests for the Morning Card, Food & Moving Notes and the Sitter Link.

The morning card with its ring, Open Today and Hide until tomorrow (CC-591, CC-592); a travel time and Leave by on an
appointment (CC-589); the weekly rest check and its offer of cover (CC-593, CC-594); the same medicine name twice
(CC-595, CC-596); Elder's food notes, who sees them, and the allergies on a grocery run (CC-587, CC-588); Guardian's
words on How to help me move waiting for Elder (CC-597, CC-598); circle starters, also from the end of the guided demo
(CC-602, CC-603); a sitter's read-only week from asking to ending (CC-604, CC-605); Who looked this week (CC-606,
CC-607); and a pasted hospital list checked line by line (CC-609, CC-610). Every person is a clearly labelled dummy
profile. The rules behind each one are in src/__tests__/sprint65-data.test.ts; this file checks that people can use
the screens and that each passes axe. Kept lean: one scenario per story group, short waits only.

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
# Monday Dec 28 2026, 8:20 AM Pacific: morning, and Caregiver's shift (8 AM to 2 PM) has started.
MONDAY = datetime.datetime(2026, 12, 28, 8, 20, tzinfo=PT)
NETWORK = ("Failed to fetch", "ERR_INTERNET_DISCONNECTED", "NetworkError", "Failed to load resource", "unsplash")

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s65-fail-{len(results)}.png", full_page=True)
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
    # CC-604: Copy link writes to the clipboard, and the test reads it back.
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    pg = ctx.new_page()
    pg.clock.set_system_time(MONDAY)
    page_errors(pg)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        pg.wait_for_timeout(500)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def skip_guide():
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass

    def code_step():
        pg.get_by_role("button", name="Continue").click()
        pg.get_by_label("6-digit code").fill("482913")
        pg.get_by_role("button", name="Sign in").click()

    def signin(persona):
        go(f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            code_step()
        pg.wait_for_url(f"**/app/{persona}", timeout=5000)
        skip_guide()

    def toast(text):
        # Look at the toast itself, so a line elsewhere with the same words can't answer for it.
        expect(pg.locator(".toast")).to_contain_text(text, timeout=4000)

    def heading(text):
        expect(pg.get_by_role("heading", level=1, name=text, exact=True)).to_be_visible(timeout=6000)

    def switch(name):
        return pg.get_by_role("switch", name=name, exact=True)

    def flip(sw, on):
        # A toast can sit over a switch near the bottom of a phone screen; Space on the focused switch can't be covered.
        if sw.is_checked() != on:
            sw.focus()
            sw.press("Space")
        expect(sw).to_be_checked() if on else expect(sw).not_to_be_checked()

    # ---------------- CC-591, CC-592: the morning card ----------------

    def morning_card():
        signin("guardian")
        card = pg.get_by_test_id("morning-card")
        expect(card.get_by_role("heading", name="This morning")).to_be_visible()
        expect(card.get_by_role("img", name=re.compile(r"^\d of \d doses given today$"))).to_be_visible()
        axe("Guardian's home with the morning card")
        card.get_by_role("button", name="Hide until tomorrow").click()
        expect(card).to_have_count(0)
        signin("caregiver")
        card = pg.get_by_test_id("morning-card")
        now = pg.locator("#cg-now-h")
        expect(now).to_be_in_viewport()  # Now stays first on a phone
        card.get_by_role("button", name="Open Today").click()
        expect(now).to_be_focused()
        expect(now).to_be_in_viewport()

    step("CC-591 CC-592 The morning card shows the ring, hides until tomorrow, and Open Today goes to Now", morning_card)

    # ---------------- CC-588, CC-598: the visit's notes ----------------

    def visit_notes():
        food = pg.get_by_test_id("visit-food")
        expect(food).to_contain_text("Walnuts")
        moves = pg.get_by_test_id("visit-moves")
        expect(moves).to_contain_text("They aren't care instructions.")
        axe("Caregiver Today with Elder's food and moving notes")

    step("CC-588 CC-598 On her shift, Caregiver sees the food and moving notes Elder shared", visit_notes)

    # ---------------- CC-593, CC-594: the rest check ----------------

    def rest_check():
        go("/app/caregiver/rest-check")
        heading("My rest check")
        flip(switch("Ask me every week"), True)
        pg.locator("#rc-day").select_option("Monday")
        card = pg.get_by_test_id("rest-card")
        expect(card).to_contain_text("Only you see this.")
        axe("My rest check with its question")
        card.get_by_role("button", name="Worn out").click()
        offer = pg.get_by_test_id("rest-offer")
        expect(offer.get_by_role("heading")).to_be_focused()
        offer.get_by_role("button", name="Not now").click()
        expect(offer).to_have_count(0)
        expect(pg.get_by_role("heading", name="Last 8 weeks")).to_be_visible()
        axe("My rest check with eight weeks")
        pg.get_by_role("button", name="Delete my answers").click()
        pg.get_by_role("dialog").get_by_role("button", name="Delete my answers").click()
        toast("Your answers are deleted")
        expect(pg.get_by_role("heading", name="Last 8 weeks")).to_have_count(0)

    step("CC-593 CC-594 The rest check asks once, offers cover after the lowest answer, and deletes on request", rest_check)

    # ---------------- CC-589: travel time ----------------

    def leave_by():
        signin("guardian")
        go("/app/guardian/calendar")
        pg.get_by_role("gridcell", name=re.compile("Wednesday, December 30|Wed, Dec 30")).click()
        day = pg.get_by_role("complementary", name="Selected day")
        appt = day.locator("article", has_text="Diabetes follow-up")
        appt.get_by_role("button", name="Edit").click()
        dlg = pg.get_by_role("dialog")
        box = dlg.get_by_label("Travel time in minutes (optional)")
        box.fill("300")
        dlg.get_by_role("button", name="Save changes").click()
        expect(dlg.get_by_role("alert")).to_have_text("Type a number of minutes from 0 to 240.")
        expect(box).to_be_focused()
        axe("An appointment with a wrong travel time")
        box.fill("40")
        dlg.get_by_role("button", name="Save changes").click()
        expect(appt).to_contain_text("Leave by 10:20 AM")

    step("CC-589 A travel time outside 0 to 240 is explained; 40 minutes for 11:00 AM says Leave by 10:20 AM", leave_by)

    # ---------------- CC-595, CC-596: the same name twice ----------------

    def same_name():
        go("/app/guardian/meds")

        def fill():
            pg.get_by_role("button", name="Add medicine").first.click()
            dlg = pg.get_by_role("dialog", name="Add a medicine")
            dlg.get_by_label("Name", exact=True).fill("lisinopril")
            dlg.get_by_label("Strength", exact=True).fill("5 mg")
            dlg.get_by_label("Dose", exact=True).fill("1 tablet")
            dlg.get_by_role("button", name="Add to schedule").click()
            return pg.get_by_role("dialog", name="This name is already on the list")

        twin = fill()
        expect(twin.locator(".s65-twin")).to_be_focused()
        axe("The same name is already on the list")
        twin.get_by_role("button", name="Open it").click()
        expect(pg.locator("#med-card-med-lisinopril")).to_be_focused()
        twin = fill()
        twin.get_by_role("button", name="Add anyway").click()
        twin.get_by_role("button", name="Keep both").click()
        expect(twin.get_by_role("alert")).to_contain_text("Add a short reason")
        twin.get_by_label("Why are there two?").fill("Different strength")
        twin.get_by_role("button", name="Keep both").click()
        expect(pg.locator(".s65-same", has_text="Different strength")).to_have_count(2)

    step("CC-595 CC-596 The same name opens the one that's there, or keeps both with a reason on each", same_name)

    # ---------------- CC-609, CC-610: paste the hospital's list ----------------

    def paste_list():
        go("/app/guardian/coming-home")
        pg.get_by_role("button", name="Elder's coming home").click()
        pg.get_by_role("dialog").get_by_role("button", name="Save").click()
        sec = pg.get_by_role("region", name="Hospital medicine list")
        sec.get_by_role("button", name="Paste a list").click()
        dlg = pg.get_by_role("dialog", name="Paste the hospital's list")
        dlg.get_by_role("button", name="Use the sample list").click()
        expect(dlg).to_contain_text("Sample list, dummy data")
        dlg.get_by_role("button", name="Read the list").click()
        rev = pg.get_by_test_id("paste-review")
        add = rev.get_by_role("button", name=re.compile("to the hospital list$"))
        expect(add).to_be_disabled()
        expect(rev.get_by_text("Not read, please check")).to_have_count(2)
        axe("A pasted hospital list, line by line")
        for line in ["Vitamin D once a day", "Follow-up visit in two weeks"]:
            rev.get_by_role("button", name=f"Not a medicine: {line}").click()
        rev.get_by_label("Time 1 for Metformin").fill("08:00")
        expect(rev.get_by_role("status")).to_have_text("Every line is handled.")
        add.click()
        expect(sec.get_by_role("list", name="Hospital list compared with Elder's medicines")).to_contain_text("Amoxicillin")

    step("CC-609 CC-610 A pasted list shows what it couldn't read, and goes on only when every line is handled", paste_list)

    # ---------------- CC-602, CC-603: circle starters ----------------

    def starters():
        pg.evaluate("sessionStorage.setItem('cc-demo-tour', JSON.stringify({ active: true, step: 5, finished: true }))")
        pg.goto(B + "/app/guardian"); pg.reload()
        pg.get_by_role("button", name="See how a circle starts").click()
        heading("Circle starters")
        pg.get_by_role("button", name=re.compile("^Back home after surgery")).click()
        expect(pg.get_by_role("heading", name="Back home after surgery")).to_be_focused()
        expect(pg.get_by_role("button", name="Tick what you need")).to_be_disabled()
        pg.get_by_role("checkbox", name="Bring dinners for the first week").check()
        pg.get_by_role("checkbox", name=re.compile("^Do the laundry")).check()
        axe("A circle starter, ready to add")
        pg.get_by_role("button", name="Add 2 to the circle").click()
        toast("Added 1 task and 1 standing job")
        expect(pg.get_by_text("Already added")).to_have_count(2)
        go("/app/guardian/help")
        expect(pg.locator("main").first).to_contain_text("Bring dinners for the first week")

    step("CC-602 CC-603 The guided demo ends at Circle starters; ticked items are added once, with no owner", starters)

    # ---------------- CC-604: Guardian asks for a sitter link; CC-597: and writes a moving note ----------------

    def guardian_asks():
        go("/app/guardian/sitter-link")
        heading("Sitter link")
        pg.get_by_label("How long should it work?").select_option("2")
        axe("Asking for a sitter link")
        pg.get_by_role("button", name="Ask Elder").click()
        expect(pg.locator("main").first).to_contain_text("The link works once Elder says yes.")
        go("/app/guardian/moving-notes")
        pg.get_by_role("button", name="Write Walking").click()
        pg.locator("#mt-walking").fill("Walk on her left side")
        pg.get_by_role("button", name="Save", exact=True).click()
        expect(pg.locator("main").first).to_contain_text("Waiting for Elder")
        axe("How to help me move, as Guardian")

    step("CC-604 CC-597 Guardian asks for a two-day link and writes a moving note; both wait for Elder", guardian_asks)

    def elder_decides():
        signin("elder")
        go("/app/elder/sitter-link")
        expect(pg.get_by_role("heading", name="Share your week with a sitter for 2 days?")).to_be_visible()
        axe("Elder is asked about a sitter link")
        pg.get_by_role("button", name="Yes, share it").click()
        expect(pg.get_by_role("heading", name=re.compile("^The link works until"))).to_be_visible()
        go("/app/elder/moving-notes")
        part = pg.locator("section.s65-move", has_text="New from Guardian")
        part.get_by_role("button", name="Looks right").click()
        expect(pg.get_by_text("New from Guardian")).to_have_count(0)
        axe("How to help me move, as Elder")

    step("CC-604 CC-597 Elder says yes to the link, and Looks right to Guardian's words", elder_decides)

    # ---------------- CC-587, CC-588: food notes ----------------

    def food_notes():
        go("/app/elder/food-notes")
        heading("My food notes")
        pg.get_by_role("radio", name="Allergy").first.check()
        pg.get_by_label("The food, in a few words").first.fill("Kiwi")
        pg.get_by_role("button", name="Save note").click()
        expect(pg.locator("main").first).to_contain_text("The emergency card has its own allergy list.")
        note = pg.locator("li.s65-note", has_text="Kiwi")
        expect(note).to_contain_text("Only you see this")
        flip(note.get_by_role("switch", name=re.compile("^Family member sees")), True)
        expect(note).to_contain_text("Shared with Family member")
        axe("Elder's food notes")
        signin("family")
        go("/app/family/errands")
        start = pg.get_by_role("region", name="Start a run")
        start.get_by_label("I'm going to").select_option("grocery")
        start.get_by_label("Taking requests until").fill("12:00")
        start.get_by_role("button", name="Tell the circle").click()
        run = pg.get_by_test_id("errand-food")
        expect(run).to_contain_text("Check labels before you buy")
        expect(run).to_contain_text("Kiwi")
        axe("A grocery run with Elder's allergies")

    step("CC-587 CC-588 Elder's new allergy is hers alone until she shares it, then it's on that helper's grocery run", food_notes)

    # ---------------- CC-606, CC-607: who looked ----------------

    def who_looked():
        go("/app/family/contacts")
        heading("Contacts")  # the view is logged once the page has drawn
        pg.wait_for_timeout(600)
        signin("elder")
        go("/app/elder/who-looked")
        heading("Who looked this week")
        line = pg.locator("li.s65-look", has_text="Family member opened your contacts today")
        expect(line).to_be_visible()
        axe("Who looked this week")
        line.get_by_role("button", name=re.compile("^Ask about this")).click()
        expect(line).to_contain_text("Asked")
        flip(line.get_by_role("switch", name="Family member can see your contacts"), False)
        # Elder's screens confirm in their own large card, not the small toast.
        expect(pg.locator(".elder-say")).to_contain_text("Family member can't see your contacts now", timeout=4000)

    step("CC-606 CC-607 Elder sees who looked, asks about a line once, and can stop that person there", who_looked)

    # ---------------- CC-604, CC-605: the sitter's week ----------------

    def sitter_week():
        signin("guardian")
        go("/app/guardian/alerts")
        expect(pg.locator("main").first).to_contain_text("Elder has a question for you")
        go("/app/guardian/sitter-link")
        pg.get_by_role("button", name="Copy link").click()
        toast("Link copied")
        link = pg.evaluate("navigator.clipboard.readText()")
        assert re.search(r"/#/sitter/[0-9a-f]{32}$", link), link
        pg.goto("about:blank"); pg.goto(link)
        heading("Elder's week")
        week = pg.locator("main").first
        expect(week).to_contain_text("Who to call")
        expect(week).not_to_contain_text("Lisinopril")
        expect(pg.get_by_role("navigation")).to_have_count(0)
        axe("The sitter's week")
        pg.wait_for_timeout(600)
        go("/app/guardian/sitter-link")
        expect(pg.locator(".s65-opens li")).to_have_count(1)
        pg.get_by_role("button", name="End link").click()
        pg.get_by_role("dialog").get_by_role("button", name="End link").click()
        toast("The link has ended")
        pg.wait_for_timeout(600)
        pg.goto("about:blank"); pg.goto(link)
        heading("This link has ended")
        axe("A sitter link that has ended")

    step("CC-604 CC-605 The copied link shows a read-only week with no medicines; ending it stops it at once", sitter_week)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
