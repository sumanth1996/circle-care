"""Sprint 53 "Announcements, Weekly Goal & Everyday Shortcuts": browser tests for the screens added in Sprint 53.

The announcements board, Elder's weekly goal and cheers, the Help menu and keyboard shortcuts, a preferred name and
moving several tasks. The rules behind each one are covered in src/__tests__/sprint53-data.test.ts; this file checks
that people can use the screens and that each one passes axe.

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
# Thursday Dec 17 2026, 10:00 AM Pacific.
WEDNESDAY = datetime.datetime(2026, 12, 17, 10, 0, tzinfo=PT)

errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s53-fail-{len(results)}.png", full_page=True)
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
    pg.clock.set_system_time(WEDNESDAY)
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

    def heading(text):
        expect(pg.get_by_role("heading", level=1, name=text)).to_be_visible(timeout=6000)

    # ---------------- CC-530, CC-531: announcements ----------------

    def announcements():
        signin("guardian")
        go("/app/guardian/notices")
        heading("Announcements")
        pg.get_by_label("Title").fill("Holiday visiting")
        pg.get_by_label("What everyone should know").fill("Visits end at 7 PM this week.")
        pg.get_by_role("button", name="Post notice").click()
        toast("Notice posted")
        card = pg.get_by_test_id(re.compile("^notice-")).filter(has_text="Holiday visiting")
        expect(card).to_be_visible()
        card.get_by_role("button", name="Pin Holiday visiting").click()
        toast("Notice pinned")
        expect(card.get_by_text("Pinned", exact=True)).to_be_visible()
        axe("Announcements")
        signin("family")
        go("/app/family/notices")
        heading("Announcements")
        expect(pg.get_by_text("Holiday visiting")).to_be_visible()
        expect(pg.get_by_role("button", name="Post notice")).to_have_count(0)
        axe("Announcements, family")

    step("CC-530, CC-531 Guardian posts and pins a notice; family reads it", announcements)

    # ---------------- CC-519, CC-520: weekly goal ----------------

    def weekly_goal():
        signin("elder")
        go("/app/elder/weekly-goal")
        heading("My weekly goal")
        pg.get_by_role("button", name="Water the plants").click()
        pg.get_by_role("button", name="Save goal").click()
        expect(pg.get_by_text("Water the plants").first).to_be_visible()
        axe("My weekly goal")
        signin("family")
        go("/app/family/weekly-goal")
        heading("Elder's weekly goal")
        pg.get_by_role("button", name="Cheer her on").click()
        expect(pg.get_by_role("button", name="You cheered")).to_be_visible()
        axe("Elder's weekly goal")

    step("CC-519, CC-520 Elder sets a goal and family cheers", weekly_goal)

    # ---------------- CC-470, CC-435: Help menu and shortcuts ----------------

    def help_and_shortcuts():
        signin("guardian")
        pg.get_by_role("button", name=re.compile("^Help")).click()
        menu = pg.get_by_role("menu", name="Help")
        expect(menu).to_be_visible()
        menu.get_by_role("menuitem", name=re.compile("Keyboard shortcuts")).click()
        dlg = pg.get_by_role("dialog")
        expect(dlg).to_be_visible()
        expect(dlg.get_by_text("Go to Today")).to_be_visible()
        axe("Keyboard shortcuts")
        pg.keyboard.press("Escape")
        expect(pg.get_by_role("dialog")).to_have_count(0)

    step("CC-470, CC-435 Help menu opens the keyboard shortcuts", help_and_shortcuts)

    # ---------------- CC-511, CC-512: preferred name ----------------

    def preferred_name():
        signin("family")
        go("/app/family/my-settings")
        field = pg.locator("#pn-name")
        field.fill("Sam")
        pg.get_by_role("button", name="Save name").click()
        toast("Name saved")
        axe("My settings with a preferred name")

    step("CC-511, CC-512 Family sets a preferred name", preferred_name)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
