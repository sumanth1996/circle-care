"""Sprint 69 in a browser: the recovery sheet (CC-695 to CC-700, CC-703) and the passkey checks (CC-701, CC-702).

Needs the real server, with one day of a sheet's wait shortened to a second (only APP_ENV=test accepts that), at
localhost, because passkeys don't work at a bare number like 127.0.0.1:

    npm run build && APP_ENV=test PORT=4181 PUBLIC_URL=http://localhost:4181 SHEET_DAY_SECONDS=1 npx tsx server/index.ts &
    E2E_BASE=http://localhost:4181 python tests/e2e/sprint69.py

Every person here is made up. Exits with 1 if a scenario fails or a page throws.
"""
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from totp_helper import Authenticator

ROOT = os.environ.get("E2E_BASE", "http://localhost:4181")
B = ROOT + "/#"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
AXE = os.path.join(HERE, "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
RUN = str(int(time.time()))
PW, NEW_PW, UNDO_PW = "blue-heron-sunrise-42", "river-stones-and-fern-5", "lantern-over-the-lake-3"
KEY = re.compile(r"^([A-Z2-7]{4}-){6}[A-Z2-7]{4}$")
POST = """([url, body]) => fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'circle-care'}, body: JSON.stringify(body)})
    .then(async r => ({status: r.status, body: await r.json().catch(() => null)}))"""

errs, results = [], []
n = 0


def step(name, fn):
    before = len(contexts)
    try:
        fn(); results.append(f"PASS  {name}")
    except Exception as e:
        try: contexts[-1].pages[0].screenshot(path=f"{OUT}/s69-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {' '.join(str(e).split())[:700]}")
    print(results[-1], flush=True)
    while len(contexts) > before:
        contexts.pop().close()


contexts = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def page(width=390, scheme="light"):
        c = b.new_context(viewport={"width": width, "height": 844}, color_scheme=scheme, timezone_id="America/New_York", bypass_csp=True)
        contexts.append(c)
        q = c.new_page()
        q.on("pageerror", lambda e: errs.append(str(e)))
        q.goto(B + "/app/login")
        return q

    def fresh(q, path):
        """Load a page from the start, so it sees who is signed in now."""
        q.goto("about:blank"); q.goto(B + path)

    def post(q, path, body, want=(200, 201)):
        r = q.evaluate(POST, [path, body])
        assert r["status"] in want, (path, r)
        return r["body"]

    def member(role, width=390, scheme="light", enrol=None):
        """A new made-up member, signed in on their own device. Guardians and caregivers have an authenticator app."""
        global n
        n += 1
        q = page(width, scheme)
        who = {"q": q, "role": role, "email": f"s69.{role}.{RUN}.{n}@example.com", "app": None}
        post(q, "/api/auth/signup", {"role": role, "firstName": "Test", "lastName": role.capitalize(), "phone": "4155550142", "email": who["email"], "password": PW, "acceptTerms": True})
        if enrol if enrol is not None else role != "elder":
            who["app"] = Authenticator(post(q, "/api/auth/mfa/enrol/start", {})["secret"])
            who["codes"] = post(q, "/api/auth/mfa/enrol/confirm", {"code": who["app"].code()})["recoveryCodes"]
        return who

    def sheet(m, days=7):
        """A sheet made through the API, for scenarios about using one."""
        proof = {"code": m["app"].code()} if m["app"] else {"password": PW}
        return post(m["q"], "/api/me/recovery-sheet", {"waitDays": days, "proof": proof})["key"]

    def sign_in(q, m, pw=PW):
        q.goto(B + "/app/login")
        q.get_by_label("Email").fill(m["email"]); q.get_by_label("Password").fill(pw)
        q.get_by_role("button", name="Sign in", exact=True).click()
        if m["app"]:
            q.get_by_label("6-digit code").fill(m["app"].code())
            q.get_by_role("button", name="Sign in", exact=True).click()

    def axe(q, label):
        wide = q.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        assert wide[0] <= wide[1], f"{label} is wider than its window: {wide}"
        q.wait_for_timeout(400)
        q.add_script_tag(path=AXE)
        v = q.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"
        q.screenshot(path=f"{OUT}/s69-{label}.png", full_page=True)

    def new_password(q, pw, button):
        q.get_by_label("New password", exact=True).fill(pw)
        q.get_by_label("Confirm new password").fill(pw)
        q.get_by_role("button", name=button).click()

    def alone(q, m, key):
        fresh(q, "/app/recover-with-sheet")
        q.get_by_role("radio", name=re.compile("^Only the sheet")).check()
        q.get_by_label("Email").fill(m["email"]); q.get_by_label("Key from your sheet").fill(key)
        q.get_by_role("button", name="Start or check my wait").click()

    def account(q):
        fresh(q, "/app/account")
        panel = q.get_by_test_id("recovery-sheet")
        expect(panel).to_be_visible()
        return panel

    # ---------- CC-696, CC-695: the sheet during set-up ----------
    def during_setup():
        m = member("caregiver", enrol=False); q = m["q"]
        fresh(q, "/app/two-step")
        q.get_by_role("button", name="Set up two-step sign-in").click()
        q.locator(".key-groups").wait_for()
        app = Authenticator("".join(q.locator(".key-groups span").all_inner_texts()))
        q.get_by_label("6-digit code").fill(app.code())
        q.get_by_role("button", name="Turn on two-step sign-in").click()
        q.get_by_label("I've saved my recovery codes somewhere safe").check()
        q.get_by_role("button", name="Continue").click()
        expect(q.get_by_role("heading", name="Make a recovery sheet")).to_be_focused()
        expect(q.get_by_text("somewhere you can reach without your phone, and away from anyone you wouldn't trust")).to_be_visible()
        expect(q.get_by_role("button", name="Not now")).to_be_visible()
        expect(q.get_by_role("radio", name=re.compile("^7 days"))).to_be_checked()
        axe(q, "setup")
        q.get_by_role("radio", name=re.compile("^3 days")).check()
        q.get_by_role("button", name="Make my sheet").click()  # no second code: the last one was a moment ago
        expect(q.get_by_role("heading", name="Circle Care recovery sheet")).to_be_focused()
        key = "-".join(q.get_by_test_id("sheet-key").locator("span").all_inner_texts())
        assert KEY.match(key), key
        said = q.locator(".rs-sheet").inner_text()
        assert m["email"] not in said and "Test" not in said and "Caregiver" not in said, said
        expect(q.get_by_text("a 3-day wait starts")).to_be_visible()
        expect(q.get_by_role("button", name="Continue")).to_be_disabled()
        axe(q, "new-sheet")
        with q.expect_download() as d:
            q.get_by_role("button", name="Save").click()
        text = open(d.value.path()).read()
        assert key in text and m["email"] not in text and d.value.suggested_filename == "circle-care-recovery-sheet.txt", text
        q.emulate_media(media="print")
        expect(q.get_by_test_id("sheet-key")).to_be_visible()
        expect(q.get_by_role("button", name="Print")).to_have_count(0)  # hidden, so only the sheet is on the paper
        q.emulate_media(media="screen")
        q.get_by_label("I've saved it").check()
        q.get_by_role("button", name="Continue").click()
        expect(q).to_have_url(re.compile(r"/app/join/caregiver$"))
        assert key not in q.content()

    step("CC-695, CC-696 The sheet follows two-step set-up, shows its key once and names nobody", during_setup)

    def not_now():
        m = member("guardian", enrol=False); q = m["q"]
        fresh(q, "/app/two-step")
        q.get_by_role("button", name="Set up two-step sign-in").click(); q.locator(".key-groups").wait_for()
        q.get_by_label("6-digit code").fill(Authenticator("".join(q.locator(".key-groups span").all_inner_texts())).code())
        q.get_by_role("button", name="Turn on two-step sign-in").click()
        q.get_by_label("I've saved my recovery codes somewhere safe").check()
        q.get_by_role("button", name="Continue").click()
        q.get_by_role("button", name="Not now").click()
        expect(q).to_have_url(re.compile(r"/app/join/guardian$"))
        expect(account(q)).to_contain_text("Without one there may be no way back into your account")

    step("CC-696 Not now carries on, and My account says what's missing", not_now)

    # ---------- CC-695, CC-703: My account ----------
    def my_account(width, scheme):
        def run():
            m = member("elder", width, scheme); q = m["q"]
            panel = account(q)
            expect(panel).to_contain_text("None yet")
            panel.get_by_role("button", name="Make a recovery sheet").click()
            expect(q.get_by_test_id("no-undo")).to_contain_text("undoing a recovery someone else made needs a passkey or two-step sign-in")
            axe(q, f"account-{width}-{scheme}")
            panel.get_by_label("Your password").fill("not-my-password-1")
            panel.get_by_role("button", name="Make my sheet").click()
            expect(panel.get_by_text("That isn't your password.")).to_be_visible()
            panel.get_by_label("Your password").fill(PW)
            panel.get_by_role("button", name="Make my sheet").click()
            q.get_by_label("I've saved it").check()
            axe(q, f"sheet-{width}-{scheme}")
            q.get_by_role("button", name="Done").click()
            expect(panel).to_contain_text("On its own it waits 7 days")
            panel.get_by_role("button", name="Remove sheet").click()
            panel.get_by_role("button", name="Remove it").click()
            expect(panel).to_contain_text("None yet")
        return run

    for size in [(320, "dark"), (390, "light"), (1280, "light")]:
        step(f"CC-695 {size[0]}px, {size[1]}: make a sheet with proof, see its date and wait, and remove it", my_account(*size))

    def hint():
        m = member("guardian"); q = m["q"]
        account(q)
        expect(q.get_by_text("Without either, there's no way back into your account yet, so keep your codes somewhere safe and make a recovery sheet below.")).to_be_visible()
        sheet(m, 3)
        account(q)
        expect(q.get_by_text("Without either, your recovery sheet gets you back in after 3 days.")).to_be_visible()

    step("CC-703 The lost-phone hint fits whether there's a sheet", hint)

    # ---------- CC-697: the sheet and the app ----------
    def with_code():
        m = member("guardian"); key = sheet(m)
        q = page()
        q.get_by_role("link", name="Forgot your password?").click()
        q.get_by_role("link", name="Use my recovery sheet").click()
        expect(q.get_by_role("heading", name="Use my recovery sheet")).to_be_visible()
        axe(q, "recover")
        q.get_by_role("button", name="Continue").click()
        expect(q.get_by_label("Email")).to_be_focused()
        q.get_by_label("Email").fill(m["email"]); q.get_by_label("Key from your sheet").fill(key[:-1] + ("A" if key[-1] != "A" else "B"))
        q.get_by_label("Code from your authenticator app").fill(m["app"].code())
        q.get_by_role("button", name="Continue").click()
        expect(q.get_by_text("That didn't match. Check the email and the key, and the code if you entered one.")).to_be_visible()
        q.get_by_label("Key from your sheet").fill(key.lower().replace("-", " "))
        q.get_by_label("Code from your authenticator app").fill(m["app"].code())
        q.get_by_role("button", name="Continue").click()
        expect(q.get_by_role("heading", name="Choose a new password")).to_be_focused()
        axe(q, "recover-password")
        new_password(q, NEW_PW, "Save and sign in")
        expect(q).to_have_url(re.compile(r"/app/account$"))
        expect(q.get_by_role("heading", name="Your password is changed. Are these all yours?")).to_be_focused()
        expect(q.get_by_test_id("recovery-sheet")).to_contain_text("None yet")
        q.get_by_role("button", name="Got it").click()
        expect(q.get_by_test_id("ways-in")).to_have_count(0)
        assert m["q"].evaluate("fetch('/api/auth/me').then(r => r.status)") == 401  # the other device was signed out

    step("CC-697 The sheet and an app code give a new password at once", with_code)

    # ---------- CC-698: the sheet alone ----------
    def sheet_alone():
        m = member("guardian"); key = sheet(m, 7)
        q = page()
        alone(q, m, key)
        expect(q.get_by_role("heading", name="Your wait has started")).to_be_focused()
        box = q.get_by_test_id("sheet-waiting")
        expect(box).to_contain_text("Pacific time")
        expect(box).to_contain_text("The wait of 7 days was chosen when the sheet was made.")
        axe(q, "waiting")
        ready = box.locator("b").first.inner_text()
        alone(q, m, key)
        assert q.get_by_test_id("sheet-waiting").locator("b").first.inner_text() == ready, "asking again moved the wait"
        q.wait_for_timeout(7500)  # seven of the test server's one-second days
        alone(q, m, key)
        expect(q.get_by_role("heading", name="Choose a new password")).to_be_visible()
        expect(q.get_by_text("your old password, authenticator app, recovery codes, passkeys and this sheet all stop working")).to_be_visible()
        new_password(q, NEW_PW, "Save and sign in")
        expect(q).to_have_url(re.compile(r"/app/two-step$"))
        expect(q.get_by_role("button", name="Set up two-step sign-in")).to_be_visible()

    step("CC-698 The sheet alone waits, then opens the account, and a guardian sets up two-step sign-in again", sheet_alone)

    def saved_code():
        m = member("caregiver"); key = sheet(m, 3)
        q = page(); q.goto(B + "/app/recover-with-sheet")
        q.get_by_label("Email").fill(m["email"]); q.get_by_label("Key from your sheet").fill(key)
        q.get_by_label("Code from your authenticator app").fill(m["codes"][0])
        q.get_by_role("button", name="Continue").click()
        expect(q.get_by_text("That was a recovery code. It can't skip the wait")).to_be_visible()
        expect(q.get_by_text("The wait of 3 days was chosen when the sheet was made.")).to_be_visible()

    step("CC-697 A recovery code doesn't skip the wait, and the page says why", saved_code)

    # ---------- CC-699: stopping it ----------
    def open_session():
        m = member("guardian"); key = sheet(m)
        alone(page(), m, key)
        q = m["q"]
        fresh(q, "/privacy")  # any page of the site, not only My account
        box = q.get_by_test_id("recovery-notice")
        expect(q.get_by_role("heading", name="Someone used your recovery sheet")).to_be_focused()
        axe(q, "notice-waiting")
        box.get_by_role("button", name="Stop it").click()
        expect(box).to_contain_text("that sheet no longer works")
        axe(q, "notice-stopped")
        box.get_by_role("button", name="Make a new sheet").click()
        expect(q).to_have_url(re.compile(r"/app/account$"))
        expect(q.get_by_test_id("recovery-notice")).to_have_count(0)
        expect(q.get_by_test_id("sheet-maker")).to_be_visible()
        q.reload()
        expect(q.get_by_test_id("recovery-sheet")).to_be_visible()
        expect(q.get_by_test_id("sheet-maker")).to_have_count(0)
        thief = page(); alone(thief, m, key)
        expect(thief.get_by_text("That didn't match.")).to_be_visible()

    step("CC-699 A session that was open sees it on any page and stops it", open_session)

    def signing_in():
        m = member("guardian"); key = sheet(m)
        alone(page(), m, key)
        q = page(320, "dark")
        sign_in(q, m)
        box = q.get_by_test_id("recovery-notice")
        expect(box).to_contain_text("We stopped it on")
        axe(q, "notice-320-dark")
        box.get_by_role("button", name="Change my password").click()
        expect(q.get_by_label("Current password")).to_be_focused()
        q.get_by_label("Current password").fill(PW)
        new_password(q, NEW_PW, "Change password")
        expect(q.get_by_test_id("ways-in")).to_be_visible()
        fresh(q, "/app/account")
        expect(q.get_by_test_id("recovery-sheet")).to_be_visible()
        expect(q.get_by_test_id("recovery-notice")).to_have_count(0)  # said once

    step("CC-699 Signing in stops it by itself and says so once", signing_in)

    # ---------- CC-700: undoing it ----------
    def undo():
        m = member("guardian"); key = sheet(m, 3)
        thief = page(); alone(thief, m, key)
        expect(thief.get_by_test_id("sheet-waiting")).to_be_visible()
        thief.wait_for_timeout(3500)
        alone(thief, m, key)
        new_password(thief, NEW_PW, "Save and sign in")
        expect(thief).to_have_url(re.compile(r"/app/two-step$"))
        their = Authenticator(post(thief, "/api/auth/mfa/enrol/start", {})["secret"])
        post(thief, "/api/auth/mfa/enrol/confirm", {"code": their.code()})
        expect(account(thief).get_by_test_id("undo-open")).to_contain_text("This can't be switched off here.")

        q = page()
        q.get_by_role("link", name="Forgot your password?").click()
        q.get_by_role("link", name="Someone else used my sheet").click()
        axe(q, "undo")
        q.get_by_label("Email").fill(m["email"]); q.get_by_label("The password you used before").fill(PW)
        q.get_by_label("6-digit code").fill(m["app"].wrong_code())
        q.get_by_role("button", name="Check").click()
        expect(q.get_by_text("That didn't match a recovery we can undo.")).to_be_visible()
        q.get_by_label("The password you used before").fill(PW)
        q.get_by_label("6-digit code").fill(m["app"].code())
        q.get_by_role("button", name="Check").click()
        expect(q.get_by_role("heading", name="Undo the recovery?")).to_be_focused()
        axe(q, "undo-found")
        new_password(q, UNDO_PW, "Undo the recovery")
        expect(q).to_have_url(re.compile(r"/app/account$"))
        expect(q.get_by_text("On · authenticator app")).to_be_visible()
        assert thief.evaluate("fetch('/api/auth/me').then(r => r.status)") == 401
        again = page(); sign_in(again, m, UNDO_PW)
        expect(again).to_have_url(re.compile(r"/app/join/guardian$"))  # signed in, to the set-up step this made-up profile never finished

    step("CC-700 The old password and app undo a recovery someone else made", undo)

    # ---------- Passkeys, with a pretend one built into the browser ----------
    def device(q):
        cdp = q.context.new_cdp_session(q)
        cdp.send("WebAuthn.enable")
        cdp.send("WebAuthn.addVirtualAuthenticator", {"options": {"protocol": "ctap2", "transport": "internal", "hasResidentKey": True, "hasUserVerification": True, "isUserVerified": True, "automaticPresenceSimulation": True}})

    def forgot_with_passkey():
        m = member("elder"); q = m["q"]; device(q)
        account(q)
        q.get_by_role("button", name="Add a passkey on this device").click()
        expect(q.get_by_test_id("passkey-row")).to_have_count(1)
        q.get_by_role("button", name="Change password").click()
        q.get_by_role("button", name="I forgot my current password").click()
        expect(q.get_by_label("Current password")).to_have_count(0)
        new_password(q, NEW_PW, "Change password")
        ways = q.get_by_test_id("ways-in")
        expect(ways).to_contain_text("Remove any you don't know.")
        axe(q, "ways-in")
        expect(ways.get_by_role("button", name=re.compile("^Remove the passkey"))).to_have_count(1)
        ways.get_by_role("button", name="They're all mine").click()
        other = page(); sign_in(other, m, NEW_PW)
        expect(other).to_have_url(re.compile(r"/app/(account|join/elder)$"))

    step("CC-701, CC-702 A passkey stands in for a forgotten password, and the other ways in are listed after", forgot_with_passkey)

    def proof_first():
        m = member("elder"); q = m["q"]; device(q)
        # The server asks once the sign-in is 10 minutes old (its own tests move the clock). Here its answer says so.
        q.route("**/api/me/passkeys", lambda r: r.fulfill(json={"passkeys": [], "askProof": True, "proof": ["password"]}) if r.request.method == "GET" else r.continue_())
        account(q)
        q.get_by_role("button", name="Add a passkey on this device").click()
        form = q.get_by_test_id("proof-form")
        expect(form).to_contain_text("You signed in a while ago, so show us it's still you before a new passkey is added.")
        expect(form.get_by_label("Your password")).to_be_focused()
        axe(q, "passkey-proof")
        with q.expect_request("**/api/me/passkeys/options") as sent:
            form.get_by_label("Your password").fill(PW)
            form.get_by_role("button", name="Add the passkey").click()
        assert sent.value.post_data_json == {"proof": {"password": PW}}
        expect(q.get_by_test_id("passkey-row")).to_have_count(1)

    step("CC-702 Adding a passkey later on asks for proof first", proof_first)

    def undo_with_passkey():
        m = member("elder"); q = m["q"]; device(q)
        panel = account(q)
        q.get_by_role("button", name="Add a passkey on this device").click()
        expect(q.get_by_test_id("passkey-row")).to_have_count(1)
        panel = account(q)
        panel.get_by_role("button", name="Make a recovery sheet").click()
        panel.get_by_role("radio", name=re.compile("^3 days")).check()
        panel.get_by_role("button", name="Make my sheet with my passkey").click()
        q.get_by_test_id("sheet-key").wait_for()
        key = "-".join(q.get_by_test_id("sheet-key").locator("span").all_inner_texts())
        thief = page(); alone(thief, m, key)
        expect(thief.get_by_test_id("sheet-waiting")).to_be_visible()
        thief.wait_for_timeout(3500)
        alone(thief, m, key)
        new_password(thief, NEW_PW, "Save and sign in")
        expect(thief).to_have_url(re.compile(r"/app/account$"))
        fresh(q, "/app/login")
        q.get_by_role("button", name="Sign in with a passkey").click()
        expect(q.get_by_role("heading", name="Undo the recovery?")).to_be_visible()
        new_password(q, UNDO_PW, "Undo the recovery")
        expect(q).to_have_url(re.compile(r"/app/account$"))
        expect(q.get_by_test_id("passkey-row")).to_have_count(1)

    step("CC-700 An old passkey used at sign-in undoes a recovery instead of signing in", undo_with_passkey)

    # ---------- CC-696: Elder's home ----------
    def elder_home():
        m = member("elder"); q = m["q"]
        account(q)
        q.get_by_role("button", name=re.compile("^Explore the elder app")).click()
        card = q.get_by_test_id("sheet-offer")
        expect(card).to_be_visible()
        axe(q, "elder-home-tour")  # the first-run tour is over it
        q.get_by_role("dialog").get_by_role("button", name="Skip", exact=True).click()
        expect(q.get_by_role("dialog")).to_have_count(0)
        expect(q.get_by_role("link", name="SOS. Get help now")).to_be_visible()
        card.scroll_into_view_if_needed()
        axe(q, "elder-home")
        card.get_by_role("button", name="Not now").click()
        expect(card).to_have_count(0)
        q.reload()
        expect(q.get_by_role("link", name="SOS. Get help now")).to_be_visible()
        q.wait_for_timeout(800)
        expect(card).to_have_count(0)
        q.evaluate("localStorage.setItem('circle-care-sheet-offer', String(Date.now() - 8 * 86400000))")
        q.reload()
        card.get_by_role("button", name="Make my sheet").click()
        expect(q).to_have_url(re.compile(r"/app/account$"))
        expect(q.get_by_test_id("sheet-maker")).to_be_visible()

    step("CC-696 Elder's home offers the sheet, and Not now puts it off for a week", elder_home)

    # ---------- CC-703: every size ----------
    def pages(width, scheme):
        def run():
            q = page(width, scheme)
            for path, title in (("/app/recover-with-sheet", "Use my recovery sheet"), ("/app/undo-recovery", "Someone else used my sheet"), ("/app/forgot-password", "Forgot your password?")):
                fresh(q, path)
                expect(q.get_by_role("heading", name=title)).to_be_visible()
                axe(q, f"{path.rsplit('/', 1)[1]}-{width}-{scheme}")
        return run

    for size in [(320, "light"), (390, "dark"), (1280, "light"), (1280, "dark")]:
        step(f"CC-703 {size[0]}px, {size[1]}: the locked-out pages fit and pass the accessibility check", pages(*size))

    b.close()

if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
