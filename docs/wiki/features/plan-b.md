# Plan B

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-25 · A family member who takes over Sarah's alerts when she can't be reached |
| **Personas** | Sarah (picks her Plan B, taps I can't right now, taps I'm back), James and other family (agree to be Plan B, take over), Maggie (says yes to who it is, or no later), Ana and other caregivers (never Plan B) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-300 Pick a Plan B · CC-301 Plan B takes over · CC-302 Handing back |
| **Last updated** | 2026-11-30 (Sprint 34) |

</div>

## Overview

**What.** Sarah picks one family member as her Plan B. That person and Maggie each say yes first. If two urgent alerts to Sarah each sit unopened for 30 minutes, or Sarah taps **I can't right now**, Plan B is asked "Can you take over?". Once they say yes, the alerts Sarah would get that their own role can already see go to them until Sarah taps **I'm back**. She then gets one short summary, and Plan B is thanked.

**Why.** Away mode (F-21) and the weekly break (F-24) are planned ahead. Sarah also has unplanned gaps, like a long meeting, a flight that runs late or a dead phone, when urgent alerts about Maggie can sit unseen.

**Business value.** Fewer missed urgent alerts, and less guilt for the main caregiver, without giving anyone more access than they already have.

## User journey

1. Sarah opens **Plan B** and picks a family member. A paid caregiver can't be picked: "Only family can be Plan B. A paid caregiver's access stays limited to their shifts." She taps **Ask James**.
2. James sees **Sarah asked you to be her Plan B** on his Help board and taps **Yes, I'll be Plan B**. Maggie's home asks "Sarah would like James to take over if she can't be reached. Is that OK with you?", with large buttons and **Read this to me**. Only once both say yes does Sarah see **James is your Plan B**.
3. Sarah taps **I can't right now**, or two urgent alerts to her sit unopened for 30 minutes. James is asked **Sarah needs you to take over**. If he says no, or nobody answers in 30 minutes, everything stays with Sarah and she sees **James couldn't take over**.
4. When James taps **Yes, I'll take over**, Sarah's home says **James has taken over your alerts**. Maggie's home says **James is looking after things for now, until Sarah is back**, with a button to call him. Sarah's alerts that James's role can see go to him; an SOS or urgent alert reaches both of them.
5. When Sarah opens her alerts, the app asks **Are you back?**. It never ends Plan B by itself.
6. Sarah taps **I'm back**. Her alerts come to her again, she reads one summary, **While James covered**, with anything still open now hers, and James sees **Thank you for taking over. Sarah is back.**
7. After 72 hours on, Sarah and James are each asked once whether to keep Plan B on.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who can be Plan B | One active family member at a time, picked only by Sarah. Never a paid caregiver |
| Listed | Only once both the person and Maggie say yes. Either can say no later; Maggie can in her Privacy Center |
| Automatic ask | Two urgent alerts to Sarah herself, each unopened for 30 minutes, since Plan B was ready |
| Answer time | 30 minutes; a no or no answer leaves everything with Sarah, and she's told once |
| While on | Alerts Sarah would get that Plan B's role can read go to them; SOS and urgent alerts go to both. Approvals, the recap and security notices stay with Sarah |
| Away mode and breaks | Plan B never starts while away mode or a covered break already covers Sarah |
| Ending | Only Sarah, with **I'm back**; or Plan B hands back after the 72-hour question |
| Summary | One card: alerts that went to Plan B, tasks they did, any SOS, and what is still open |

## Permissions & privacy

Plan B uses `MATRIX.away` and adds no new rights: it only re-routes alerts that Plan B's own role can already read (footnote 16 of the [permission matrix](../../security/permission-matrix.md)). Only Sarah picks, asks or ends it; only the person asked and Maggie answer. Every refusal is audited. Lock screens show only a generic title, never Maggie's health.

## Data captured

`state.planB` (`PlanB`) and `state.planBRuns` (`PlanBRun`), plus `planBId` on `Alert`. All are listed in the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint34.test.ts` | Picking, both yeses, no paid caregivers, saying no later; the automatic ask after two unopened urgent alerts, I can't right now, no or no answer, routing and its limits, SOS to both, away mode and breaks first; I'm back, the summary, the thank-you, the 72-hour question |
| E2E — `sprint34.py` | *A paid caregiver can't be Plan B* · *James and Maggie both say yes* · *No answer in 30 minutes* · *James takes over and Maggie sees it* · *A missed dose goes to James* · *Are you back?* · *I'm back, one summary, James thanked* |
| Accessibility — `a11y.py` | Plan B for Sarah and James |
