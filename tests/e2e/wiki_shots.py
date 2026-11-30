"""Wiki screenshots (CC-310): retakes the product wiki's screenshots from the demo, so the pictures match the app.

Runs against the static preview, like the other browser scripts:

    npm run build && npx vite preview --port 4173 &
    python3 tests/e2e/wiki_shots.py

Saves one PNG per wiki screenshot to tests/e2e/out/wiki/, named like the .webp it replaces in
docs/wiki/assets/screens/. The account-* screenshots come from accounts.py (SHOTS=1), which needs the
real server. The demo clock is pinned to Monday, October 19, 2026, 4:30 PM (the day the first wiki pictures
showed), so the shift, doses and counts look the same whenever this runs. A screen that fails is listed at the end and the rest still run.
"""
import datetime
import os
from playwright.sync_api import sync_playwright

B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "wiki")
os.makedirs(OUT, exist_ok=True)
EDT = datetime.timezone(datetime.timedelta(hours=-4))
T0 = datetime.datetime(2026, 10, 19, 16, 30, tzinfo=EDT)
BEFORE_SHIFT = datetime.datetime(2026, 10, 19, 7, 45, tzinfo=EDT)  # Caregiver's shift starts at 8:00 AM
DESKTOP = {"viewport": {"width": 1440, "height": 900}, "device_scale_factor": 1}
PHONE = {"viewport": {"width": 430, "height": 932}, "device_scale_factor": 2}
done, failed = [], []


def page(b, kind, at=T0):
    ctx = b.new_context(**kind, timezone_id="America/New_York")
    pg = ctx.new_page()
    pg.clock.set_system_time(at)
    return pg


def settle(pg, ms=700):
    pg.wait_for_load_state("networkidle")
    pg.wait_for_timeout(ms)


def no_banner(pg):
    """Waits out a phone-style notification banner (hides after 7 s) and a toast (2.6 s) so neither is in the picture."""
    for sel, ms in ((".banner-stack", 9000), (".toast", 4000)):
        try:
            pg.locator(sel).wait_for(state="hidden", timeout=ms)
        except Exception:
            pass


def shot(pg, name, full=False, prep=None):
    try:
        if prep:
            prep()
        settle(pg)
        no_banner(pg)
        pg.screenshot(path=os.path.join(OUT, f"{name}.png"), full_page=full)
        done.append(name)
    except Exception as e:  # keep going: one screen shouldn't stop the rest
        failed.append(f"{name}: {(str(e).splitlines() or [type(e).__name__])[0][:160]}")
        try:
            pg.screenshot(path=os.path.join(OUT, f"fail-{name}.png"))
        except Exception:
            pass


def skip_tour(pg):
    d = pg.get_by_role("dialog", name="Getting started")
    try:
        d.wait_for(timeout=1500)
        d.get_by_role("button", name="Skip").click()
    except Exception:
        pass


def sign_in(pg, persona, tour=False):
    pg.goto(B + f"/app/sign-in/{persona}")
    if persona == "elder":
        pg.get_by_role("button", name="Sign in with Face ID").click()
    else:
        pg.get_by_role("button", name="Continue").click()
        pg.get_by_label("6-digit code").fill("482913")
        pg.get_by_role("button", name="Sign in").click()
    pg.wait_for_timeout(1200)
    if not tour:
        skip_tour(pg)


def go(pg, path):
    pg.goto(B + path)
    settle(pg, 500)


