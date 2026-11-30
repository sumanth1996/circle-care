# Covered breaks & training

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-24 · Guardian's weekly break, covered by family, and training on care tasks |
| **Personas** | Guardian (sets her break, adds steps to tasks, records who was shown how), Family member and other family (take a break, ask for training), Caregiver and other caregivers (read steps on shift, ask for training), Elder (shares or keeps a training question on her visit list) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-279 Weekly break · CC-280 Cover while the break runs · CC-281 Nobody has taken it · CC-282 Steps on a care task · CC-283 Ask to be shown how · CC-284 Who was shown how |
| **Last updated** | 2026-11-30 (Sprint 32) |

</div>

## Overview

**What.** Guardian sets a regular time off each week, such as Wednesdays from 2 PM to 5 PM, and picks family to ask. A week before each break a help request called "Guardian's break" goes to them on the Help board. Whoever takes it gets Guardian's alerts that their own role can already see, until the break ends, and Guardian gets one short summary after. Separately, Guardian can write down the steps the care team showed her for a task, anyone who does the task can ask to be shown how, and Guardian records who was shown.

**Why.** Away mode (F-21) covers holidays, but the main family caregiver also needs a few hours off every week, on a rhythm, without setting dates each time. And tasks like helping with a shower are done by several people who were never shown the same way.

**Business value.** Less caregiver burnout, because Guardian's time off is planned and covered. Safer care, because everyone does a task the same way and the gaps in who was shown are visible.

## User journey

1. Guardian opens **Weekly break**, picks the day, the times and who to ask, and can add a note such as "I'll have my phone on". Only family members are offered; a paid caregiver's access stays limited to their shifts.
2. Seven days before each break, Family member sees **Guardian's break** on his Help board with the day and the time, never a reason. He taps **I'll cover it**, and his home shows **You're covering Guardian's break**. The break also shows on Guardian's calendar with the time alone.
3. While the break runs, Guardian's home says **Family member is covering your break until 5:00 PM**. Alerts for Guardian that Family member's role can see go to him, marked "Covering Guardian's break". An SOS and urgent alerts reach them both. Approvals and the evening recap stay with Guardian.
4. When the break ends, Guardian sees one summary, **While you were on your break**, with how many alerts went to Family member and anything still open, now hers. Family member sees a thank-you.
5. If nobody has taken a break by 6 PM the day before, Guardian gets one reminder and can **Keep** it, **Move** that week to another time, or **Skip this week**. Next week is unchanged.
6. On a care task, Guardian taps **Add steps**, writes the steps and can add one https link, such as a video from the care team. Everyone who can see the task reads **How to do it. Added by Guardian**, with a note that Circle Care doesn't check the steps.
7. Caregiver, on shift, or Family member taps **I'd like training on this**. "Can someone show us how to do this?" goes on the next doctor visit's questions, naming who asked. Only Elder, Guardian and the people who asked see it until Elder shares it.
8. After someone is shown, Guardian taps **Record who was shown**. The task shows **Shown how: Caregiver, Mon, Dec 28** to everyone who can see it, and Caregiver's request clears.

## Functional details & business rules

| Rule | Value |
|---|---|
| Break length | Ends after it starts, on the same day, up to 12 hours |
| Who can cover | Family members only, picked by Guardian. One break rule at a time |
| Requests | One per week, out 7 days before the break, titled "Guardian's break" with no reason. Note up to 280 characters, with the health-detail check |
| Changing the break | A new time reopens requests already taken; a new day closes them and tells whoever had one |
| While covered | Alerts Guardian would get that the cover's role can read go to them; SOS, urgent and critical alerts go to both. Away mode wins if both are on |
| Guardian's one-off tasks | Tasks due during the break show for whoever covers it |
| Early end | The cover taps **Can't anymore** on the Help board; alerts go back to Guardian and she is told |
| Reminder | Once, at 6 PM the day before, only if nobody has taken it |
| Move | This week only, to a time that hasn't started, within the next 14 days; the request goes out again |
| Steps on a task | Up to 2,000 characters and one link that must start with https://; opens outside the app with no referrer; medicine names and doses get the health-detail check |
| Asking for training | Anyone who can see the task except Elder; one ask per person; a second ask joins the same question. With no visit booked it waits for the next one |
| Who sees a training question | Elder, Guardian and who asked, until Elder shares it. Printouts leave it off unless Guardian or Elder add it |
| Recording who was shown | Guardian only, a date not in the future; that person's ask clears. Others read the record |

## Permissions & privacy

Breaks use `MATRIX.away` and add no new rights: covering only re-routes alerts the cover's role can already read (footnote 14 of the [permission matrix](../../security/permission-matrix.md)). Steps, training asks and records use `MATRIX.tasks`, so a paid caregiver sees them only on shift (footnote 15). Every refusal is audited. The break request, the reminder and every alert carry no reason and nothing about Elder's health.

## Data captured

`state.breaks` (`WeeklyBreak`) and `state.breakWeeks` (`BreakWeek`); on each care task `howTo` (`HowTo`), `trainingFlags` (`TrainingFlag`) and `shownHow` (`ShownHow`); and new fields on `HelpRequest`, `Alert` and `VisitQuestion`. All are listed in the [data inventory](../../compliance/09-data-inventory.md). The break note and the task steps are health data; the break's day and times are personal data about Guardian.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint32.test.ts` | Setting, changing and deleting a break, who is asked, validation, requests 7 days ahead, calendar view; alert routing and its limits, SOS to both, no new rights, tasks during the break, the summary, early end, away mode first; the reminder once at 6 PM, Keep, Move and Skip; steps and links, the disclaimer; asking for training, who sees it, Elder sharing, printouts, taking it back; recording who was shown and the audit chain |
| E2E — `sprint32.py` | *Guardian adds steps, and only an https link is taken* · *Caregiver asks to be shown how* · *Family member asks too; one question names both* · *Elder shares it* · *Guardian records Caregiver; Family member can't change it* · *Guardian sets a break and it shows on her calendar* · *Family member takes it* · *Family member gets Guardian's alerts while it runs* · *One summary after* · *The reminder, then Move and Skip* |
| Accessibility — `a11y.py` | Weekly break for Guardian and Family member, Care tasks, a task page |
