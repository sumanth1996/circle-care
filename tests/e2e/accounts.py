"""End-to-end tests for Sprint 11 — Accounts, Identity & Payments (CC-172 – CC-190),
plus two-step sign-in (CC-200), sign out everywhere, password change and reset (CC-201), and the
sign-in page's message after sign out everywhere or an expired session (CC-313). Runs in the Browser
tests workflow on every pull request since Sprint 37.

Runs against the real server (API + PostgreSQL/PGlite), not the static preview:

    npm run build && APP_ENV=test PORT=4180 npx tsx server/index.ts &   # test env: in-memory DB, no rate limits
    E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/accounts.py

Set SHOTS=1 to also save wiki screenshots.
"""
import io, os, re, sys, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from totp_helper import Authenticator  # standard library only

ROOT = os.environ.get("E2E_BASE", "http://127.0.0.1:4180")
B = ROOT + "/#"
OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
SHOTS = os.environ.get("SHOTS") == "1"
SHOT_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "docs", "wiki", "assets", "screens")
RUN = str(int(time.time()))[-6:]
import random
def test_ssn():  # unique per run: SSNs can't be reused across accounts
    return f"9{random.randint(10, 99)}-{random.randint(10, 49)}-{random.randint(1000, 9999)}"
G_SSN, E_SSN = test_ssn(), test_ssn()
errs, results = [], []

def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}"); print(results[-1], flush=True)
    except Exception as e:
        try: pg.screenshot(path=f"{OUT}/acct-fail-{len(results)}.png", full_page=True)
        except Exception: pass
        results.append(f"FAIL  {name}: {(str(e).splitlines() or [type(e).__name__])[0][:300]}"); print(results[-1], flush=True)
        print("      " + str(e)[:800].replace("\n", "\n      "), flush=True)  # the locator and call log, to see what was missing

def shot(name):
    if not SHOTS: return
    try: pg.locator(".toast").wait_for(state="hidden", timeout=4000)  # a toast fades after 2.6 s; keep it out of the picture
    except Exception: pass
    png = pg.screenshot(full_page=True)
    Image.open(io.BytesIO(png)).convert("RGB").save(os.path.join(SHOT_DIR, f"{name}.webp"), "WEBP", quality=82)

