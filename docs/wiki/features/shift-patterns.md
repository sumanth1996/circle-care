# Shift patterns & coverage

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-23 · Repeating rotas and four weeks of coverage |
| **Personas** | Guardian (sets the rota, fills gaps), Caregiver and other caregivers (see their shifts and tasks, mark days they can't work, say yes or no to covering), Family member (can be put on a shift or asked to cover), Elder (sees who is coming today) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-264 Repeating rota · CC-265 Change one or all after · CC-266 Tasks follow the shift · CC-267 Days I can't work · CC-268 Four weeks of coverage · CC-269 Task lists per shift type · CC-270 Coming today · CC-271 Demo scenario |
| **Last updated** | 2026-11-28 (Sprint 28) |

</div>

## Overview

**What.** Guardian sets a rota once: every week on chosen days, every other week, or some days on and some off. Circle Care keeps 8 weeks of shifts made from it. Each shift carries the task list for its type (morning, evening or overnight), and those tasks go with the shift to whoever covers it. Caregivers mark days they can't work. Guardian sees the next 4 weeks with gaps first and fills them from the Help board or by asking one person. Elder's home says who is coming today.

**Why.** The weekly shifts from CC-54 repeat every week and nothing else. Real home care runs on rotas like "two days on, one off", changes for one day at a time, and breaks when someone is ill. Gaps were only visible a week ahead.

**Business value.** Fewer missed visits and less coordination by text message, and a schedule Guardian can trust for a month ahead.

## User journey

1. Guardian opens **Rota & coverage** and taps **New repeating rota**. She picks how it repeats, the days, start date, times, shift type and caregiver, and sees the next 6 weeks of dates before saving.
2. To change one shift she taps **Change** and picks **Just this shift** or **This and all after**. The second shows the next 6 shifts before and after; shifts already changed on their own keep their change.
3. Caregiver sees **My shifts** on her schedule with each shift's tasks. A task that came from someone else's shift says **Moved from Evening caregiver's shift**. She ticks tasks off on the day.
4. Caregiver taps **Days I can't work**, picks the days and can add a reason only she sees. Her shifts on those days become gaps and Guardian is told, without the reason.
5. Guardian's coverage view lists each day, gaps first, with **Soon** on gaps in the next 14 days. She taps **Post** to put a gap on the Help board, or **Ask** to ask one person, who answers **Yes, I'll cover** or **I can't**.
6. Elder's home shows **Coming today** with the person's photo and time, read aloud on request. If a shift has nobody yet it says **Guardian is arranging someone**, never a blank.

## Functional details & business rules

| Rule | Value |
|---|---|
| Repeats | Every week, every other week (from the start date's week) or 1–14 days on and 1–14 days off |
| Shifts made ahead | 8 weeks, topped up every time the rules run; never made twice |
| Ending a rota | Removes its shifts after today; today and the past stay |
| This and all after | Ends the old rota the day before and starts a new one on the same rhythm; one-off changes are kept |
| Swaps | An approved swap on a rota shift counts as **Just this shift** |
| Tasks | Belong to the shift. Open tasks move with it; done tasks keep who did them. Only the person on the shift ticks them, on the day |
| Task lists | One per shift type. Changes reach shifts from tomorrow on |
| Medicine tasks | Point to the medicine schedule; never name a medicine or dose |
| Coverage | 28 days, gaps first, **Soon** inside 14 days; each day reads as one line to a screen reader |
| Days off | Reason optional, up to 140 characters, shown only to the person who wrote it |

## Permissions & privacy

`MATRIX.schedule`: read by everyone in the circle; written by Guardian; proposed by family and caregivers (swaps and days they can't work). See footnote 13 of the [permission matrix](../../security/permission-matrix.md). Every refusal is audited. Alerts use the generic title "You have a shift update in Circle Care".

## Data captured

`state.rota`: `RotaPattern`, `RotaShift`, `ShiftTask`, `TemplateItem` and `Unavailable`, listed in the [data inventory](../../compliance/09-data-inventory.md). Rota shifts and tasks are health data, like `Shift`. A day off is personal data about the caregiver.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint28.test.ts` | All three repeat rules, the 6-week preview, 8 weeks ahead and top-up, ending, one shift or all after, swaps, tasks moving and the "moved from" mark, done tasks, days off and their private reason, coverage order and the one-line reading, Help board and asking one person, task lists from tomorrow on, medicine tasks, Coming today, the demo scenario, old saved states, audit chain |
| E2E — `sprint28.py` | *The scenario shows one gap on dummy profiles* · *A day reads as one line* · *Guardian sets up a rota for Family member* · *This and all after with before and after* · *Family member covers the gap* · *Caregiver sees moved tasks and marks a day off; Guardian never sees the reason* · *Evening task list* · *Elder hears who is here today* |
| Accessibility — `a11y.py` | Rota & coverage, Family member's shifts, Caregiver's schedule |
