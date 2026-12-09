"""Sprint 46 "Holiday Visits & Standing Jobs": browser tests for CC-357 to CC-359 and CC-361 to CC-363.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint46.py

Everyone here is a fictional demo profile. The demo has Family member visiting in two days and Guardian in five, a
"Family holiday" in nine days with no one yet, and three standing jobs: the eye check-up (on track), the pharmacy call
(overdue, Family member's) and sorting the post (no owner).

Family member plans a visit over Guardian's and gets a gentle note naming a free day; the visit still saves. Guardian
asks the circle about the holiday and the day shows Asked. Elder sees who is visiting this week, keeps a day quiet,
Family member gets one kind note that never says why, and Elder undoes it. Elder's card is checked at 200% text: nothing
runs off the screen, nothing is under 20px and axe passes. Guardian sees the standing jobs overdue first, nudges
Family member once (a second nudge is refused for the day), and makes a new job. Family member ticks the overdue round
from their home, takes on the job with no owner, asks for cover once and hands a job back. Each screen gets an axe pass.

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
# Wednesday Dec 9 2026, 10:00 AM Pacific. Family member visits Friday Dec 11, Guardian Monday Dec 14, and the demo
# holiday is Friday Dec 18.
WEDNESDAY = datetime.datetime(2026, 12, 9, 10, 0, tzinfo=PT)
GUARDIAN_DAY = "2026-12-14"

errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s46-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(WEDNESDAY)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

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

    def no_overflow(loc, label):
        bad = loc.evaluate("""el => [el, ...el.querySelectorAll('*')]
            .filter(x => x instanceof HTMLElement && x.offsetParent !== null)
            .filter(x => x.getBoundingClientRect().right > window.innerWidth + 1)
            .map(x => x.tagName + ' ' + (x.textContent || '').trim().slice(0, 40)).slice(0, 5)""")
        assert not bad, f"{label} runs off the screen: {bad}"

    def min_text(loc, px, label):
        small = loc.evaluate("""(el, px) => [el, ...el.querySelectorAll('*')]
            .filter(x => x instanceof HTMLElement && x.offsetParent !== null)
            .filter(x => [...x.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
            .filter(x => parseFloat(getComputedStyle(x).fontSize) < px - 0.01)
            .map(x => (x.textContent || '').trim().slice(0, 30) + ' ' + getComputedStyle(x).fontSize).slice(0, 5)""", px)
        assert not small, f"{label} has text under {px}px: {small}"

    def toast(text):
        expect(pg.get_by_text(text, exact=False).first).to_be_visible(timeout=4000)

    # ---------------- CC-357: one shared plan ----------------

    def family_plans_over_guardian():
        signin("family")
        go("/app/family/visits")
        expect(pg.get_by_role("heading", name="Who's visiting Elder")).to_be_visible()
        plan = pg.get_by_role("list", name="Visit plan")
        expect(plan).to_contain_text("Family member")
        expect(plan).to_contain_text("Guardian")
        axe("Family member's visit plan")
        pg.get_by_role("button", name="Plan a visit").first.click()
        form = pg.get_by_role("form", name="Plan a visit")
        form.get_by_label("Day").fill(GUARDIAN_DAY)
        form.get_by_label("From").fill("12:00")
        form.get_by_label("To").fill("14:00")
        expect(form.get_by_role("status")).to_contain_text(re.compile(r"Guardian is also visiting then\. .+ is free, if that suits you better\."))
        axe("Plan a visit, with the overlap note")
        form.get_by_role("button", name="Save visit").click()
        toast("Visit planned for")
        row = plan.locator("li").filter(has_text="Dec 14")
        expect(row).to_contain_text("Guardian")
        expect(row).to_contain_text("Family member")

    step("CC-357 Family member plans a visit over Guardian's: a gentle note with a free day, and it still saves", family_plans_over_guardian)

    # ---------------- CC-358: holidays ----------------

    def guardian_asks_for_holiday():
        signin("guardian")
        go("/app/guardian/visits")
        expect(pg.get_by_role("status").filter(has_text="holiday")).to_be_visible()
        row = pg.get_by_role("list", name="Visit plan").locator("li").filter(has_text="Family holiday")
        expect(row).to_contain_text("No one yet")
        axe("Guardian's visit plan with a holiday")
        row.get_by_role("button", name="Ask the circle").click()
        expect(row).to_contain_text("Asked")
        expect(row.get_by_role("button", name="Ask the circle")).to_have_count(0)
        pg.get_by_role("button", name="Mark a holiday").click()
        form = pg.get_by_role("form", name="Mark a holiday")
        form.get_by_label("Day").fill("2026-12-25")
        form.get_by_label("Name (optional)").fill("Christmas Day")
        axe("Mark a holiday")
        form.get_by_role("button", name="Mark holiday").click()
        xmas = pg.get_by_role("list", name="Visit plan").locator("li").filter(has_text="Christmas Day")
        expect(xmas).to_contain_text("No one yet")

    step("CC-358 Guardian asks the circle about a holiday with no one yet; it shows Asked", guardian_asks_for_holiday)

    # ---------------- CC-359: Elder's week ----------------

    def elder_quiet_day():
        signin("elder")
        card = pg.get_by_role("region", name="Visiting this week")
        expect(card).to_contain_text("Friday")
        expect(card).to_contain_text("Family member")
        min_text(card, 20, "Elder's visits card")
        axe("Elder's home with who's visiting")
        card.get_by_role("button", name="I'd like a quiet day").click()
        sheet = pg.get_by_role("dialog", name="Which day would you like quiet?")
        expect(sheet).to_contain_text("You don't need to give a reason.")
        axe("Elder picks a quiet day")
        sheet.get_by_role("button", name="Friday: Family member").click()
        expect(card).to_contain_text("Quiet day, your choice")
        # WCAG 1.4.4: the card at 200% text. Elder's sizes all follow her text size, so doubling it doubles the card.
        pg.evaluate("""() => { const el = document.querySelector('.app-elder');
            const base = parseFloat(getComputedStyle(el).getPropertyValue('--text-base'));
            el.style.setProperty('--text-base', (base * 2) + 'px'); }""")
        pg.wait_for_timeout(300)
        no_overflow(card, "Elder's visits card at 200% text")
        min_text(card, 40, "Elder's visits card at 200% text")
        axe("Elder's visits card at 200% text")

    step("CC-359 Elder sees who's coming and keeps Friday quiet; the card passes at 200% text", elder_quiet_day)

    def family_gets_kind_note():
        signin("family")
        go("/app/family/alerts")
        main = pg.locator(".app-main")
        expect(main).to_contain_text(re.compile(r"Elder would like a quiet day on .+\. Could you visit another day\?"))
        expect(main).not_to_contain_text(re.compile(r"tired|unwell|because", re.I))

    step("CC-359 Family member gets one kind note offering another day, which never says why", family_gets_kind_note)

    def elder_undoes():
        signin("elder")
        card = pg.get_by_role("region", name="Visiting this week")
        card.get_by_role("button", name="Undo").click()
        expect(card).not_to_contain_text("Quiet day, your choice")
        expect(card).to_contain_text("Family member")
        signin("family")
        go("/app/family/alerts")
        expect(pg.locator(".app-main")).not_to_contain_text("Elder would like a quiet day")

    step("CC-359 Elder undoes the quiet day and the note is withdrawn", elder_undoes)

    # ---------------- CC-363, CC-361: Guardian's standing jobs ----------------

    def guardian_jobs():
        signin("guardian")
        go("/app/guardian/jobs")
        expect(pg.get_by_role("heading", name="Jobs that come round again")).to_be_visible()
        jobs = pg.get_by_role("list", name="Standing jobs").locator(":scope > li")
        expect(jobs.nth(0)).to_contain_text("Call the pharmacy about refills")
        expect(jobs.nth(0)).to_contain_text("Overdue")
        expect(jobs.nth(1)).to_contain_text("Needs an owner")
        expect(jobs.nth(2)).to_contain_text("On track")
        axe("Guardian's standing jobs")
        jobs.nth(0).get_by_role("button", name="Nudge Family member").click()
        toast("Nudged Family member")
        pg.wait_for_timeout(500)
        jobs.nth(0).get_by_role("button", name="Nudge Family member").click()
        toast("You've already nudged them today.")
        pg.get_by_role("button", name="New standing job").click()
        form = pg.get_by_role("form", name="New standing job")
        form.get_by_label("What needs doing").fill("Water Elder's plants")
        form.get_by_label("How often").select_option("weekly")
        form.get_by_label("Owner").select_option(label="Family member")
        axe("New standing job")
        form.get_by_role("button", name="Save standing job").click()
        expect(pg.get_by_role("list", name="Standing jobs")).to_contain_text("Water Elder's plants")

    step("CC-363 Guardian sees jobs overdue first, nudges once a day, and makes a new job", guardian_jobs)

    # ---------------- CC-361, CC-362: Family member's side ----------------

    def family_jobs():
        signin("family")
        mine = pg.get_by_role("region", name="Standing jobs for you")
        expect(mine).to_contain_text("Call the pharmacy about refills")
        axe("Family member's home with a standing job")
        mine.get_by_role("button", name="Done").click()
        toast("Done. The next one is on the list.")
        expect(pg.get_by_role("region", name="Standing jobs for you")).to_have_count(0)
        go("/app/family/jobs")
        jobs = pg.get_by_role("list", name="Standing jobs")
        post = jobs.locator(":scope > li").filter(has_text="Sort Elder's post")
        post.get_by_role("button", name="I'll take it on").click()
        expect(post).to_contain_text("On track")
        eyes = jobs.locator(":scope > li").filter(has_text="Book Elder's eye check-up")
        eyes.get_by_role("button", name="Ask someone to cover once").click()
        expect(eyes).to_contain_text("Asked for cover")
        plants = jobs.locator(":scope > li").filter(has_text="Water Elder's plants")
        plants.get_by_role("button", name="Hand it back").click()
        expect(plants).to_contain_text("Needs an owner")
        axe("Family member's standing jobs")

    step("CC-361 CC-362 Family member ticks a round, takes on a job, asks for cover and hands one back", family_jobs)

    def caregiver_sees_none():
        signin("caregiver")
        go("/app/caregiver")
        expect(pg.locator(".app-main")).not_to_contain_text("Standing jobs")
        expect(pg.locator(".app-main")).not_to_contain_text("Visiting this week")

    step("Caregiver sees neither the visit plan nor standing jobs", caregiver_sees_none)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
