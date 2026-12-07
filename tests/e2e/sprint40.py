"""Sprint 40 "Shared Care Supplies": browser tests for CC-322 to CC-324.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint40.py

Everyone here is a fictional demo profile, and every item and amount is dummy data. The demo has three care supplies
(pads, disposable gloves and wipes); Caregiver flagged the wipes yesterday, and Elder lets Guardian and Caregiver see
the names. Guardian sees the low wipes first, with who flagged them and when, and asks Family member to pick them up;
the sheet says Family member will see "Pick up care supplies", never the item. Family member sees only "Care supplies"
and how many are low, takes the request on his Help board, marks it done and adds what it cost. Guardian sees the wipes
restocked and the month's total, with no Share button. Elder lets Family member see the names from My privacy and opens
her list from her home. Caregiver, on shift, flags the pads, and Guardian's alert names no item. Off shift, Caregiver
can't open the list. Each screen gets an axe pass.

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
# Monday Jan 11 2027, 10:00 AM Pacific: Caregiver is on shift (8 AM to 2 PM), outside Guardian's quiet hours.
MONDAY = datetime.datetime(2027, 1, 11, 10, 0, tzinfo=PT)
# The same Monday at 7:00 AM: Caregiver's shift hasn't started.
EARLY = datetime.datetime(2027, 1, 11, 7, 0, tzinfo=PT)

MASKED = "Care supplies"
PICKUP = "Pick up care supplies"
LOW_TITLE = "Care supplies running low"
OFF_SHIFT = "You can see the care supplies list while you're on shift."
COST_SAVED = "Saved. Only Elder and Guardian see what it cost."
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s40-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


def watch(page):
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(MONDAY)
    watch(pg)

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def axe(label):
        # Let a sheet rise or a toast drop in fully: mid-animation text is faded and fails contrast.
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

    def toggle(sw, on):
        # A toast can sit over a switch near the bottom of a phone screen, so press Space on the focused switch instead.
        if sw.is_checked() != on:
            sw.focus()
            sw.press("Space")
        expect(sw).to_be_checked() if on else expect(sw).not_to_be_checked()

    def rows():
        return pg.locator("ul.cs-list > li")

    def row(name):
        return rows().filter(has_text=name)

    def spend():
        return pg.get_by_role("region", name="Spent on care supplies")

    def no_item_names():
        page = pg.locator("body")
        for name in ("Wipes", "Pads", "gloves"):
            expect(page).not_to_contain_text(name)

    # ---------------- CC-322, CC-324 ----------------

    def guardian_list():
        signin("guardian")
        go("/app/guardian/supplies")
        expect(pg.get_by_role("heading", name="Care supplies", exact=True)).to_be_visible()
        expect(rows()).to_have_count(3)
        first = rows().first
        expect(first).to_contain_text("Wipes")
        expect(first).to_contain_text("Running low")
        expect(first).to_contain_text("Flagged by Caregiver")
        expect(row("Pads").locator(".cs-badge")).to_have_count(0)
        # CC-324: this month's total and each item's cost; last month one tap back. No Share button yet.
        expect(spend()).to_contain_text("Total for January 2027")
        expect(spend()).to_contain_text("$8.75")
        spend().get_by_role("button", name="Earlier month").click()
        expect(spend()).to_contain_text("Total for December 2026")
        expect(spend()).to_contain_text("$36.49")
        expect(spend().get_by_role("listitem").filter(has_text="Pads")).to_contain_text("$24.99")
        spend().get_by_role("button", name="Later month").click()
        expect(spend()).to_contain_text("January 2027")
        expect(pg.get_by_role("button", name="Share")).to_have_count(0)
        axe("Guardian's care supplies")
        pg.screenshot(path=f"{OUT}/s40-guardian-list.png", full_page=True)

    step("CC-322 CC-324 Guardian sees low wipes first with who flagged them, and the month's costs with no Share button", guardian_list)

    # ---------------- CC-323 ----------------

    def guardian_asks():
        go("/app/guardian/supplies")
        row("Wipes").get_by_role("button", name="Ask someone to pick it up").click()
        sheet = pg.get_by_role("dialog", name="Ask someone to pick it up")
        expect(sheet).to_be_visible()
        fam = sheet.locator("label.cs-person").filter(has_text="Family member")
        expect(fam).to_contain_text(f'Sees "{PICKUP}"')
        axe("The pick-up sheet")
        fam.get_by_role("checkbox").check()
        sheet.get_by_role("button", name="Send request").click()
        expect(sheet).to_have_count(0)
        expect(row("Wipes")).to_contain_text("Pick-up asked, waiting for someone")
        expect(row("Wipes").get_by_role("button", name="Ask someone to pick it up")).to_have_count(0)

    step("CC-323 Guardian asks Family member to pick up the wipes; he'll see only \"Pick up care supplies\"", guardian_asks)

    def family_picks_up():
        signin("family")
        go("/app/family/supplies")
        masked = pg.locator(".cs-masked")
        expect(masked).to_contain_text(MASKED)
        expect(masked).to_contain_text("1 running low.")
        no_item_names()
        expect(spend()).to_have_count(0)
        axe("Family member's masked list")

        go("/app/family")
        card = pg.get_by_role("article", name=PICKUP)
        expect(card).to_be_visible()
        no_item_names()
        card.get_by_role("button", name="I'll do it").click()
        card = pg.get_by_role("article", name=PICKUP)
        if card.get_by_role("button", name="Yes").count():
            card.get_by_role("button", name="Yes").click()
        else:
            card.get_by_role("button", name="Mark done").click()
        cost = pg.get_by_role("form", name="What it cost")
        expect(cost).to_be_visible()
        expect(cost).to_contain_text("Only Elder and Guardian see costs.")
        cost.get_by_label("What did it cost? (optional)").fill("12.40")
        cost.get_by_role("button", name="Save").click()
        expect(pg.get_by_text(COST_SAVED)).to_be_visible()
        no_item_names()
        axe("Family member's Help board after the pick-up")
        pg.screenshot(path=f"{OUT}/s40-family-done.png", full_page=True)

    step("CC-322 CC-323 Family member sees only \"Care supplies\", picks them up and adds what it cost", family_picks_up)

    def guardian_sees_restock():
        signin("guardian")
        go("/app/guardian/supplies")
        expect(row("Wipes").locator(".cs-badge")).to_have_count(0)
        expect(row("Wipes")).to_contain_text("Restocked by Family member")
        expect(spend()).to_contain_text("$21.15")
        expect(spend().get_by_role("listitem").filter(has_text="Wipes")).to_contain_text("$12.40")
        expect(pg.get_by_role("button", name="Share")).to_have_count(0)

    step("CC-323 CC-324 Guardian sees the wipes restocked and the cost in this month's total", guardian_sees_restock)

    # ---------------- CC-322: Elder chooses ----------------

    def elder_shares_names():
        signin("elder")
        go("/app/elder/privacy")
        section = pg.get_by_role("region", name="Care supply names")
        expect(section).to_be_visible()
        toggle(section.get_by_role("switch", name="Family member sees the names of my care supplies"), True)
        axe("Elder's Privacy Center with care supply names")
        go("/app/elder")
        pg.get_by_role("link", name="My care supplies").click()
        pg.wait_for_url("**/app/elder/supplies")
        expect(pg.get_by_role("heading", name="My care supplies", level=1)).to_be_visible()
        expect(row("Wipes")).to_be_visible()
        expect(spend()).to_be_visible()
        axe("Elder's care supplies")
        pg.screenshot(path=f"{OUT}/s40-elder-list.png", full_page=True)

        signin("family")
        go("/app/family/supplies")
        expect(row("Wipes")).to_be_visible()
        expect(pg.locator(".cs-masked")).to_have_count(0)
        expect(spend()).to_have_count(0)

    step("CC-322 Elder lets Family member see the names from My privacy, and opens her list from her home", elder_shares_names)

    def caregiver_flags():
        signin("caregiver")
        go("/app/caregiver/supplies")
        expect(row("Pads")).to_be_visible()
        expect(spend()).to_have_count(0)
        row("Pads").get_by_role("button", name="Mark running low", exact=True).click()
        expect(row("Pads")).to_contain_text("Flagged by you")
        expect(rows().first).to_contain_text("Pads")
        axe("Caregiver's care supplies on shift")

        signin("guardian")
        go("/app/guardian/alerts")
        alert = pg.get_by_role("button").filter(has_text=LOW_TITLE).first
        expect(alert).to_contain_text("Caregiver flagged care supplies as running low.")
        expect(alert).not_to_contain_text("Pads")

    step("CC-322 Caregiver, on shift, flags the pads, and Guardian's alert names no item", caregiver_flags)

    # ---------------- CC-322 criterion 5: off shift ----------------

    def caregiver_off_shift():
        global pg
        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US", bypass_csp=True)
        pg = ctx2.new_page()
        pg.clock.set_system_time(EARLY)
        watch(pg)
        signin("caregiver")
        go("/app/caregiver/supplies")
        expect(pg.get_by_text(OFF_SHIFT)).to_be_visible()
        expect(rows()).to_have_count(0)
        no_item_names()
        axe("Caregiver's care supplies off shift")

    step("CC-322 Off shift, Caregiver can't see or flag the list", caregiver_off_shift)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
