# Call-backs, pill looks & kind errors

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-47 · Please call me, what pills look like, rides to appointments, Elder's day at a glance, a waiting summary, Log it again on notes, staying signed in, kind errors and not-found pages, accessibility and What's new pages, and two doors into the app |
| **Personas** | Elder (Please call me, day and next visit, pill look beside the dose), Guardian (records pill looks, marks rides needed), family member and caregiver (I called, I'll drive, waiting summary), website visitors (two doors, accessibility, What's new) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-457, CC-458 Please call me · CC-459, CC-460 Pill looks · CC-461, CC-462 Rides · CC-463, CC-471 Elder's day at a glance · CC-473 Log it again · CC-446 Waiting for my summary · CC-465 Stay signed in · CC-467 Not found · CC-468 Kind errors · CC-454 Two doors · CC-455 Accessibility · CC-469 What's new |
| **Last updated** | 2026-12-15 (Sprint 50) |

</div>

## Overview

**What.** Elder can ask one person for a call without pressing SOS, and sees when they called back. Guardian records what each pill looks like, and Elder sees it beside the dose. Appointments can be marked as needing a ride, and anyone in the circle can say they'll drive. Elder's home says the day in words and when the next visit is. People see what waits in their next summary and can read it early. A signed-in account is warned two minutes before it signs out for being idle. Errors and unknown pages are kind and give a way back. The website has an accessibility page, a What's new page and two doors: Start a circle, and I was invited.

**Why.** Elder wants a call, not an emergency. Pills change look when the pharmacy changes maker. Rides are the most common thing families scramble for. People who lose their place, their session or a page need a calm next step.

## User journey

1. On Home, Elder taps **Please call me**, picks a person and sees **You asked Family member to call**. After a day with no call, **Ask someone else?** moves the request.
2. The person asked sees **Elder would like a call** on Alerts and taps **I called**. Elder's card then says **Called back**.
3. **What pills look like** lists each medicine with **Colour**, **Shape** and **Marking**, all optional. A chip beside the medicine's name draws the shape in its colour and writes the look out in words.
4. **Rides** lists upcoming appointments. Guardian turns on **Ride needed**; family taps **I'll drive** and the row shows **Ride covered** with the driver's role. **Can't make it** gives it back.
5. Elder's Home says the day and part of the day in words, and when the next visit is.
6. On Notes, **Log it again** copies a past note into the box as a new draft; nothing saves until **Save**.
7. On Alerts, **Waiting for my summary** lists what waits, newest first, each with **Read now**.
8. Two minutes before the idle limit, **Stay signed in?** counts down with **Stay signed in** and **Sign out now**.
9. An error says what happened, offers **Try again** and **Go home**, and shows a short reference code. An unknown page offers **Go home** and **Go back**.
10. On the website, the first Tab stop is **Skip to content**. **Start a circle** goes to sign-up; **I was invited** explains each role and shows an example invitation. **Accessibility** and **What's new** are in the footer.

## Functional details & business rules

| Rule | Value |
|---|---|
| Please call me | Calm blue card, never SOS wording or styling; one open request per person; **Ask someone else?** after 24 hours |
| Pill look | Colour, shape and marking, each optional; for recognition only; Guardian and a caregiver who can propose medicine changes may record it; Family can't |
| Rides | Guardian marks a ride needed; anyone but Elder can say they'll drive; family sees the time and place only |
| Day at a glance | Words, not a live region; the next visit hides when there is none |
| Log it again | A new draft only; the old note is never changed |
| Waiting summary | Newest first; **Read now** marks it read early |
| Stay signed in | Warned 2 minutes before the idle limit; activity in one tab counts for all; the extension is logged |
| Errors | A reference code ties the screen to the server log, which holds no health details |
| Not found | The server answers 404 for an unknown path; a link without # is moved into the hash |
| What's new | Built from `docs/wiki/whats-new.md` at build time; the build fails on claim words, prices or person names |
| Accessibility page | Describes how we check; makes no legal promise |

## Permissions & privacy

No new policy resources. Call requests sit with the circle, pill looks with medicines and rides with appointments; see the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint50-data.test.ts` | Call requests and moving them; who may record a pill look and the words; rides; the day in words and the next visit; the waiting summary; What's new checks |
| Unit — `sprint50-ui.test.tsx` | The call-back card and the bell panel; the look chip; the pill-looks and rides pages by role; Elder's glance; the idle warning; kind errors; not found; accessibility, What's new and the two doors |
| Unit — `server/__tests__/sprint50.test.ts` | The idle limit in the config, keeping a session alive and logging it, 404 for unknown paths, and error reference codes |
| E2E — `sprint50.py` | *Please call me* · *I called* · *Day at a glance* · *Record a pill look* · *Look beside the dose* · *Rides* · *Not found* · *Link without #* · *Skip to content and two doors* · *Accessibility and What's new* |
