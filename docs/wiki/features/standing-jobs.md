# Standing jobs

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-40 · Jobs that come round every week, month or three months, each with one owner, cover for one round and Guardian's view of the gaps |
| **Personas** | Guardian (makes jobs, asks someone to own one, nudges, ends a job), Family member (owns jobs, ticks rounds, asks for cover, hands a job back), Elder and Caregiver (never see standing jobs) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-361 Standing jobs with one owner · CC-362 Hand back and cover once · CC-363 Guardian sees the gaps |
| **Last updated** | 2026-12-09 (Sprint 46) |

</div>

## Overview

**What.** Guardian makes a standing job, such as "Book Elder's eye check-up" every three months, and gives it an owner or leaves it open. Each round becomes the owner's task on its due day; ticking it schedules the next round. An owner can ask someone to cover one round, or hand the job back. Guardian sees every job with its owner, next due day and state, overdue first, and can nudge the owner once a day.

**Why.** The jobs that repeat slowly (eye tests, prescriptions, the post) are the ones that slip, because nobody owns them.

**Business value.** Every repeating job has one name next to it, and Guardian sees the gaps without chasing anyone.

## User journey

1. Guardian opens **Standing jobs** and taps **New standing job**: a name, how often, the first due day and an owner, or **No one yet**.
2. A job with no owner shows **Needs an owner**. Guardian can **Ask someone to take it**; that person gets one notice and can tap **I'll take it on**.
3. On the due day, the round shows on Family member's home under **Standing jobs for you**. **Done** ticks it and schedules the next round once.
4. Family member taps **Ask someone to cover once**. The job shows **Needs cover** from the day before it's due. Someone taps **I'll cover it**; only that round moves, and the owner has it again from the next one.
5. **Hand it back** leaves the job with **Needs an owner** and sends Guardian one notice.
6. Guardian's list shows **Overdue** first. **Nudge** sends the owner one reminder; a second nudge that day says "You've already nudged them today. You can nudge again tomorrow."

## Functional details & business rules

| Rule | Value |
|---|---|
| How often | Weekly, monthly or every 3 months. A monthly job on the 31st falls on the last day of shorter months |
| Name | Up to 60 characters |
| Who makes or ends a job | Only Guardian |
| Who owns or covers | Active Guardians and family members in the app, not family by text |
| Ticking a round | Only whoever does that round (the owner, or the person covering) |
| States | Overdue, Needs cover, Needs an owner, On track, in that order |
| Nudge | Guardian only, for an overdue round, once a day per round |
| Notices | One each for: asked to own, given a job, handed back, asked to cover, covered, nudged |

## Permissions & privacy

New resource `standingJobs`: read Guardian and family; write Guardian; respond Guardian and family. Elder and caregivers never see it. A job's name is free text that can say what care Elder gets, so it is treated as health information. The access log names the action only, never the job's name. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`standingJobs` (name, how often, owner, who was asked to own it, who made it and when, when ended) and each job's rounds (due day, done when and by whom, cover asked and accepted, nudge days).

## Demo

The demo has three dummy jobs: the eye check-up (on track), the pharmacy call (overdue, Family member's) and sorting the post (no owner). Open `/#/app/guardian/jobs` as Guardian and Family member's home.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint46-jobs.test.ts` | Every acceptance criterion of CC-361 to CC-363: making a job, Needs an owner, asking someone, adopting, the round on the due day, ticking and the next round once, month-end dates, hand back with one notice, cover for one round only, the list order and states, the gap count, nudge once a day, ending a job, Elder and caregivers never seeing it |
| E2E — `sprint46.py` | *Guardian sees jobs overdue first, nudges once a day, makes a job* · *Family member ticks a round, takes on a job, asks for cover and hands one back* · *Caregiver sees none of it* |
| Accessibility — `a11y.py` | `/app/guardian/jobs` and `/app/family/jobs` |
