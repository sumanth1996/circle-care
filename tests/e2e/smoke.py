"""Sprint 46, CC-378: a read-only smoke check of a deployed Circle Care, in under 3 minutes.

    npm run smoke -- https://your-copy.example.com
    python tests/e2e/smoke.py https://your-copy.example.com     (the same)

Or on GitHub: Actions > Smoke check > Run workflow, with the address. It opens the address and checks, in order:

  1. the homepage draws, with its title and Try the demo;
  2. the guided demo starts on Elder's home with its coach card, and Exit tour ends it;
  3. dummy sign-in: Guardian signs in to the demo with the demo code (fictional profile, nothing leaves the browser);
  4. Elder's home, 5. Caregiver's home and 6. Guardian's home each draw.

It only reads: it never sends an SOS, marks a dose, submits a real account form or changes anything on the server. The
demo keeps its data in this test's own browser, which is thrown away at the end. On a failure it names the step and
the address, keeps a screenshot in tests/e2e/out/smoke-<step>.png and exits with 1. It also fails when the whole
check takes longer than 3 minutes.
"""
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright, expect

LIMIT_S = 180
OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
DEMO_CODE = "482913"  # the demo's fictional sign-in code, shown on the demo sign-in page


def base_from(argv):
    raw = (argv[1] if len(argv) > 1 else os.environ.get("SMOKE_BASE") or os.environ.get("E2E_BASE") or "").strip()
    if not re.match(r"^https?://[^\s/]+", raw):
        sys.exit("Give the address to check, such as: npm run smoke -- https://circle-care.example.com")
    return raw.rstrip("/")


def run(base):
    start = time.monotonic()
    results, failed = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="en-US")
        ctx.set_default_timeout(15000)
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        here = {"url": base}

        def go(path):
            here["url"] = f"{base}/#{path}"
            pg.goto(here["url"], wait_until="domcontentloaded")

        def step(n, name, fn):
            t = time.monotonic()
            try:
                fn()
                if errors:
                    raise AssertionError(f"the page threw: {errors[0][:200]}")
                results.append(f"PASS  {n}. {name} ({time.monotonic() - t:.1f}s)")
            except Exception as e:
                slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
                shot = os.path.join(OUT, f"smoke-{n}-{slug}.png")
                try:
                    pg.screenshot(path=shot, full_page=True)
                except Exception:
                    shot = "(no screenshot: the page didn't draw)"
                failed.append(n)
                results.append(f"FAIL  {n}. {name} at {pg.url or here['url']}: {str(e).splitlines()[0][:300]}\n      screenshot: {shot}")
            errors.clear()
            print(results[-1], flush=True)

        def homepage():
            go("/")
            expect(pg.get_by_role("heading", level=1).first).to_be_visible()
            expect(pg.get_by_role("link", name="Try the demo").first).to_be_visible()

        def guided_demo():
            go("/app")
            pg.get_by_role("button", name="Start the guided demo").click()
            expect(pg).to_have_url(re.compile(r"#/app/elder$"))
            coach = pg.get_by_role("dialog", name="Guided demo")
            expect(coach).to_be_visible()
            coach.get_by_role("button", name="Exit tour").click()
            expect(coach).to_be_hidden()

        def dummy_sign_in():
            go("/app/sign-in/guardian")
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill(DEMO_CODE)
            pg.get_by_role("button", name="Sign in").click()
            expect(pg).to_have_url(re.compile(r"#/app/guardian"))

        def home(persona, sign_in):
            def check():
                go(f"/app/sign-in/{persona}")
                sign_in()
                expect(pg).to_have_url(re.compile(rf"#/app/{persona}"))
                expect(pg.locator(".app-main").first).to_be_visible()
                expect(pg.locator(".app-main").first).not_to_be_empty()
            return check

        def elder_in():
            pg.get_by_role("button", name="Sign in with Face ID").click()

        def code_in():
            pg.get_by_role("button", name="Continue").click()
            pg.get_by_label("6-digit code").fill(DEMO_CODE)
            pg.get_by_role("button", name="Sign in").click()

        step(1, "Homepage", homepage)
        step(2, "Guided demo", guided_demo)
        step(3, "Dummy sign-in", dummy_sign_in)
        step(4, "Elder's home", home("elder", elder_in))
        step(5, "Caregiver's home", home("caregiver", code_in))
        step(6, "Guardian's home", home("guardian", code_in))
        b.close()

    took = time.monotonic() - start
    print(f"\nSmoke check of {base}: {6 - len(failed)} of 6 passed in {took:.0f}s.")
    if took > LIMIT_S:
        print(f"FAIL  it took {took:.0f}s, more than {LIMIT_S}s.")
        failed.append("time")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(f"### Smoke check of {base}\n\n" + "\n".join(f"- {r.splitlines()[0]}" for r in results) + f"\n\nTook {took:.0f}s.\n")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(run(base_from(sys.argv)))
