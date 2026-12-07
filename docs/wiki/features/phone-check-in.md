# Phone check-in

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-32 · A daily check-in call for Elder: press 1 to check in without the app, 2 to ask Guardian to call, 9 to stop the calls. Simulated in the prototype; nothing is ever dialled |
| **Personas** | Elder (says yes to the calls herself, answers them, turns them off), Guardian (sets up the call and the number, sees whether Elder answered, gets "Elder asked you to call"), Family member (sees that a call is set up, with the number masked) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> (simulated calls only) |
| **Related stories** | CC-285 Daily check-in call setup · CC-286 Check in by pressing a key · CC-287 Missed and failed calls |
| **Last updated** | 2026-12-07 (Sprint 33) |

</div>

## Overview

**What.** Elder or Guardian sets up a short call each morning, inside Elder's check-in window. On the call Elder presses 1 to check in, the same as tapping "I'm OK" in the app, or 2 to ask Guardian to call her. If nobody answers, the call rings once more 15 minutes later. Guardian still gets the usual missed check-in alert when the window closes, and no earlier or extra alert.

**Why.** Some days Elder doesn't open the app, and a phone that rings is easier than an app to remember. A key press tells the family she's fine without a conversation.

**Proof of concept.** The call plays on a simulated call screen in the app, labelled "Simulated call, no phone is dialled". Only dummy numbers from 555-0100 to 555-0199 are accepted. A real build needs a telephony vendor with a BAA, call consent records and counsel's review, which are out of scope here.

## User journey

1. Guardian opens **Daily check-in call** from her menu, enters a demo number and 8:30 AM, and taps **Save and ask Elder**. The status reads "Waiting for Elder's yes".
2. On her home, Elder sees **A daily check-in call?** and taps **Yes, call me**. Nothing rings until she does.
3. At 8:30 her home shows **Your check-in call is ringing**. She taps **Answer**; the simulated call reads "Hello Elder. This is your Circle Care check-in call. Press 1 if you're fine…" aloud.
4. She presses 1. Her check-in is saved, and Guardian sees it as she would any other.
5. Another day she presses 2. Guardian gets "Elder asked you to call".
6. Another day she doesn't answer at 8:30 or 8:45. At 10:16, 15 minutes after the window closes, Guardian gets the usual "Elder hasn't checked in today" alert, and nothing before it.
7. If Elder then checks in in the app, Guardian gets "Elder checked in. All clear." and no more calls go out that day.
8. Elder presses 9 on a call, or taps **Turn off calls** in the app, and the calls stop the same day. Only Elder can turn them on again.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who sets it up | Elder or Guardian. A setup or change by Guardian waits for Elder's yes, even if the calls were on |
| Elder's yes | Only Elder turns the calls on, from her home or the call page. Setting it up herself is her yes. She can say no thanks |
| Number | Dummy numbers 555-0100 to 555-0199 only, with or without an area code. Masked in lists to the last two digits; only Elder and Guardian can show it in full |
| Time | Inside Elder's check-in window, early enough that the retry 15 minutes later is inside it too (8:00 to 9:44 AM in the demo) |
| On the call | 1 checks in (the same record as the app's, marked "by phone"). 2 sends Guardian "Elder asked you to call". 9 turns the calls off. Any other key repeats the choices |
| What the call says | Never a medicine, a reading or a condition |
| Ringing | Rings for 2 minutes. Not answered, hung up, or answered with no key pressed for 5 minutes counts as unanswered |
| Retry | Once, 15 minutes after the first call, only if the first went unanswered |
| Can't connect | Counts as unanswered, and is in the audit history |
| Missed calls | Raise no alert of their own. The missed check-in alert (CC-52) goes out at its usual time |
| All-clear | When Elder checks in after a call went unanswered or couldn't connect, Guardian gets "Elder checked in. All clear." |
| No call | After Elder has checked in, on a resting or away day (CC-129), after she answered, or when the app wasn't open within 15 minutes of the call's time |
| Turning off | Elder (on a call or in the app) or Guardian (in the app). A ringing call stops at once, and no more go out that day |
| Who sees the calls | Elder and Guardian see today's calls and whether Elder answered. Family members see only that a call is set up, with the number masked. Caregivers don't see it |

## Permissions & privacy

Two new resources: `checkinCall` (read Elder, Guardian, family; write Elder and Guardian) and `checkinCall.number` (read and write Elder and Guardian). The number is personal data and is masked wherever it's listed. Today's calls say whether Elder checked in, so they're health information, shown only to Elder and Guardian. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`checkinCall` (the number, the time, who set it up and when, on or off, Elder's yes and when, her no thanks, who turned it off, when and how), `callAttempts` (the day, first call or retry, when it rang, when Elder answered, what happened, when it ended, and whether it was a demo call) and `checkins[].via` ("call" for a check-in by phone).

## Demo

No call is set up when the demo starts. As Guardian, open `/#/app/guardian/check-in-call` and set one up with a number such as (415) 555-0142; then as Elder, say yes on her home. **Demo controls** on the call page ring the call at once or make the next call fail to connect, so a presenter needn't wait for 8:30. Every person and number is dummy data, and nothing is ever dialled.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint33.test.ts` | Every acceptance criterion of CC-285 to CC-287: Guardian's setup waits for Elder's own yes, her yes and no thanks, a change waits again, times inside the window, who can set it up; stopping on a call or in the app the same day; the masked number and who sees it in full; only dummy numbers, and no code that dials or reaches the network; 1 is the same check-in as the app's, 2 sends "Elder asked you to call", other keys, no medicine, reading or condition in anything the call says, only Elder answers; two unanswered calls give the same Guardian alerts at the same times as no calls at all, the one retry, hang-ups, the all-clear, a failed connection in the audit history, resting days and late starts |
| E2E — `sprint33.py` | *Guardian sets up the call and it waits for Elder* · *Elder says yes on her home* · *The 8:30 call rings and Elder presses 1* · *Elder presses 2 and Guardian is asked to call* · *Unanswered at 8:30 and 8:45, then the usual missed check-in alert* · *A call that can't connect, then the all-clear* · *Elder presses 9 and the calls stop* · *Family member sees the number masked* |
| Accessibility — `a11y.py` | The check-in call page for Elder, Guardian and Family member, and the simulated call screen |
