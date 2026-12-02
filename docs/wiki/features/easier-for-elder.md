# Easier for Elder

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-29 · Elder chooses her home, hears every change confirmed, and every screen works at large text, small screens and by keyboard |
| **Personas** | Elder (picks her tiles, hears and sees confirmations), Guardian (can suggest a layout Elder accepts or keeps), the product team (reading-level warnings, the accessibility sweep, the task test) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-272 My home · CC-273 Reflow at 320 px and 200% zoom · CC-274 Confirmations Elder can hear and see · CC-275 Tap targets of 44 px · CC-276 Accessibility sweep of every screen · CC-277 Unassisted task test (synthetic) · CC-278 Reading level of Elder's words |
| **Last updated** | 2026-12-02 (Sprint 30) |

</div>

## Overview

**What.** Elder picks which tiles show on her home from a new **My home** screen. Her medicines and SOS always stay, each with a line saying why. Guardian can suggest a layout, and nothing changes until Elder says yes. Every change Elder makes is confirmed in large type for 4 seconds and, with Read aloud on, spoken. A problem says what went wrong, then what to do. Every Elder screen now reflows at 320 px wide and at 200% zoom, every tap target is at least 44 by 44 px, and the accessibility sweep covers every screen in the app.

**Why.** A home with eleven tiles is a lot to scan at Elder's largest text. A quiet "Saved" toast is easy to miss. The earlier sweep covered about 60 screens and left newer ones out.

**Business value.** Elder keeps the home she wants and stays in charge of it. Fewer missed confirmations means fewer repeat taps and calls to Guardian. The sweep, the reading-level warning and the task test keep the app usable for elders as it grows.

## User journey

1. On her home, Elder taps **My home** (under More). The screen says **Pick what you see on your home. Each change saves right away.** and **Your home shows 11 tiles.**
2. **Always on your home** lists My medicines and SOS with a lock and why they stay: "Your medicines always stay, so you never miss one." and "SOS always stays, so help is one tap away."
3. Under **You choose**, Elder turns a tile off, such as **Call my person**. A large dark box says **Saved. Your home now shows 10 tiles.** for 4 seconds, and with Read aloud on she hears the same words.
4. Guardian opens **Settings → Elder's home screen**, sees what Elder's home shows and taps **Suggest a layout**. She picks tiles and taps **Send to Elder**: "Sent to Elder. Nothing changes until she accepts it."
5. Elder's home shows **Guardian suggested a new layout for your home. Nothing changes unless you say yes.** with **Look at it**. On My home she sees what it would hide and what it would show again, and taps **Use this layout** or **Keep mine**. Guardian gets an update either way.
6. If Elder sends a form empty, such as a suggestion with nothing typed, a white box with a red border says **Nothing was sent. Type your idea in the box, then tap Send suggestion.** and reads it aloud.

## Functional details & business rules

| Rule | Value |
|---|---|
| Tiles Elder can hide | Call my person, I could use a hand, Is this a scam?, Coming today, Family chat, My day, Your next steps, This week's tip, Taking a quiet day? |
| Always shown | My medicines and SOS, with a line saying why |
| Always shown when due | Prompts that aren't tiles: the daily check-in, Undo, Plan B, a decision, the 3-month questions, Guardian's suggested layout, and "I'm back" while resting |
| Family chat tile | Stays in step with **Show chat on my home** from CC-165 |
| Who changes Elder's home | Only Elder. Anyone else's try is refused and audited |
| Guardian's suggestion | Guardian only. One at a time; she can take it back. Elder accepts or keeps her own; Guardian is told |
| Confirmation | Large type, 4 seconds, spoken with Read aloud on; the words heard are the words shown |
| Problem | What went wrong, then what to do, shown with a warning sign and read aloud |
| Reflow | No sideways scrolling and nothing cut off at 320 by 700 px or at 200% zoom (640 by 450 CSS px) |
| Tap targets | At least 44 by 44 px on Elder's screens; links inside a sentence are allowed; any other exception is listed with its reason in `tests/e2e/tap-target-exceptions.json` (none today) |
| Reading level | Grade 6 or below for Elder's words; names of medicines, people and the app are skipped; anything above shows as a warning on the build, never a failure |

## Accessibility sweep (CC-276)

`tests/e2e/a11y.py` now audits every route in `src/App.tsx` with axe (WCAG 2.1 A and AA), and a unit test fails if a new route isn't in it. Screens whose address carries an id (after-visit notes, the printable question list, a scam report) are opened by link, the sign-in and invitation screens are checked signed out, and the account, two-step and lost-phone recovery screens get a second pass against the real server in CI. The per-screen results are in the Browser tests run's log and in the Sprint 30 page in Notion. `tests/e2e/sprint30.py` adds reflow, tap-target and keyboard checks on every Elder screen and writes `tests/e2e/out/s30-elder-checks.txt`.

## Unassisted task test (CC-277)

A synthetic round of six everyday tasks (take a dose, ask for help, read a message, see who's coming, change a tile, undo) with eight dummy elders labelled SYNTHETIC, run from a fixed-seed model. **No real person took part and nothing in it is evidence about real elders.** It checks the plan: the tasks, the recording sheet and the tap paths, which the browser test walks in the app. See [Unassisted task test (synthetic)](../../research/14-unassisted-task-test.md).

## Permissions & privacy

No new resource. `elderHiddenTiles` is one of Elder's own settings (`ELDER_SETTINGS`), so only she changes it; `elderTileSuggestion` can't be written through settings at all, only through `suggestHomeLayout()`, which needs Guardian's `settings` write. Both are operational data with no health content, listed in the [data inventory](../../compliance/09-data-inventory.md). Every refusal is audited.

## Data captured

`settings.elderHiddenTiles` (the tiles Elder hid) and `settings.elderTileSuggestion` (`hidden`, `by`, `at`). Nothing is stored for confirmations, the reading-level check or the task test.

## Demo

Sign in as Elder, open **My home** from More, and turn a tile off. Then sign in as Guardian, open Settings → **Elder's home screen** and suggest a layout; sign in as Elder again to accept or keep it.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint30.test.ts` | Only Elder changes her home; medicines and SOS stay; the count and "Saved" line; the chat tile in step with its setting; Guardian's suggestion changes nothing until Elder accepts, Guardian told either way; refusals audited; settings classified; confirmations and problems worded right; every route in `a11y.py`; the synthetic round fixed by its seed and its page matching; reading-level scoring, allowed names and the build warning |
| E2E — `sprint30.py` | *Elder hides a tile, sees and hears the count* · *a problem says what went wrong, then what to do* · *Guardian suggests a layout; nothing changes until Elder accepts* · *every Elder screen reflows at 320 px and 200% zoom* · *every tap target is 44 px or listed* · *every control reachable by Tab with a visible focus ring* · *the six task paths, with their taps* |
| Accessibility — `a11y.py` | Every route in the app, by axe |
| Build — `npm run reading-level` | Elder's words above grade 6, as warnings |
