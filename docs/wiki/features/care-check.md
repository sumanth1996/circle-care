# 3-month care check

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-28 · A short look back every 3 months, with Elder's voice first |
| **Personas** | Guardian (gets the reminder, reads the counts and answers, adds next steps), Elder (answers three questions, picks who sees her answers), Family member and other family (answer three questions), Caregiver and other paid caregivers (never asked, see nothing) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-303 The 3-month reminder and plain counts · CC-304 Elder's and the circle's answers · CC-305 Next steps from the review |
| **Last updated** | 2026-11-30 (Sprint 35) |

</div>

## Overview

**What.** Every 3 months Guardian gets one reminder: "Time for Elder's 3-month check. A short look back, about 2 minutes." The review shows plain counts from the last 3 months (missed check-ins, help requests, changes noticed), never a score or a label. Elder, Guardian and family answer three short questions. Guardian reads the answers, Elder's first, and turns what she learns into next steps.

**Why.** Day to day, a family reacts to the latest call or alert. Slow changes, and what Elder herself would like to be different, are easy to miss until something goes wrong.

**Business value.** A regular, calm moment to step back keeps the care plan current, gives Elder a say in it, and turns worries into owned next steps instead of more group-chat messages.

## User journey

1. On the day a check falls due, 90 days after the last one or after the circle started, Guardian gets one reminder outside her quiet hours. Her lock screen shows only "Time for Elder's 3-month check".
2. Guardian opens **Elder's last 3 months**: "Just counts, no judgments. Days Elder wasn't sharing aren't counted." Then three lines, such as **4 missed check-ins**: days Elder didn't answer her daily check-in, and the footer "These counts can't tell you how Elder is. If something worries you, talk with Elder and her care team. In an emergency, call 911."
3. Guardian taps **Continue**, or **Later** once: "We'll remind you once more in 7 days."
4. Elder's home says **Guardian would like to hear how things are going. Three short questions.** She answers What's going well?, What's getting harder? and What would help? with large buttons and **Read this to me**, and can skip any of them. She picks who sees her answers; Guardian only until she changes it.
5. Family member sees **Guardian's 3-month check** on his Help board and answers the same three questions. Guardian and Elder see his answers.
6. After Continue, Guardian reads **What Elder and the circle said**, Elder's answers first, then each person's with their name, and can answer the questions herself.
7. Under **Next steps**, Guardian writes a step and picks where it goes: **Next visit** (the visit question list), **Care task** (who and which day) or **Decide together** (a family decision with 2 or 3 options, Elder asked first). Before it saves, the app says who will be able to see it there.
8. Guardian taps **Finish the check**. The next one falls due 90 days after this one did.

## Functional details & business rules

| Rule | Value |
|---|---|
| When | Every 90 days from the last check, or from the circle's start (Elder's consent) |
| Reminder | One, to Guardian only, outside her quiet hours; Later once, then once more 7 days on |
| Counts | Missed check-ins, help requests and changes noticed in the 90 days before the check fell due |
| Not counted | Days Elder wasn't sharing (any part of the day), and her resting or away days |
| Changes line | Shown only while Elder lets Guardian see change notes; settled changes still count |
| Never shown | A score, a trend, a label or a diagnosis |
| Questions | What's going well?, What's getting harder?, What would help? Each up to 400 characters, each can be skipped |
| Who is asked | Elder, Guardian and family who can see the check now; never a paid caregiver |
| Who sees answers | Elder's: the people she picks (Guardian by default). Anyone else's: Guardian and Elder |
| Next steps | Up to 200 characters; Next visit, Care task (one-off, on a day from today) or Decide together (2 or 3 options) |
| Phones | Lock screens show only "Time for Elder's 3-month check" or "Update from Circle Care" |

## Permissions & privacy

The check adds a `careCheck` resource to `MATRIX`: Elder, Guardian and family read and write (answer), only Guardian responds (Later, Continue, next steps, Finish), and a paid caregiver has no access (footnote 19 of the [permission matrix](../../security/permission-matrix.md)). Only Elder changes who sees her answers, through `setAnswersTo()`; a general settings write can't. Pausing sharing pauses family's access and leaves those days out of the counts. Every refusal is audited.

## Data captured

`state.careChecks` (`CareCheck`, with `CareCheckAnswer` and `CareCheckStep`), `state.careCheckStart`, `state.sharingPauses` (`SharingPause`) and `settings.careCheckAnswersTo`. All are listed in the [data inventory](../../compliance/09-data-inventory.md). Answers and next steps are health-related personal data about Elder; the counts are worked out when shown and never stored.

## Demo

Presenter controls → **Load the 3-Month Care Check scenario**. It moves the clock 90 days ahead over dummy data: 4 missed check-ins, a resting day, two days with sharing paused, 5 help requests (one while she wasn't sharing, so 4 count), 3 changes noticed and a dummy check-up for the visit list. Every record is marked as demo or named as a dummy profile.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint35.test.ts` | When a check falls due, one reminder outside quiet hours, Later once and the reminder 7 days on, Continue and Finish; the counts and the approved wording, days not sharing and resting days left out, the changes line left out; who is asked, who sees answers, skipped answers, refusals for Caregiver and anyone but Elder; next steps to the visit list, a waiting list, a care task and a family decision, with who sees each |
| E2E — `sprint35.py` | *Guardian's reminder and the three counts* · *Later once, then 7 days on* · *Elder answers, skips one and picks Family member* · *Family member answers and sees what Elder shared* · *Caregiver is never asked* · *Guardian reads Elder's answers first and adds three next steps* · *the decision reaches Elder first* |
| Accessibility — `a11y.py` | The 3-month check for Guardian, Elder and Family member |
