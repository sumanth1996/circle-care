# My hours

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-34 · A paid caregiver's hours, a week at a time, worked out from her check-in and check-out, sent to Guardian |
| **Personas** | Caregiver (sees and corrects her own hours, sends a week), Guardian (sees the weeks sent to her, read only) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-152 Timesheet from check-in and check-out |
| **Last updated** | 2026-12-07 (Sprint 41) |

</div>

## Overview

**What.** **My hours** shows Caregiver's week, Sunday to Saturday: each day's check-in, check-out, hours and tasks done, and the week's total. A day with no check-out is flagged. She can correct a time with a reason, then send the week to Guardian once it has ended. Guardian sees "Hours from Caregiver, week of October 11" under Approvals, with the same table, read only.

**Why.** The times are already recorded when she checks in and out, so nobody has to keep a separate record or add it up by hand.

**Business value.** One shared, checkable record of hours for the caregiver and Guardian. This is hours only: pay, rates, approving and disputing a week are not part of it (CC-153).

## User journey

1. Caregiver opens **My hours** from her menu, or from **Your schedule**. This week shows first, with today's shift as **On shift**.
2. The strip at the top draws each day's visit as a bar, so a gap stands out. The table lists every day of the week, with **No visit** on days off.
3. She taps **Earlier week**. Thursday says **Check-out missing** and counts 0 h until she adds it.
4. She taps **Add check-out**. The time starts at her shift's end; she picks a reason, such as **Forgot to check in or out**, and taps **Save correction**.
5. The row now shows the time with **Corrected** and the reason. The week's total updates.
6. With nothing missing and the week over, she taps **Send to Guardian**. The week is locked: "A sent week is locked, so its times can't be changed."
7. Guardian gets an update and sees the week under **Approvals**, with **Print this week**. There's nothing to approve or dispute there.

## Functional details & business rules

| Rule | Value |
|---|---|
| Weeks | Sunday to Saturday, like the rota. This week and the 8 before it |
| A day's hours | Check-out minus check-in, for each visit, counted on the day of the visit (even one that runs past midnight) |
| Check-out missing | A past visit with a check-in and no check-out. It counts nothing until it's added |
| Today | A visit still going shows as **On shift** and isn't counted yet |
| Tasks done | The care tasks and rota tasks she finished that day |
| Correcting a time | Only her own visits, from a past day or today once she's checked out. A reason from a fixed list. A check-out earlier than the check-in is the next morning. Not more than 24 hours, not in the future |
| What a correction keeps | The visit keeps its own time; the correction is a new record, and the access log keeps the time before |
| Sending | Only once the week has ended, with nothing missing and no shift still going |
| After sending | The week is locked. No more corrections, and it can't be sent twice |
| Who sees it | Only the caregiver herself and Guardian. Elder, family members and other caregivers don't |
| Not included | Pay, rates, money, approving or disputing a week (CC-153) |

## Permissions & privacy

A new resource, `hours`: read Guardian and paid caregivers, write paid caregivers. A caregiver reads only her own hours (`canSeeHours()` in `src/data/hours.ts`). Check-in and check-out times, and every correction, are classed as health information in the data inventory, since they show when Elder had care. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`hoursCorrections` (the visit, which time, the time before, the new time, the reason, who and when) and `hoursWeeks` (whose week, the week, who sent it and when). Hours themselves are worked out from `visits` each time; nothing is copied.

## Demo

In the demo, Caregiver's oldest visit of the past week has no check-out, so My hours flags it under **Earlier week**. Open `/#/app/caregiver/hours` as Caregiver, then `/#/app/guardian/approvals` as Guardian after sending. Every person and time is dummy data.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint41-caregiver.test.ts` | Who sees hours; weeks Sunday to Saturday; each day's hours, the flagged missing check-out and the week's total; tasks done; corrections with a reason, what they keep and what's refused; sending only when nothing's missing and the week is over; the lock; Guardian's read-only view; the screens show no money |
| E2E — `sprint41_caregiver.py` | *This week with today's shift still going* · *A missing check-out flagged, then added with a reason* · *Sending the week, which locks it* · *Guardian sees the week under Approvals, read only* |
| Accessibility — `a11y.py` | My hours |
