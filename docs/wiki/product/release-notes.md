# Release notes

Versions group the merged pull requests on `main` into meaningful increments. Up to v0.4 they come from the repository history of **2026-10-19**; from v0.5 each sprint merged through its own pull request after a full round of end-to-end QA. Times are Pacific (PT). The `package.json` version field reads `0.5.0`; the numbers below are the product team's labels. Every person in the demo is a fictional, clearly labelled dummy profile.

| Version | Theme | Commits | Tests at release |
|---|---|---|---|
| **v0.11** | Christmas run-up: hospital discharge check, warning signs, safe word, shared supplies, phone check-in, polish, living logo, quality gates | Sprints 33, 39 to 45 · PRs #44 to #57 · Dec 6 to 7 | 1,890 unit tests at the Dec 7 quality gates |
| **v0.10** | Coverage and care checks: rota and coverage, breaks, Plan B, family decisions, 3-month check, Full Circle homepage, role names | Sprints 26 (part 2), 28 to 32, 34 to 38 · PRs #33 to #43 · Nov 28 to Dec 2 | 1,242 unit tests after Sprint 38 |
| **v0.9** | Safer doses and circle messages | Sprints 25 to 27 · PRs #26 to #32 · Nov 18 to 22 | 962 unit tests after Sprint 27 |
| **v0.8** | The circle helps out: calm alerts, Help board, Coming Home, call log, away mode, two-step sign-in | Sprints 15 to 22, 24 · PRs #14 to #25 · Nov 15 to 16 | 912 unit tests after Sprint 24 |
| **v0.7** | Follow-ups, privacy and security catch-up | Sprints 13 and 14 · PRs #5 to #13 · Nov 14 | 505 unit tests · browser tests on every pull request |
| **v0.6** | Everyday Care: refill tracker, daily check-ins, family chat, evening recap | Sprint 12, one pull request per feature | 344 unit/API after feature 1 · 387 after feature 2 · 414 after feature 3 · 438 after feature 4 |
| **v0.5** | Real accounts: sign-up by role, PostgreSQL, SSN encryption, guardian payments, audit export | Sprint 11 merge (CC-172 – CC-190) | 312 unit/API · 15 account e2e · 29 demo e2e · 28 screens axe-clean |
| **v0.4** | California localisation and product documentation | `428fa2e` (+ this wiki) | 217 unit · 29 e2e · 24 screens axe-clean |
| **v0.3** | Health & Calendar for the guardian | `1dc1731`, `dce35c2`, `6c139a3` | 217 unit · 29 e2e · 24 screens axe-clean |
| **v0.2** | Full website, security stories, test suites, working docs | `d8dc28e`, `4e59e35`, `096dcca` | 180 unit · 25 e2e · 22 screens axe-clean |
| **v0.1** | Initial prototype | `78c70c5`, `ccb1a95`, `e5e532f` | None |

---

## v0.11 — Christmas run-up (Sprints 33, 39 to 45)

**Merged:** Dec 6, 10:45 PM PT to Dec 7, 9:22 PM PT, 2026 · **Pull requests:** #44 to #57 · **Team:** Developer, QA, Build & Deploy and Technical Architect agents, Sumanth (PO) · Every sprint got one full round of end-to-end QA before it merged.

### Sprint 45 — Nothing Left Behind (CC-215, CC-216, CC-220, CC-223 to CC-225)