def home(pg, persona):
    go(pg, f"/app/{persona}")
    skip_tour(pg)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    # ---------- Website and sign-in, on a desktop ----------
    pg = page(b, DESKTOP)
    for name, path in [("site-home", "/"), ("site-how-it-works", "/how-it-works"), ("site-features", "/features"),
                       ("site-who-its-for", "/who-its-for"), ("site-privacy", "/privacy"), ("site-pilot", "/pilot"),
                       ("app-choose-person", "/app"), ("auth-sign-in", "/app/sign-in/guardian")]:
        shot(pg, name, prep=lambda path=path: go(pg, path))
    shot(pg, "auth-mfa", prep=lambda: pg.get_by_role("button", name="Continue").click())

    def tour():
        pg.get_by_label("6-digit code").fill("482913")
        pg.get_by_role("button", name="Sign in").click()
        pg.get_by_role("dialog", name="Getting started").wait_for(timeout=5000)
    shot(pg, "onboarding-tour", prep=tour)
    skip_tour(pg)

    # ---------- Legal guardian, on a desktop ----------
    shot(pg, "guardian-home", prep=lambda: go(pg, "/app/guardian"))

    def demo_sheet():
        pg.get_by_role("button", name="Demo mode", exact=False).first.click()
        pg.wait_for_timeout(400)
    shot(pg, "demo-mode-switcher", prep=demo_sheet)
    pg.keyboard.press("Escape")
    for name, path, full in [("guardian-medications", "/app/guardian/meds", False), ("health-summary", "/app/guardian/health", True)]:
        shot(pg, name, full, prep=lambda path=path: go(pg, path))
    shot(pg, "health-vitals", True, prep=lambda: pg.get_by_role("button", name="Heart & oxygen").click())
    shot(pg, "health-activity", True, prep=lambda: pg.get_by_role("button", name="Activity", exact=True).click())
    shot(pg, "calendar-month", True, prep=lambda: go(pg, "/app/guardian/calendar"))
    shot(pg, "calendar-add", prep=lambda: pg.get_by_role("button", name="Add appointment").click())
    for name, path, full in [("guardian-approvals", "/app/guardian/approvals", False), ("guardian-circle", "/app/guardian/circle", False),
                             ("guardian-schedule", "/app/guardian/schedule", False), ("guardian-activity-feed", "/app/guardian/feed", False),
                             ("guardian-weekly-digest", "/app/guardian/digest", False), ("notes-documents", "/app/guardian/notes", False),
                             ("emergency-card", "/app/guardian/card", False), ("guardian-settings", "/app/guardian/settings", True),
                             ("alerts", "/app/guardian/alerts", False), ("privacy-center-guardian", "/app/guardian/privacy", True)]:
        shot(pg, name, full, prep=lambda path=path: go(pg, path))

    def export_sheet():
        pg.get_by_role("button", name="Download Elder's data", exact=False).click()
        pg.get_by_role("button", name="Confirm with Face ID").click()
        pg.get_by_label("Passphrase (at least 8 characters)").wait_for()
    shot(pg, "privacy-export", prep=export_sheet)
    shot(pg, "internal-pilot-dashboard", True, prep=lambda: go(pg, "/app/pilot"))
    shot(pg, "internal-review-console", prep=lambda: go(pg, "/app/review"))
    pg.context.close()

    # ---------- Caregiver, on a desktop ----------
    # Before the 8:00 AM shift: Today shows Check in and keeps the care plan locked.
    pg = page(b, DESKTOP, at=BEFORE_SHIFT)
    sign_in(pg, "caregiver")
    shot(pg, "caregiver-today-checkin", prep=lambda: home(pg, "caregiver"))
    pg.context.close()

    # At 4:30 PM the seed has Caregiver on shift since 8:02 AM.
    pg = page(b, DESKTOP)
    sign_in(pg, "caregiver")
    shot(pg, "caregiver-today", True, prep=lambda: home(pg, "caregiver"))
    shot(pg, "caregiver-schedule", prep=lambda: go(pg, "/app/caregiver/schedule"))

    def end_shift():
        go(pg, "/app/caregiver")
        pg.get_by_role("button", name="End shift").click()
        pg.get_by_text("Drafted from your shift").wait_for()
    shot(pg, "caregiver-handoff", True, prep=end_shift)
    pg.context.close()

    # ---------- Phone: Legal guardian, then Elder and an SOS ----------
    pg = page(b, PHONE)
    sign_in(pg, "guardian")
    shot(pg, "guardian-home-mobile", prep=lambda: home(pg, "guardian"))
    shot(pg, "health-summary-mobile", prep=lambda: go(pg, "/app/guardian/health"))
    shot(pg, "calendar-mobile", True, prep=lambda: go(pg, "/app/guardian/calendar"))
    sign_in(pg, "elder")

    def elder_home():
        home(pg, "elder")
        ok = pg.get_by_role("button", name="I'm OK", exact=True)
        if ok.count():
            ok.click()
            pg.wait_for_timeout(4500)  # let the confirmation toast fade
    shot(pg, "elder-home", prep=elder_home)
    for name, path, full in [("elder-reminder", "/app/elder/next", False), ("elder-call", "/app/elder/call", False),
                             ("elder-decisions", "/app/elder/decisions", False), ("elder-settings", "/app/elder/settings", True),
                             ("elder-privacy-center", "/app/elder/privacy", True), ("elder-sos", "/app/elder/sos", False)]:
        shot(pg, name, full, prep=lambda path=path: go(pg, path))

    def hold_sos():
        btn = pg.get_by_role("button", name="Press and hold for 2 seconds to send SOS")
        btn.hover(); pg.mouse.down(); pg.wait_for_timeout(2300); pg.mouse.up()
        pg.get_by_text("Sending for help in").wait_for()
    try:
        hold_sos()
        pg.screenshot(path=os.path.join(OUT, "elder-sos-countdown.png"))
        done.append("elder-sos-countdown")
    except Exception as e:
        failed.append(f"elder-sos-countdown: {str(e).splitlines()[0][:160]}")

    def send_now():
        pg.get_by_role("button", name="Send now").click()
        pg.get_by_text("Help is on the way").wait_for()
    shot(pg, "elder-sos-sent", prep=send_now)
    shot(pg, "sos-responder-mobile", prep=lambda: go(pg, "/app/guardian/sos"))
    pg.context.close()

    # ---------- Sprint 12 design boards: the SVGs drawn at 2x, as generate_mockups.py did with cairosvg ----------
    design = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "docs", "design", "sprint-12")
    os.makedirs(os.path.join(OUT, "design"), exist_ok=True)
    for f in sorted(os.listdir(design)):
        if not f.endswith(".svg"):
            continue
        name = f[:-4]
        try:
            ctx = b.new_context(viewport={"width": 1600, "height": 1080}, device_scale_factor=2)
            q = ctx.new_page()
            q.goto("file://" + os.path.abspath(os.path.join(design, f)))
            q.wait_for_timeout(300)
            q.screenshot(path=os.path.join(OUT, "design", f"{name}.png"))
            ctx.close()
            done.append(f"design/{name}")
        except Exception as e:
            failed.append(f"design/{name}: {str(e).splitlines()[0][:160]}")
    b.close()

print(f"Saved {len(done)} wiki screenshots to {OUT}")
for f in failed:
    print("FAILED", f)
