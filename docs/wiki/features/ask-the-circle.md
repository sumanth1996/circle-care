# Ask the circle

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-33 · A paid caregiver on shift asks the circle to cover a care task or one of her rota shifts, through the Help board |
| **Personas** | Caregiver (asks while checked in, sees who took it), Guardian (picks who an ask goes to, is told of every ask), Family member and other people Guardian picks (see the ask on their Help board and take it), Elder (sees it on her Help board) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-149 Ask the circle for help |
| **Last updated** | 2026-12-07 (Sprint 41) |

</div>

## Overview

**What.** While she's checked in, Caregiver can ask the circle to cover a care task on today's list, or one of her upcoming rota shifts, with an optional short note. The ask appears on the Help board of the people Guardian picked. The first person to tap **I'll do it** gets it: the task leaves Caregiver's list, or the shift moves to them on the rota, and Caregiver sees who has it.

**Why.** A caregiver who can't finish a task, or can't make a shift, today has to phone around. Asking the people Guardian already trusts, in one place, gets it covered sooner and leaves a record of who did what.

**Business value.** Fewer missed tasks and uncovered shifts, without Guardian having to arrange every swap herself.

## User journey

1. Caregiver, checked in, taps the hand icon on **Help with shower** on Today (or **Ask the circle** on a shift under Your schedule).
2. The sheet shows the task and its time, a note box (optional, up to 280 characters) and who will see it: "Family member will see it, and Guardian and Elder." A note that names a health detail gets the same check as the Help board, with **Ask anyway** or **Edit**.
3. She taps **Send to the circle**. Guardian is told. The task row says "You asked the circle. No one has it yet." with **Take it back**.
4. Family member sees "Care task: Help with shower" on his Help board and taps **I'll do it**.
5. On Caregiver's Today, the task has left her list and shows under **Covered by the circle**, "With Family member". She's told who has it.
6. If no one has taken it a day after she asked, or by its time if that comes first, she and Guardian are told once.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who can ask | A paid caregiver, only while checked in. The buttons don't show otherwise |
| What she can ask about | A care task on today's list that's hers and not done yet, or one of her own rota shifts that hasn't started. One open ask per task or shift |
| Who it goes to | The people Guardian ticks under **Who a caregiver can ask** on her Help board. Until she picks, everyone she could pick for help requests. Never the caregiver who asked |
| A shift | Goes only to people who work shifts (family members and paid caregivers). Guardian doesn't take one herself |
| The note | Optional, up to 280 characters, with the health-detail check. It's never written to the access log |
| First "I'll do it" wins | A second person at the same moment sees who has it. The caregiver who asked can't take her own ask |
| A task taken | Leaves her list and shows under Covered by the circle. When the person finishes, it counts as done by them |
| A shift taken | Moves to that person through the rota, marked as changed by them, with its open tasks |
| Can't anymore, or Guardian cancels | The ask opens again (or closes); a shift goes back to the caregiver who asked |
| Take it back | Only the caregiver who asked, while no one has it |
| No one took it | The caregiver and Guardian are told once, a day after the ask or by its time, whichever comes first |
| A task she did herself | Her open ask on it closes |

## Permissions & privacy

Asking is its own action, `ask` on `help`, for a paid caregiver on shift only, so it never widens who may write help requests. Who sees an ask follows `help`: the people picked, plus Elder and Guardian, and the caregiver who asked. Guardian's pick is `askCircleTo`, which only Guardian changes. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`help[].taskId` (the care task asked about), `help[].shiftId` (the rota shift asked about) and `askCircleTo` (who an ask goes to). Every ask, take, give-back and refusal is in the access log, without the note.

## Demo

Open Caregiver's Today on a weekday morning while she's on shift and tap the hand icon on a care task. Sign in as Family member to take it. To ask about a shift, load the Shift Patterns scenario first, since the default demo has no rota shifts. Every person and time is dummy data.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint41-caregiver.test.ts` | Asking only while checked in, only about her own open tasks and upcoming shifts; who it goes to and Guardian's pick; the note kept out of the access log; first "I'll do it" wins and the asker can't take her own; a shift moving and moving back; finishing a covered task; take it back; the one-time notice; a task she did herself |
| E2E — `sprint41_caregiver.py` | *Caregiver asks the circle to cover a task, with a note* · *Family member takes it* · *The task moves to Family member and Caregiver sees who has it* |
| Accessibility — `a11y.py` | Caregiver's Today and the Help boards, already in the sweep |
