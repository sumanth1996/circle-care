# Plan B

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-25 · A family member who takes over Guardian's alerts when she can't be reached |
| **Personas** | Guardian (picks her Plan B, taps I can't right now, taps I'm back), Family member and other family (agree to be Plan B, take over), Elder (says yes to who it is, or no later), Caregiver and other caregivers (never Plan B) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-300 Pick a Plan B · CC-301 Plan B takes over · CC-302 Handing back |
| **Last updated** | 2026-11-30 (Sprint 34) |

</div>

## Overview

**What.** Guardian picks one family member as her Plan B. That person and Elder each say yes first. If two urgent alerts to Guardian each sit unopened for 30 minutes, or Guardian taps **I can't right now**, Plan B is asked "Can you take over?". Once they say yes, the alerts Guardian would get that their own role can already see go to them until Guardian taps **I'm back**. She then gets one short summary, and Plan B is thanked.

**Why.** Away mode (F-21) and the weekly break (F-24) are planned ahead. Guardian also has unplanned gaps, like a long meeting, a flight that runs late or a dead phone, when urgent alerts about Elder can sit unseen.

**Business value.** Fewer missed urgent alerts, and less guilt for the main caregiver, without giving anyone more access than they already have.

## User journey

1. Guardian opens **Plan B** and picks a family member. A paid caregiver can't be picked: "Only family can be Plan B. A paid caregiver's access stays limited to their shifts." She taps **Ask Family member**.
2. Family member sees **Guardian asked you to be her Plan B** on his Help board and taps **Yes, I'll be Plan B**. Elder's home asks "Guardian would like Family member to take over if she can't be reached. Is that OK with you?", with large buttons and **Read this to me**. Only once both say yes does Guardian see **Family member is your Plan B**.
3. Guardian taps **I can't right now**, or two urgent alerts to her sit unopened for 30 minutes. Family member is asked **Guardian needs you to take over**. If he says no, or nobody answers in 30 minutes, everything stays with Guardian and she sees **Family member couldn't take over**.
4. When Family member taps **Yes, I'll take over**, Guardian's home says **Family member has taken over your alerts**. Elder's home says **Family member is looking after things for now, until Guardian is back**, with a button to call him. Guardian's alerts that Family member's role can see go to him; an SOS or urgent alert reaches both of them.
5. When Guardian opens her alerts, the app asks **Are you back?**. It never ends Plan B by itself.
6. Guardian taps **I'm back**. Her alerts come to her again, she reads one summary, **While Family member covered**, with anything still open now hers, and Family member sees **Thank you for taking over. Guardian is back.**
7. After 72 hours on, Guardian and Family member are each asked once whether to keep Plan B on.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who can be Plan B | One active family member at a time, picked only by Guardian. Never a paid caregiver |
| Listed | Only once both the person and Elder say yes. Either can say no later; Elder can in her Privacy Center |
| Automatic ask | Two urgent alerts to Guardian herself, each unopened for 30 minutes, since Plan B was ready |
| Answer time | 30 minutes; a no or no answer leaves everything with Guardian, and she's told once |
| While on | Alerts Guardian would get that Plan B's role can read go to them; SOS and urgent alerts go to both. Approvals, the recap and security notices stay with Guardian |
| Away mode and breaks | Plan B never starts while away mode or a covered break already covers Guardian |
| Ending | Only Guardian, with **I'm back**; or Plan B hands back after the 72-hour question |
| Summary | One card: alerts that went to Plan B, tasks they did, any SOS, and what is still open |

## Permissions & privacy

Plan B uses `MATRIX.away` and adds no new rights: it only re-routes alerts that Plan B's own role can already read (footnote 16 of the [permission matrix](../../security/permission-matrix.md)). Only Guardian picks, asks or ends it; only the person asked and Elder answer. Every refusal is audited. Lock screens show only a generic title, never Elder's health.

## Data captured

`state.planB` (`PlanB`) and `state.planBRuns` (`PlanBRun`), plus `planBId` on `Alert`. All are listed in the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint34.test.ts` | Picking, both yeses, no paid caregivers, saying no later; the automatic ask after two unopened urgent alerts, I can't right now, no or no answer, routing and its limits, SOS to both, away mode and breaks first; I'm back, the summary, the thank-you, the 72-hour question |
| E2E — `sprint34.py` | *A paid caregiver can't be Plan B* · *Family member and Elder both say yes* · *No answer in 30 minutes* · *Family member takes over and Elder sees it* · *A missed dose goes to Family member* · *Are you back?* · *I'm back, one summary, Family member thanked* |
| Accessibility — `a11y.py` | Plan B for Guardian and Family member |
