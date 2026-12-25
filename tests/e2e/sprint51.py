"""Sprint 51 "Calm Motion, Reach Me & Shared Changes": browser tests for the screens added in Sprint 51.

Display (Full, Calm, Off), best way to reach me, editing a note and a task with their history, shared checklists on a
task, marking several tasks done with Undo, the Status page and the release facts on the homepage. Passkeys need a
real device and the server, so server/__tests__/sprint51.test.ts covers them with a pretend passkey.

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
# Tuesday Dec 15 2026, 10:00 AM Pacific.
TUESDAY = datetime.datetime(2026, 12, 15, 10, 0, tzinfo=PT)

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s51-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)
        print("      " + " | ".join(str(e).splitlines()[1:6])[:600], flush=True)
        try: print("      main: " + pg.locator("main").first.aria_snapshot()[:1500].replace("\n", " / "), flush=True)
        except Exception: pass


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

    def scroll(loc):
        loc.evaluate("e => e.scrollIntoView({ block: 'center' })")
        return loc

    # ---------------- CC-497, CC-498: Motion and glow ----------------

    def motion_and_glow():
        signin("guardian")
        go("/app/guardian/settings")
        group = pg.get_by_role("radiogroup", name="Motion and glow")
        scroll(group)
        expect(group.get_by_role("radio")).to_have_count(3)
        axe("Settings, Display")
        pg.get_by_test_id("motion-off").click()
        toast("Motion and glow: Off")
        assert pg.evaluate("document.documentElement.dataset.calm") == "off"
        expect(pg.get_by_test_id("motion-off")).to_have_attribute("aria-checked", "true")
        pg.wait_for_timeout(600)  # the demo saves its state a moment after a change
        go("/app/guardian/settings")
        expect(pg.get_by_role("heading", name="Settings", level=1)).to_be_visible()
        try:
            pg.wait_for_function("document.documentElement.dataset.calm === 'off'", timeout=5000)
        except Exception:
            raise AssertionError(f"the pick should stay after a reload (page has {pg.evaluate('document.documentElement.dataset.calm')!r})")
        expect(pg.get_by_test_id("motion-off")).to_have_attribute("aria-checked", "true")
        pg.get_by_test_id("motion-full").click()
        assert pg.evaluate("document.documentElement.dataset.calm") == "full"

    step("CC-497, CC-498 Full, Calm or Off, kept after a reload", motion_and_glow)

    # ---------------- CC-499, CC-500: best way to reach me ----------------

    def reach_me():
        go("/app/guardian/settings")
        panel = pg.get_by_role("region", name="Best way to reach me")
        scroll(panel)
        panel.get_by_role("radio", name="Call").click()
        panel.get_by_label("From").fill("08:00")
        panel.get_by_label("Until").fill("17:00")
        panel.get_by_role("button", name="Save").click()
        toast("Saved. Your circle sees it on your card.")
        expect(pg.get_by_test_id("reach-preview")).to_contain_text("Best: call, 8 AM to 5 PM")
        axe("Best way to reach me")

    step("CC-499, CC-500 Best way to reach me, shown as it appears on the card", reach_me)

    # ---------------- CC-433: notes and tasks keep a history ----------------

    def edit_note_and_history():
        go("/app/guardian/notes")
        pg.get_by_role("button", name=re.compile("^Edit note:")).first.click()
        sheet = pg.get_by_role("dialog", name="Edit note")
        sheet.get_by_label("Note").fill("Eye appointment moved to Friday at 10 AM. I'll drive.")
        sheet.get_by_role("button", name="Save", exact=True).click()
        anyway = sheet.get_by_role("button", name="Save anyway")
        try:
            anyway.wait_for(timeout=800); anyway.click()  # the note mentions an appointment, which is a health detail
        except Exception:
            pass
        toast("Note changed. History shows the change.")
        pg.get_by_role("button", name=re.compile("^History of changes")).first.click()
        hx = pg.get_by_role("dialog", name="History of changes")
        expect(hx).to_contain_text("Words")
        axe("Note history")

    step("CC-433 Edit a note and see who changed it", edit_note_and_history)

    def change_task():
        go("/app/guardian/tasks/t-lunch")
        sec = pg.get_by_role("region", name="Changes")
        scroll(sec)
        sec.get_by_role("button", name="Change task").click()
        sheet = pg.get_by_role("dialog", name="Change this task")
        sheet.get_by_label("Name").fill("Lunch with soup")
        sheet.get_by_label("Time").fill("13:00")
        sheet.get_by_role("button", name="Save changes").click()
        toast("Task changed. History shows the change.")
        expect(sec.get_by_role("button", name=re.compile("^History of changes"))).to_contain_text("History (1)")

    step("CC-433 Change a task's name and time", change_task)

    # ---------------- CC-493, CC-494: checklists ----------------

    def checklists():
        go("/app/guardian/checklists")
        expect(pg.get_by_role("heading", name="Checklists", level=1)).to_be_visible()
        axe("Checklists, empty")
        pg.get_by_role("button", name="New checklist").click()
        pg.get_by_label("Name").fill("Morning walk")
        pg.get_by_label("Step 1", exact=True).fill("Shoes with grip")
        pg.get_by_label("Step 2", exact=True).fill("Light jacket")
        pg.get_by_role("button", name="Save checklist").click()
        toast("Checklist saved for the circle")
        expect(pg.get_by_text("2 steps", exact=False).first).to_be_visible()
        go("/app/guardian/tasks/t-walk")
        pg.get_by_role("button", name="Add checklist").click()
        pg.get_by_role("dialog", name="Add a checklist").get_by_role("button", name=re.compile("Morning walk")).click()
        expect(pg.get_by_test_id("checklist-progress")).to_have_text("0 of 2 done")
        steps = pg.get_by_role("list", name="Steps")
        steps.get_by_role("checkbox").nth(0).check()
        expect(pg.get_by_test_id("checklist-progress")).to_have_text("1 of 2 done")
        steps.get_by_role("checkbox").nth(1).check()
        expect(pg.get_by_text("Every step is done. Mark the task done?")).to_be_visible()
        axe("Task with a checklist")
        pg.get_by_role("status").filter(has_text="Every step is done").get_by_role("button", name="Mark done").click()
        toast("Task marked done")

    step("CC-493, CC-494 Write a checklist and tick it off on a task", checklists)

    # ---------------- CC-451: several done ----------------

    def several_done():
        go("/app/guardian/tasks")
        panel = pg.get_by_role("region", name="Today: mark several done")
        scroll(panel)
        boxes = panel.locator("input[type=checkbox]:not([disabled])")
        assert boxes.count() >= 2, f"expected two open tasks, found {boxes.count()}"
        boxes.nth(0).check(); boxes.nth(1).check()
        panel.get_by_role("button", name="Mark done (2)").click()
        expect(panel.get_by_text("2 tasks marked done.")).to_be_visible()
        axe("Several done, with Undo")
        panel.get_by_role("button", name="Undo").click()
        expect(panel.get_by_text("2 tasks marked done.")).to_have_count(0)
        expect(panel.locator("input[type=checkbox]:not([disabled])")).to_have_count(boxes.count())

    step("CC-451 Mark two tasks done at once, then Undo", several_done)

    # ---------------- CC-481, CC-453: website ----------------

    def status_page():
        go("/status")
        expect(pg.get_by_role("heading", name="Is Circle Care working?")).to_be_visible()
        card = pg.get_by_test_id("status-card")
        expect(card).to_be_visible(timeout=8000)
        expect(card).not_to_contain_text(re.compile("postgres|localhost|railway|error", re.I))
        axe("Status")
        go("/")
        pg.wait_for_timeout(800)
        strip = pg.get_by_test_id("build-facts")
        if strip.count():
            expect(strip).to_contain_text("automated checks run before each release")
            expect(strip).not_to_contain_text(re.compile("hipaa|wcag|complian|certif", re.I))
            # Sprint 64, CC-658: the strip names the newest What's new entry, by date and sprint.
            line = pg.get_by_test_id("bf-built").inner_text().strip()
            go("/whats-new")
            entry = pg.locator("li.wn-entry").first
            sprint = entry.get_attribute("data-testid").removeprefix("wn-")
            month, rest = re.search(r"([A-Z][a-z]+) (\d{1,2}, \d{4})", entry.inner_text()).groups()
            assert line == f"Last release {month[:3]} {rest}, Sprint {sprint}", f"strip says {line!r}, What's new starts with Sprint {sprint}"
            go("/")
        footer = pg.get_by_role("navigation", name="Footer")
        expect(footer.get_by_role("link", name="Status")).to_be_visible()

    step("CC-481, CC-453 Status page and the release facts", status_page)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
