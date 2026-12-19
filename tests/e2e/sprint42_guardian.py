"""Sprint 42 "guardian" slice: browser tests for CC-329 (Guardian home: the day ring, one plain sentence and one list
of asks) and CC-335 (a new account gets a setup checklist on Home instead of a blocking welcome tour).

Runs against the production build, like e2e.py (no real server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_guardian.py

Everyone here is a fictional demo profile, named by role only. The new account comes from the presenter control
"Load the New Account scenario", which starts the demo over as a family where only Guardian has joined so far.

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
errs = []
results = []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-guardian-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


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

    def demo(label):
        pg.get_by_role("button", name="Demo mode", exact=False).click()
        pg.get_by_role("button", name=label).click()
        pg.wait_for_timeout(500)

    def axe(label):
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def on_first_screen(loc, what):
        box = loc.bounding_box()
        assert box, f"{what} is not drawn"
        assert box["y"] >= 0 and box["y"] + box["height"] <= H, f"{what} is not on the first screen at {W}px: {box}"

    ring = lambda: pg.locator("#main .g-day-ring")
    asks = lambda: pg.get_by_role("region", name=re.compile(r"^(Nothing needs you right now|\d+ things? needs? you)$"))

    # ---------------- CC-329 ----------------

    def home_opens_on_the_ring():
        signin("guardian")
        pg.wait_for_url("**/app/guardian", timeout=8000)
        assert not tour_shows(), "a tour blocked Guardian's first visit"
        expect(ring()).to_have_attribute("role", "img")
        expect(ring()).to_have_attribute("aria-label", re.compile(r"^\d+ of \d+ moments closed today$"))
        label = ring().get_attribute("aria-label")
        done, total = map(int, re.findall(r"\d+", label)[:2])
        expect(pg.get_by_role("heading", level=1)).to_have_text(f"{done} of {total} moments closed")
        sentence = pg.locator(".g-day-sentence")
        expect(sentence).to_have_text(re.compile(r"^[A-Z][^.]*\.$"))
        on_first_screen(ring(), "the day ring")
        on_first_screen(sentence, "the day's sentence")
        expect(asks()).to_be_visible()
        first = asks().locator("li").first
        if first.count():
            on_first_screen(first, "the first ask")
        else:
            on_first_screen(asks().get_by_role("heading"), "Nothing needs you right now")
        expect(pg.get_by_text("North Star")).to_have_count(0)
        pg.screenshot(path=f"{OUT}/s42-guardian-home.png")
        axe("Guardian's home")
    step("CC-329 Guardian's home opens on the day ring, one sentence and the asks, all on the first screen at 390px", home_opens_on_the_ring)

    def each_ask_has_one_action():
        demo("Simulate a missed check-in")
        expect(asks().get_by_role("heading")).to_have_text(re.compile(r"^\d+ things? needs? you$"))
        row = asks().locator("li", has_text="Elder hasn't checked in")
        expect(row).to_have_count(1)
        # One action per row, named for the row it answers.
        for li in asks().locator("li").all():
            expect(li.get_by_role("link")).to_have_count(1)
        row.get_by_role("link", name="Check in: Elder hasn't checked in").click()
        pg.wait_for_url("**/app/guardian/feed", timeout=5000)
    step("CC-329 a missed check-in is one row with one action, Check in, which opens the activity", each_ask_has_one_action)

    def late_dose_keeps_its_words():
        go("/app/guardian")
        demo("Simulate a missed dose")
        row = asks().locator("li", has_text="Lisinopril not confirmed")
        expect(row).to_have_count(1)
        expect(row.get_by_role("link", name="Check in: Lisinopril not confirmed")).to_be_visible()
    step("CC-329 a late dose still reads Lisinopril not confirmed, with Check in", late_dose_keeps_its_words)

    def no_north_star_in_digest():
        go("/app/guardian/digest")
        expect(pg.get_by_role("heading", name="Elder's week")).to_be_visible()
        expect(pg.get_by_text("North Star")).to_have_count(0)
    step("CC-329 the weekly digest no longer shows the North Star", no_north_star_in_digest)

    # ---------------- CC-340 ----------------

    def icons_move_and_glow():
        go("/app/guardian")
        tiles = pg.locator("#main .icon-tile[data-motion]")
        expect(tiles.first).to_be_visible()
        info = tiles.evaluate_all("""els => els.map(el => { const svg = el.querySelector('svg'); const cs = getComputedStyle(svg);
            return { motion: el.dataset.motion, anim: cs.animationName, filter: cs.filter, shadow: getComputedStyle(el).boxShadow }; })""")
        assert info, "no icon tiles on Guardian's home"
        still = [i for i in info if i["anim"] in ("none", "")]
        assert not still, f"icons with no motion: {still[:2]}"
        # Each plays the motion of its own kind, and glows.
        wrong = [i for i in info if not i["anim"].startswith(f"ic-{i['motion']}")]
        assert not wrong, f"icons playing another kind's motion: {wrong[:2]}"
        assert all("drop-shadow" in i["filter"] for i in info), f"icons with no glow: {info[:2]}"
        assert all(i["shadow"] != "none" for i in info), "icon tiles with no soft glow around them"
        kinds = {i["motion"] for i in info}
        assert len(kinds) >= 3, f"icons on Home should move in different ways, saw only {kinds}"
        # The tile headers' bare icons move too.
        expect(pg.locator(".tile-k svg.ic-motion").first).to_be_visible()
        # Reduced motion: nothing moves, the glow stays.
        pg.emulate_media(reduced_motion="reduce")
        go("/app/guardian")
        calm = pg.locator("#main .icon-tile[data-motion] svg").evaluate_all("els => els.map(e => getComputedStyle(e).animationName)")
        assert all(a == "none" for a in calm), f"icons still move with reduced motion: {calm[:3]}"
        pg.emulate_media(reduced_motion="no-preference")
    step("CC-340 icons each play a motion of their own kind, glow softly, and stay still for reduced motion", icons_move_and_glow)

    # ---------------- CC-335 ----------------

    card = lambda: pg.get_by_role("region", name="Set up Elder's circle")

    def new_account_checklist():
        go("/app/guardian")
        demo("Load the New Account scenario")
        go("/app/guardian")
        assert not tour_shows(), "a tour blocked the new account"
        expect(card()).to_be_visible()
        # Sprint 58, CC-553: a sixth step, "How loud should alerts be?", is answered on the list with no link.
        expect(card().locator(".cr")).to_have_attribute("aria-label", "1 of 6 setup steps done")
        steps = card().locator("li.setup-step")
        expect(steps).to_have_count(6)
        expect(steps.locator(".setup-step-title")).to_have_text([re.compile(t) for t in ["^Create your account", "^Add Elder's profile", "^Invite a Caregiver", "^Add medicines", "^Elder chooses who sees what", "^How loud should alerts be"]])
        expect(steps.nth(0)).to_have_class(re.compile(r"\bdone\b"))
        for i in range(1, 5):
            expect(steps.nth(i).get_by_role("link")).to_have_count(1)
        expect(card().get_by_role("button", name="I'd like a free setup call")).to_be_visible()
        pg.screenshot(path=f"{OUT}/s42-guardian-setup.png", full_page=True)
        axe("Guardian's home with the setup checklist")
        card().get_by_role("link", name="Add medicines: Add medicines").click()
        pg.wait_for_url("**/app/guardian/meds", timeout=5000)
    step("CC-335 a new account sees Set up Elder's circle with a ring, six steps and one action each, and no tour", new_account_checklist)

    def ring_moves():
        signin("elder")
        pg.get_by_role("button", name="I understand and agree").click()
        pg.wait_for_url("**/app/elder", timeout=8000)
        signin("guardian")
        pg.wait_for_url("**/app/guardian", timeout=8000)
        expect(card().locator(".cr")).to_have_attribute("aria-label", "2 of 6 setup steps done")
        expect(card().locator("li", has_text="Elder chooses who sees what")).to_have_class(re.compile(r"\bdone\b"))
    step("CC-335 once Elder agrees on her phone, her step is ticked and the ring moves to 2 of 6", ring_moves)

    def setup_call_and_hide():
        card().get_by_role("button", name="I'd like a free setup call").click()
        expect(card()).to_contain_text("We'll call within one business day")
        card().get_by_role("button", name="Hide this list").click()
        expect(card()).to_have_count(0)
        go("/app/guardian")
        expect(card()).to_have_count(0)
    step("CC-335 the free setup call stays one tap away, and Hide this list keeps it gone", setup_call_and_hide)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
