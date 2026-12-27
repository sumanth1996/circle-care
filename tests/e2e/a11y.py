import datetime
import os
import sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from totp_helper import Authenticator  # standard library only (CC-200)
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
ACCOUNTS = os.environ.get("E2E_BASE") is not None  # account pages need the real server
AXE = os.path.join(os.path.dirname(__file__), "..", "..", "node_modules", "axe-core", "axe.min.js")
pages = ["/", "/how-it-works", "/features", "/who-its-for", "/privacy", "/pilot", "/app", "/app/elder", "/app/elder/next", "/app/elder/privacy", "/app/elder/settings", "/app/guardian", "/app/guardian/meds", "/app/guardian/approvals", "/app/guardian/privacy", "/app/guardian/notes", "/app/guardian/settings", "/app/guardian/circle", "/app/guardian/digest", "/app/guardian/health", "/app/guardian/calendar", "/app/caregiver", "/app/pilot", "/app/review",
         "/app/guardian/chat", "/app/elder/chat",  # CC-194: both chat sizes
         "/app/guardian/help", "/app/caregiver/help", "/app/family", "/app/elder/help",  # CC-209, CC-210: the Help board
         "/app/elder/ask", "/app/guardian/coming-home", "/app/guardian/questions", "/app/family/questions", "/app/elder/questions",  # Sprint 17
         "/app/guardian/calls", "/app/elder/calls", "/app/guardian/about-me", "/app/elder/about-me",  # Sprint 19
         "/app/elder/scam", "/app/guardian/memory-aids", "/app/family/memory-aids", "/app/caregiver/memory-aids",  # Sprint 22
         "/app/guardian/away", "/app/family/away",  # Sprint 20: away mode
         "/app/guardian/rota", "/app/family/shifts", "/app/caregiver/schedule",  # Sprint 28: rota & coverage
         "/app/guardian/breaks", "/app/family/breaks", "/app/guardian/tasks", "/app/guardian/tasks/t-bath",  # Sprint 32: breaks & training
         "/app/guardian/plan-b", "/app/family/plan-b", "/app/guardian/family-decisions", "/app/elder/family-decisions",  # Sprint 34
         "/app/elder/supplies", "/app/guardian/supplies", "/app/family/supplies", "/app/caregiver/supplies",  # Sprint 40: care supplies
         "/app/elder/check-in-call", "/app/guardian/check-in-call", "/app/family/check-in-call",  # Sprint 33: phone check-in
         "/app/caregiver/handoff", "/app/elder/change-notes",  # Sprint 29: Noticed a Change
         "/app/guardian/care-check", "/app/elder/care-check", "/app/family/care-check",  # Sprint 35: 3-Month Care Check
         "/app/elder/safe-word", "/app/guardian/safe-word", "/app/family/safe-word", "/app/caregiver/safe-word",  # Sprint 39: safe word
         "/app/elder/call-check", "/app/guardian/scam-help",  # Sprint 39: "Is this really them?" and Scam help
         "/app/elder/power", "/app/guardian/power", "/app/family/power", "/app/caregiver/power",  # Sprint 39: power & weather
         "/app/elder/advance-care", "/app/guardian/advance-care", "/app/guardian/text-members",  # Sprint 45: Nothing Left Behind
         "/app/guardian/tools",  # Sprint 42, CC-330: every Guardian tool, with search
         "/app/guardian/credentials",  # Sprint 41, CC-171: caregiver credentials (CC-157's renewal dates are on /app/guardian/notes)
         "/app/caregiver/hours",  # Sprint 41, CC-152: My hours
         "/app/elder/scam-practice", "/app/guardian/weekly-call", "/app/family/weekly-call",  # Sprint 41: practice and weekly calls
         "/app/guardian/visits", "/app/family/visits", "/app/guardian/jobs", "/app/family/jobs",  # Sprint 46: visits and standing jobs
         "/app/elder/visit-checkins", "/app/guardian/visit-checkins", "/app/family/visit-checkins", "/app/caregiver/visit-checkins",  # Sprint 47, CC-364
         "/app/elder/helpers", "/app/guardian/profile", "/app/family/profile", "/app/caregiver/profile",  # Sprint 47, CC-367: help profiles
         "/app/guardian/thanks", "/app/family/thanks", "/app/caregiver/thanks",  # Sprint 47, CC-365: thanks
         "/app/guardian/my-week", "/app/family/my-week",  # Sprint 47, CC-379: coordination time
         "/app/guardian/load-board", "/app/family/second-check",  # Sprint 56: load board (CC-368), a picked family checker (CC-484)
         "/app/elder/preview/m-family",  # Sprint 47, CC-352: preview what a member sees
         "/app/guardian/care-plan", "/app/caregiver/emergency-access",  # Sprint 48, CC-158 and CC-348
         # Sprint 49: contacts, medicine history, safe undo, search, check-ins, calendar feeds and settings.
         "/app/elder/contacts", "/app/guardian/contacts", "/app/family/contacts", "/app/caregiver/contacts",
         "/app/elder/med-history", "/app/guardian/med-history", "/app/family/med-history", "/app/caregiver/med-history",
         "/app/guardian/recently-deleted", "/app/family/recently-deleted", "/app/caregiver/recently-deleted",
         "/app/guardian/search", "/app/family/search", "/app/caregiver/search", "/app/elder/my-visits",
         "/app/guardian/my-checkin", "/app/family/my-checkin", "/app/caregiver/my-checkin",
         "/app/elder/calendar-feed", "/app/guardian/calendar-feed", "/app/family/calendar-feed", "/app/caregiver/calendar-feed",
         "/app/family/my-settings", "/app/caregiver/my-settings", "/app/guardian/report/appt-none", "/app/calendar-feed/no-such-link",
         # Sprint 50: rides, pill looks, and three website pages.
         "/app/elder/rides", "/app/guardian/rides", "/app/family/rides", "/app/caregiver/rides",
         "/app/elder/pill-looks", "/app/guardian/pill-looks", "/app/family/pill-looks", "/app/caregiver/pill-looks",
         "/accessibility", "/whats-new", "/invited",
         "/case-study",  # Sprint 66: the case study on this site
         # Sprint 51: the status page and the shared checklists screen.
         "/status", "/app/guardian/checklists", "/app/caregiver/checklists",
         # Sprint 52: the Christmas privacy pack, visit swaps and errand runs.
         "/app/elder/vaccines", "/app/elder/usual-day", "/app/elder/meals-sleep", "/app/elder/voice-notes", "/app/elder/med-chart", "/app/elder/hospital", "/app/elder/falls", "/app/elder/spare-keys", "/app/elder/errands", "/app/elder/second-check", "/app/elder/circle-changes", "/app/elder/notices", "/app/elder/weekly-goal", "/app/elder/house-notes", "/app/elder/life-story", "/app/elder/binder", "/app/elder/wishes", "/app/elder/year", "/app/elder/dates",
         "/app/guardian/vaccines", "/app/guardian/usual-day", "/app/guardian/meals-sleep", "/app/guardian/voice-notes", "/app/guardian/med-chart", "/app/guardian/hospital", "/app/guardian/falls", "/app/guardian/spare-keys", "/app/guardian/visit-swaps", "/app/guardian/errands", "/app/guardian/second-check", "/app/guardian/circle-changes", "/app/guardian/notices", "/app/guardian/weekly-goal", "/app/guardian/house-notes", "/app/guardian/life-story", "/app/guardian/binder", "/app/guardian/welcome-note", "/app/guardian/wishes", "/app/guardian/year", "/app/guardian/photos", "/app/guardian/dates",
         "/app/family/vaccines", "/app/family/usual-day", "/app/family/meals-sleep", "/app/family/voice-notes", "/app/family/med-chart", "/app/family/hospital", "/app/family/falls", "/app/family/spare-keys", "/app/family/visit-swaps", "/app/family/errands", "/app/family/notices", "/app/family/weekly-goal", "/app/family/house-notes", "/app/family/life-story", "/app/family/wishes", "/app/family/year", "/app/family/photos", "/app/family/dates",
         "/app/caregiver/vaccines", "/app/caregiver/usual-day", "/app/caregiver/meals-sleep", "/app/caregiver/voice-notes", "/app/caregiver/med-chart", "/app/caregiver/hospital", "/app/caregiver/falls", "/app/caregiver/spare-keys", "/app/caregiver/errands", "/app/caregiver/notices", "/app/caregiver/weekly-goal", "/app/caregiver/house-notes", "/app/caregiver/life-story", "/app/caregiver/year", "/app/caregiver/dates",
         # Sprint 57: everyday aids, where papers are kept and past recaps.
         "/app/elder/aids", "/app/elder/papers", "/app/guardian/aids", "/app/guardian/papers", "/app/guardian/recaps",
         "/app/family/aids", "/app/family/papers", "/app/caregiver/aids", "/app/caregiver/papers",
         # Sprint 58: on-call evenings, the month recap and tasks while visiting.
         "/app/guardian/on-call", "/app/guardian/month-recap", "/app/guardian/visit-tasks",
         "/app/family/on-call", "/app/family/visit-tasks", "/app/caregiver/on-call", "/app/caregiver/visit-tasks",
         # Sprint 59: the week ahead, corrections to a record and the next-shift preview.
         "/app/elder/corrections", "/app/guardian/week-ahead", "/app/guardian/corrections", "/app/family/week-ahead",
         "/app/family/corrections", "/app/caregiver/week-ahead", "/app/caregiver/corrections", "/app/caregiver/next-shift",
         # Sprint 61: care words, My notes, and an item opened from a shared link (seen, and refused).
         "/app/elder/care-words", "/app/guardian/care-words", "/app/family/care-words", "/app/caregiver/care-words",
         "/app/elder/my-notes", "/app/guardian/my-notes", "/app/family/my-notes", "/app/caregiver/my-notes",
         "/app/elder/item/task/help-ride", "/app/guardian/item/task/help-company", "/app/family/item/task/help-company",
         "/app/caregiver/item/task/help-company", "/app/open/task/help-ride",
         # Sprint 65: food and moving notes, the rest check, circle starters, the sitter link and who looked.
         "/app/elder/food-notes", "/app/elder/moving-notes", "/app/elder/sitter-link", "/app/elder/who-looked",
         "/app/guardian/food-notes", "/app/guardian/moving-notes", "/app/guardian/rest-check", "/app/guardian/circle-starters",
         "/app/guardian/sitter-link", "/app/family/food-notes", "/app/family/moving-notes", "/app/family/rest-check",
         "/app/caregiver/food-notes", "/app/caregiver/moving-notes", "/app/caregiver/rest-check", "/sitter/not-a-real-code",
         # Sprint 62: today's hand-off, ready to print, and a homepage "See it" link (it opens Guardian's day ring).
         "/app/guardian/handoff-print", "/app/family/handoff-print", "/app/caregiver/handoff-print", "/app/see/ring",
         "/no-such-page", "/app/guardian/no-such-screen",  # Sprint 41, CC-326: the page for a link that doesn't exist
         # Sprint 30, CC-276: every other screen in the app, so the sweep covers all of them.
         "/app/elder/sos", "/app/elder/call", "/app/elder/decisions", "/app/elder/card", "/app/elder/my-home",
         "/app/caregiver/notes", "/app/caregiver/card", "/app/caregiver/alerts", "/app/caregiver/sos", "/app/caregiver/chat", "/app/caregiver/questions",
         "/app/caregiver/calls", "/app/caregiver/about-me", "/app/caregiver/tasks/t-bath", "/app/caregiver/family-decisions",
         "/app/family/chat", "/app/family/card", "/app/family/alerts", "/app/family/sos", "/app/family/calls", "/app/family/about-me",
         "/app/family/tasks/t-bath", "/app/family/family-decisions", "/app/family/doses",
         "/app/guardian/schedule", "/app/guardian/feed", "/app/guardian/card", "/app/guardian/alerts", "/app/guardian/sos"]
