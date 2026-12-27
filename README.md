# Circle Care

**Care, in one circle.** Circle Care keeps an older adult, their caregivers and their legal guardian on the same page, with the elder in charge of who sees what.

🔗 **Live demo:** https://circlecare.sumanthbalijepalli.com (dummy profiles and test data only)

📄 **Case study:** https://circlecare.sumanthbalijepalli.com/case-study

📘 **Product wiki:** https://sumanth1996.github.io/circle-care/wiki/features/ — every feature with screenshots, architecture, security, and the Release 2–5 roadmap. Source pages live in [`docs/`](docs/); rebuild with `pip install -r docs/requirements-docs.txt && mkdocs gh-deploy`.

This repository is a working product prototype built from the Circle Care roadmap and backlog in Notion. It includes:

- **A Keynote-style website** that introduces the product, the three people it serves, and its privacy promise.
- **One installable app with three experiences:**
  - **Elder** — three big buttons (What's next, SOS, Call my person), spoken reminders, and a Privacy Center.
  - **Caregiver** — shift check-in, today's doses and tasks, and a hand-off note that drafts itself.
  - **Legal guardian** — today at a glance, approvals, care circle, schedule, activity and a weekly digest.

> **Demo data only.** Everyone in the app is a fictional dummy profile, named by role rather than by person: Elder, Legal guardian (Guardian for short), Caregiver, Family member and Respite caregiver (Sprint 36, `CC-306` – `CC-312`). All data lives in your browser's local storage and is never sent anywhere. No real health information should be entered.

---

## Try it

| | |
|---|---|
| Website | `/` — plus `/#/how-it-works`, `/#/features`, `/#/who-its-for`, `/#/privacy`, `/#/pilot`, `/#/case-study` |
| App | `/#/app`, then pick a person |
| Demo MFA code | `482913` |
| Switch person / presenter controls | Tap the **Demo · Name** pill at the top of the app |
| Guardian Health (vitals, activity, well-being) | `/#/app/guardian/health` |
| Guardian Calendar (medication appointments) | `/#/app/guardian/calendar` |
| Review team console (internal) | `/#/app/review` |
| Pilot dashboard (internal) | `/#/app/pilot` |

Presenter controls let you skip time ahead, simulate a missed dose, a missed check-in, a late caregiver, a request waiting a day or suspicious access, trigger SOS, lock the app, show the feedback survey, open the review console or pilot dashboard, and reset the demo.

**A good 3-minute demo:**

1. **Elder:** press and hold **SOS**.
2. **Guardian:** switch to her, tap **I'm on my way**.
3. **Elder:** switch back — she sees "Guardian is coming".
4. **Presenter controls:** *Simulate a missed dose*.
5. **Guardian's dashboard:** it flags the dose.
6. **Caregiver:** marks it given, then taps **End shift** to see the auto-drafted hand-off.

### Install on a phone

Open the deployed URL in Safari (iOS) or Chrome (Android), then choose **Share → Add to Home Screen**. The app opens full-screen and works offline after the first visit.

---

## Run it

Circle Care has two parts: the React website/app and a Node API with a PostgreSQL database (accounts, profiles, SSNs, payments). `npm run dev` runs both on one port.

### On Railway with a Neon database (free)

The free way to run the whole app (website, demo, sign-up and sign-in) with deploys straight from GitHub. Both have free plans with no card; check their pricing pages for current limits. Everything stays test data only.

1. **Database (Neon):** create a free Neon project and copy its connection string (it ends in `?sslmode=require`, which is fine: Circle Care always connects over TLS and verifies Neon's certificate).
2. **App (Railway):** create a free Railway project, choose **Deploy from GitHub repo** and pick this repository on `main`. Railway builds with `npm run build` and starts with `npm start` on its own (Node version from `engines` in `package.json`); `.replit` is ignored there.
3. **Variables** on the Railway service:
   - `APP_ENV` = `staging`
   - `DATABASE_URL` = the Neon connection string
   - `DATA_ENCRYPTION_KEY` and `DATA_HMAC_KEY` = two *different* values, each from `openssl rand -base64 32`
4. **Public address:** under the service's **Networking**, generate a Railway domain, then add `PUBLIC_URL` = the address visitors should use, with `https://` and no path. It's used in password-reset links and passkeys. With a domain of your own in front, set it to that domain: once the server recognises a request that came through the domain, anyone who opens the Railway address goes to the same page there (`server/oneAddress.ts`). The API and the health check answer on both.
5. Optional: set the health check path to `/api/health`.

Tables are created on first start. Every push to `main` redeploys. On the free plan the service sleeps after a few minutes with no traffic and wakes on the next visit, so the first page load after a quiet spell is slower and can briefly show an error; reload once.

### On Replit

1. **Pull the latest code** (Shell): `git pull origin main`, then `npm install`.
2. **Create the database (recommended):** open the **Database** tool and create a PostgreSQL database. Replit adds `DATABASE_URL` automatically. Without it, development uses an embedded database stored in `.data/`.
3. **Add two Secrets** (needed for the deployed copy; optional for Run). Generate each in the Shell with `openssl rand -base64 32`:
   - `DATA_ENCRYPTION_KEY` — encrypts SSNs and photos
   - `DATA_HMAC_KEY` — a *different* value, used to detect duplicate SSNs
4. Press **Run**. The app and API start on port 5000 in **development** mode: test data only.
5. To publish, open **Deploy → Autoscale**. `.replit` already builds with `npm run build` and starts with `APP_ENV=staging npm start` (a real server and database, but still test data only). Staging needs the PostgreSQL database and both secrets; it won't start without them.

> **Test data only outside production.** Development, test and staging (including Replit) reject real SSNs, bank accounts and cards. Use SSNs starting with 9 with middle digits 01–49 (e.g. `900-12-3456`), routing `110000000`, account `000123456789`, and the card `4242 4242 4242 4242` (any future expiry, any CVC). Production mode refuses to start until real encryption keys, a PostgreSQL database and Stripe are configured.

### Locally

```bash
npm install
npm test             # 590 unit + API tests (vitest)
npm run dev          # app + API on http://localhost:5000 (embedded Postgres in .data/)
npm run build        # type-check (app + server) + production build into dist/
npm start            # production-style server: dist/ + API on $PORT
npm run db:migrate   # apply database migrations to DATABASE_URL
npm run audit:export -- --out ./audit-export   # masked export for FDIC / legal audits
```

End-to-end tests (Playwright, Python):

```bash
npm run build && APP_ENV=test PORT=4180 npx tsx server/index.ts &
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/accounts.py   # accounts, two-step sign-in, sessions, identity, payments
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/e2e.py        # demo journeys
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint19.py   # call log, What matters to me
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint20.py   # away mode
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint21.py   # sign-in recovery for a lost phone
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint22.py   # quiet days, memory aids, scam help
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint41_guardian.py   # caregiver credentials, document renewal dates
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint41_caregiver.py   # Sprint 41: ask the circle to cover a task, My hours
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint41_elder.py   # scam practice, voice calls, weekly calls
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/a11y.py       # axe accessibility audit
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint41_platform.py   # page for unknown links, app screens download when needed, slow 4G
E2E_BASE=http://127.0.0.1:4180 python3 tests/e2e/sprint41_longtext.py   # longer translated text and 200% text size on every a11y.py page
node scripts/check-bundle-size.mjs   # homepage size against scripts/bundle-budget.json
```

Requires Node 22 or later (the same version CI uses).

### Server settings

| Variable | Default | What it does |
|---|---|---|
| `TRUST_PROXY_HOPS` | `1` | How many proxies stand in front of the server (1 on Replit and Railway). The server takes the visitor's address from the `X-Forwarded-For` entry that many hops back, so rate limits can't be dodged by forging the header. A whole number from 0 to 5; anything else stops start-up. Set it to match the deploy. |
| `RATE_LIMITS` | `on` (`off` in `APP_ENV=test`) | Shared rate limits for sign-in, sign-up, codes, password resets and account changes, counted in the `rate_limits` table so every instance sees the same numbers. Only the test environment may turn them off. |
| `PUBLIC_URL` | `http://localhost:$PORT` | The app's origin (no path), used in password-reset links. Must be `https://` in staging and production. |
| `EMAIL_API_KEY` | none | Turns account email on (Sprint 70). A Resend key with **Sending access** to one domain. Without it no email goes out and the pages say so. Put it only in the host's settings, never in the code. A key that looks wrong leaves email off instead of stopping the server. |
| `EMAIL_FROM` | `Circle Care <account@` the host of `PUBLIC_URL` `>` | Who account emails come from. Only needed when the domain verified with the provider isn't the site's own. |

Guardians and caregivers must set up two-step sign-in (an authenticator app) before they can use their account; elders can choose to. Sign out everywhere, password change and forgotten-password reset are on **My account** and the sign-in page.

> **Before launch: connect an email provider (a human step).** Password-reset links, "your password was changed" notices and lockout warnings go through `server/mailer.ts`. Development and test keep them in an in-memory outbox (development also prints them to the server console); without `EMAIL_API_KEY`, production records each one as undelivered in the audit log and prints a warning at start-up. To connect the provider: verify the site's domain with it, make a key that can only send from that domain, and add the key to the host's settings as `EMAIL_API_KEY`. The server then checks the connection with the provider's own test inbox, every 10 minutes until it works, and only then do the pages offer an emailed link. Messages go over the provider's web API (Railway blocks mail ports on smaller plans), hold nothing about care, and go only to addresses their owners have confirmed.

---

## Design

- **Apple-inspired, light and inviting:**
  - System font (SF Pro on Apple devices, Inter elsewhere) at Keynote scale.
  - A light canvas (`#FBFBFD`).
  - iOS-style grouped lists, switches, sheets and notification banners.
- **One soft color per person:**
  - Elder: sunrise orange.
  - Caregiver: teal.
  - Guardian: indigo.
  - Red is reserved for emergencies.
- **Elder mode:**
  - Three text sizes (up to the largest).
  - High contrast.
  - Read-aloud using on-device speech.
  - 48 px+ touch targets.
- **Accessibility:**
  - Visible keyboard focus.
  - Labeled controls.
  - Respects *reduce motion*.
  - Aims for WCAG 2.2 AA.

## Privacy by design (what the prototype demonstrates)

- **Minimum necessary:** professional caregivers see medicines and tasks only while checked in to a shift.
- **The elder owns her data:**
  - Privacy Center: who has access, the access log, one-tap **Pause sharing**.
  - Removing members.
  - Exporting data.
  - Plain-language consent.
- **PHI-free notifications:** lock-screen text never names a medicine or condition; details appear only inside the app.
- **Every access is logged, tamper-evidently:** each audit entry is sealed with a SHA-256 hash chained to the one before; the Privacy Center verifies the chain.
- **One permission check for everything:** a role × resource × action matrix (`src/data/policy.ts`, table in `docs/security/permission-matrix.md`); refused actions are logged.
- **Encrypted on the device:** data and documents are stored with AES-256-GCM under a non-extractable key; the screen is covered in the app switcher; **Sign out everywhere**.
- **Safer documents:** uploads checked by real file type and size, encrypted, and shown watermarked with the viewer's name.
- **Encrypted export, full deletion:** passphrase-protected `.ccexport` downloads; **Close this circle** wipes data, files and the key.
- **Suspicious-access alerts:** bulk record viewing or repeated refusals notify the guardian.
- **Guardian verification:** a review team approves or rejects legal-authority documents with a reason.
- **Session lock:** caregiver and guardian apps lock after inactivity; the elder can opt in.
- **Content Security Policy** on production builds; voice confirmation uses on-device speech only.
- **Health readings are the elder's to share:** heart rate, blood oxygen, activity and sleep reach the guardian only while Elder keeps "Share health readings with Guardian" on.
- **Accessible:** 0 axe-core WCAG 2.1 AA violations across 47 screens.

### What a production build still needs

The prototype runs entirely in the browser. A real deployment must add:

- the same permission policy enforced in a server API;
- server-side encryption at rest with managed, rotated keys and TLS in transit;
- the audit chain stored server-side and anchored externally;
- signed BAAs with every vendor that touches health data;
- real push/SMS delivery and critical-alert entitlements;
- identity and document verification;
- an email provider for password-reset and lockout emails (see *Before launch* above);
- breach response;
- a third-party penetration test.

These are tracked as stories in the Notion backlog. Draft working documents for the research, compliance and security stories — interview guides, regulatory memo, data inventory, threat model, BAA register, incident runbook, pilot plan, security test plan and HIPAA risk analysis — are in [`docs/`](docs/README.md). They are drafts: each lists the human action still needed.

## How this maps to the backlog

The roadmap, epics, features and user stories live in Notion: **Circle Care — Product Hub**. Code comments reference story IDs (for example `CC-46` for hold-to-send SOS). Every story built here has a comment on its Notion page describing what was delivered.

Four features were added beyond the original backlog during the build:

- Persona switcher demo mode (`CC-80`)
- Privacy Center (`CC-81`)
- Smart hand-off summary (`CC-82`)
- Weekly family digest (`CC-83`)

Sprint 41, Elder slice (`CC-135`, `CC-137`, `CC-141`), adds three things on Elder's side. **Practice spotting a scam**, at the bottom of *Is this a scam?*, shows ten made-up examples (a text, a call, an email or someone at the door) in a new order each time; Elder answers **Looks safe** or **Looks like a scam** and gets a short, kind note on the clue. Only today's count is kept, practice adds nothing to the access history, and **Tell Guardian I practiced** sends Guardian one update only if Elder taps it. A **Speak** button on Elder's home, shown only where the phone recognises speech on the device, lets her say "Call" and a name (a 3-second countdown she can stop by tap or by saying "Stop") or "Help" (her SOS screen, where nothing is sent until she presses and holds); anything else says *I didn't catch that* and opens her call screen. Guardian and Family member can each set a regular **Weekly call** to Elder: it shows on Guardian's calendar, on Elder's home on the day with the caller's picture and a 10-minute heads-up, and the caller gets an in-app reminder; they can skip one week or stop it. Try it at `/#/app/elder/scam-practice`, `/#/app/family/weekly-call` and `/#/app/guardian/weekly-call`. See [Scam practice, voice calls & weekly calls](docs/wiki/features/elder-practice-and-calls.md); `src/__tests__/sprint41-elder.test.tsx` and `tests/e2e/sprint41_elder.py` cover it. All of its data is dummy.

Sprint 39, *Safe Word & Power-Out* (`CC-316` – `CC-321`), lets Elder set a family safe word and pick who may know it (Guardian and family, never a paid caregiver). It's kept encrypted on the device, shown to the people she picked for 30 seconds after *Confirm it's you*, and never appears in alerts, recaps, the access history or downloads; typing it in the chat or a note brings a warning instead of sending it. **Is this really them?** asks the person a caller claimed to be, and Guardian, "Did you just call Elder?" at once; Elder sees and hears the answer, a No opens a scam report, and Guardian's **Scam help** lists every check. On the power side, Elder and Guardian list what needs power or cold (names only for the people Elder picks, everyone else sees *Needs power or cold: yes*), Guardian can send a large *I'm OK* / *I need help* check-in during a storm, and each backup step becomes its owner's care task. Try it from presenter controls: **Load the Safe Word & Power-Out scenario**, then open `/#/app/elder/call-check` and `/#/app/guardian/power`. All of its data is dummy.

Sprint 30, *Easier for Elder* (`CC-272` – `CC-278`), lets Elder pick the tiles on her home from **My home**; her medicines and SOS always stay, with a line saying why, and Guardian can suggest a layout that changes nothing until Elder accepts it. Every change Elder makes is confirmed in large type for 4 seconds and, with Read aloud on, spoken; a problem says what went wrong, then what to do. Elder's screens reflow at 320 px and 200% zoom with 44 px tap targets, the accessibility sweep (`tests/e2e/a11y.py`) now covers every route, the build warns about Elder's words above grade 6 (`npm run reading-level`), and a synthetic unassisted task test with dummy elders checks the test plan (`npm run unassisted-test`, [results](docs/research/14-unassisted-task-test.md)). Try it at `/#/app/elder/my-home`.

Sprint 37, *Bug Fixes: Sign-out Message & Doses Chart* (`CC-313` – `CC-314`), fixes two bugs found in Sprint 36's checks. After **Sign out everywhere**, the sign-in page now says *You've been signed out on every device.* (and *For your security we signed you out* after an expired session): My account's own redirect to sign-in used to drop the reason. The weekly digest's **Doses taken each day** chart draws a bar for each day again: it shared the class names `bars` and `bar-fill` with the pilot dashboard, whose styles won, so it showed only stacked day labels. The pilot dashboard's bars were squashed by the same clash and are fixed too. `accounts.py` now runs in the Browser tests workflow, and `src/__tests__/sprint37.test.ts` fails if two stylesheets define the same chart class again.

Sprint 40, *Shared Care Supplies* (`CC-322` – `CC-324`), adds a shared list of Elder's everyday care supplies, kept apart from her medicines. Only Elder and the people she picks under *Care supply names* see the item names (Guardian until she chooses); everyone else sees *Care supplies* and how many are running low, and the low notification never names an item. A caregiver sees and flags items only on shift. Guardian taps **Ask someone to pick it up** on a low item and it becomes a Help board request, titled *Pick up care supplies* for anyone who can't see the names, with no second request while one is open. Whoever picks it up can add what it cost, and only Elder and Guardian see each month's total and each item's cost; Share stays hidden until cost sharing (`CC-169`) is built. Try it at `/#/app/guardian/supplies` and `/#/app/family/supplies`. All of its data is dummy.

Sprint 33, *Phone Check-in* (`CC-285` – `CC-287`), adds a daily check-in call for Elder, as a proof of concept: the call plays on a simulated call screen in the app, labelled *Simulated call, no phone is dialled*, and only dummy numbers from 555-0100 to 555-0199 are accepted. Elder or Guardian sets up a time inside Elder's check-in window, but nothing rings until Elder says yes herself; a change by Guardian asks her again. On the call Elder presses 1 to check in (the same record as tapping *I'm OK*), 2 to send Guardian *Elder asked you to call*, or 9 to stop the calls the same day. The call never names a medicine, a reading or a condition. An unanswered call rings once more 15 minutes later and raises no alert of its own: Guardian gets the usual missed check-in alert when the window closes. A call that can't connect counts as unanswered and is in the access log, and a check-in after a missed call sends Guardian *Elder checked in. All clear.* The number is masked to its last two digits in lists; only Elder and Guardian see it in full, and only they see whether Elder answered. Guardian opens it from **Check-in call** in her menu and Elder from **My check-in call** on her home; demo controls ring the call at once or make the next one fail. See the [Phone check-in](docs/wiki/features/phone-check-in.md) feature page.

Sprint 42, *Market-Ready Polish* (`CC-328` – `CC-338`, plus `CC-340`), makes every screen feel like one product. The website hero's closing ring is now one shared component, drawn the same way on Guardian's home, the setup checklist, Caregiver's shift bar, the guided demo and Elder's home. Guardian's home opens on Elder's day as a ring (*7 of 9 moments closed*) with one plain sentence, then one list titled *N things need you* where each row has one action (Check in, Review, Reply, Respond, Refill, Find cover); the North Star stays a team metric and is off Home and the weekly digest. A new account no longer opens on a welcome tour: Home shows **Set up Elder's circle**, five steps that tick themselves from what is really there, with **I'd like a free setup call** and **Hide this list** (presenter control: **Load the New Account scenario**). Guardian's menu is grouped, Elder's home shows one thing at a time around her day ring, Caregiver's Today reads Now, Next and Later, the guided three-minute demo starts from `/#/app`, sign-in shows the password and clear field errors, the website and pricing are tightened, every empty list says what goes there and who adds it, and icons are line icons on a light tint at one stroke weight. Icons now move on their own and glow softly in their colour: a bell swings, a heart beats, a pill tips, a calendar drops into place, urgent icons pulse slowly, and nothing moves when the phone asks for reduced motion. All of its data is dummy.

Sprint 36, *Role Names Everywhere* (`CC-306` – `CC-312`), replaces every personal name in the demo with the role it stands for: Elder, Legal guardian (Guardian for short), Caregiver, Family member and Respite caregiver, plus role names for the doctors, call contacts and examples. The app, website, tests, wiki, README, wiki screenshots and the Notion backlog all use the role names, and a unit test (`src/__tests__/role-names.test.ts`) fails if an old name comes back.

Sprint 35, *3-Month Care Check* (`CC-303` – `CC-305`), gives Guardian one reminder every 3 months, outside her quiet hours, for a short look back: plain counts of missed check-ins, help requests and changes noticed, never a score, with the days Elder wasn't sharing left out. Later asks once more 7 days on. Elder, Guardian and family answer three questions (what's going well, what's getting harder, what would help); Elder's answers come first and go only to the people she picks. Next steps go to the next visit's questions, a care task or a family decision, and the app says who will see each one before it saves. A paid caregiver is never asked. Try it from presenter controls: **Load the 3-Month Care Check scenario**, then open `/#/app/guardian/care-check`. All of its data is dummy.

Sprint 34, *Plan B & Family Decisions* (`CC-297` – `CC-302`), lets Guardian pick a family member as her Plan B, with their yes and Elder's. If Guardian taps "I can't right now", or two urgent alerts sit unopened for 30 minutes, Plan B is asked to take over her alerts until she taps I'm back, then she gets one summary. Family decisions let Guardian ask the family a question with 2 or 3 options: Elder is asked first, the people she adds pick by name, and Guardian records the decision with follow-up tasks; Elder can reopen it. Try it at `/#/app/guardian/plan-b` and `/#/app/guardian/family-decisions`.

Sprint 32, *Covered Breaks & Training* (`CC-279` – `CC-284`), lets Guardian set a weekly break that family can take from the Help board, sends them her alerts while it runs and gives her one summary after, and reminds her the evening before if nobody has taken it. Care tasks get steps Guardian adds, a way to ask to be shown how (it goes on the next doctor visit's questions) and a record of who was shown. Try it at `/#/app/guardian/breaks` and `/#/app/guardian/tasks`.

Sprint 29, *Noticed a Change* (`CC-257` – `CC-263`), adds one question to the hand-off and to family visits: did you notice a change in Elder? Caregiver or Family member picks Nothing new, or what they noticed (eating, sleeping, getting around, mood, memory) with a short note. Guardian sees plain counts such as "Eating: noticed on 3 days", can put one on the next doctor visit's questions, and can mark a note settled. Nothing raises an alert, and Elder chooses who sees the notes and can read them all. Try it from presenter controls: **Load the Noticed a Change scenario**, then open `/#/app/guardian/health`.

Sprint 28, *Shift Patterns & Coverage* (`CC-264` – `CC-271`), adds repeating rotas, four weeks of coverage with gaps first, tasks that follow a shift to whoever covers it, days a caregiver can't work, and "Coming today" on Elder's home. Try it from presenter controls: **Load the Shift Patterns scenario**, then open `/#/app/guardian/rota`. Evening caregiver in that scenario is a made-up dummy profile.

Sprint 12, *Everyday Care*, ships one pull request per feature. Feature 1 is the refill tracker and low-supply alerts (`CC-120`, `CC-121`). Feature 2 is one-tap daily check-ins for feeling, water and meals (`CC-142`, `CC-143`). Mockups are in [docs/design/sprint-12](docs/design/sprint-12/README.md).

## Project structure

```
src/
  data/        types, demo seed data, selectors, store + rules engine, permission policy, audit chain
  components/  app shell, persona switcher, UI kit (sheets, switches, rings…)
  lib/         encrypted storage, SHA-256, on-device voice, pilot/NPS data
  pages/       Landing, Welcome, Sign-in, Invite
    site/      How it works, Features, Who it's for, Privacy, Pilot
    internal/  Review team console, Pilot dashboard
    elder/     Home, Next, SOS, Call, Decisions, Settings, Consent
    caregiver/ Today, Hand-off, Schedule
    guardian/  Home, Medications, Approvals, Circle, Schedule, Activity, Digest, Settings
    shared/    Privacy Center, Emergency card, SOS responder, Notes & documents, Alerts
  __tests__/   vitest suites
public/        manifest, service worker, icons
    account/   Role picker + sign-up steps, Sign in, My account (profile, photo, SSN, payments)
server/        Express API: auth & sessions, profiles, SSN encryption, photo, payments, simulated vault,
               audit log, config guards, migrations (PostgreSQL), masked audit export CLI
docs/          research, compliance, security and pilot drafts + the product wiki
```

Stack: React 19, TypeScript, Vite, React Router, lucide-react icons · Node + Express 5, PostgreSQL (`pg`; PGlite for local/tests), tsx.

## Credits

- **Photography:** from [Unsplash](https://unsplash.com), used under the Unsplash License. Photographers are credited in the site footer.
- **Product owner:** Sumanth.
