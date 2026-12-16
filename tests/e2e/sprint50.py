"""Sprint 50 "Call-backs, Pill Looks & Kind Errors": browser tests for the screens added in Sprint 50.

Runs against the production build, like e2e.py:
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint50.py

Everyone here is a fictional demo profile. Elder taps Please call me and picks Family member; Family member sees it
on the bell and taps I called; Elder's card then says Called back (CC-457, CC-458). Elder's home says the day in
words and when the next visit is (CC-463, CC-471). Guardian records what a pill looks like and Elder's home shows
the look beside the dose (CC-459, CC-460). Guardian turns on Ride needed and Family member taps I'll drive
(CC-461, CC-462). An unknown page offers Go home and Go back (CC-467). The website's first Tab stop is Skip to
content, the two doors lead to sign-up and the invitation explainer (CC-454, CC-455), and the Accessibility and
What's new pages open from the footer (CC-455, CC-469). Each screen gets an axe pass.

The idle warning (CC-465), the 404 status (CC-467) and the error reference code (CC-468) need the real server, so
they are covered by server/__tests__/sprint50.test.ts and src/__tests__/sprint50-ui.test.tsx.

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
        try: pg.screenshot(path=f"{OUT}/s50-fail-{len(results)}.png", full_page=True)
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

    # ---------------- CC-457, CC-458: Please call me ----------------

    def elder_asks_for_a_call():
        signin("elder")
        card = pg.get_by_role("region", name=re.compile("Talk to someone"))
        scroll(card)
        expect(card).not_to_contain_text(re.compile("SOS|emergency", re.I))
        card.get_by_role("button", name="Please call me").click()
        expect(card.get_by_role("group", name="Who would you like a call from?")).to_be_visible()
        axe("Please call me, picking a person")
        card.get_by_role("button", name="Family member", exact=True).click()
        toast("Family member will see you'd like a call")
        expect(card.get_by_text("You asked", exact=False)).to_be_visible()

    step("CC-457 Elder asks Family member for a call, calmly, with no SOS words", elder_asks_for_a_call)

    def family_calls_back():
        signin("family")
        go("/app/family/alerts")
        panel = pg.get_by_role("region", name=re.compile("Elder would like a call"))
        expect(panel).to_be_visible()
        axe("Alerts with a call request")
        panel.get_by_role("button", name="I called").click()
        toast("Elder will see you called back")
        signin("elder")
        card = pg.get_by_role("region", name=re.compile("Talk to someone"))
        expect(card.get_by_text("Called back", exact=False)).to_be_visible()

    step("CC-458 Family member taps I called and Elder sees Called back", family_calls_back)

    # ---------------- CC-463, CC-471: Elder's home at a glance ----------------

    def elder_glance():
        signin("elder")
        clock = pg.get_by_test_id("elder-day-clock")
        expect(clock).to_contain_text("Tuesday")
        expect(clock).to_contain_text(re.compile("morning|afternoon|evening|night"))
        assert clock.get_attribute("aria-live") is None, "the day clock shouldn't be a live region"
        axe("Elder Home")

    step("CC-463, CC-471 Elder's home says the day in words", elder_glance)

    # ---------------- CC-459, CC-460: what pills look like ----------------

    def guardian_records_look():
        signin("guardian")
        go("/app/guardian/pill-looks")
        expect(pg.get_by_role("heading", name="What pills look like")).to_be_visible()
        expect(pg.get_by_text("Every field is optional.", exact=False)).to_be_visible()
        expect(pg.get_by_role("img", name=re.compile(r"^Looks like: .*orange", re.I)).first).to_be_visible()
        axe("What pills look like")
        form = pg.get_by_role("form", name="Metformin 500 mg")
        scroll(form)
        form.get_by_label("Colour").select_option(label="White")
        form.get_by_label("Shape").select_option(label="Oval")
        form.get_by_label("Marking").fill("M 2")
        form.get_by_role("button", name="Save look").click()
        toast("Look saved")
        expect(form.get_by_role("img", name=re.compile(r"^Looks like: .*white.*oval", re.I))).to_be_visible()
        # Give every other medicine a look too, so Elder's next dose has one whatever the time.
        forms = pg.locator("form.pl-form")
        for i in range(forms.count()):
            f = forms.nth(i)
            if f.get_by_role("img", name=re.compile("^Looks like")).count() == 0:
                scroll(f)
                f.get_by_label("Colour").select_option(label="Yellow")
                f.get_by_role("button", name="Save look").click()
                expect(f.get_by_role("img", name=re.compile(r"^Looks like: yellow"))).to_be_visible()

    step("CC-459 Guardian records a pill's colour, shape and marking", guardian_records_look)

    def family_has_no_look_form():
        signin("family")
        go("/app/family/pill-looks")
        expect(pg.get_by_role("heading", name="What pills look like")).to_be_visible()
        expect(pg.get_by_role("button", name="Save look")).to_have_count(0)

    step("CC-459 Family member sees the looks but has no form", family_has_no_look_form)

    def elder_sees_look_by_dose():
        # 5:30 PM: Elder's next thing is the 6 PM Metformin dose, which Guardian just gave a look.
        pg.clock.set_system_time(TUESDAY.replace(hour=17, minute=30))
        signin("elder")
        chip = pg.get_by_role("img", name=re.compile(r"^Looks like: ")).first
        scroll(chip)
        expect(chip).to_be_visible()

    step("CC-460 Elder's home shows what the pill looks like beside the dose", elder_sees_look_by_dose)

    # ---------------- CC-461, CC-462: rides ----------------

    def rides():
        signin("guardian")
        go("/app/guardian/rides")
        expect(pg.get_by_role("heading", name="Rides")).to_be_visible()
        expect(pg.get_by_text("Ride needed", exact=True).first).to_be_visible()
        axe("Rides, Guardian")
        signin("family")
        go("/app/family/rides")
        drive = pg.get_by_role("button", name="I'll drive").first
        scroll(drive).click()
        toast("Thanks, the circle can see you're driving")
        expect(pg.get_by_role("button", name="Can't make it").first).to_be_visible()
        expect(pg.get_by_text(re.compile(r"^Ride covered: ")).first).to_be_visible()
        axe("Rides, Family member")

    step("CC-461, CC-462 Guardian marks a ride needed and Family member says they'll drive", rides)

    # ---------------- CC-467: not found ----------------

    def not_found():
        go("/no-such-page")
        expect(pg.get_by_role("link", name="Go home")).to_be_visible()
        expect(pg.get_by_test_id("nf-back")).to_have_text("Go back")
        axe("Not found")

    step("CC-467 An unknown page offers Go home and Go back", not_found)

    def path_without_hash():
        pg.goto("about:blank")
        pg.goto(BASE + "/whats-new")
        expect(pg.get_by_role("heading", name="What changed lately.")).to_be_visible()
        assert "#/whats-new" in pg.url, f"the path wasn't moved into the hash: {pg.url}"

    step("CC-467 A shared link without # opens the right page", path_without_hash)

    # ---------------- CC-454, CC-455, CC-469: the website ----------------

    def skip_link_and_doors():
        go("/")
        pg.keyboard.press("Tab")
        focused = pg.evaluate("document.activeElement && document.activeElement.textContent")
        assert focused and "Skip to content" in focused, f"first Tab stop was {focused!r}"
        pg.keyboard.press("Enter")
        assert pg.evaluate("document.activeElement && document.activeElement.tagName") == "MAIN", "Skip to content didn't move focus to the page"
        start = pg.get_by_test_id("door-start").first
        expect(start).to_have_attribute("href", re.compile("/app/join$"))
        pg.get_by_test_id("door-invited").first.click()
        expect(pg.get_by_role("heading", name="Someone wants you in their circle.")).to_be_visible()
        expect(pg.get_by_text("Elder decides who sees what.", exact=False)).to_be_visible()
        axe("I was invited")
        pg.get_by_test_id("open-invitation").click()
        pg.wait_for_url("**/app/invite/**", timeout=5000)

    step("CC-454, CC-455 Skip to content first, then the two doors", skip_link_and_doors)

    def accessibility_and_whats_new():
        go("/accessibility")
        expect(pg.get_by_role("heading", name="Made to be used by everyone in the circle.")).to_be_visible()
        expect(pg.get_by_text("Report a problem", exact=False).first).to_be_visible()
        axe("Accessibility")
        go("/whats-new")
        expect(pg.get_by_test_id("wn-50")).to_be_visible()
        # Sprint 51: newer sprints sit above Sprint 50, so the first entry is the newest one, whichever it is.
        expect(pg.locator("li.wn-entry").first).to_have_attribute("data-testid", re.compile(r"^wn-\d+$"))
        axe("What's new")

    step("CC-455, CC-469 Accessibility and What's new pages", accessibility_and_whats_new)

    b.close()

print()
print("\n".join(results))
if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
failed = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(failed)}/{len(results)} passed" + (f", {len(errs)} page errors" if errs else ""))
sys.exit(1 if failed or errs else 0)
