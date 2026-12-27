"""Sprint 68: a forgotten password (CC-693) and a lost phone (CC-694) while Circle Care sends no email.

Both say so, offer no link, and list only what works today. Checked on phones and a laptop, in light and dark mode, and with
Español picked on the homepage (every page but the homepage is in English). With a provider connected the emailed-link steps
come back: here for the password page, and in sprint21.py for the lost phone. The preview has no API, so a stand-in answers.
Every person is a dummy profile. Exits with 1 if any scenario fails or the page throws, so CI can gate on it. Screenshots go
to tests/e2e/out/.
"""
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
AXE = os.path.join(HERE, "..", "..", "node_modules", "axe-core", "axe.min.js")
WCAG = "{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}"
B = os.environ.get("E2E_BASE", "http://127.0.0.1:4173") + "/#"
SIZES = [(320, "light", "en"), (390, "dark", "en"), (390, "light", "es"), (1280, "light", "en"), (1280, "dark", "es")]
# Words that would leave someone waiting for an email.
PROMISE = re.compile(r"send reset link|email me a link|check your email|spam folder|we'll send|we've (sent|emailed)", re.I)

errs, results = [], []


def step(name, fn):
    try:
        fn(); results.append(f"PASS  {name}")
    except Exception as e:
        results.append(f"FAIL  {name}: {' '.join(str(e).split())[:500]}")
    print(results[-1], flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

    def page(width, scheme="light", lang="en", email=False):
        c = b.new_context(viewport={"width": width, "height": 844}, color_scheme=scheme, bypass_csp=True)  # so axe can be injected
        config = {"env": "staging", "testData": True, "paymentProvider": "simulated", "achFeeCents": 0, "emailDelivery": email}
        c.route("**/api/config", lambda r: r.fulfill(json=config))
        c.route("**/api/me", lambda r: r.fulfill(status=401, json={"error": "Please sign in.", "code": "signed_out"}))
        c.route("**/api/auth/signin", lambda r: r.fulfill(json={"mfaRequired": True, "challenge": "ch-1", "expiresInSeconds": 300}))
        c.add_init_script(f"localStorage.setItem('cc-home-lang', '{lang}')")
        q = c.new_page()
        q.on("pageerror", lambda e: errs.append(str(e)))
        return c, q

    def check(q, label):
        """No promise of an email, nothing past the window's edge, and no accessibility problems."""
        said = q.locator("main").inner_text()
        assert not PROMISE.search(said), f"{label} still promises an email: {PROMISE.search(said).group(0)}"
        expect(q.locator("html")).to_have_attribute("lang", "en")
        wide = q.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        assert wide[0] <= wide[1], f"{label} is wider than its window: {wide}"
        q.wait_for_timeout(400)
        q.add_script_tag(path=AXE)
        v = q.evaluate(f"axe.run(document, {WCAG}).then(r => r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.target.join(' ')).join(' | ')))")
        assert not v, f"{label} has accessibility problems: {v}"
        q.screenshot(path=f"{OUT}/s68-{label}.png", full_page=True)

    def lost_phone(q):
        q.goto(B + "/app/login")
        q.get_by_label("Email").fill("guardian@example.com")
        q.get_by_label("Password").fill("a long test password")
        q.get_by_role("button", name="Sign in", exact=True).click()
        q.get_by_role("button", name="Lost your phone and your recovery codes?").click()

    def password_page(width, scheme, lang):
        def run():
            c, q = page(width, scheme, lang)
            q.goto(B + "/app/login")
            q.get_by_role("link", name="Forgot your password?").click()
            expect(q.get_by_role("heading", name="Forgot your password?")).to_be_visible()
            expect(q.get_by_text("Circle Care doesn't send email yet, so we can't send you a link to choose a new password.")).to_be_visible()
            expect(q.get_by_text("Look for a saved password")).to_be_visible()
            expect(q.get_by_role("textbox")).to_have_count(0)
            check(q, f"password-{width}-{scheme}-{lang}")
            c.close()
        return run

    def phone_step(width, scheme, lang):
        def run():
            c, q = page(width, scheme, lang)
            lost_phone(q)
            expect(q.get_by_role("heading", name="Lost your phone and your recovery codes?")).to_be_focused()
            expect(q.get_by_text("Circle Care doesn't send email yet, so we can't send the link that resets two-step sign-in.")).to_be_visible()
            check(q, f"phone-{width}-{scheme}-{lang}")
            c.close()
        return run

    for s in SIZES:
        step(f"CC-693 {s[0]}px, {s[1]}, homepage in {s[2]}: the password page sends nobody to wait for an email", password_page(*s))
        step(f"CC-694 {s[0]}px, {s[1]}, homepage in {s[2]}: the lost-phone step doesn't either", phone_step(*s))

    def password_ways_out():
        c, q = page(390)
        for name, url in (("Back to sign in", r"/app/login$"), ("start a new account", r"/app/join$"), ("Try the demo, no account needed", r"/app$")):
            q.goto(B + "/app/forgot-password")
            q.get_by_role("link", name=name).click()
            expect(q).to_have_url(re.compile(url))
        q.goto(B + "/app/reset-password")
        expect(q.get_by_test_id("no-reset-email")).to_be_visible()
        expect(q.get_by_role("link", name="Ask for a new link")).to_have_count(0)
        c.close()

    step("CC-693 Every way out leads somewhere, and an old reset link opens the same page", password_ways_out)

    def phone_ways_out():
        c, q = page(390)
        lost_phone(q)
        q.get_by_role("button", name="Enter a recovery code").click()
        expect(q.get_by_label("Recovery code")).to_be_focused()
        q.get_by_role("button", name="Lost your phone and your recovery codes?").click()
        q.get_by_role("button", name="Enter a code from my app").click()
        expect(q.get_by_label("6-digit code")).to_be_focused()
        q.get_by_role("button", name="Lost your phone and your recovery codes?").click()
        q.get_by_role("button", name="Back to sign in").click()
        expect(q.get_by_role("link", name="Forgot your password?")).to_be_visible()
        expect(q.get_by_role("alert")).to_have_count(0)
        c.close()

    step("CC-694 Recovery code, app code and Back to sign in each go there", phone_ways_out)

    def with_email():
        c, q = page(390, email=True)
        q.goto(B + "/app/forgot-password")
        expect(q.get_by_role("button", name="Send reset link")).to_be_visible()
        expect(q.get_by_test_id("no-reset-email")).to_have_count(0)
        c.close()

    step("CC-693 With an email provider connected, the page asks for an email again", with_email)
    b.close()

if errs:
    print("\nPage errors:", *errs[:10], sep="\n  ")
sys.exit(1 if errs or any(r.startswith("FAIL") for r in results) else 0)
