"""Sprint 42 "Market-Ready Polish": browser tests for CC-332, Caregiver Today shows Now, Next and Later.

Runs against the production build, like e2e.py (the static preview is enough; no accounts server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_caregiver.py

Everyone here is a fictional demo profile. On a phone (390 x 844) at 8:10 AM on Wednesday, October 21, 2026, Caregiver
is on her 8 AM to 2 PM shift and both 8:00 doses are due. The glass shift bar shows the shift's ring, Call Guardian and
End shift and hand off, and stays at the top when the page scrolls. Lisinopril, the high-priority dose, shows alone
under Now with Mark given in sight without scrolling; the next 3 wait under Next and the rest are folded under Later.
She marks Lisinopril given (it moves to Done today, with Undo in sight) and says why Metformin wasn't given. Done today
and Pills on hand are one-line summaries that open with Show all. End shift and hand off opens the hand-off. Then, on
a desktop at 4:30 PM, nothing is due: Now says so and the summaries sit in a column on the right. Each state gets an
axe pass.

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
EDT = datetime.timezone(datetime.timedelta(hours=-4))
# Wednesday Oct 21 2026, 8:10 AM: Caregiver checked in at 8:02 and both 8:00 doses are due.
MORNING = datetime.datetime(2026, 10, 21, 8, 10, tzinfo=EDT)
# The same day at 4:30 PM, the time e2e.py uses: every shift task is done and nothing is due until 6 PM.
AFTERNOON = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=EDT)
errs = []
results = []
pg = None


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-caregiver-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def open_page(viewport, at):
        ctx = b.new_context(viewport=viewport, timezone_id="America/New_York", locale="en-US",
                            bypass_csp=True)  # only so axe can be injected, as a11y.py does
        q = ctx.new_page()
        q.clock.set_system_time(at)
        q.on("pageerror", lambda e: errs.append(str(e)))
        q.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)
        return q

    def axe(label):
        # Let a sheet rise or a notice banner drop in fully: mid-animation text is faded and fails contrast.
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def signin_caregiver():
        pg.goto("about:blank")
        pg.goto(B + "/app/sign-in/caregiver")
        pg.get_by_role("button", name="Continue").click()
        pg.get_by_label("6-digit code").fill("482913")
        pg.get_by_role("button", name="Sign in").click()
        pg.wait_for_url("**/app/caregiver", timeout=5000)
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
            dlg.get_by_role("button", name="Skip").click()
        except Exception:
            pass
        expect(pg.get_by_role("heading", name="Today with Elder", level=1)).to_be_visible()

    def no_banner():
        """Waits out a phone-style notification banner (it hides after 7 s), so it can't cover the shift bar."""
        try:
            pg.locator(".banner-stack").wait_for(state="hidden", timeout=9000)
        except Exception:
            pass

    def bar():
        return pg.get_by_role("region", name="Your shift")

    def now():
        return pg.get_by_role("region", name="Now", exact=True)

    def region(name):
        return pg.get_by_role("region", name=name, exact=True)

    # ---------------- Phone, 8:10 AM ----------------
    pg = open_page({"width": 390, "height": 844}, MORNING)

    def shift_bar():
        signin_caregiver()
        expect(bar()).to_be_visible()
        expect(bar()).to_contain_text("On shift since")
        expect(bar()).to_contain_text("7 tasks left before the 2:00", use_inner_text=True)
        # The shift's closing ring, read out as one sentence: 2 doses and 1 more at 12:30, and 4 care tasks.
        expect(bar().get_by_role("img", name="0 of 7 shift tasks done")).to_be_visible()
        call = bar().get_by_role("link", name="Call Guardian")
        expect(call).to_be_visible()
        expect(call).to_have_attribute("href", re.compile(r"^tel:\+1415555\d{4}$"))  # the demo's made-up 555 number
        expect(bar().get_by_role("button", name="End shift and hand off")).to_be_visible()
        axe("Caregiver Today on a phone with a dose due")

    step("AC1 The shift bar has the shift's ring, Call Guardian and End shift and hand off", shift_bar)

    def now_in_view():
        assert pg.evaluate("window.scrollY") == 0, "the page opened scrolled"
        expect(now()).to_contain_text("Lisinopril 10 mg")
        expect(now()).to_contain_text("High priority")
        expect(now()).to_contain_text("Due at 8:00")
        give = now().get_by_role("button", name="Mark given", exact=True)
        expect(give).to_be_visible()
        expect(now().get_by_role("button", name="Not given, add a reason")).to_be_visible()
        # The Now action is on screen without scrolling: below the shift bar and above the tab bar.
        g = give.bounding_box()
        top = bar().bounding_box()
        tabs = pg.locator("nav.tabbar").bounding_box()
        assert g["y"] >= top["y"] + top["height"], f"Mark given ({g['y']}) is under the shift bar"
        assert g["y"] + g["height"] <= tabs["y"], f"Mark given ends at {g['y'] + g['height']}px, under the tab bar at {tabs['y']}px"
        # It shows alone: Lisinopril isn't listed again as a dose under Next or Later. (Medicine history further down
        # names every medicine on purpose, so only dose rows count here.)
        expect(pg.locator(".dose-row .list-title", has_text="Lisinopril")).to_have_count(0)

    step("AC2 AC5 The dose due now shows alone under Now, with Mark given in sight without scrolling", now_in_view)

    def next_and_later():
        nxt = region("Next")
        rows = nxt.locator(".list-row")
        expect(rows).to_have_count(3)
        expect(rows.nth(0)).to_contain_text("Metformin")
        expect(rows.nth(1)).to_contain_text("Breakfast")
        expect(rows.nth(2)).to_contain_text("Help with shower")
        later = region("Later")
        expect(later).to_contain_text("5 more today")
        show = later.get_by_role("button", name=re.compile("^Show all 5"))
        expect(show).to_have_attribute("aria-expanded", "false")
        atorvastatin = later.locator(".list-title", has_text="Atorvastatin")
        expect(atorvastatin).to_be_hidden()
        show.click()
        expect(later.get_by_role("button", name=re.compile("^Show less"))).to_have_attribute("aria-expanded", "true")
        expect(atorvastatin).to_be_visible()
        expect(later.locator(".list-row")).to_have_count(5)
        axe("Caregiver Today with Later open")

    step("AC3 Next shows the next 3 and the rest fold under Later, which opens", next_and_later)

    def sticky_bar():
        tall = pg.evaluate("document.documentElement.scrollHeight - window.innerHeight")
        assert tall > 900, f"the page only scrolls {tall}px"
        pg.evaluate("window.scrollTo(0, 900)")
        pg.wait_for_timeout(300)
        assert pg.evaluate("window.scrollY") >= 800, "the page didn't scroll"
        box = bar().bounding_box()
        assert 56 <= box["y"] <= 80, f"the shift bar scrolled away (top at {box['y']}px)"
        expect(bar()).to_be_in_viewport()
        expect(bar().get_by_role("button", name="End shift and hand off")).to_be_in_viewport()
        pg.evaluate("window.scrollTo(0, 0)")
        pg.wait_for_timeout(200)

    step("AC1 The shift bar stays at the top after the page scrolls", sticky_bar)

    def mark_given():
        now().get_by_role("button", name="Mark given", exact=True).click()
        expect(pg.get_by_text("Lisinopril marked as given")).to_be_visible()
        # The next dose moves up to Now, and the one just given stays in sight with its Undo.
        expect(now()).to_contain_text("Metformin")
        just = region("Just marked")
        expect(just).to_contain_text("Lisinopril at 8:00")
        expect(just).to_contain_text("marked as given")
        expect(just.get_by_role("button", name=re.compile("^Undo"))).to_be_visible()
        expect(bar().get_by_role("img", name="1 of 7 shift tasks done")).to_be_attached()
        expect(region("Done today")).to_contain_text("1 done today")

    step("Mark given works: the dose leaves Now, the ring closes a segment, Undo stays in sight", mark_given)

    def not_given():
        now().get_by_role("button", name="Not given, add a reason").click()
        dlg = pg.get_by_role("dialog", name="Metformin not given")
        expect(dlg.get_by_role("button", name="Elder declined")).to_be_visible()
        dlg.get_by_label("Reason").fill("Wanted to eat breakfast first")
        dlg.get_by_role("button", name="Save").click()
        expect(pg.get_by_role("dialog", name="Metformin not given")).to_have_count(0)
        expect(region("Done today")).to_contain_text("1 done today, 1 not given")
        # Breakfast at 8:30 isn't due yet, so Now says what's next.
        expect(now()).to_contain_text("Nothing due right now")
        expect(now()).to_contain_text("Breakfast")

    step("AC2 Not given asks for a reason, then Now says what's next", not_given)

    def done_today():
        done = region("Done today")
        expect(done).to_contain_text("1 done today, 1 not given")
        given = done.locator(".list-title", has_text="Lisinopril")
        expect(given).to_be_hidden()
        done.get_by_role("button", name=re.compile("^Show all 2")).click()
        expect(given).to_be_visible()
        expect(done.get_by_text(re.compile(r"^Taken at .* by Caregiver"))).to_be_visible()
        expect(done.get_by_text("Wanted to eat breakfast first", exact=False)).to_be_visible()
        expect(done.get_by_role("button", name=re.compile("^Show less"))).to_have_attribute("aria-expanded", "true")

    step("AC4 Done today is a one-line summary; Show all opens the full list", done_today)

    def pills_on_hand():
        pills = region("Pills on hand")
        expect(pills).to_contain_text("1 running low: Atorvastatin")
        bottles = pills.locator(".supply")
        expect(bottles.first).to_be_hidden()
        pills.get_by_role("button", name=re.compile("^Show all 4")).click()
        expect(bottles).to_have_count(4)
        expect(bottles.first).to_be_visible()
        expect(bottles.first).to_contain_text("days left")
        axe("Caregiver Today with Done today and Pills on hand open")

    step("AC4 Pills on hand is a one-line summary; Show all opens every bottle", pills_on_hand)

    def end_shift():
        pg.evaluate("window.scrollTo(0, 0)")
        no_banner()
        bar().get_by_role("button", name="End shift and hand off").click()
        pg.wait_for_url("**/app/caregiver/handoff", timeout=5000)
        expect(pg.get_by_text("Drafted from your shift")).to_be_visible()

    step("AC1 End shift and hand off opens the hand-off", end_shift)
    pg.context.close()

    # ---------------- Desktop, 4:30 PM ----------------
    pg = open_page({"width": 1280, "height": 900}, AFTERNOON)

    def desktop_nothing_due():
        signin_caregiver()
        expect(bar().get_by_role("img", name="7 of 7 shift tasks done")).to_be_visible()
        expect(bar()).to_contain_text("All shift tasks done")
        expect(now()).to_contain_text("Nothing due right now")
        expect(now()).to_contain_text("Metformin")
        expect(now().get_by_role("button")).to_have_count(0)
        expect(region("Next").locator(".list-row")).to_have_count(2)
        expect(region("Later")).to_have_count(0)
        # On a wide screen the summaries sit in a column to the right of Now.
        n = now().bounding_box()
        d = region("Done today").bounding_box()
        assert d["x"] >= n["x"] + n["width"], f"Done today ({d['x']}) isn't to the right of Now (ends at {n['x'] + n['width']})"
        expect(region("Done today")).to_contain_text("7 done today")
        axe("Caregiver Today on a desktop with nothing due")

    step("Desktop: with nothing due, Now says so and names what's next; the summaries sit on the right", desktop_nothing_due)
    pg.context.close()
    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
