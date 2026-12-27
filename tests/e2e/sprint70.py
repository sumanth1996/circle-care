"""Sprint 70 in a browser: account email (CC-704) and confirming an address before it can reset an account (CC-705).

Starts everything it needs: a stand-in for the email provider on this computer, which keeps each message in memory, and
the real server pointed at it (only APP_ENV=test accepts that). No email leaves this computer. Needs a build:

    npm run build && python tests/e2e/sprint70.py

Every person here is made up. Exits with 1 if a scenario fails or a page throws.
"""
import http.server
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.request

from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from totp_helper import Authenticator

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.join(HERE, "..", "..")
PORT, MAIL_PORT = 4182, 4199
ROOT = f"http://localhost:{PORT}"
B = ROOT + "/#"
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
AXE = os.path.join(REPO, "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
RUN = str(int(time.time()))
PW, NEW_PW = "blue-heron-sunrise-42", "river-stones-and-fern-5"
WAIT_S = 6  # what 72 hours last here
POST = """([url, body]) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'circle-care'}, body: JSON.stringify(body)})
    .then(async r => ({status: r.status, body: await r.json().catch(() => null)}))"""

inbox, answer = [], {"status": 200}


class Provider(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        m = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if answer["status"] == 200: inbox.append(m)
        self.send_response(answer["status"]); self.end_headers(); self.wfile.write(b"{}")

    def log_message(self, *a): pass


threading.Thread(target=http.server.ThreadingHTTPServer(("127.0.0.1", MAIL_PORT), Provider).serve_forever, daemon=True).start()
log = open(os.path.join(OUT, "s70-server.log"), "w")
server = subprocess.Popen(["npx", "tsx", "server/index.ts"], cwd=REPO, stdout=log, stderr=subprocess.STDOUT, start_new_session=True, env={
    **os.environ, "APP_ENV": "test", "PORT": str(PORT), "PUBLIC_URL": ROOT, "SHEET_DAY_SECONDS": "60", "MFA_RECOVERY_WAIT_HOURS": f"{WAIT_S / 3600:.6f}",
    "EMAIL_API_KEY": "re_stand_in_for_tests", "EMAIL_FROM": "Circle Care <account@example.com>", "EMAIL_API_URL": f"http://127.0.0.1:{MAIL_PORT}/emails"})


def config():
    try: return json.load(urllib.request.urlopen(ROOT + "/api/config", timeout=2))
    except Exception: return {}


errs, results, contexts = [], [], []
n = 0


def mail(to, subject, seconds=6):
    """The newest message to an address with this in its subject."""
    end = time.time() + seconds
    while time.time() < end:
        found = [m for m in inbox if m["to"] == [to] and subject in m["subject"]]
        if found: return found[-1]["text"]
        time.sleep(0.1)
    raise AssertionError(f"no '{subject}' email; got {[m['subject'] for m in inbox if m['to'] == [to]]}")


def link(text): return re.search(r"http://\S+", text).group(0)


def step(name, fn):
    before = len(contexts)
    try:
        fn(); results.append(f"PASS  {name}")
    except Exception as e:
        try: contexts[-1].pages[0].screenshot(path=f"{OUT}/s70-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {' '.join(str(e).split())[:700]}")
    print(results[-1], flush=True)
    while len(contexts) > before: contexts.pop().close()


try:
    for _ in range(120):
        if config().get("emailDelivery"): break
        time.sleep(0.5)
    else:
        raise SystemExit("the server didn't start with email on:\n" + open(log.name).read()[-3000:])
    assert inbox and inbox[0]["to"] == ["delivered@resend.dev"], inbox  # the check went to the provider's own test inbox

    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

        def page(width=390, scheme="light"):
            c = b.new_context(viewport={"width": width, "height": 844}, color_scheme=scheme, timezone_id="America/New_York", bypass_csp=True)
            contexts.append(c)
            q = c.new_page()
            q.on("pageerror", lambda e: errs.append(str(e)))
            q.goto(B + "/app/login")
            return q

        def fresh(q, url):
            q.goto("about:blank"); q.goto(url if url.startswith("http") else B + url)

        def post(q, path, body, want=(200, 201)):
            r = q.evaluate(POST, [path, body])
            assert r["status"] in want, (path, r)
            return r["body"]

        def member(role, confirm=True, width=390, scheme="light"):
            global n
            n += 1
            q = page(width, scheme)
            m = {"q": q, "email": f"s70.{role}.{RUN}.{n}@example.com", "app": None}
            post(q, "/api/auth/signup", {"role": role, "firstName": "Test", "lastName": role.capitalize(), "phone": "4155550142", "email": m["email"], "password": PW, "acceptTerms": True})
            if confirm: post(q, "/api/auth/email/confirm", {"token": link(mail(m["email"], "Confirm your email")).split("token=")[1]})
            if role != "elder":
                m["app"] = Authenticator(post(q, "/api/auth/mfa/enrol/start", {})["secret"])
                post(q, "/api/auth/mfa/enrol/confirm", {"code": m["app"].code()})
            return m

        def sign_in(q, email, pw):
            q.get_by_label("Email").fill(email); q.get_by_label("Password").fill(pw)
            q.get_by_role("button", name="Sign in", exact=True).click()

        def axe(q, label):
            wide = q.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            assert wide[0] <= wide[1], f"{label} is wider than its window: {wide}"
            q.wait_for_timeout(400)
            q.add_script_tag(path=AXE)
            v = q.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
            assert not v, f"{label} has accessibility problems: {v}"
            q.screenshot(path=f"{OUT}/s70-{label}.png", full_page=True)

        def ask(q, email):
            fresh(q, "/app/forgot-password")
            q.get_by_label("Email").fill(email)
            q.get_by_role("button", name="Send reset link").click()
            expect(q.get_by_text("If that's the confirmed email of an account")).to_be_visible()

        def choose(q, pw, button):
            q.get_by_label("New password", exact=True).fill(pw); q.get_by_label("Confirm new password").fill(pw)
            q.get_by_role("button", name=button).click()

        # ---------- CC-705 AC1 ----------
        def confirm_from_another_device():
            m = member("elder", confirm=False)
            url = link(mail(m["email"], "Confirm your email"))
            account = m["q"]; fresh(account, "/app/account")
            expect(account.get_by_test_id("email-address")).to_contain_text("Not confirmed")
            expect(account.get_by_test_id("ask-email")).to_have_count(0)  # the link has only just gone out
            q = page(); fresh(q, url)
            expect(q.get_by_role("button", name="Sign in to confirm")).to_be_visible()
            assert "token" not in q.url, q.url
            axe(q, "confirm-signed-out")
            q.get_by_role("button", name="Sign in to confirm").click()
            sign_in(q, m["email"], PW)
            expect(q.get_by_role("button", name="Yes, confirm it")).to_be_visible()
            axe(q, "confirm")
            q.get_by_role("button", name="Yes, confirm it").click()
            expect(q.get_by_role("heading", name="Your email is confirmed")).to_be_focused()
            axe(q, "confirmed")
            fresh(account, "/app/account")
            expect(account.get_by_test_id("email-address").get_by_text("Confirmed", exact=True)).to_be_visible()

        step("CC-705 The link asks for a sign-in on another device, then confirms on a press", confirm_from_another_device)

        def stranger():
            m, other = member("elder", confirm=False), member("elder", confirm=False)
            fresh(other["q"], link(mail(m["email"], "Confirm your email")))
            other["q"].get_by_role("button", name="Yes, confirm it").click()
            expect(other["q"].get_by_role("alert")).to_contain_text("belongs to another account")
            q = page(); before = len(inbox)
            ask(q, m["email"]); time.sleep(1.5)
            assert len(inbox) == before, "an unconfirmed address got a reset link"

        step("CC-705 A stranger's sign-in can't confirm it, and an unconfirmed address gets no reset link", stranger)

        # ---------- CC-705 AC2 ----------
        def asked_once(width, scheme):
            def run():
                m = member("elder", confirm=False, width=width, scheme=scheme); q = m["q"]
                state = {"address": m["email"], "confirmedAt": None, "ask": True, "canSend": True}  # an account from before email
                q.route("**/api/auth/email", lambda r: r.fulfill(json=state))
                fresh(q, "/app/account")
                card = q.get_by_test_id("ask-email")
                expect(card.get_by_role("heading", name=f"Is {m['email']} your email?")).to_be_visible()
                axe(q, f"ask-{width}-{scheme}")
                with q.expect_request("**/api/auth/email/skip"):
                    card.get_by_role("button", name="Skip").click()
                expect(card).to_have_count(0)
                q.unroute("**/api/auth/email"); fresh(q, "/app/account")
                line = q.get_by_test_id("email-address")
                line.get_by_role("button", name="Email me a link").click()
                expect(line.get_by_role("status")).to_contain_text("Open it within 24 hours")
            return run

        for size in [(320, "light"), (390, "dark"), (1280, "light")]:
            step(f"CC-705 {size[0]}px, {size[1]}: an older account is asked once, can skip it and can send the link later", asked_once(*size))

        # ---------- CC-705 AC3 ----------
        def reset_waits():
            m = member("elder")
            q = page(); ask(q, m["email"])
            fresh(q, link(mail(m["email"], "Reset your Circle Care password")))
            choose(q, NEW_PW, "Reset password")
            wait = q.get_by_test_id("reset-wait")
            expect(wait).to_contain_text("Pacific time")
            axe(q, "reset-wait")
            assert "Pacific time" in mail(m["email"], "starts after a wait")
            wait.get_by_role("link", name="Back to sign in").click()
            sign_in(q, m["email"], NEW_PW)
            expect(q.get_by_role("alert")).to_contain_text("Your new password starts working on")
            q.wait_for_timeout(WAIT_S * 1000)
            sign_in(q, m["email"], NEW_PW)
            expect(q).to_have_url(re.compile(r"/app/(account|join/elder)$"))

        step("CC-705 With only a password on the account, a reset starts after a wait", reset_waits)

        def reset_stopped():
            m = member("elder")
            q = page(); ask(q, m["email"])
            fresh(q, link(mail(m["email"], "Reset your Circle Care password")))
            choose(q, NEW_PW, "Reset password"); q.get_by_test_id("reset-wait").wait_for()
            mine = m["q"]; fresh(mine, "/privacy")
            box = mine.get_by_test_id("recovery-notice")
            expect(mine.get_by_role("heading", name="Someone asked for a new password")).to_be_focused()
            axe(mine, "reset-notice")
            box.get_by_role("button", name="Stop it").click()
            expect(box).to_contain_text("the new password never worked")
            expect(box.get_by_role("button", name="Make a new sheet")).to_have_count(0)
            axe(mine, "reset-stopped")
            box.get_by_role("button", name="Continue").click()
            q.wait_for_timeout(WAIT_S * 1000)
            fresh(q, "/app/login"); sign_in(q, m["email"], NEW_PW)
            expect(q.get_by_role("alert")).to_contain_text("Email or password is incorrect.")

        step("CC-705 A device that's signed in sees the waiting password and stops it", reset_stopped)

        # ---------- CC-705 AC4 ----------
        def sheet_and_link():
            m = member("guardian")
            key = post(m["q"], "/api/me/recovery-sheet", {"waitDays": 7, "proof": {"code": m["app"].code()}})["key"]
            q = page(); fresh(q, "/app/recover-with-sheet")
            q.get_by_role("radio", name=re.compile("^Only the sheet")).check()
            q.get_by_label("Email").fill(m["email"]); q.get_by_label("Key from your sheet").fill(key)
            q.get_by_role("button", name="Start or check my wait").click()
            q.get_by_role("button", name="Email me a link").click()
            expect(q.get_by_test_id("link-sent")).to_be_visible()
            axe(q, "sheet-link-sent")
            fresh(q, link(mail(m["email"], "Your link to use with your recovery sheet")))
            expect(q.get_by_test_id("with-link")).to_be_visible()
            assert "link=" not in q.url, q.url
            axe(q, "sheet-with-link")
            q.get_by_label("Email").fill(m["email"]); q.get_by_label("Key from your sheet").fill(key)
            q.get_by_role("button", name="Continue").click()
            expect(q.get_by_role("heading", name="Choose a new password")).to_be_visible()
            choose(q, NEW_PW, "Save and sign in")
            expect(q).to_have_url(re.compile(r"/app/two-step$"))
            assert "/app/undo-recovery" in mail(m["email"], "was recovered with your recovery sheet")

        step("CC-705 The sheet and an emailed link together need no wait", sheet_and_link)

        # ---------- CC-704 AC3, last because it breaks email ----------
        def email_stops():
            m = member("elder")
            answer["status"] = 500
            q = page(); ask(q, m["email"])
            for _ in range(40):
                if not config().get("emailDelivery"): break
                time.sleep(0.25)
            fresh(q, "/app/forgot-password")
            expect(q.get_by_text("Circle Care can't send email right now, so we can't send you a link to choose a new password.")).to_be_visible()
            expect(q.get_by_role("button", name="Send reset link")).to_have_count(0)
            fresh(m["q"], "/app/account")
            expect(m["q"].get_by_test_id("recovery-sheet")).to_be_visible()
            expect(m["q"].get_by_test_id("email-address")).to_have_count(0)

        step("CC-704 When email stops working, no page promises it", email_stops)
        b.close()
finally:
    server.terminate()
    try: os.killpg(server.pid, 15)
    except Exception: pass

said = open(log.name).read()
if "re_stand_in" in said or "@example.com" in said:
    results.append("FAIL  the server's log holds the key or an address"); print(results[-1])
if errs: print("\nPage errors:", *errs[:10], sep="\n  ")
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