def photo_file():
    path = os.path.join(OUT, "portrait.png")
    im = Image.new("RGB", (900, 700), (238, 226, 214))
    d = ImageDraw.Draw(im)
    d.ellipse((300, 140, 600, 440), fill=(196, 150, 120)); d.rectangle((250, 470, 650, 700), fill=(90, 110, 170))
    im.save(path)
    return path

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Los_Angeles")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "unsplash" not in m.text and "Failed to load resource" not in m.text else None)

    guardian = {"first": "Test", "last": "Guardian", "phone": "(415) 555-0142", "email": f"guardian.{RUN}@example.com", "pw": "blue-heron-sunrise-42"}
    NEW_PW = "copper-kettle-meadow-77"
    app = {}  # the guardian's authenticator app and recovery codes, filled in at set-up

    def enter_code(page, code):
        expect(page.get_by_role("heading", name="Enter your sign-in code")).to_be_visible()
        page.get_by_label("6-digit code").fill(code)
        page.get_by_role("button", name="Sign in").click()

    def sign_in(page, email, pw):
        page.goto(B + "/app/login")
        page.get_by_label("Email").fill(email)
        page.get_by_label("Password").fill(pw)
        page.get_by_role("button", name="Sign in").click()
        enter_code(page, app["auth"].code())
        expect(page).to_have_url(re.compile(r"/app/account$"))

    def no_horizontal_scroll():
        w = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert w <= 1, f"page scrolls sideways by {w}px"

    # CC-172
    def role_picker():
        pg.goto(B + "/")
        pg.get_by_role("link", name="Get started").first.click()
        expect(pg).to_have_url(re.compile(r"/app/join$"))
        for name in ["I'm the elder", "I'm a caregiver", "I'm the legal guardian"]:
            expect(pg.get_by_role("button", name=re.compile(name))).to_be_visible()
        expect(pg.get_by_role("link", name="Sign in")).to_be_visible()
        expect(pg.get_by_role("link", name="Explore the demo instead")).to_be_visible()
        no_horizontal_scroll()
        shot("account-role-picker")
        pg.get_by_role("button", name=re.compile("I'm a caregiver")).click()
        expect(pg.get_by_role("heading", name="Create your account")).to_be_visible()
        pg.get_by_label("First name").fill("Test")
        pg.get_by_role("link", name="Change role").click()
        pg.get_by_role("button", name=re.compile("I'm the legal guardian")).click()
        expect(pg.get_by_label("First name")).to_have_value("Test")
        expect(pg.get_by_role("list", name=re.compile("Step 1 of 5"))).to_be_visible()

    # CC-173
    def account_step_validation():
        pg.get_by_label("Last name").fill(guardian["last"])
        pg.get_by_label("Contact number").fill("555-01")
        pg.get_by_label("Email").fill(guardian["email"])
        pg.get_by_label("Password", exact=True).fill("password1234")
        pg.get_by_label("Confirm password").fill("password1234")
        pg.get_by_role("button", name="Create account").click()
        expect(pg.get_by_text("Enter a 10-digit US phone number")).to_be_visible()
        expect(pg.get_by_label("Contact number")).to_be_focused()
        expect(pg.locator(".pw-rules li").filter(has_text="Isn't a common password")).not_to_have_class("ok")
        expect(pg.get_by_text("Please agree to the Terms and Privacy Notice to continue")).to_be_visible()

    def account_step_success():
        pg.get_by_label("Contact number").fill(guardian["phone"])
        pg.get_by_label("Password", exact=True).fill(guardian["pw"])
        pg.get_by_label("Confirm password").fill(guardian["pw"])
        expect(pg.locator(".pw-rules li.ok")).to_have_count(3)
        pg.get_by_role("checkbox").check()
        shot("account-create")
        pg.get_by_role("button", name="Create account").click()
        expect(pg.get_by_role("heading", name="Set up two-step sign-in", level=1)).to_be_visible()
        expect(pg.get_by_role("list", name=re.compile("Step 2 of 5"))).to_be_visible()

    # CC-200: guardians set up an authenticator app before anything else
    def two_step_setup():
        r = pg.request.get(ROOT + "/api/me")
        assert r.status == 403 and r.json().get("code") == "mfa_enrolment_required", r.status
        pg.get_by_role("button", name="Set up two-step sign-in").click()
        groups = pg.locator(".key-groups span")
        expect(groups.first).to_be_visible()
        secret = "".join(groups.all_inner_texts())
        assert re.fullmatch(r"[A-Z2-7]{32}", secret), secret
        uri = pg.locator("code.otpauth-uri").text_content()  # inside a closed <details>, so not inner_text
        assert uri.startswith("otpauth://totp/") and f"secret={secret}" in uri, uri
        app["auth"] = Authenticator(secret)
        # CC-613: the code to scan is there, drawn on this device, square and big enough for a camera
        qr = pg.get_by_role("img", name=re.compile("^Setup code to scan"))
        expect(qr).to_be_visible()
        box = qr.bounding_box()
        assert box["width"] >= 180 and abs(box["width"] - box["height"]) < 2, box
        no_horizontal_scroll()
        pg.get_by_label("6-digit code").fill(app["auth"].wrong_code())
        pg.get_by_role("button", name="Turn on two-step sign-in").click()
        expect(pg.get_by_text("That code didn't match. Check your authenticator app and try again.")).to_be_visible()
        pg.get_by_label("6-digit code").fill(app["auth"].code())
        pg.get_by_role("button", name="Turn on two-step sign-in").click()
        expect(pg.get_by_role("heading", name="Save your recovery codes")).to_be_focused()
        codes = pg.get_by_role("list", name="Recovery codes").locator("li").all_inner_texts()
        assert len(codes) == 10 and all(re.fullmatch(r"[a-z2-7]{5}-[a-z2-7]{5}", c.strip()) for c in codes), codes
        app["codes"] = [c.strip() for c in codes]
        shot("account-two-step")
        expect(pg.get_by_role("button", name="Continue")).to_be_disabled()
        pg.get_by_label("I've saved my recovery codes somewhere safe").check()
        pg.get_by_role("button", name="Continue").click()
        # Sprint 69, CC-696: the recovery sheet is offered next. sprint69.py makes one; here it's put off.
        expect(pg.get_by_role("heading", name="Make a recovery sheet")).to_be_focused()
        pg.get_by_role("button", name="Not now").click()
        expect(pg.get_by_role("heading", name="Verify your identity")).to_be_visible()
        assert secret not in pg.content()

    # CC-180 / CC-182
    def identity_step():
        expect(pg.get_by_text("Test environment — use test data only.")).to_be_visible()
        ssn = pg.get_by_label("Social Security number", exact=True)
        expect(ssn).to_have_attribute("type", "password")
        ssn.fill("212551234")
        expect(ssn).to_have_value("212-55-1234")
        pg.get_by_role("button", name="Continue").click()
        expect(pg.get_by_text(re.compile("This is a test environment. Use a test SSN that starts with 9"))).to_be_visible()
        ssn.fill(G_SSN)
        pg.get_by_role("button", name="Show Social Security number").click()
        expect(ssn).to_have_attribute("type", "text")
        shot("account-identity")
        pg.get_by_role("button", name="Continue").click()
        expect(pg.get_by_role("heading", name="Add a photo")).to_be_visible()
        assert G_SSN not in pg.content() and G_SSN.replace("-", "") not in pg.content()

    # CC-179
    def photo_step():
        pg.locator('input[type="file"]').set_input_files(photo_file())
        expect(pg.get_by_role("img", name="Preview of your new photo")).to_be_visible()
        shot("account-photo")
        pg.get_by_role("button", name="Save photo").click()
        expect(pg.get_by_role("heading", name="Add your bank account")).to_be_visible()

    # CC-186
    def bank_step():
        pg.get_by_label("Bank name").fill("Bank of America")
        pg.get_by_label("Routing number").fill("021000021")
        pg.get_by_label("Account number", exact=True).fill("000123456789")
        pg.get_by_label("Confirm account number").fill("000123456789")
        pg.get_by_role("button", name="Save and finish").click()
        expect(pg.get_by_text(re.compile("Use the test routing number 110000000"))).to_be_visible()
        pg.get_by_label("Routing number").fill("110000000")
        pg.get_by_label("Confirm account number").fill("000123456780")
        pg.get_by_role("button", name="Save and finish").click()
        expect(pg.get_by_text("Account numbers don't match")).to_be_visible()
        pg.get_by_label("Confirm account number").fill("000123456789")
        shot("account-bank")
        pg.get_by_role("button", name="Save and finish").click()
        expect(pg).to_have_url(re.compile(r"/app/account$"))

    # CC-176 – CC-178, CC-181
    def my_account():
        expect(pg.get_by_role("heading", name="Test Guardian", level=1)).to_be_visible()
        expect(pg.get_by_text("Profile complete")).to_be_visible()
        expect(pg.get_by_role("img", name="Test Guardian").first).to_be_visible()
        expect(pg.get_by_label("Social Security number ending in " + " ".join(G_SSN[-4:]))).to_have_text("•••-••-" + G_SSN[-4:])
        bank = pg.locator(".pm-card").filter(has_text="Bank of America")
        expect(bank).to_contain_text("•••• 6789")
        expect(bank).to_contain_text("No platform fee")
        assert "000123456789" not in pg.content()
        no_horizontal_scroll()

    # CC-187 / CC-188
    def cards():
        pg.get_by_role("button", name="Add a card").click()
        pg.get_by_label("Card number").fill("4111 1111 1111 1111")
        pg.get_by_label("Expiry (MM/YY)").fill("1230")
        pg.get_by_label("Security code").fill("123")
        pg.get_by_label("Billing ZIP").fill("94114")
        pg.get_by_role("button", name="Add card").click()
        expect(pg.get_by_text(re.compile("Use one of the test cards"))).to_be_visible()
        pg.get_by_label("Card number").fill("4242424242424242")
        expect(pg.get_by_label("Card number")).to_have_value("4242 4242 4242 4242")
        pg.get_by_role("button", name="Add card").click()
        expect(pg.locator(".pm-card").filter(has_text="•••• 4242")).to_contain_text("Primary")
        pg.get_by_role("button", name="Add a card").click()
        pg.get_by_label("Card number").fill("5200828282828210")
        pg.get_by_label("Expiry (MM/YY)").fill("0929")
        pg.get_by_label("Security code").fill("321")
        pg.get_by_label("Billing ZIP").fill("94110")
        pg.get_by_label("Make this my primary payment method").check()
        pg.get_by_role("button", name="Add card").click()
        mc = pg.locator(".pm-card").filter(has_text="•••• 8210")
        expect(mc).to_contain_text("Primary")
        expect(mc).to_contain_text("debit")
        expect(pg.locator(".pm-card").filter(has_text="•••• 4242")).not_to_contain_text("Primary")
        shot("account-payments")
        pg.get_by_role("button", name="Remove Mastercard ending 8210").click()
        pg.get_by_role("button", name="Remove", exact=True).click()
        expect(pg.get_by_text(re.compile("Visa •••• 4242 is now primary"))).to_be_visible()
        expect(pg.locator(".pm-card").filter(has_text="•••• 4242")).to_contain_text("Primary")

    # CC-185
    def activity():
        pg.reload()
        act = pg.locator(".activity")
        expect(act).to_contain_text("Bank account ending 6789 added")
        expect(act).to_contain_text(f"Social Security number ending {G_SSN[-4:]} added")
        expect(act).to_contain_text("Visa ending 4242 added")
        expect(act).to_contain_text("Profile photo updated")
        shot("account-overview")

    # CC-176 edit profile
    def edit_profile():
        pg.get_by_label("First name").fill("Tess")
        pg.get_by_role("button", name="Save changes").click()
        expect(pg.get_by_role("heading", name="Tess Guardian", level=1)).to_be_visible()
        pg.get_by_label("First name").fill("Test")
        pg.get_by_role("button", name="Save changes").click()
        expect(pg.get_by_role("heading", name="Test Guardian", level=1)).to_be_visible()

    # CC-174 / CC-175
    def sign_out_in():
        pg.get_by_role("button", name="Sign out", exact=True).click()
        expect(pg).to_have_url(B + "/")
        pg.goto(B + "/app/login")
        pg.get_by_label("Email").fill(guardian["email"])
        pg.get_by_label("Password").fill("not-my-password-1")
        pg.get_by_role("button", name="Sign in").click()
        expect(pg.get_by_text("Email or password is incorrect.")).to_be_visible()
        shot("account-signin")
        pg.get_by_label("Password").fill(guardian["pw"])
        pg.get_by_role("button", name="Sign in").click()
        # CC-200: the password alone starts no session
        enter_code(pg, app["auth"].wrong_code())
        expect(pg.get_by_text("That code didn't match. Check your authenticator app and try again.")).to_be_visible()
        r = pg.request.get(ROOT + "/api/me")
        assert r.status == 401, r.status
        shot("account-signin-code")
        pg.get_by_label("6-digit code").fill(app["auth"].code())
        pg.get_by_role("button", name="Sign in").click()
        expect(pg).to_have_url(re.compile(r"/app/account$"))
        expect(pg.get_by_role("link", name="My account")).to_have_count(0)  # account page has its own header
        expect(pg.get_by_text("On · authenticator app")).to_be_visible()

    # CC-200: a recovery code works once, on another device
    def recovery_code():
        c5 = b.new_context(viewport={"width": 390, "height": 844}); p5 = c5.new_page()
        app["other"] = (c5, p5)
        p5.goto(B + "/app/login")
        p5.get_by_label("Email").fill(guardian["email"])
        p5.get_by_label("Password").fill(guardian["pw"])
        p5.get_by_role("button", name="Sign in").click()
        expect(p5.get_by_role("heading", name="Enter your sign-in code")).to_be_visible()
        p5.get_by_role("button", name="Use a recovery code instead").click()
        expect(p5.get_by_label("Recovery code")).to_be_focused()
        p5.get_by_label("Recovery code").fill(app["codes"][0])
        p5.get_by_role("button", name="Sign in").click()
        expect(p5).to_have_url(re.compile(r"/app/account$"))
        expect(p5.get_by_text("Signed in. You have 9 recovery codes left.")).to_be_visible()

    # CC-614: how many are left in My account, and ten new ones for a code from the app; a wrong code changes nothing
    def new_recovery_codes():
        pg.reload()
        expect(pg.get_by_text("9 of 10 left")).to_be_visible()
        pg.get_by_role("button", name="Make new recovery codes").click()
        box = pg.get_by_label("6-digit code")
        expect(box).to_be_focused()
        box.fill(app["auth"].wrong_code())
        pg.get_by_role("button", name="Show new codes").click()
        expect(pg.get_by_text("That code didn't match. Check your authenticator app and try again.")).to_be_visible()
        expect(pg.get_by_text("9 of 10 left")).to_be_visible()
        box.fill(app["auth"].code())
        pg.get_by_role("button", name="Show new codes").click()
        expect(pg.get_by_role("heading", name="Save your new recovery codes")).to_be_focused()
        fresh = [c.strip() for c in pg.get_by_role("list", name="Recovery codes").locator("li").all_inner_texts()]
        assert len(fresh) == 10 and not set(fresh) & set(app["codes"]), fresh
        no_horizontal_scroll()
        app["codes"] = fresh
        pg.get_by_role("button", name="I've saved them").click()
        expect(pg.get_by_text("10 of 10 left")).to_be_visible()
        assert fresh[0] not in pg.content()

    # CC-201: change password ends the other device's session, keeps this one
    def change_password():
        pg.get_by_role("button", name="Change password").click()
        pg.get_by_label("Current password").fill("not-my-password-1")
        pg.get_by_label("New password", exact=True).fill(NEW_PW)
        pg.get_by_label("Confirm new password").fill(NEW_PW)
        pg.get_by_role("button", name="Change password").click()
        expect(pg.get_by_text("That isn't your current password.")).to_be_visible()
        expect(pg.get_by_label("Current password")).to_be_focused()
        pg.get_by_label("Current password").fill(guardian["pw"])
        shot("account-change-password")
        pg.get_by_role("button", name="Change password").click()
        expect(pg.get_by_text("Password changed. 1 other device was signed out.")).to_be_visible()
        guardian["pw"] = NEW_PW
        # Sprint 69, CC-702: what else opens the account is listed right after
        expect(pg.get_by_role("heading", name="Your password is changed. Are these all yours?")).to_be_focused()
        c5, p5 = app.pop("other")
        p5.reload()
        expect(p5).to_have_url(re.compile(r"/app/login"))
        c5.close()
        pg.reload()
        expect(pg.get_by_role("heading", name="Test Guardian", level=1)).to_be_visible()

    # CC-201: sign out everywhere, then back in with the new password
    def sign_out_everywhere():
        pg.get_by_role("button", name="Sign out everywhere").click()
        expect(pg.get_by_text(re.compile("Sign out on every device, including this one"))).to_be_visible()
        pg.get_by_role("button", name="Sign out everywhere").click()
        expect(pg).to_have_url(re.compile(r"/app/login\?everywhere=1"))
        expect(pg.get_by_text("You've been signed out on every device.")).to_be_visible()
        sign_in(pg, guardian["email"], guardian["pw"])

    # CC-201, CC-693: no email goes out here, so the page and the server say so, in the same words for any email; a bad link is refused
    def forgot_password():
        c6 = b.new_context(viewport={"width": 390, "height": 844}); p6 = c6.new_page()
        p6.goto(B + "/app/login")
        p6.get_by_role("link", name="Forgot your password?").click()
        expect(p6.get_by_role("heading", name="Forgot your password?")).to_be_visible()
        expect(p6.get_by_text("Circle Care doesn't send email yet, so we can't send you a link to choose a new password.")).to_be_visible()
        expect(p6.get_by_role("textbox")).to_have_count(0)
        shot("account-forgot-password")
        replies = [p6.evaluate("""(email) => fetch('/api/auth/password-reset/request', {method: 'POST', body: JSON.stringify({email}),
            headers: {'Content-Type': 'application/json', 'X-Requested-With': 'circle-care'}}).then((r) => r.text())""", email)
            for email in [guardian["email"], f"nobody.{RUN}@example.com"]]
        assert replies[0] == replies[1] and "no reset link was sent" in replies[0], replies
        p6.goto(B + "/app/reset-password?token=" + "x" * 43)
        expect(p6).to_have_url(re.compile(r"/app/reset-password$"))  # the token leaves the address bar
        p6.get_by_label("New password", exact=True).fill("river-stones-and-fern-5")
        p6.get_by_label("Confirm new password").fill("river-stones-and-fern-5")
        p6.get_by_role("button", name="Reset password").click()
        expect(p6.get_by_test_id("no-reset-email")).to_be_visible()  # a dead link offers no new one, since none can be sent
        expect(p6.get_by_role("link", name="Ask for a new link")).to_have_count(0)
        p6.goto(B + "/app/login")
        p6.get_by_label("Email").fill(guardian["email"])
        p6.get_by_label("Password").fill(guardian["pw"])
        p6.get_by_role("button", name="Sign in").click()
        expect(p6.get_by_role("heading", name="Enter your sign-in code")).to_be_visible()  # the password still works
        c6.close()

    def lockout():
        c2 = b.new_context(viewport={"width": 390, "height": 844}); p2 = c2.new_page()
        p2.goto(B + "/app/login")
        for _ in range(5):
            p2.get_by_label("Email").fill(guardian["email"])
            p2.get_by_label("Password").fill("wrong-password-123")
            p2.get_by_role("button", name="Sign in").click()
            p2.wait_for_timeout(250)
        expect(p2.get_by_text("Too many attempts. Try again in 15 minutes.")).to_be_visible()
        c2.close()

    # Elder: three steps, skip photo, no payments
    def elder_flow():
        c3 = b.new_context(viewport={"width": 390, "height": 844}); p3 = c3.new_page()
        p3.goto(B + "/app/join/elder")
        expect(p3.get_by_role("list", name=re.compile("Step 1 of 3"))).to_be_visible()
        p3.get_by_label("First name").fill("Test")
        p3.get_by_label("Last name").fill("Elder")
        p3.get_by_label("Contact number").fill("4155550117")
        p3.get_by_label("Email").fill(f"elder.{RUN}@example.com")
        p3.get_by_label("Password", exact=True).fill("garden-roses-in-june")
        p3.get_by_label("Confirm password").fill("garden-roses-in-june")
        p3.get_by_role("checkbox").check()
        p3.get_by_role("button", name="Create account").click()
        p3.get_by_label("Social Security number", exact=True).fill(E_SSN)
        p3.get_by_role("button", name="Continue").click()
        p3.get_by_role("button", name="Skip for now").click()
        expect(p3).to_have_url(re.compile(r"/app/account$"))
        expect(p3.get_by_text("Profile complete")).to_be_visible()
        expect(p3.get_by_role("heading", name="Payments")).to_have_count(0)
        expect(p3.get_by_role("img", name="Test Elder").first).to_have_text("TE")
        c3.close()

    # Duplicate email: generic message
    def duplicate_email():
        c4 = b.new_context(); p4 = c4.new_page()
        p4.goto(B + "/app/join/caregiver")
        p4.get_by_label("First name").fill("Test"); p4.get_by_label("Last name").fill("Caregiver")
        p4.get_by_label("Contact number").fill("4155550190"); p4.get_by_label("Email").fill(guardian["email"])
        p4.get_by_label("Password", exact=True).fill("kettle-and-compass-9"); p4.get_by_label("Confirm password").fill("kettle-and-compass-9")
        p4.get_by_role("checkbox").check(); p4.get_by_role("button", name="Create account").click()
        expect(p4.get_by_text("We couldn't create an account with these details. If you already have one, sign in.")).to_be_visible()
        c4.close()

    def welcome_links():
        pg.goto(B + "/app")
        expect(pg.get_by_role("link", name="Go to my account")).to_be_visible()

    # CC-313: the reason has to survive My account's own redirect to sign-in. An expired session takes
    # the same path as sign out everywhere; the server's 401 is what fires this event in real use.
    # Runs last and doesn't sign in again: the lockout step has paused sign-in for this account.
    def expired_session():
        pg.goto(B + "/app/account")
        expect(pg.get_by_role("heading", name="Test Guardian", level=1)).to_be_visible()
        ctx.clear_cookies()  # the server forgets this browser, as it does when a session runs out
        pg.evaluate("window.dispatchEvent(new Event('cc:session-expired'))")
        expect(pg).to_have_url(re.compile(r"/app/login\?expired=1$"))
        expect(pg.get_by_text("For your security we signed you out. Please sign in again.")).to_be_visible()
        # Opening sign-in another way afterwards shows no message: the reason isn't stuck to the page.
        pg.goto(B + "/")
        pg.goto(B + "/app/login")
        expect(pg.get_by_role("button", name="Sign in")).to_be_visible()
        expect(pg.get_by_text("For your security we signed you out")).to_have_count(0)
        expect(pg.get_by_text("You've been signed out on every device.")).to_have_count(0)

    for name, fn in [
        ("CC-172 role picker, change role keeps details", role_picker),
        ("CC-173 account step validation and focus", account_step_validation),
        ("CC-173 create guardian account", account_step_success),
        ("CC-200 guardian sets up two-step sign-in; nothing else works first", two_step_setup),
        ("CC-180/182 identity: real SSN blocked, test SSN saved, never in page", identity_step),
        ("CC-179 photo upload with preview", photo_step),
        ("CC-186 bank: real routing blocked, mismatch caught, saved", bank_step),
        ("CC-176-178/181 my account: complete, masked SSN, bank last four", my_account),
        ("CC-187/188 cards: test-only, primary, auto-promote on remove", cards),
        ("CC-185 recent activity", activity),
        ("CC-176 edit profile", edit_profile),
        ("CC-174/200 sign out, wrong password, password then code", sign_out_in),
        ("CC-200 recovery code on another device, once", recovery_code),
        ("CC-614 recovery codes left, and ten new ones for a code from the app", new_recovery_codes),
        ("CC-201 change password signs out other devices", change_password),
        ("CC-201 sign out everywhere", sign_out_everywhere),
        ("CC-201, CC-693 forgot password: says no email is sent, same reply, bad link refused", forgot_password),
        ("CC-175 lockout after 5 failures", lockout),
        ("CC-172/177 elder: 3 steps, skip photo, no payments", elder_flow),
        ("CC-173 duplicate email gives a generic message", duplicate_email),
        ("Welcome page links to my account", welcome_links),
        ("CC-313 an expired session on My account keeps its message", expired_session),
    ]:
        step(name, fn)

    b.close()

fails = [r for r in results if r.startswith("FAIL")]
print(f"\n{len(results) - len(fails)}/{len(results)} passed")
if errs: print("Console errors:", *errs[:10], sep="\n  ")
raise SystemExit(1 if fails or errs else 0)
