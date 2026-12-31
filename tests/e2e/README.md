# End-to-end and accessibility tests

Python + Playwright scripts that drive the production build like a person would.

```bash
npm run build && npx vite preview --port 4173 &
pip install playwright==1.49.1 && python -m playwright install chromium
python tests/e2e/e2e.py        # 30 scenarios across the website (including the Full Circle homepage) and all three personas
python tests/e2e/everyday.py   # CC-194: family chat and evening recap (7 scenarios)
python tests/e2e/calm.py       # Sprint 16: reminder count and snooze, reminder setting, all-clear (3 scenarios)
python tests/e2e/help.py       # Sprint 16: Help board post, claim, done, masked appointment, health hint (5 scenarios)
python tests/e2e/sprint17.py  # Sprint 17: ask for a hand, who did what, Coming Home, visit questions (6 scenarios)
python tests/e2e/sprint18.py  # Sprint 18: after-visit notes, next steps as tasks, who can write (5 scenarios)
python tests/e2e/sprint32.py  # Sprint 32: weekly break covered by family, steps on a care task, asking for and recording training (10 scenarios)
python tests/e2e/sprint38.py  # Sprint 38: disclaimers and photo credits are 12px fine print on every site page, the welcome screen, Larger text and 320px (6 scenarios)
python tests/e2e/sprint41_guardian.py  # Sprint 41: caregiver credentials and the shift block, document renewal dates, reminders and the Calendar entry (9 scenarios)
python tests/e2e/sprint41_caregiver.py  # Sprint 41: Caregiver asks the circle to cover a task; My hours, a missing check-out corrected, a week sent to Guardian (7 scenarios)
python tests/e2e/sprint41_elder.py  # Sprint 41: Elder practices spotting a scam, calls by voice, and weekly calls from Guardian or a family member
node scripts/check-bundle-size.mjs           # Sprint 41, CC-327: the homepage's first download against scripts/bundle-budget.json (after npm run build)
python tests/e2e/sprint41_platform.py  # Sprint 41: the page for unknown links, website pages that skip the app's screens, a deep link, Home on slow 4G (9 scenarios)
python tests/e2e/sprint41_longtext.py  # Sprint 41, CC-111: every a11y.py page with 40% longer text at 390px and 1280px, and main buttons at 200% text size
python tests/e2e/sprint44_logo.py  # Sprint 44: the logo draws in, turns on hover, focus and scroll, keeps turning only while a screen downloads, breathes on the privacy cover, stays still with reduced motion, and the tab icon (9 scenarios)
python tests/e2e/sprint71.py  # Sprint 71: every page and screen at 1920, 2560, 3440 and 3840 pixels wide, and the smaller sizes unchanged (35 scenarios)
python tests/e2e/a11y.py       # axe-core WCAG 2.1 A/AA audit of 36 screens (including after-visit notes) plus the evening recap card
```

Each script exits with 1 when a scenario fails or the audit finds a violation. `e2e.py` and `everyday.py` also exit with 1 when the page throws or logs a console error.

**CI.** `.github/workflows/browser-tests.yml` runs the unit tests and these scripts on every pull request to `main`, on every push to `main` and on demand, on GitHub's Ubuntu runners with Playwright 1.49.1. Since Sprint 37 it also starts the accounts server in the test environment and runs `accounts.py` against it (CC-313). If the preview server doesn't start, the browser steps are skipped; on any failure the preview and server logs are printed. Since Sprint 63 (CC-620) the run is split into four jobs side by side, each about 20 minutes: `shards.py` says which job runs each suite, `retry.py` skips the others, and a suite nobody listed runs in shard 1. One summary check, `browser-tests`, passes only when all four did. Each shard keeps its screenshots as the `browser-test-screenshots-shard-N` artifact for 7 days.

Set `CHROMIUM_PATH` to use a specific Chromium binary. Screenshots of failures and the test export file go to `tests/e2e/out/` (git-ignored). `accounts.py` needs the real accounts server, started as below.

**Against the real accounts server.** Start it in the test environment (embedded database, rate limits off), then point the scripts at it:

```bash
npm run build && APP_ENV=test PORT=4180 npx tsx server/index.ts &
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/accounts.py   # sign-up, two-step sign-in, sessions, profile, payments (21 scenarios)
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/a11y.py       # adds the account, sign-in, two-step and password pages
```

Guardians and caregivers must set up two-step sign-in before the server lets them use their account (CC-200), so both scripts act as the authenticator app: `totp_helper.py` reads the setup key from the page or the API and makes the 6-digit codes with Python's standard library (RFC 6238, SHA-1, 30-second steps). Run `python3 tests/e2e/totp_helper.py` to check it against the RFC test vectors. The server accepts each 30-second step once, so a script that signs in several times in a row may wait up to 30 seconds for a fresh code. A password-reset email goes to the server's in-memory outbox, which the scripts can't read, so `accounts.py` checks the reset request and a bad link but not a completed reset; the API tests in `server/__tests__/sessions.test.ts` cover that.
