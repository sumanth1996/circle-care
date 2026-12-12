# Care plan, catch-up & emergency access

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-44 · A guided care-plan setup, Elder's own review of her plan, a "since you were last here" card on Home, and break-glass emergency access for an off-shift caregiver |
| **Personas** | Guardian (care-plan setup), Elder (reviews her plan, sees the emergency access log), Guardian, caregiver and family member (catch-up card), caregiver off shift (emergency access) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-158 Guided care-plan setup · CC-159 Elder reviews her care plan · CC-417 Since you were last here · CC-418 Caught up · CC-348 Break-glass emergency access |
| **Last updated** | 2026-12-12 (Sprint 48) |

</div>

## Overview

**What.** Guardian sets up Elder's care in six steps with a summary at the end. Elder reads the plan in plain words and says it's right or asks for a change; when the plan changes after she agreed, she's asked again. Each Home shows what's new since the last visit, with one tap to clear it. A caregiver who is off shift can open Elder's emergency card and medicine list, read-only, for 60 minutes in an emergency, and Elder and Guardian are told at once.

**Why.** Setting up care should feel finished, Elder should agree to her own plan, nobody should have to scroll to find what changed, and an emergency shouldn't wait for a shift to start.

## User journey

1. Guardian's Home shows **Care plan: 3 of 6 set up**. The setup walks **Medicines**, **Daily tasks**, **Care schedule**, **Emergency card**, **Appointments** and **Privacy choices**, each with **Done, next step**, **Skip for now** and **Previous step**. **Summary** lists what's set up and what's missing.
2. Elder's Home shows **Your care plan** with **Read my plan**. The sheet groups her medicines, tasks, visits and who sees what in plain words. **This is right** saves her agreement with the plan's version; **I'd like a change** tells Guardian.
3. After 30 minutes away, Home opens with **Since you were last here**: unread messages, new tasks, updated notes and open help asks, each a link to its list. **Caught up** clears it; the card shrinks away (or just goes, with reduced motion).
4. Off shift, the caregiver's Today shows **Emergency access**. The sheet asks **Why do you need it?** with four reasons. **Open emergency access** shows **Elder's emergency information**, read-only, with **Closes in 60 minutes** and **End now**.
5. Elder and Guardian see each use under **Emergency access** in the Privacy Center: who, when, why, and whether it ended early or closed by itself.

## Functional details & business rules

| Rule | Value |
|---|---|
| Care-plan setup | Guardian only; progress is saved per step; a step counts as set up when the data exists or Guardian marked it done |
| Plan version | A short hash of what Elder agreed to is kept, never the plan's words; when it changes the version goes up and Elder is asked once again |
| Elder's agreement | Saved in a consent record with the plan version, time and who; Guardian is told |
| Catch-up | First visit starts the record with no card; a new visit is 30 minutes after the last; counts stop at 99+; each count follows what that person may read |
| Emergency access | A caregiver who isn't checked in on a shift, with one of four reasons; read-only emergency card and medicines for 60 minutes; ends early or closes by itself |
| Who is told | Elder and Guardian at once; the alert title has no reason or health detail; after 3 uses in 30 days they're asked to review it |
| Paused sharing | Emergency access still works while sharing is paused |

The 60-minute limit is checked against the clock every time access is asked for, not by a timer, so a page left open can't keep it alive. In this prototype there is no care-data server, so that check runs in the shared permission rule (`can()`); with a real server it moves there.

## Permissions & privacy

New resources `carePlan` (Elder and Guardian read; Guardian writes; Elder responds) and `emergencyAccess` (Elder and Guardian read; a caregiver records). See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint48-data.test.ts` | Steps, summary and version bump; Elder's consent record; catch-up gaps, counts and Caught up; emergency access rules, expiry, alerts, review and log |
| E2E — `sprint48.py` | *No card on first visit* · *Since you were last here and Caught up* · *Care-plan setup to summary* · *Elder says it's right* · *Emergency access opened and ended* · *Privacy log* |
