# Covered breaks & training

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-24 · Sarah's weekly break, covered by family, and training on care tasks |
| **Personas** | Sarah (sets her break, adds steps to tasks, records who was shown how), James and other family (take a break, ask for training), Ana and other caregivers (read steps on shift, ask for training), Maggie (shares or keeps a training question on her visit list) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-279 Weekly break · CC-280 Cover while the break runs · CC-281 Nobody has taken it · CC-282 Steps on a care task · CC-283 Ask to be shown how · CC-284 Who was shown how |
| **Last updated** | 2026-11-30 (Sprint 32) |

</div>

## Overview

**What.** Sarah sets a regular time off each week, such as Wednesdays from 2 PM to 5 PM, and picks family to ask. A week before each break a help request called "Sarah's break" goes to them on the Help board. Whoever takes it gets Sarah's alerts that their own role can already see, until the break ends, and Sarah gets one short summary after. Separately, Sarah can write down the steps the care team showed her for a task, anyone who does the task can ask to be shown how, and Sarah records who was shown.

**Why.** Away mode (F-21) covers holidays, but the main family caregiver also needs a few hours off every week, on a rhythm, without setting dates each time. And tasks like helping with a shower are done by several people who were never shown the same way.

**Business value.** Less caregiver burnout, because Sarah's time off is planned and covered. Safer care, because everyone does a task the same way and the gaps in who was shown are visible.

## User journey

1. Sarah opens **Weekly break**, picks the day, the times and who to ask, and can add a note such as "I'll have my phone on". Only family members are offered; a paid caregiver's access stays limited to their shifts.
2. Seven days before each break, James sees **Sarah's break** on his Help board with the day and the time, never a reason. He taps **I'll cover it**, and his home shows **You're covering Sarah's break**. The break also shows on Sarah's calendar with the time alone.
3. While the break runs, Sarah's home says **James is covering your break until 5:00 PM**. Alerts for Sarah that James's role can see go to him, marked "Covering Sarah's break". An SOS and urgent alerts reach them both. Approvals and the evening recap stay with Sarah.
4. When the break ends, Sarah sees one summary, **While you were on your break**, with how many alerts went to James and anything still open, now hers. James sees a thank-you.
5. If nobody has taken a break by 6 PM the day before, Sarah gets one reminder and can **Keep** it, **Move** that week to another time, or **Skip this week**. Next week is unchanged.
6. On a care task, Sarah taps **Add steps**, writes the steps and can add one https link, such as a video from the care team. Everyone who can see the task reads **How to do it. Added by Sarah**, with a note that Circle Care doesn't check the steps.
7. Ana, on shift, or James taps **I'd like training on this**. "Can someone show us how to do this?" goes on the next doctor visit's questions, naming who asked. Only Maggie, Sarah and the people who asked see it until Maggie shares it.
8. After someone is shown, Sarah taps **Record who was shown**. The task shows **Shown how: Ana, Mon, Dec 28** to everyone who can see it, and Ana's request clears.

## Functional details & business rules

| Rule | Value |
|---|---|
| Break length | Ends after it starts, on the same day, up to 12 hours |
| Who can cover | Family members only, picked by Sarah. One break rule at a time |
| Requests | One per week, out 7 days before the break, titled "Sarah's break" with no reason. Note up to 280 characters, with the health-detail check |
| Changing the break | A new time reopens requests already taken; a new day closes them and tells whoever had one |
| While covered | Alerts Sarah would get that the cover's role can read go to them; SOS, urgent and critical alerts go to both. Away mode wins if both are on |
| Sarah's one-off tasks | Tasks due during the break show for whoever covers it |
| Early end | The cover taps **Can't anymore** on the Help board; alerts go back to Sarah and she is told |
| Reminder | Once, at 6 PM the day before, only if nobody has taken it |
| Move | This week only, to a time that hasn't started, within the next 14 days; the request goes out again |
| Steps on a task | Up to 2,000 characters and one link that must start with https://; opens outside the app with no referrer; medicine names and doses get the health-detail check |
| Asking for training | Anyone who can see the task except Maggie; one ask per person; a second ask joins the same question. With no visit booked it waits for the next one |
| Who sees a training question | Maggie, Sarah and who asked, until Maggie shares it. Printouts leave it off unless Sarah or Maggie add it |
| Recording who was shown | Sarah only, a date not in the future; that person's ask clears. Others read the record |

## Permissions & privacy

Breaks use `MATRIX.away` and add no new rights: covering only re-routes alerts the cover's role can already read (footnote 14 of the [permission matrix](../../security/permission-matrix.md)). Steps, training asks and records use `MATRIX.tasks`, so a paid caregiver sees them only on shift (footnote 15). Every refusal is audited. The break request, the reminder and every alert carry no reason and nothing about Maggie's health.

## Data captured

`state.breaks` (`WeeklyBreak`) and `state.breakWeeks` (`BreakWeek`); on each care task `howTo` (`HowTo`), `trainingFlags` (`TrainingFlag`) and `shownHow` (`ShownHow`); and new fields on `HelpRequest`, `Alert` and `VisitQuestion`. All are listed in the [data inventory](../../compliance/09-data-inventory.md). The break note and the task steps are health data; the break's day and times are personal data about Sarah.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint32.test.ts` | Setting, changing and deleting a break, who is asked, validation, requests 7 days ahead, calendar view; alert routing and its limits, SOS to both, no new rights, tasks during the break, the summary, early end, away mode first; the reminder once at 6 PM, Keep, Move and Skip; steps and links, the disclaimer; asking for training, who sees it, Maggie sharing, printouts, taking it back; recording who was shown and the audit chain |
| E2E — `sprint32.py` | *Sarah adds steps, and only an https link is taken* · *Ana asks to be shown how* · *James asks too; one question names both* · *Maggie shares it* · *Sarah records Ana; James can't change it* · *Sarah sets a break and it shows on her calendar* · *James takes it* · *James gets Sarah's alerts while it runs* · *One summary after* · *The reminder, then Move and Skip* |
| Accessibility — `a11y.py` | Weekly break for Sarah and James, Care tasks, a task page |