*Merged Dec 7, 4:24 PM PT ([PR #53](https://github.com/sumanth1996/circle-care/pull/53)).*

- **Coming home from hospital** now lines up the hospital's medicine list with Elder's medicines and asks Guardian to confirm each change. Changed medicines show **Changed after hospital** for 14 days, to Elder and Guardian only.
- **Daily warning signs:** Guardian picks the signs to watch for, and Elder answers them once a day on her home screen. A Yes shows the doctor's number and 911.
- **Advance-care papers** get a page of their own to record where they are, plus an optional line on the emergency card that Elder approves first.
- **Family by text:** Elder can approve a family member who doesn't use the app and only gets texts, answering YES, DONE, HELP or STOP. In the demo the texts are simulated and every person is a dummy profile.
- A **Nothing Left Behind** demo scenario loads all of it from the persona sheet.

### Sprint 44 — Living Logo (CC-354 to CC-356)

*Merged Dec 7, 12:57 PM PT ([PR #51](https://github.com/sumanth1996/circle-care/pull/51)).*

- The Circle Care logo comes alive wherever it shows: the ring draws itself, the three dots move into place one by one, the centre blooms and each dot glows in its own colour before settling.
- Hovering or tabbing to a logo turns the circle once more. The loading screen keeps it turning, and the privacy cover breathes slowly.
- With reduced motion on, nothing moves. The mark itself is unchanged, and home-screen and install icons stay still.

### Sprint 43 — Text Sizes (CC-325)

*Merged Dec 7, 2:51 AM PT ([PR #48](https://github.com/sumanth1996/circle-care/pull/48)).*

- A new browser check compares every piece of text on every page with the design sizes, on a phone and a laptop width, with nothing smaller than 12px.
- It also checks the homepage with **Larger text** on, and Elder's screens at her largest and smallest text settings.
- The homepage now matches the Full Circle design at both widths. Three small known differences are tracked in CC-341.

### Sprint 42 — Market-Ready Polish (CC-328 to CC-338, CC-340)

*Merged Dec 7, 1:25 AM PT ([PR #47](https://github.com/sumanth1996/circle-care/pull/47)).*

- **Guardian's home** opens on one day ring ("3 of 7 moments closed"), one sentence about Elder's day and one list of asks, each with a single action: Respond, Check in, Reply, Review, Refill or Find cover.
- **A new account** sees a five-step setup checklist that ticks itself off as the family sets things up, with an offer of a setup call and a way to hide it.
- **Icons move**: each one animates in its own small way when it appears and on hover or focus, urgent icons pulse slowly and tiles glow softly in the icon's colour. Nothing moves with reduced motion on.
- Polish across the menu, Elder's and Caregiver's screens, the demo, the website and lists.
- Dark mode (CC-339) was left out of this sprint.

### Sprint 41 — Website Polish & Everyday Help (10 stories, 34 points)

*Merged Dec 7, 8:49 AM PT ([PR #50](https://github.com/sumanth1996/circle-care/pull/50)).*

- **Layouts fit longer text:** a browser check makes every word 40% longer and doubles the text size on every page. The 48 breaks it found on older screens are tracked in CC-343, so only new ones fail the check.
- **A friendly page** for a link that doesn't exist, with a way back home or to the app.
- **Faster on a slow phone:** each app screen loads when it is first opened, and a size budget guards the first download.
- **New everyday help:** Elder can practise spotting a scam with dummy messages, and call or confirm by voice. Family can schedule a regular call. Guardian and Caregiver can ask the circle for help from their own screens.
- **Records:** a timesheet built from Caregiver's check-in and check-out (hours only), renewal reminders for documents, and expiry reminders for a caregiver's credentials.
- Pay and approving or disputing hours were left out on purpose and stay in CC-153.

### Sprint 40 — Shared Care Supplies (CC-322 to CC-324)

*Merged Dec 6, 11:26 PM PT ([PR #45](https://github.com/sumanth1996/circle-care/pull/45)).*

- The circle shares one **care supplies** list, separate from medicines. Low items sit at the top, showing who flagged them and when.
- One tap asks someone to pick an item up through the Help board. When they finish, the item is marked restocked.
- Item names stay private by default: only Elder and the people she picks see them, everyone else sees "Care supplies", and notifications never name an item. A caregiver sees and flags items only on shift.

### Sprint 39 — Safe Word & Power-Out Plan (CC-316 to CC-321)

*Merged Dec 6, 10:45 PM PT ([PR #44](https://github.com/sumanth1996/circle-care/pull/44)).*

- **Family safe word:** Elder sets one and picks who may know it (never a paid caregiver). It is kept encrypted on the device, shown for 30 seconds after the person confirms it's them, and never appears in alerts, recaps, the access history or downloads. Typing it into a message brings a warning instead of sending it.
- **Is this really them?** When someone calls claiming to be family, Elder can ask that person and Guardian straight away. A No opens a phone-scam report, and with no answer in 10 minutes Elder is told to hold off.
- **Scam help** for Guardian lists every check, with one calm note after 3 checks in 7 days.
- **Power-out plan:** Elder and Guardian list what needs power or cold, Guardian can send a large *I'm OK* / *I need help* check-in during a storm, and each backup step becomes its owner's care task.

### Sprint 33 — Phone Check-in (CC-285 to CC-287)

*Merged Dec 6, 11:57 PM PT ([PR #46](https://github.com/sumanth1996/circle-care/pull/46)).*

- Elder can choose a **daily check-in call** at a time she picks. Pressing 1 checks her in, 2 asks Guardian to call her, and 9 stops the calls for the day.
- If the calls go unanswered, Guardian gets the usual missed check-in alert at the usual time, and nothing earlier or extra.
- Nothing is ever dialled: the call plays on a screen labelled "Simulated call", only demo numbers are accepted, and the call never names a medicine or a reading.

### Under the hood (Dec 7)

- **Agents dashboard** ([PR #52](https://github.com/sumanth1996/circle-care/pull/52), [#54](https://github.com/sumanth1996/circle-care/pull/54), [#55](https://github.com/sumanth1996/circle-care/pull/55)): the dashboard for the ten role agents is now kept in the repository, reads clearly in dark mode, and has a public snapshot (as of Dec 7, 5:46 PM PT) on the wiki.
- **Launch readiness scorecard** ([PR #56](https://github.com/sumanth1996/circle-care/pull/56)): a wiki page that scores each area for the Christmas launch and lists what remains before the Dec 23 release candidate.
- **Quality gates** ([PR #57](https://github.com/sumanth1996/circle-care/pull/57)): every pull request now also runs lint, type checks, a test-coverage floor and a dependency audit. Lint found and fixed one real bug in the Privacy Center, and the routing library moved to a release with its security fixes.
- **Build tool update** ([PR #49](https://github.com/sumanth1996/circle-care/pull/49)): the Node setup step in every workflow moved to its newest release.

---

## v0.10 — Coverage, care checks and a new homepage (Sprints 26 part 2, 28 to 32, 34 to 38)

**Merged:** Nov 28, 10:44 AM PT to Dec 2, 8:05 PM PT, 2026 · **Pull requests:** #33 to #43

### Sprint 38 — Fine Print (CC-315)

*Merged Dec 2, 8:05 PM PT ([PR #43](https://github.com/sumanth1996/circle-care/pull/43)).*

- Every disclaimer and photo credit is now set as fine print, 12px in a secondary grey that still meets contrast guidelines. On the homepage it grows with **Larger text** but stays below the body text.

### Sprint 37 — Bug fixes: sign-out message and doses chart (CC-313, CC-314)

*Merged Nov 30, 11:48 AM PT ([PR #41](https://github.com/sumanth1996/circle-care/pull/41)).*

- The sign-in page now says why you were signed out: after **Sign out everywhere**, or after a session expired.
- The weekly digest's doses chart shows seven bars side by side again, each with its percentage and day. The pilot dashboard's bars follow their numbers again.

### Sprint 36 — Role Names Everywhere (CC-306 to CC-312)

*Merged Nov 30, 10:57 AM PT ([PR #40](https://github.com/sumanth1996/circle-care/pull/40)).*

- Everyone in the demo is now named by role: Elder, Legal guardian (Guardian for short), Caregiver, Family member, Respite caregiver and Evening caregiver. Doctors and contacts are named by role too, such as Primary care doctor or Pharmacist.
- The same names appear in the app, the website, the tests, the wiki and its screenshots, and a test keeps the old names from coming back.

### Sprint 35 — 3-Month Care Check (CC-303 to CC-305)

*Merged Nov 30, 10:29 AM PT ([PR #39](https://github.com/sumanth1996/circle-care/pull/39)).*

- Every 3 months Guardian gets one reminder for a short look back of about 2 minutes, with plain counts (missed check-ins, help requests, changes noticed) and never a score or a label.
- Elder, Guardian and family answer three questions they can skip. Elder's answers come first and reach only the people she picks.
- Guardian turns what she learns into next steps: a question for the next visit, a care task or a family decision.

### Sprint 34 — Plan B & Decide Together (CC-297 to CC-302)

*Merged Nov 29, 10:23 PM PT ([PR #37](https://github.com/sumanth1996/circle-care/pull/37)).*

- **Plan B:** Guardian picks a family member to step in, and both that person and Elder agree first. When Guardian taps **I can't right now**, or two urgent alerts sit unopened for 30 minutes, Plan B is asked to take over until she's back. It never gives anyone more access than they already had.
- **Family decisions:** Guardian can ask the family a question with 2 or 3 options. Elder is asked first and chooses who else sees it, and the decision is recorded with follow-up care tasks.

### Sprint 32 — Covered Breaks & Training (CC-279 to CC-284)

*Merged Nov 29, 9:46 PM PT ([PR #36](https://github.com/sumanth1996/circle-care/pull/36)).*

- Guardian sets a **weekly break** and the family she picks sees it on the Help board a week ahead. Whoever takes it gets her alerts while the break runs, and she reads one summary after. SOS and urgent alerts still reach her too.
- On a care task, Guardian can add steps and one link. Anyone doing the task can ask to be shown how, and Guardian records who was shown.

### Sprint 31 — Full Circle Homepage (CC-288 to CC-296)

*Merged Nov 28, 10:45 AM PT ([PR #33](https://github.com/sumanth1996/circle-care/pull/33)).*

- The homepage follows the **Full Circle** design: a glowing day ring with the headline "Care that comes full circle", tabs that show one circle through Elder, Caregiver and Guardian, a day timeline, an SOS strip, a privacy section, a text-size showcase and a closing "Start your circle".
- A **Larger text** switch that stays on screen scales the whole page and remembers the choice.

### Sprint 30 — Easier for Elder (CC-272 to CC-278)

*Merged Dec 1, 7:39 PM PT ([PR #42](https://github.com/sumanth1996/circle-care/pull/42)).*

- **My home:** Elder picks her own tiles (medicines and SOS always stay). Guardian can suggest a layout, and nothing changes until Elder accepts it.
- Every change is confirmed in large type for 4 seconds, and spoken when Read aloud is on.
- Every Elder screen fits a small phone at double zoom, every button is at least 44px, and everything can be reached from the keyboard. An accessibility sweep now checks every screen in the app.

### Sprint 29 — Noticed a Change (CC-257 to CC-263)

*Merged Nov 30, 9:36 AM PT ([PR #38](https://github.com/sumanth1996/circle-care/pull/38)).*

- At the hand-off, Caregiver is asked "Did you notice a change in Elder?", with Nothing new picked by default, and can tick eating, sleeping, getting around, mood, memory or something else. Family member gets the same question after a visit.
- Guardian sees plain counts on Health, can add one to the next doctor visit's questions in a tap, and can mark a note settled. Her evening recap lists the day's changes.
- Elder can read every note about her and chooses who sees them. Notes never raise an alert.

### Sprint 28 — Shift Patterns & Coverage (CC-264 to CC-271)

*Merged Nov 28, 10:57 AM PT ([PR #35](https://github.com/sumanth1996/circle-care/pull/35)).*

- Guardian sets a **rota** once (every week, every other week, or days on and off), sees the next 6 weeks before saving, and can change one shift or every one after it.
- Each shift type has its own task list, and tasks move with the shift to whoever covers it.
- Caregivers mark days they can't work, with a reason only they can see.
- **Coverage** shows the next 4 weeks with gaps first, and gaps within 14 days flagged "Soon". Guardian can post a gap to the Help board or ask one person.
- Elder's home has a **Coming today** tile that can read itself aloud.

### Sprint 26 part 2 — As-needed medicines and dose history (CC-241, CC-242, CC-245, CC-247, CC-248)

*Merged Nov 28, 10:44 AM PT ([PR #34](https://github.com/sumanth1996/circle-care/pull/34)).*

- Guardian can add an **as-needed medicine** with the limits printed on its label, and the people looking after Elder can record a dose. Elder gets a large **I took one** button.
- A dose outside the label's limits shows a warning but is never blocked, and Guardian is told.
- Each medicine has a 14-day history, and a warning in it can become a question for the next doctor visit.
- All label and warning wording is a draft waiting on pharmacist review, and every profile is a dummy profile.

---

## v0.9 — Safer doses and circle messages (Sprints 25 to 27)

**Merged:** Nov 18, 9:53 AM PT to Nov 22, 6:49 PM PT, 2026 · **Pull requests:** #26 to #32

### Sprint 27 — Circle Messages (CC-249 to CC-256)

*Merged Nov 20, 2:59 PM PT ([PR #31](https://github.com/sumanth1996/circle-care/pull/31)).*

- Elder and Guardian can **pin** up to 3 notes, with "Seen by" under each.
- The sender can **edit or take back** a message for 5 minutes, and no earlier text is kept anywhere. Anyone can **send later**, **mute** the chat until morning or for 24 hours, and **search** it.
- Elder can have new messages **read aloud** with big Read to me, Pause and Next buttons, and can turn off "Show when I've read" in her Privacy Center.

### Sprint 26 — Safer Doses (CC-243, CC-244, CC-246, CC-248)

*Merged Nov 19, 8:34 PM PT ([PR #30](https://github.com/sumanth1996/circle-care/pull/30)).*

- Each dose has **one record**, and the screen says who marked it and when. A second tap isn't saved, and the person who tapped sees who got there first.
- Guardian, or whoever recorded a dose, can **correct** it, and the first entry stays in the history.
- Whoever marked a dose can **undo** it for 10 minutes. Elder gets a large Undo on her home screen.
- **Stopped medicines** get their own list with the date and who stopped them, and no reminders.

### Sprint 25 — Quick wins from the dummy-profile research round (CC-236, CC-238, CC-239)

*Merged Nov 19, 10:16 AM PT ([PR #27](https://github.com/sumanth1996/circle-care/pull/27)).*

- The refill button now says **I asked the pharmacy**, with a hint that Circle Care doesn't contact pharmacies.
- Elder starts with the largest text, sees a one-time walkthrough of What's next, SOS and Call my person, and gets a **Saved** tick on My day.
- Guardian can choose to be told at the same time as Caregiver. It's off by default.
- These came from the dummy-profile research round and still need real research.

### Fixes and maintenance

- **Quiet hours test** ([PR #26](https://github.com/sumanth1996/circle-care/pull/26), Nov 18): a browser test now walks through quiet hours and the morning summary.
- **Replit demo database** ([PR #28](https://github.com/sumanth1996/circle-care/pull/28), Nov 19): the demo can use Replit's built-in database, and every other database host still needs a verified secure connection.
- **Automatic CI updates** ([PR #29](https://github.com/sumanth1996/circle-care/pull/29), Nov 19, CC-221): Dependabot opens one grouped update a week for the pinned GitHub Actions. It shipped on a branch labelled Sprint 23; the planned Sprint 23 (real interviews) has not started.
- **Flaky test fix** ([PR #32](https://github.com/sumanth1996/circle-care/pull/32), Nov 22): the chat mute test now holds the clock still while it measures.

---

## v0.8 — The circle helps out (Sprints 15 to 22, 24)

**Merged:** Nov 15, 9:46 PM PT to Nov 16, 10:43 AM PT, 2026 · **Pull requests:** #14 to #25

### Sprint 24 — Dummy-profile research POC (CC-2 to CC-5)

*Merged Nov 16, 10:43 AM PT ([PR #25](https://github.com/sumanth1996/circle-care/pull/25)).*

- The interview guides were updated, and a proof-of-concept round ran the whole research loop with 20 dummy participants: sessions, a scorecard for all 34 hypotheses, themes and a one-page summary.
- Every participant, answer and verdict is labelled dummy. No real person was interviewed or contacted.

### Sprint 22 — Confident at Home (CC-129, CC-132 to CC-134, CC-138, CC-139)

*Merged Nov 16, 7:27 AM PT ([PR #23](https://github.com/sumanth1996/circle-care/pull/23)).*

- Elder can mark a **resting day** or an away period, and Guardian sees "resting today" instead of check-in alerts.
- Guardian and family can leave short **memory aids** that show large on Elder's home and are read aloud once.
- Elder can tap **Is this a scam?**, Guardian is alerted at once and works through a checklist, and Elder gets a weekly scam-awareness tip.

### Sprint 21 — Lost-phone sign-in reset (CC-235)

*Merged Nov 16, 5:50 AM PT ([PR #22](https://github.com/sumanth1996/circle-care/pull/22)).*

- Someone who lost their phone and their recovery codes can reset two-step sign-in themselves, with their password, an emailed link and a 72-hour wait that any signed-in device can cancel.
- Join by text, also planned for this sprint, waits on outside approvals and isn't built.

### Sprint 20 — Away Mode (CC-229 to CC-231)

*Merged Nov 15, 11:18 PM PT ([PR #21](https://github.com/sumanth1996/circle-care/pull/21)).*

- Guardian picks away dates and asks Family member to cover. Once they agree, the alerts they can already see go to them, marked "Covering for Guardian".
- Elder's home and call screen show who is covering and until when. When Guardian is back, everything returns to her with one summary of the time away.

### Sprint 19 — What Matters to Me & Call Log (CC-219, CC-226 to CC-228)

*Merged Nov 15, 11:06 PM PT ([PR #20](https://github.com/sumanth1996/circle-care/pull/20)).*

- **Call log:** Guardian or Elder logs calls with insurers, pharmacies and agencies, and a next step becomes its owner's task with a reminder.
- **What matters to me:** Elder writes four short sections (My day, Food I like, How to help me, Things I don't want) and picks who sees each.

### Sprint 18 — After-visit notes (CC-218)

*Merged Nov 15, 11:00 PM PT ([PR #18](https://github.com/sumanth1996/circle-care/pull/18)).*

- After a visit, whoever went writes the answer under each question and adds next steps with an owner and a day. Each step becomes a task with a Done button.

### Sprint 17 — Ask the Circle & Coming Home (CC-211 to CC-214, CC-217)

*Merged Nov 15, 10:41 PM PT ([PR #17](https://github.com/sumanth1996/circle-care/pull/17)).*

- Elder can **ask for a hand** herself, from her home screen, and thank whoever helped.
- Guardian builds a **Coming Home** plan for the days after a hospital stay and gives each item to someone.
- The circle keeps one shared **question list** per appointment, which Elder can hide items from and Guardian can print.

### Sprint 16 — Calm Alerts & Help Board (CC-206 to CC-210)

*Merged Nov 15, 9:51 PM and 10:04 PM PT ([PR #15](https://github.com/sumanth1996/circle-care/pull/15), [#16](https://github.com/sumanth1996/circle-care/pull/16)).*

- **All clear:** when a missed dose is marked taken, everyone who got the alert is told, without naming the medicine.
- **Reminders repeat** every 10 minutes up to a limit Guardian sets, with a Snooze.
- **Quiet hours** hold non-urgent alerts for one morning summary. SOS and urgent alerts still come at once.
- **Help board:** Guardian posts a ride, groceries, company or a visit to the people she picks. The first to tap "I'll do it" has it, and Family member gets their own sign-in that lands on the board.

### Sprint 15 — Interviews & MVP scope, sign-in hardening (CC-1 to CC-5, CC-199 to CC-204, CC-221, CC-222)

*Merged Nov 15, 9:46 PM to Nov 16, 9:44 AM PT ([PR #14](https://github.com/sumanth1996/circle-care/pull/14), [#19](https://github.com/sumanth1996/circle-care/pull/19), [#24](https://github.com/sumanth1996/circle-care/pull/24)).*

- **Two-step sign-in** for Guardian and Caregiver with an authenticator app and recovery codes, plus password reset, sign out everywhere and shared limits on sign-in attempts.
- The database connection now checks the server's certificate.
- **Overnight doses and check-ins** keep following up after midnight, and screens list them as "From last night".
- **Chat voice** only listens when the device can turn speech into text by itself, and otherwise offers typing.
- **Research prep kit** for the interview stories, and a practice round with 18 made-up participants, each labelled synthetic.

---

## v0.7 — Follow-ups, privacy and security (Sprints 13 and 14)

**Merged:** Nov 14, 2:13 PM PT to 9:19 PM PT, 2026 · **Pull requests:** #5 to #13

### Sprint 14 — Privacy & Security Catch-up (CC-9, CC-10, CC-195 to CC-198)

*Merged Nov 14, 5:25 PM to 9:19 PM PT ([PR #8](https://github.com/sumanth1996/circle-care/pull/8) to [#13](https://github.com/sumanth1996/circle-care/pull/13)).*

- **Data inventory:** every stored field now has a class, and a test fails when a new field has none.
- **Threat model** rewritten for the system as built, with six follow-up stories for the highest risks.
- **Saving:** a change is saved as soon as it's made, so a quick reload or closed tab keeps it.
- **Browser tests** are locked down: every outside action is pinned, and the job runs on a fixed machine image.
- The compliance and research working drafts were brought up to date with what was built since October. They remain drafts.

### Sprint 13 — Sprint 12 Follow-ups (CC-192 to CC-194)

*Merged Nov 14, 2:13 PM to 4:01 PM PT ([PR #5](https://github.com/sumanth1996/circle-care/pull/5) to [#7](https://github.com/sumanth1996/circle-care/pull/7)).*

- The family chat's health-detail check no longer warns on everyday phrases like "a dose of sunshine", and still warns on every real health detail in the test set.
- The architecture pages caught up with Sprint 12.
- Browser tests for family chat and the evening recap now run on every pull request.

---

## v0.6 — Everyday Care (Sprint 12)

**Stories:** CC-120, CC-121, CC-142, CC-143, CC-164, CC-165, CC-191 · **Team:** Dev Agent (developer), QA Agent (tester), Release Agent (build & deploy), Lead Architect Agent (approver), Sumanth (PO) · **Design:** [mockups](../../design/sprint-12/README.md)

### Feature 1 — Refill tracker and low-supply alerts (CC-120, CC-121)

- **Pills on hand** for each medicine, counted when a bottle is opened and reduced by each dose marked taken.
- **Days left** and the day it runs out, on Medications and the caregiver's Today.
- **Low-supply alert** at a threshold Guardian picks (3 to 14 days), once per bottle, with a **Refill** entry added to the Calendar 3 days before it runs out.
- **Request refill** and **New bottle** actions, logged on the medicine's history and in the access log.
- New `supply` resource in the permission matrix: paid caregivers see and update counts only on shift.
- Review: [approved after three rounds of changes](https://github.com/sumanth1996/circle-care/blob/main/docs/reviews/2026-11-14-sprint-12-refill-tracker.md).
- Saved demo data moves to version 7 (older saved data is replaced with the new demo seed).

### Feature 2 — One-tap daily check-ins (CC-142, CC-143)

- **My day** card on Elder's home: how she feels (six drawn faces, no emoji), glasses of water and meals. Every tap saves, and all of it is optional.
- **One gentle reminder** at 7 PM, only on a day she added nothing.
- **Daily check-ins · 7 days** in Guardian's Health summary, and today's line on her **Check-in** tile, only while Elder shares them.
- **No meals for 2 days** sends Guardian one gentle note.
- **Share daily check-ins with Guardian** switch in Elder's Privacy Center. Only she can change it; Guardian is told either way.
- New `wellbeing` resource in the permission matrix: Elder writes, Guardian reads only while shared, nobody else sees it.
- The "I'm OK" check-in no longer stores an emoji mood.
- Review: [docs/reviews/2026-11-14-sprint-12-daily-checkins.md](../../reviews/2026-11-14-sprint-12-daily-checkins.md).
- Saved demo data moves to version 8.

### Feature 3 — Private family chat (CC-164, CC-165)

- **Family** chat for Elder, Guardian and Family member: one shared conversation, newest at the bottom, with an unread count on Guardian's new **Chat** tab. The header says exactly who can read it.
- **Lock screen** only says "New message in Circle Care". The words show inside the app.
- **Health-detail check**: a message that names one of Elder's medicines, a diagnosis or a dose (like 10 mg) offers **Save as a note**, **Send anyway** or **Edit** first. Only the sender sees the check.
- Messages are 1 to 1000 characters; longer ones are refused with a count, never cut.
- **Elder's view**: 22 point bubbles, one big microphone, and a **You said** card with Send and Try again, so nothing goes until she taps Send. She can type instead, and the typing box opens by itself where the device has no speech recognition. Her messages show **By voice**.
- **Chat tile on Elder's home** with the newest message and an **Open chat** button. **Show chat on my home** in her settings hides it; only she can change it, and the chat stays under **Family**.
- **Paid caregivers** join only when Elder or Guardian switches them on under **People**, and then get a Chat tab. Switching off, leaving the circle or a time limit ending removes access at once. Attempts from outside the chat are refused and logged.
- New `chat` resource in the permission matrix. A caregiver who is added sees messages from the time they joined, not the history before.
- Review: [docs/reviews/2026-11-14-sprint-12-family-chat.md](../../reviews/2026-11-14-sprint-12-family-chat.md).
- Design: [Figma board](../../design/sprint-12/03-family-chat-figma.png), approved by Sumanth on 2026-11-14.
- Saved demo data moves to version 10.

### Feature 4 — Evening recap for Guardian (CC-191)

- **Evening recap** card on Guardian's Home from 6 PM: one headline (*"A calm day for Elder."* only when every dose so far is confirmed, the check-in is done and no refill is open; otherwise what needs a look), then **Medicines**, **Check-in**, **Visits**, **Her day** and **Tomorrow**.
- **Medicines** gives doses given so far, then names each dose not confirmed, skipped or refused with its time, and any dose due now. On a calm day it gives the next dose.
- **Her day** shows Elder's feeling, water and meals only while she shares them, and reads **Private** on a day she keeps to herself.
- **Tomorrow** shows the first appointment and its prep note, or the first caregiver visit, or *Nothing booked*.
- A low supply line links to Medicines and gives the refill date when it is on the Calendar, or says it isn't on the Calendar yet. **See the week** opens the weekly digest, and **Review medicines** shows on a day with a dose that needs a look, a dose due now or a refill to sort out.
- **One update at 7 PM**: the lock screen says only "Update from Circle Care" and the app says "Your evening recap is ready." Guardian can turn it off under **Settings · Evening recap**, and it is skipped for the evening when her quiet hours cover 7 PM. If the app first runs later that evening, the update still goes out until 11 PM, outside quiet hours. The card shows either way.
- Presenter control **Skip to 7 PM for the evening recap**.
- Review: [docs/reviews/2026-11-14-sprint-12-evening-recap.md](../../reviews/2026-11-14-sprint-12-evening-recap.md).
- Design: [Figma board](../../design/sprint-12/04-evening-recap-figma.png), approved by Sumanth on 2026-11-14.
- Saved demo data moves to version 11.

## v0.5 — Accounts, identity & payments (Sprint 11)

**Stories:** CC-172 – CC-190 · **Team:** Dev Agent (developer), QA Agent (tester), Release Agent (build & deploy), Lead Architect Agent (approver), Sumanth (PO) · **Review:** [approved after one round](https://github.com/sumanth1996/circle-care/blob/main/docs/reviews/2026-10-25-sprint-11-accounts-identity-payments.md)

### Added

- **Server and database.** Express API with PostgreSQL (Replit PostgreSQL via `DATABASE_URL`; embedded Postgres for local development and tests) and versioned migrations.
- **Real accounts.** Role picker (elder, caregiver, legal guardian), sign-up, sign-in, 30-minute idle / 12-hour sessions, and a 5-attempt lockout.
- **Separate persona records.** Elders, caregivers and guardians each have their own table: first and last name, contact number, email.
- **Profile photo.** Cropped and stripped of location data on the device, stored encrypted.
- **Social Security number for every role.** AES-256-GCM encryption, last four digits only, duplicate detection, password needed to change it.
- **Guardian payments.** A mandatory bank account for **no-fee ACH**, plus up to 5 credit or debit cards with one primary, through a Stripe-ready simulated vault (tokens and last four only).
- **Lower-environment guard.** Development, test and staging accept only test SSNs, bank numbers and cards. Production refuses to start without keys, Postgres and Stripe.
- **Audit.** Append-only audit log, *Security · recent activity* in My account, and `npm run audit:export` for masked FDIC and legal audit packages.
- Wiki page [Accounts, identity & payments](../features/accounts-identity-payments.md), plus server sections in [Data model](../architecture/data-model.md#server-database) and [Security & privacy](../architecture/security-and-privacy.md#server-side).

### Changed

- The site header shows **Sign in** and **Get started**, or **My account** when signed in. The demo is still available.
- The service worker never caches `/api` or `/vault` responses.
- Replit now deploys as an **Autoscale** server (`APP_ENV=staging`) instead of a static site.
- Caregiver header text contrast was fixed (it was flagged by axe at certain times of day).
- The demo end-to-end suite pins the clock to a weekday afternoon so its results don't depend on when it runs.

### Known issues

- Payments don't move money yet; production needs the Stripe adapter.
- There is no MFA, password reset or email verification for real accounts yet, and accounts aren't linked into a shared care circle.

## v0.4 — California localisation and documentation

**Commit:** `428fa2e` *Use San Francisco, California for all example places*

### Changed

- All example places moved to **San Francisco, California**: pharmacy (Fog City Pharmacy, 1840 Irving St), clinics (Golden Gate Family Medicine, Presidio Eye Care, Bay Heart Center), lab (Bay Area Lab) and a Stow Lake walk in Golden Gate Park in the care notes.
- Demo phone numbers use the **415** area code.
- The pilot sign-up placeholder reads *"e.g. California"*; the sample pilot cohort is in California.
- Demo data version bumped (`STATE_VERSION = 6`) so browsers holding older demo data reseed automatically.

### Added

- This **Product Wiki** (MkDocs Material site): product overview, 13 feature pages, architecture and security, roadmap, traceability matrix and contribution guide.

### Known issues

- The SOS responder demo address now uses Noe Valley, San Francisco.
- Elder's age is now **80** everywhere (website, emergency card, Health), matching her 1946 birth year.

---

## v0.3 — Health & Calendar

**Commits:** `1dc1731` *Run the dev server on port 5000 to match Replit's preview*, `dce35c2` *Add guardian Health and Calendar features*, `6c139a3` *Point weight helpers at story CC-93*

### Added

- **Health (CC-84 – CC-93)** for the guardian: a summary of highlights; heart-rate and blood-oxygen charts with a new simulated reading every 30 minutes (15/30/60 configurable); detection of high, low and sudden-change readings with guardian alerts; an accessible readings table; 30-day weight; activity rings, an hour-by-hour day strip, steps by hour, sleep stages and 7-day mood. See [Health insights](../features/health-insights.md).
- **Health sharing consent (CC-87):** Elder controls whether Guardian sees health readings, from her Privacy Center. Only Elder and Guardian can ever see readings.
- **Calendar (CC-94 – CC-98):** a full-month view of medication-related appointments with colour and icon per type, a month legend, an "Up next" banner, multiple appointments per day, day details (provider, medicines, escort, preparation), and add / edit / mark done / cancel. See [Care calendar](../features/care-calendar.md).
- Guardian Home tiles for **Health** and **Next appointment**; guardian Settings section for **Health readings** thresholds.
- Presenter controls: *Simulate a sudden heart-rate change* and *Simulate a low blood-oxygen reading*.

### Changed

- Dev server runs on **port 5000** to match Replit's preview.

### Quality

- 217 unit tests (new `health.test.ts`), 29 Playwright scenarios, axe-core clean on 24 screens.

---

## v0.2 — Website, security stories and tests

**Commits:** `d8dc28e` *Add website pages and complete the remaining Notion code stories*, `4e59e35` *Add e2e and accessibility test scripts*, `096dcca` *Add research, compliance, security and pilot drafts; close permission gaps*

### Added — website

- **How it works**, **Features**, **Who it's for**, **Privacy** and **Join the pilot** pages, real routes for every navigation link, and a mobile menu. See [Website & onboarding](../features/website-and-onboarding.md).

### Added — security and privacy stories

- Encrypted on-device storage with a non-extractable AES-256-GCM key (CC-26).
- App-switcher privacy cover and **Sign out everywhere** (CC-26, CC-27).
- Hash-chained, tamper-evident audit log with an integrity check in the Privacy Center (CC-28).
- Role permission matrix enforced on every action (CC-18, CC-19).
- Passphrase-encrypted export (CC-32); close the circle and delete its data (CC-33).
- Suspicious-access alerts (CC-35).
- File-type-checked, encrypted, watermarked documents (CC-67).
- Content Security Policy on production builds (CC-78).

### Added — product

- Review team console for legal documents (CC-24).
- On-device voice confirmation of doses (CC-73).
- Welcome tours and a free setup-call request (CC-75).
- In-app NPS survey (CC-76) and pilot dashboard with small-group suppression (CC-77).
- Gap fixes for CC-12, 14, 22, 39, 45, 48, 52, 59 and 64; colours tuned to WCAG 2.1 AA contrast (CC-71).

### Added — quality and documentation

- Vitest suites for the permission matrix, audit chain, SHA-256 and rules engine.
- `tests/e2e/e2e.py` (25 Playwright scenarios) and `tests/e2e/a11y.py` (axe-core audit of 22 screens, 0 violations).
- 16 working drafts in `docs/` for research, compliance, security and pilot stories (CC-1 – CC-10, CC-18, CC-30, CC-34, CC-74, CC-78, CC-79). See [Research & Compliance](../research-and-compliance.md).

### Fixed

- Every remaining data-changing action now goes through a permission check (new `handoffs` resource; elder-only and member-specific checks for check-in, SOS resolve, shift accept, consent and close circle).
- Corrected the CSP comment: a `<meta>` CSP cannot block framing.

---

## v0.1 — Initial prototype

**Commits:** `78c70c5` *Initial commit*, `ccb1a95` *Circle Care prototype: Keynote-style site and installable app for elder, caregiver and guardian*, `e5e532f` *Merge GitHub starter commit*

### Added

- A Keynote-style **landing page** and an **installable PWA** with three experiences on one shared data store:
    - **Elder:** three-button home, reminders, SOS with hold and countdown, call my person, decisions, text size, consent.
    - **Caregiver:** shift check-in, today's doses and tasks, hand-off, schedule.
    - **Guardian:** home, medications, approvals, care circle, schedule, activity, weekly digest, settings.
- The buildable MVP stories from the Notion backlog plus four approved features added during the build:
    - **CC-80** Persona switcher demo mode
    - **CC-81** Privacy Center
    - **CC-82** Smart hand-off summary
    - **CC-83** Weekly family digest
- Demo seed data, rules engine, service worker and web app manifest. Runs entirely in the browser.

## Related pages

- [Roadmap](../roadmap.md) — what comes after the prototype
- [Traceability matrix](../traceability.md)
- [Quality & testing](../architecture/quality-and-testing.md)
