"""Sprint 42 "lists" slice: browser tests for CC-336 (empty states) and CC-338 (line icons and initials avatars).

Runs against the production build, like e2e.py (no real server needed):
    npm run build && npx vite preview --port 4173 &
    python tests/e2e/sprint42_lists.py

Everyone here is a fictional demo profile, named by role only. The demo always has items in Notes, Documents and the
family chat, and no control empties them, so their empty states are covered by src/__tests__/sprint42-lists.test.tsx
only. The empty states reached here are the ones the demo can get to: Family member's shifts (nothing planned for him),
a calendar day with nothing on it, Approvals once Guardian has decided every request, and Medicines once Guardian has
stopped every medicine (that one runs last, because it changes the plan for the steps after it).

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
# Only the rules about controls with no name: every button, link and role=button needs one (CC-338 AC3).
NAMES = "{runOnly: {type: 'rule', values: ['button-name', 'link-name', 'aria-command-name', 'input-button-name']}}"
# A Wednesday at 4:30 PM, as in everyday.py, so the demo looks the same whenever CI runs.
T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
MEDS = ["Lisinopril", "Metformin", "Vitamin D3", "Atorvastatin"]  # the demo's medicines
# Role colours (src/styles.css): Elder var(--elder), Guardian var(--guard), Caregiver var(--care), Family member var(--blue).
ROLE_RGB = {"elder": "rgb(184, 79, 0)", "guardian": "rgb(94, 92, 230)", "pro": "rgb(18, 122, 140)", "family": "rgb(0, 102, 204)"}
INITIALS = {"elder": "E", "guardian": "LG", "family": "FM"}  # Elder, Legal guardian, Family member
errs = []
results = []

# Reads each element's colours as the browser draws them. A 1x1 canvas turns any colour syntax the browser
# computes (rgb(), color(srgb ...) from color-mix) into plain red, green and blue, then the WCAG contrast is worked out.
TILE_INFO = r"""
(els) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const px = (c) => {
    let m = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (m) return [1, 2, 3].map((i) => Math.round(Number(m[i])));
    m = c.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
    if (m) return [1, 2, 3].map((i) => Math.round(Number(m[i]) * 255));
    x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]];
  };
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
  return els.map((el) => {
    const cs = getComputedStyle(el);
    const fg = px(cs.color), bg = px(cs.backgroundColor);
    const svg = el.querySelector('svg');
    return { color: cs.color, background: cs.backgroundColor, fg, bg, contrast: Math.round(ratio(fg, bg) * 100) / 100, stroke: svg ? svg.getAttribute('stroke-width') : null, html: el.outerHTML.slice(0, 160) };
  });
}
"""


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/s42-lists-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {str(e).splitlines()[0][:300]}"); print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/New_York", locale="en-US",
                        bypass_csp=True)  # only so axe can be injected, as a11y.py does
    pg = ctx.new_page()
    pg.clock.set_system_time(T0)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    def skip_tour():
        dlg = pg.get_by_role("dialog", name="Getting started")
        try:
            dlg.wait_for(timeout=1500)
        except Exception:
            return
        dlg.get_by_role("button", name="Skip").click()

    def go(path):
        # A hash-only change keeps the same document; load it fresh so the page reads the saved state again.
        pg.goto("about:blank")
        pg.goto(B + path)
        skip_tour()

    def signin(persona):
        pg.goto(B + f"/app/sign-in/{persona}")
        if persona == "elder":
            pg.get_by_role("button", name="Sign in with Face ID").click()
        else:
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill("482913")
            pg.get_by_role("button", name="Sign in").click()
        pg.wait_for_url(f"**/app/{persona}", timeout=8000)
        skip_tour()

    def axe(label, options=WCAG):
        # Let a sheet rise or a toast settle: mid-animation text is faded and fails contrast.
        pg.wait_for_timeout(700)
        pg.add_script_tag(path=AXE)
        v = pg.evaluate(f"axe.run(document, {options}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"

    def no_photo_avatars(where):
        expect(pg.locator(".avatar img")).to_have_count(0)
        expect(pg.locator("img.avatar")).to_have_count(0)
        # Every avatar is initials only: one or two capital letters, or empty for no one.
        texts = pg.locator(".avatar").all_inner_texts()
        bad = [t for t in texts if not re.fullmatch(r"[A-Z]{0,2}", t.strip())]
        assert not bad, f"{where}: avatars that are not initials: {bad}"

    def empty_state(text):
        """The shared empty state that holds this sentence."""
        box = pg.locator(".empty-state").filter(has_text=text)
        expect(box).to_have_count(1)
        expect(box).to_be_visible()
        expect(box).to_have_attribute("role", "status")
        expect(box.locator(".empty-state-icon svg")).to_have_count(1)
        expect(box.locator(".empty-state-text")).to_have_text(text)
        return box

    def no_action(box, who):
        """CC-336 AC2: someone who can't add gets no button, only who adds."""
        expect(box.locator("button, a")).to_have_count(0)
        expect(box.locator(".empty-state-who")).to_have_text(who)

    def one_action(box, label):
        """CC-336 AC1: one action, named for what it does."""
        expect(box.locator("button, a")).to_have_count(1)
        btn = box.get_by_role("button", name=label, exact=True)
        expect(btn).to_be_visible()
        expect(box.locator(".empty-state-who")).to_have_count(0)
        return btn

    # ---------------- CC-338 AC2: initials avatars in role colours ----------------

    def avatars():
        signin("guardian")
        no_photo_avatars("Guardian home")
        expect(pg.locator(".avatar").first).to_be_attached()

        go("/app/guardian/circle")
        # Only the page's own avatars: the desktop side menu's avatar is in the page too, hidden on a phone.
        expect(pg.locator("#main .avatar").first).to_be_visible()
        no_photo_avatars("Circle")
        for role, rgb in ROLE_RGB.items():
            av = pg.locator(f"#main .avatar[data-role={role}]").first
            expect(av).to_be_visible()
            expect(av).to_have_css("color", rgb)
            if role in INITIALS:
                expect(av).to_have_text(INITIALS[role])
        # The tint behind the initials is light enough for them to read (WCAG AA for text: 4.5:1).
        info = pg.locator(".avatar[data-role]").evaluate_all(TILE_INFO)
        low = [i for i in info if i["contrast"] < 4.5]
        assert not low, f"Initials below 4.5:1 on their tint: {low[:3]}"

        signin("caregiver")
        expect(pg.locator(".avatar").first).to_be_attached()
        no_photo_avatars("Caregiver home")

        signin("elder")
        no_photo_avatars("Elder home")
    step("CC-338 Guardian, Circle, Caregiver and Elder screens show initials avatars in role colours, never a photo", avatars)

    # ---------------- CC-338 AC1, AC2: line icons on a light tint ----------------

    def icon_tiles():
        signin("guardian")
        found = 0
        for path in ["/app/guardian", "/app/guardian/meds", "/app/guardian/feed"]:
            go(path)
            if path.endswith("/meds"):
                # Daily routines always draw a tile per routine in the demo.
                expect(pg.locator(".list-row .icon-tile").first).to_be_visible()
            tiles = pg.locator(".icon-tile:not(.icon-pick)")
            info = tiles.evaluate_all(TILE_INFO)
            found += len(info)
            white = [i for i in info if i["fg"] == [255, 255, 255]]
            assert not white, f"{path}: a white icon on a solid block: {white[0]['html']}"
            # Non-text contrast (WCAG 1.4.11): the line icon against its tint, at least 3:1.
            low = [i for i in info if i["contrast"] < 3]
            assert not low, f"{path}: icon below 3:1 on its tint: {low[0]}"
            # A light tint, not a solid colour: the background is near white.
            dark = [i for i in info if min(i["bg"]) < 200]
            assert not dark, f"{path}: tile background is not a light tint: {dark[0]}"
            # One stroke weight: Lucide's default 2.
            heavy = [i for i in info if i["stroke"] not in ("2", None)]
            assert not heavy, f"{path}: icon with another stroke weight: {heavy[0]}"
        assert found > 0, "No icon tiles drew on Guardian's home, Medicines or Feed"
    step("CC-338 Icon tiles are line icons in their colour on a light tint, at one stroke weight and 3:1 contrast", icon_tiles)

    # ---------------- CC-338 AC3: icon-only buttons have names ----------------

    def icon_names():
        signin("guardian")
        go("/app/guardian/calendar")
        expect(pg.get_by_role("button", name="Previous month")).to_be_visible()
        expect(pg.get_by_role("button", name="Next month")).to_be_visible()
        axe("Calendar controls", NAMES)

        go("/app/guardian/chat")
        expect(pg.get_by_role("button", name="Talk instead of typing")).to_be_visible()
        expect(pg.get_by_role("button", name="Send later")).to_be_visible()
        expect(pg.get_by_role("button", name="Send", exact=True)).to_be_attached()
        axe("Guardian's chat controls", NAMES)

        go("/app/guardian/meds")
        pg.get_by_role("button", name="Add routine", exact=True).click()
        dlg = pg.get_by_role("dialog", name="Add a routine")
        # The icon picker: each icon is a button named for what it shows, and says which one is picked.
        expect(dlg.get_by_role("button", name="Heart", exact=True)).to_have_attribute("aria-pressed", "true")
        walk = dlg.get_by_role("button", name="Walk", exact=True)
        expect(walk).to_have_attribute("aria-pressed", "false")
        walk.click()
        expect(walk).to_have_attribute("aria-pressed", "true")
        expect(dlg.get_by_role("button", name="Heart", exact=True)).to_have_attribute("aria-pressed", "false")
        expect(dlg.get_by_role("button", name="Glass of water", exact=True)).to_be_visible()
        axe("Add a routine, with the icon picker", NAMES)
        pg.keyboard.press("Escape")
        expect(dlg).to_have_count(0)

        for path in ["/app/guardian", "/app/guardian/circle", "/app/guardian/approvals"]:
            go(path)
            axe(f"{path} controls", NAMES)

        signin("caregiver")
        axe("Caregiver home controls", NAMES)

        signin("elder")
        axe("Elder home controls", NAMES)
        go("/app/elder/chat")
        expect(pg.get_by_role("button", name="Tap to talk")).to_be_visible()
        axe("Elder's chat controls", NAMES)
    step("CC-338 Icon-only buttons on Calendar, chat, Medicines, homes and Circle all have names", icon_names)

    # ---------------- CC-336: empty states the demo can reach ----------------

    def family_shifts():
        # Guardian hasn't put Family member on the rota, and only Guardian plans it.
        signin("family")
        go("/app/family/shifts")
        expect(pg.get_by_role("heading", name="My shifts", exact=True).first).to_be_visible()
        box = empty_state("Your rota shifts for the next two weeks go here.")
        no_action(box, "Guardian plans the rota.")
        # The page's own control for days he can't work is still there.
        expect(pg.get_by_role("button", name="Days I can't work")).to_be_visible()
        axe("Family member's shifts, none planned")
    step("CC-336 Family member's shifts with none planned say Guardian plans the rota, with no button", family_shifts)

    def calendar_day():
        signin("guardian")
        go("/app/guardian/calendar")
        # A day later this month with nothing on it.
        day = pg.locator('.cal-cell:not(.out):not(.past):not(.today)[aria-label*="no appointments"]').first
        expect(day).to_be_attached()
        day.click()
        expect(day).to_have_attribute("aria-selected", "true")
        panel = pg.locator("aside.cal-day")
        box = empty_state("No appointments on this day.")
        expect(panel.locator(".empty-state")).to_have_count(1)
        btn = one_action(box, "Add an appointment")
        axe("Calendar, a day with nothing on it")
        btn.click()
        dlg = pg.get_by_role("dialog", name="New appointment")
        expect(dlg).to_be_visible()
        expect(dlg.get_by_role("button", name="Add to calendar")).to_be_visible()
        pg.keyboard.press("Escape")
        expect(dlg).to_have_count(0)
    step("CC-336 A calendar day with nothing on it offers Add an appointment, which opens the new appointment form", calendar_day)

    def approvals():
        signin("guardian")
        go("/app/guardian/approvals")
        approve = pg.get_by_role("button", name="Approve", exact=True)
        expect(approve.first).to_be_visible()
        for _ in range(10):
            if approve.count() == 0:
                break
            n = approve.count()
            approve.first.click()
            expect(approve).to_have_count(n - 1)
        box = empty_state("Nothing to approve right now.")
        # Requests come from other people, so there is nothing to add: no button, only who sends them.
        no_action(box, "Requests from Caregiver and Family member wait here for you.")
        expect(pg.get_by_role("heading", name="Decided")).to_be_visible()
        axe("Approvals, nothing waiting")
    step("CC-336 Approvals with every request decided say so, with no button", approvals)

    def medicines():
        signin("guardian")
        go("/app/guardian/meds")
        for name in MEDS:
            pg.get_by_role("button", name=f"Stop {name}", exact=True).click()
            dlg = pg.get_by_role("dialog", name=f"Stop {name}?")
            dlg.get_by_role("button", name=f"Stop {name}", exact=True).click()
            expect(dlg).to_have_count(0)
        expect(pg.get_by_role("button", name=re.compile(r"^Stop "))).to_have_count(0)
        box = empty_state("Elder's medicines and when to take them go here.")
        btn = one_action(box, "Add a medicine")
        # What was stopped stays on its own list below.
        expect(pg.get_by_role("region", name="Stopped medicines")).to_contain_text("Lisinopril")
        # The header button is still there too, with its usual name.
        expect(pg.get_by_role("button", name="Add medicine", exact=True)).to_be_visible()
        axe("Medicines, none on the plan")
        btn.click()
        dlg = pg.get_by_role("dialog", name="Add a medicine")
        expect(dlg).to_be_visible()
        expect(dlg.get_by_label("Name")).to_be_visible()
        pg.keyboard.press("Escape")
        expect(dlg).to_have_count(0)

        # Family member can't add medicines: the same sentence, no button, and who adds them.
        signin("family")
        go("/app/family/doses")
        box = empty_state("Elder's medicines and when to take them go here.")
        no_action(box, "Guardian adds medicines.")
        axe("Family member's doses, none on the plan")
    step("CC-336 Medicines with none on the plan offer Add a medicine to Guardian, and tell Family member who adds them", medicines)

    b.close()

print()
for r in results: print(r)
if errs:
    print("\nPage errors:"); [print("  " + e) for e in errs[:10]]
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