# CC-276: screens seen signed out, in a context of their own.
signed_out = ["/app/sign-in/guardian", "/app/sign-in/elder", "/app/invite/m-family"]
# CC-276: account and recovery screens need the real server. CI runs them in a second pass with E2E_BASE set.
ACCOUNTS_ONLY = ACCOUNTS and os.environ.get("A11Y_ACCOUNTS_ONLY") == "1"
if ACCOUNTS_ONLY:
    pages, signed_out = [], []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="America/New_York", bypass_csp=True)
    # CC-194: a Wednesday at 4:30 PM, so the shift and the recap look the same whenever the audit runs.
    T0 = datetime.datetime(2026, 10, 21, 16, 30, tzinfo=datetime.timezone(datetime.timedelta(hours=-4)))
    def new_page():
        q = ctx.new_page(); q.clock.set_system_time(T0); return q
    pg = new_page()
    pg.goto(B + "/app"); pg.wait_for_timeout(500)
    # sign in all three via UI
    for who in ([] if ACCOUNTS_ONLY else ["guardian", "caregiver", "family"]):
        pg.goto(B + f"/app/sign-in/{who}"); pg.get_by_role("button", name="Continue").click(); pg.get_by_label("6-digit code").fill("482913"); pg.get_by_role("button", name="Sign in").click(); pg.wait_for_timeout(800)
        d = pg.get_by_role("dialog", name="Getting started")
        if d.count(): d.get_by_role("button", name="Skip").click()
    if not ACCOUNTS_ONLY:
        # Face ID finishes 1.7 seconds after the tap. Wait for Elder's home, or every Elder screen below is the sign-in page.
        pg.goto(B + "/app/sign-in/elder"); pg.get_by_role("button", name="Sign in with Face ID").click(); pg.wait_for_url("**/app/elder", timeout=8000); pg.wait_for_timeout(600)
        d = pg.get_by_role("dialog", name="Getting started")
        if d.count(): d.get_by_role("button", name="Skip").click()
    out = []
    WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
    def audit(page, label):
        page.add_script_tag(path=AXE)
        r = page.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ' (' + v.nodes.length + '): ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        out.append(f"{label}: {'OK' if not r else ''}")
        out.extend("   " + x for x in r)
    POST = """([url, body]) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'circle-care'}, body: JSON.stringify(body)})
        .then(async r => ({status: r.status, body: await r.json().catch(() => null)}))"""
    extra = 0
    if ACCOUNTS:
        import time
        stamp = int(time.time())
        pages += ["/app/join", "/app/join/guardian", "/app/login", "/app/forgot-password", "/app/reset-password",
                  "/app/recover-two-step", "/app/recover-two-step/cancel", "/app/recover-with-sheet", "/app/undo-recovery", "/app/confirm-email"]  # CC-276: the lost-phone recovery screens (Sprint 21)
        pg.evaluate(POST, ["/api/auth/signup", {"role": "guardian", "firstName": "Test", "lastName": "Guardian", "phone": "4155550142", "email": f"a11y.{stamp}@example.com", "password": "blue-heron-sunrise-42", "acceptTerms": True}])
        # CC-200: a guardian sets up an authenticator app before the account page opens.
        setup = pg.evaluate(POST, ["/api/auth/mfa/enrol/start", {}])
        done = pg.evaluate(POST, ["/api/auth/mfa/enrol/confirm", {"code": Authenticator(setup["body"]["secret"]).code()}])
        if done["status"] != 200: out.append(f"/app/account: ERR two-step set-up answered {done['status']}")
        pages += ["/app/account", "/app/two-step"]
        # The set-up screens themselves, with a caregiver who hasn't set it up yet, then the code step at sign-in.
        try:
            c2 = b.new_context(viewport={"width": 390, "height": 844}, bypass_csp=True); q = c2.new_page()
            q.goto(B + "/app/login"); q.wait_for_timeout(300)
            email = f"a11y.cg.{stamp}@example.com"
            q.evaluate(POST, ["/api/auth/signup", {"role": "caregiver", "firstName": "Test", "lastName": "Caregiver", "phone": "4155550190", "email": email, "password": "kettle-and-compass-9", "acceptTerms": True}])
            # A hash-only change keeps the page that loaded signed out; load it fresh so it sees the new account.
            q.goto("about:blank"); q.goto(B + "/app/two-step"); q.get_by_role("button", name="Set up two-step sign-in").wait_for(); audit(q, "/app/two-step (start)")
            q.get_by_role("button", name="Set up two-step sign-in").click(); q.locator(".key-groups").wait_for(); audit(q, "/app/two-step (key)")
            app = Authenticator("".join(q.locator(".key-groups span").all_inner_texts()))
            q.get_by_label("6-digit code").fill(app.wrong_code()); q.get_by_role("button", name="Turn on two-step sign-in").click()
            q.locator("#mfa-setup-code-err").wait_for(); audit(q, "/app/two-step (wrong code)")
            q.get_by_label("6-digit code").fill(app.code()); q.get_by_role("button", name="Turn on two-step sign-in").click()
            q.get_by_role("list", name="Recovery codes").wait_for(); audit(q, "/app/two-step (recovery codes)")
            c2.close()
            c3 = b.new_context(viewport={"width": 390, "height": 844}, bypass_csp=True); q = c3.new_page()
            q.goto(B + "/app/login"); q.get_by_label("Email").fill(email); q.get_by_label("Password").fill("kettle-and-compass-9")
            q.get_by_role("button", name="Sign in").click(); q.get_by_label("6-digit code").wait_for(); audit(q, "/app/login (code step)")
            q.get_by_role("button", name="Use a recovery code instead").click(); q.get_by_label("Recovery code").wait_for(); audit(q, "/app/login (recovery code)")
            c3.close()
        except Exception as e:
            out.append(f"two-step screens: ERR {str(e).splitlines()[0][:120]}")
        extra = 6
    pg.close()
    for path in pages:
        pg = new_page()
        pg.goto(B + path); pg.wait_for_timeout(900)
        if path == "/app/account":
            pg.get_by_role("button", name="Add a card").click(); pg.wait_for_timeout(200)
            pg.get_by_role("button", name="Change password").click(); pg.wait_for_timeout(200)  # CC-201
        try:
            pg.add_script_tag(path=AXE)
        except Exception as e:
            out.append(f"{path}: ERR {str(e)[:80]}"); pg.close(); continue
        r = pg.evaluate("axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}).then(r => r.violations.map(v => v.impact + ' ' + v.id + ' (' + v.nodes.length + '): ' + v.nodes.map(n => n.target.join(' ') + ' => ' + (n.any[0] && n.any[0].data ? n.any[0].data.fgColor + '/' + n.any[0].data.bgColor + ' ' + n.any[0].data.contrastRatio : '')).join(' | ')))")
        out.append(f"{path}: {'OK' if not r else ''}")
        out += ["   " + x for x in r]
        pg.close()
    def audit_by_link(label, start, go):
        """A screen whose address carries an id: open it the way a person would, then audit it."""
        q = new_page()
        try:
            q.goto(B + start); q.wait_for_timeout(900)
            go(q); q.wait_for_timeout(600)
            audit(q, label)
        except Exception as e:
            out.append(f"{label}: ERR {str(e).splitlines()[0][:120]}")
        q.close()
    def recap(q):
        q.get_by_role("button", name="Demo mode", exact=False).click()
        q.get_by_role("button", name="Skip to 7 PM for the evening recap").click()
        q.goto(B + "/app/guardian"); q.locator("#recap").wait_for(timeout=5000)
    def notes(q):  # CC-218: the newest past visit's notes
        q.get_by_role("link", name="Notes for", exact=False).first.click(); q.wait_for_url("**/visit-notes/**", timeout=5000)
    def printed(q):  # CC-216: the printable question list
        q.get_by_role("button", name="Print").first.click(); q.wait_for_url("**/questions/print/**", timeout=5000)
    def scam(q):  # CC-133: Elder asks "Is this a scam?", then Guardian opens the report
        q.get_by_role("radio", name="Phone call").click()
        q.get_by_role("button", name="Tell Guardian").click(); q.get_by_role("status", name="Report sent").wait_for(timeout=5000)
        q.goto(B + "/app/guardian"); q.wait_for_timeout(900)
        q.get_by_role("region", name="Scam checks").get_by_role("link", name="Phone call").click(); q.wait_for_url("**/scams/**", timeout=5000)
    def call_check(who):  # CC-317: Elder asks "Is this really them?", then the person asked opens the check
        def go(q):
            q.goto(B + "/app/elder/call-check"); q.wait_for_timeout(600)
            q.get_by_role("radio", name="Family member", exact=False).click()
            q.get_by_role("button", name="Ask Family member").click(); q.wait_for_timeout(400)
            q.goto(B + ("/app/family" if who == "family" else "/app/guardian")); q.wait_for_timeout(900)
            q.get_by_role("region", name="Did you just call Elder?").get_by_role("link").first.click(); q.wait_for_url("**/call-check/**", timeout=5000)
        return go
    linked = 0
    if not ACCOUNTS_ONLY:
        # CC-194: the evening recap card on Guardian's Home, after the demo's Skip to 7 PM.
        audit_by_link("/app/guardian (evening recap card)", "/app/guardian", recap)
        audit_by_link("/app/guardian/visit-notes/:id", "/app/guardian/questions", notes)
        audit_by_link("/app/elder/visit-notes/:id", "/app/elder/questions", notes)
        audit_by_link("/app/caregiver/visit-notes/:id", "/app/caregiver/questions", notes)
        audit_by_link("/app/family/visit-notes/:id", "/app/family/questions", notes)
        audit_by_link("/app/guardian/questions/print/:id", "/app/guardian/questions", printed)
        audit_by_link("/app/elder/questions/print/:id", "/app/elder/questions", printed)
        audit_by_link("/app/guardian/scams/:id", "/app/elder/scam", scam)
        audit_by_link("/app/family/call-check/:id", "/app/elder", call_check("family"))
        audit_by_link("/app/guardian/call-check/:id", "/app/elder", call_check("guardian"))
        linked = 10
        # Signed out: the sign-in and invitation screens.
        so = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="America/New_York", bypass_csp=True)
        for path in signed_out:
            q = so.new_page(); q.clock.set_system_time(T0)
            try:
                q.goto(B + path); q.wait_for_timeout(900); audit(q, path)
            except Exception as e:
                out.append(f"{path}: ERR {str(e).splitlines()[0][:120]}")
            q.close()
        so.close()
    print("\n".join(out))
    b.close()
    bad = [x for x in out if x.startswith("   ") or ": ERR" in x]
    print(f"\n{len(pages) + len(signed_out) + linked + extra} screens audited, {len(bad)} problem line(s)")
    sys.exit(1 if bad else 0)
