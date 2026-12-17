"""Sprint 41 "guardian" slice: browser tests for CC-171 (Guardian tracks each paid caregiver's credentials, and an
expired one keeps that caregiver off new shifts) and CC-157 (renewal reminders for documents, by name and date only).

Runs against the production build, like e2e.py (no real server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint41_guardian.py

Everyone here is a fictional demo profile, named by role only. On the demo, Caregiver's CPR expires in two weeks and
Respite caregiver's CPR expired three days ago; Guardian's Documents list has "Elder's photo ID" due in 25 days and
"Home insurance card" in 80.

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
# A Wednesday at 4:30 PM, as in everyday.py, so the demo looks the same whenever CI runs.
T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
W, H = 390, 844
BLOCK = "Respite caregiver's CPR expired on Oct 18. Renew it to add Respite caregiver to new shifts."
errs = []
results = []


def why(e):
    # The first line of a failed expect says only "expected to be visible"; add the locator it waited for.
    lines = [l.strip() for l in str(e).splitlines() if l.strip()]
    wait = next((l for l in lines if l.startswith("- waiting for") or l.startswith("waiting for")), "")
    return (lines[0][:300] if lines else repr(e)) + (f" ({wait[:200]})" if wait else "")


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s41-guardian-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {why(e)}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": W, "height": H}, timezone_id="America/New_York", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(T0)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def tour_shows():
        try:
            pg.get_by_role("dialog", name="Getting started").wait_for(timeout=1500)
            return True
        except Exception:
            return False

    def skip_tour():
        if tour_shows():
            pg.get_by_role("dialog", name="Getting started").get_by_role("button", name="Skip").click()

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)

    def signin(persona):
        pg.goto(B + f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913")
            pg.get_by_role("button", name="Sign in").click()

    def axe(label):
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def targets(region, label):
        # Every button, link and field the new screens add is at least 44 px high and wide.
        small = region.evaluate("""el => [...el.querySelectorAll('button, a, input, select')]
            .filter(x => x.offsetParent !== null)
            .map(x => [x.textContent.trim() || x.getAttribute('aria-label') || x.tagName, x.getBoundingClientRect()])
            .filter(([, r]) => r.height < 44 || r.width < 44).map(([n, r]) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`)""")
        assert not small, f"{label} has targets under 44 px: {small}"

    def zoom(label, roots):
        # 200% text on a 390 px phone is the same layout as a 195 px wide window, as in sprint22.py. Nothing inside the
        # new parts of the screen may reach past the right edge of the window.
        pg.set_viewport_size({"width": 195, "height": H})
        try:
            pg.wait_for_timeout(200)
            over = []
            for r in roots:
                for loc in r.all():
                    over += loc.evaluate("""el => {
                        const w = document.documentElement.clientWidth;
                        return [el, ...el.querySelectorAll('*')].filter(x => x.getClientRects().length)
                          .map(x => [x, x.getBoundingClientRect()]).filter(([, b]) => b.right > w + 1)
                          .map(([x, b]) => `${x.tagName.toLowerCase()}.${String(x.className).split(' ').join('.')} "${(x.textContent || '').trim().slice(0, 30)}" +${Math.round(b.right - w)}`)
                          .slice(-4);
                    }""")
            assert not over, f"{label} goes past the window at 200% text: {over}"
        finally:
            pg.set_viewport_size({"width": W, "height": H})

    card = lambda name: pg.get_by_role("article", name=name, exact=True)
    row = lambda c, name: c.get_by_role("listitem").filter(has=pg.locator(".list-title", has_text=re.compile(f"^{name}$")))
    renewals = lambda: pg.get_by_role("region", name="Renewal dates")

    # ---------------- CC-171 ----------------

    def credentials_page():
        signin("guardian")
        pg.wait_for_url("**/app/guardian", timeout=8000)
        skip_tour()
        go("/app/guardian/credentials")
        expect(pg.get_by_role("heading", level=1)).to_have_text("Caregiver credentials")
        expect(pg.locator("article.cred-card")).to_have_count(2)
        # Caregiver: four credentials, CPR expires in two weeks, the rest current, each with its date.
        cg = card("Caregiver")
        expect(cg.get_by_role("list", name="Caregiver's credentials").get_by_role("listitem")).to_have_count(4)
        cpr = row(cg, "CPR")
        expect(cpr).to_contain_text("Expires soon")
        expect(cpr).to_contain_text("Nov 4, in 14 days")
        expect(row(cg, "HCA registration")).to_contain_text("Current")
        expect(cg.get_by_role("note")).to_have_count(0)
        # Respite caregiver: CPR expired three days ago, and the card says what that means for shifts.
        rc = card("Respite caregiver")
        expect(row(rc, "CPR")).to_contain_text("Expired")
        expect(row(rc, "CPR")).to_contain_text("Oct 18, 3 days ago")
        expect(rc.get_by_role("note")).to_have_text(BLOCK)
        expect(row(rc, "Training hours").get_by_role("button", name="Add date for Respite caregiver's Training hours")).to_be_visible()
        # Nothing but a name and a date: no upload, number or result field anywhere on the page.
        expect(pg.locator("#main input[type=file], #main input[type=number]")).to_have_count(0)
        targets(pg.locator("article.cred-card").first, "Caregiver's card")
        pg.screenshot(path=f"{OUT}/s41-credentials.png", full_page=True)
        axe("Caregiver credentials")
        zoom("Caregiver credentials", [pg.locator("article.cred-card")])
    step("CC-171 Guardian sees each paid caregiver's four credentials with Current, Expires soon or Expired and the date", credentials_page)

    def reminders():
        # One calm reminder each, 30 days before; the lock screen line never says what it's about.
        go("/app/guardian/alerts")
        expect(pg.get_by_text("Caregiver's CPR expires on Nov 4. Add the new date once it's renewed.", exact=True)).to_have_count(1)
        expect(pg.get_by_text("Renew Elder's photo ID by Nov 15, in 25 days.", exact=True)).to_have_count(1)
        expect(pg.get_by_text(re.compile(r"Respite caregiver's CPR expires"))).to_have_count(0)
    step("CC-171 and CC-157: Guardian has one reminder about Caregiver's CPR and one about Elder's photo ID", reminders)

    def menu_count():
        go("/app/guardian/tools")
        expect(pg.get_by_role("link", name=re.compile(r"^Caregiver credentials\b.*, 1 expired$"))).to_be_visible()
        go("/app/guardian/circle")
        link = pg.get_by_role("link", name=re.compile(r"CPR expired Oct 18"))
        expect(link).to_have_count(1)
        link.click()
        pg.wait_for_url("**/app/guardian/credentials", timeout=5000)
    step("CC-171 the menu shows how many have expired, and Care circle links to the list", menu_count)

    def expired_blocks_new_rota():
        # Respite caregiver joins first (Family member asked yesterday), so they can be picked for shifts at all.
        go("/app/guardian/approvals")
        pg.locator("article", has_text="Add Respite caregiver for 2 weeks").get_by_role("button", name="Approve").click()
        go("/app/guardian/rota")
        pg.get_by_role("button", name="New repeating rota").click()
        dlg = pg.get_by_role("dialog", name="New repeating rota")
        dlg.get_by_label("Caregiver").select_option(label="Respite caregiver (Time-limited cover)")
        expect(dlg.get_by_role("alert")).to_have_text(BLOCK)
        expect(dlg.get_by_role("button", name="Save rota")).to_be_disabled()
        axe("New repeating rota, blocked")
        # Caregiver's CPR hasn't expired yet, so Caregiver can still be put on the rota.
        dlg.get_by_label("Caregiver").select_option(label="Caregiver (Home care aide)")
        expect(dlg.get_by_role("alert")).to_have_count(0)
        expect(dlg.get_by_role("button", name="Save rota")).to_be_enabled()
        pg.keyboard.press("Escape")
        expect(dlg).to_have_count(0)
    step("CC-171 an expired credential blocks a new rota for that caregiver, with Renew it to add Respite caregiver to new shifts", expired_blocks_new_rota)

    def renew_unblocks():
        go("/app/guardian/credentials")
        rc = card("Respite caregiver")
        rc.get_by_role("button", name="Renew Respite caregiver's CPR").click()
        dlg = pg.get_by_role("dialog", name="Renew Respite caregiver's CPR")
        expect(dlg).to_contain_text("Only the name and the date are kept.")
        expect(dlg.locator("input")).to_have_count(1)  # one date, nothing else
        dlg.get_by_label("New expiry date").fill("2027-10-01")
        axe("Renew a credential")
        dlg.get_by_role("button", name="Save date").click()
        expect(dlg).to_have_count(0)
        expect(row(rc, "CPR")).to_contain_text("Current")
        expect(row(rc, "CPR")).to_contain_text("Oct 1, 2027")
        expect(row(rc, "CPR")).to_contain_text("Renewed by you")
        expect(rc.get_by_role("note")).to_have_count(0)
        go("/app/guardian/rota")
        pg.get_by_role("button", name="New repeating rota").click()
        dlg = pg.get_by_role("dialog", name="New repeating rota")
        dlg.get_by_label("Caregiver").select_option(label="Respite caregiver (Time-limited cover)")
        expect(dlg.get_by_role("alert")).to_have_count(0)
        expect(dlg.get_by_role("button", name="Save rota")).to_be_enabled()
        pg.keyboard.press("Escape")
    step("CC-171 renewing with the new date makes it Current, and the caregiver can go on new shifts again", renew_unblocks)

    # ---------------- CC-157 ----------------

    def calendar_entry():
        cell = lambda: pg.get_by_role("gridcell", name=re.compile(r"November 15\b.*Renew Elder's photo ID$"))
        # On a computer the day shows a yellow chip with the words.
        pg.set_viewport_size({"width": 1280, "height": 900})
        try:
            go("/app/guardian/calendar")
            pg.get_by_role("button", name="Next month").click()
            expect(cell()).to_have_count(1)
            chip = cell().locator("[data-testid=cal-renew]")
            expect(chip).to_be_visible()
            expect(chip.locator(".cal-chip-t")).to_have_attribute("data-t", "Renew")
            expect(chip.locator(".cal-chip-n")).to_have_attribute("data-t", "Renew Elder's photo ID")
            bg = chip.evaluate("el => getComputedStyle(el).backgroundColor")
            assert bg == "rgb(255, 248, 225)", f"the Renew entry should be yellow, it is {bg}"
            pg.screenshot(path=f"{OUT}/s41-calendar.png")
        finally:
            pg.set_viewport_size({"width": W, "height": H})
        # On a phone the day shows a yellow dot, and the day's panel names it.
        go("/app/guardian/calendar")
        pg.get_by_role("button", name="Next month").click()
        expect(cell().locator(".dot-renew")).to_be_visible()
        cell().click()
        link = pg.get_by_role("complementary", name="Selected day").get_by_role("link", name=re.compile(r"^Renew Elder's photo ID"))
        expect(link).to_be_visible()
        link.click()
        pg.wait_for_url(re.compile(r".*/app/guardian/notes#renewals$"), timeout=5000)
        expect(renewals()).to_be_visible()
    step("CC-157 the renewal date shows as a yellow Renew Elder's photo ID on Guardian's Calendar, linked to the list", calendar_entry)

    def add_by_name_and_date():
        go("/app/guardian/notes#renewals")
        r = renewals()
        expect(r.get_by_role("list", name="Renewal dates").get_by_role("listitem")).to_have_count(2)
        first = r.get_by_role("listitem").first
        expect(first).to_contain_text("Elder's photo ID")
        expect(first).to_contain_text("Expires soon")
        expect(first).to_contain_text("Renew by Nov 15, in 25 days")
        form = r.get_by_role("form", name="Add a renewal date")
        expect(form.locator("input")).to_have_count(2)  # a name and a date: no upload, photo or number field
        name = form.get_by_label("Document name")
        expect(name).to_have_attribute("maxlength", "40")
        expect(name).to_have_accessible_description(re.compile(r"Leave out any document number"))
        # A document number is turned away, with the reason.
        name.fill("Photo ID 1234 5678")
        form.get_by_label("Renewal date").fill("2027-03-01")
        form.get_by_role("button", name="Add renewal date").click()
        expect(form.get_by_role("alert")).to_have_text("Leave out numbers like the document number. The name is enough.")
        # By keyboard: type the name and press Enter.
        name.fill("")
        name.focus()
        pg.keyboard.type("Car registration")
        pg.keyboard.press("Enter")
        expect(r.get_by_role("listitem").filter(has_text="Car registration")).to_contain_text("Current")
        expect(name).to_have_value("")
        targets(r, "Renewal dates")
        axe("Renewal dates in Notes & documents")
        zoom("Renewal dates", [renewals()])
    step("CC-157 Guardian adds a document by name and renewal date only, with a 40-character name and a hint", add_by_name_and_date)

    def renewed_sets_a_new_date():
        r = renewals()
        r.get_by_role("button", name="Renewed Elder's photo ID").click()
        dlg = pg.get_by_role("dialog", name="Renewed Elder's photo ID")
        expect(dlg).to_contain_text("The reminders for Nov 15 stop.")
        dlg.get_by_label("Next renewal date").fill("2031-11-15")
        dlg.get_by_role("button", name="Save new date").click()
        expect(dlg).to_have_count(0)
        item = r.get_by_role("listitem").filter(has_text="Elder's photo ID")
        expect(item).to_contain_text("Current")
        expect(item).to_contain_text("Renew by Nov 15, 2031")
        go("/app/guardian/calendar")
        pg.get_by_role("button", name="Next month").click()
        expect(pg.locator("[data-testid=cal-renew]")).to_have_count(0)
    step("CC-157 Renewed with a new date moves the reminders and the Calendar entry to the new date", renewed_sets_a_new_date)

    # ---------------- Who sees it ----------------

    def others_see_nothing():
        signin("caregiver")
        pg.wait_for_url("**/app/caregiver", timeout=8000)
        skip_tour()
        # Caregiver's own reminder about the CPR that expires in two weeks is the only credential Caregiver hears about.
        go("/app/caregiver/alerts")
        expect(pg.get_by_text("Your CPR expires on Nov 4. Let Guardian know the new date once it's renewed.", exact=True)).to_have_count(1)
        expect(pg.get_by_text(re.compile(r"Respite caregiver's|Elder's photo ID"))).to_have_count(0)
        go("/app/caregiver/notes")
        expect(pg.locator("#main")).to_be_visible()
        expect(renewals()).to_have_count(0)
        expect(pg.get_by_text("Respite caregiver's CPR")).to_have_count(0)
        for persona in ["family", "elder"]:
            signin(persona)
            pg.wait_for_url(f"**/app/{persona}", timeout=8000)
            skip_tour()
            expect(pg.get_by_role("link", name=re.compile(r"Caregiver credentials"))).to_have_count(0)
            expect(pg.get_by_text(re.compile(r"\b(CPR|HCA registration|TB screening)\b"))).to_have_count(0)
            expect(pg.get_by_text(re.compile(r"Renew Elder's photo ID|Renewal dates"))).to_have_count(0)
    step("CC-171 and CC-157: Family member, Elder and Caregiver see no credentials list and no renewal dates", others_see_nothing)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
