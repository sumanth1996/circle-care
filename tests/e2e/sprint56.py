"""Sprint 56: browser tests for the load board (CC-368) and picking who confirms a dose change (CC-484).

Guardian notes time on a call and sees it on the load board, with the hand-off suggestion. Guardian turns on the second
check, ticks Family, changes a dose, and Family confirms it. The rules behind each one are covered in
src/__tests__/sprint56-data.test.ts; this file checks that people can use the screens and that each one passes axe.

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
        try: pg.screenshot(path=f"{OUT}/s56-fail-{len(results)}.png", full_page=True)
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

    # ---------------- CC-368: the load board ----------------

    def load_board():
        signin("guardian")
        go("/app/guardian/load-board")
        heading("Who's carrying what")
        expect(pg.get_by_test_id("load-empty")).to_be_visible()
        axe("Load board, empty")
        go("/app/guardian/calls")
        pg.get_by_role("button", name="I spent time on this").first.click()
        pick = pg.get_by_role("group", name="I spent time on this")
        pick.get_by_role("button", name="30 min", exact=True).click()
        expect(pg.get_by_role("status").filter(has_text="Noted 30 min.")).to_be_visible()
        go("/app/guardian/load-board")
        heading("Who's carrying what")
        expect(pg.get_by_test_id("load-row").first).to_contain_text("30 min")
        tip = pg.get_by_test_id("load-tip")
        expect(tip).to_contain_text("is carrying 100% this week")
        expect(pg.get_by_text("Nobody's single entries show.", exact=False)).to_be_visible()
        axe("Load board with this week's time")
        link = tip.get_by_role("link", name="Make it a standing job")
        if link.count():
            link.click()
            expect(pg.get_by_role("dialog")).to_be_visible(timeout=5000)
            axe("Standing job form from the load board")
        go("/app/guardian/my-week")
        expect(pg.get_by_text("Your weekly total shows on your load board.", exact=False)).to_be_visible()

    step("CC-368 Guardian sees the week's load by person and the hand-off suggestion", load_board)

    # ---------------- CC-484: who can confirm a dose change ----------------

    def pick_confirmer():
        signin("guardian")
        go("/app/guardian/second-check")
        heading("Second check on dose changes")
        pg.get_by_role("checkbox", name="Ask a second person to check any change to a dose or its times").check()
        who = pg.get_by_role("group", name="Who can confirm")
        expect(who).to_contain_text("Nobody is ticked")
        who.get_by_role("checkbox", name=re.compile("^Family member")).check()
        toast("Family member can confirm")
        axe("Second check with the picker")
        go("/app/guardian/meds")
        card = pg.locator("article").filter(has=pg.get_by_role("heading", name="Atorvastatin 20 mg"))
        card.get_by_role("button", name="Edit", exact=True).click()
        dlg = pg.get_by_role("dialog")
        dlg.locator("#m-dose").fill("2 tablets")
        dlg.get_by_role("button", name="Save changes").click()
        toast("waiting for a second check")
        signin("family")
        go("/app/family/second-check")
        heading("Second check on dose changes")
        expect(pg.get_by_test_id("confirmers")).to_have_count(0)
        check = pg.get_by_test_id("to-check").first
        expect(check).to_contain_text("2 tablets")
        axe("Second check, picked family member")
        check.get_by_role("button", name="Confirm the change").click()
        toast("Change confirmed")
        expect(pg.get_by_test_id("to-check")).to_have_count(0)

    step("CC-484 Guardian ticks Family to confirm a dose change, and Family confirms it", pick_confirmer)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
