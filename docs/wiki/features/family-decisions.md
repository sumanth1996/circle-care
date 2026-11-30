# Family decisions

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-26 · Bigger choices about Elder, with her view first |
| **Personas** | Guardian (asks, records the decision), Elder (chooses who sees decisions, gives her view first, reopens), Family member and other family (pick an option once Elder adds them), Caregiver and other caregivers (only if Elder adds them, and only on shift) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-297 Ask the family · CC-298 Elder's view first · CC-299 Record the decision |
| **Last updated** | 2026-11-30 (Sprint 34) |

</div>

## Overview

**What.** Guardian asks the family a question with 2 or 3 options, such as "Where should Elder spend the winter?". Elder is asked first and her view shows at the top. The people Elder adds then pick an option, by name. Guardian records what was decided, why, and any follow-ups, which become care tasks. Elder can reopen a decision in one tap.

**Why.** Big choices about an older parent happen across phone calls and group chats. Elder is often told last, and nobody remembers later why the family chose what it did.

**Business value.** Elder stays at the centre of decisions about her own life, and the family has one shared record of what was decided and who does what next.

## User journey

1. Guardian opens **Family decisions**, taps **Ask the family**, writes the question and 2 or 3 options, and taps **Post**. One option, or a fourth, gets "Add 2 or 3 options."
2. Elder's home says **Guardian would like your view on a family decision**. She taps **Give my view** and picks an option, **Not sure yet** or **Talk to me in person**, with large buttons and **Read this to me**.
3. In her Privacy Center, Elder turns on who else sees family decisions. By default only she and Guardian do.
4. Once Elder has answered, or after 3 days, the people she added are told. They see **Elder's view** at the top and pick an option. Picks show as names, such as "Family member: With Guardian in Portland", never as totals.
5. Guardian taps **Mark decided** and picks the option, writes why, and can add up to 3 follow-ups with who and when. She sees who will see the follow-up tasks before saving. Until Elder answers or 3 days pass, Guardian sees "Give Elder a chance to say first."
6. The decision record shows what was decided, the date, Elder's view, why, what the family said and the follow-ups, with "A family note, not a legal or medical record."
7. Elder can tap **Reopen**. Guardian is told, and the family can give views again.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who asks and decides | Guardian only |
| Options | 2 or 3, each up to 120 characters and different; question up to 200 |
| Elder first | She's asked first; others are told once she answers, or after 3 days. Guardian can decide without her view only after 3 days, and the record says so |
| Who sees decisions | Elder and Guardian always; family and caregivers only when Elder adds them; caregivers only on shift |
| Picks | One per person, replaceable while open; shown with names, never counts or percentages |
| Record | Option, date, Elder's view, why (up to 280 characters), the family's picks |
| Follow-ups | Up to 3; each becomes a one-off care task for someone who can see the decision |
| Reopen | Elder only, in one tap; Guardian is told |
| Phones | Lock screens show only "Circle Care: a family decision needs your view", never the question |

## Permissions & privacy

Decisions add a `decisions` resource to `MATRIX`: Guardian writes; Elder, Guardian and the people Elder adds read and respond, and a paid caregiver only on shift (footnote 17 of the [permission matrix](../../security/permission-matrix.md)). Only Elder changes who sees them, posts her view or reopens; only Guardian posts or decides. Every refusal is audited.

## Data captured

`state.decisions` (`FamilyDecision`, with `DecisionOption`, `DecisionPick`, `DecisionFollowUp` and `DecisionChange`), `settings.decisionsTo`, and `decisionId` on `CareTask`. All are listed in the [data inventory](../../compliance/09-data-inventory.md). The question, options, picks and record are health-related personal data about Elder.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint34.test.ts` | Posting and its limits, who sees decisions, Elder first, the generic phone title; Elder's answers, telling others after her answer or 3 days, picks by name; deciding, without Elder after 3 days, follow-up tasks, the record, reopening, refusals and audits |
| E2E — `sprint34.py` | *1 option or a 4th is refused* · *Family member and Caregiver see nothing by default* · *Elder adds Family member and answers first* · *Family member picks by name* · *Guardian records the decision with a follow-up for Family member* · *Elder reopens it* |
| Accessibility — `a11y.py` | Family decisions for Guardian and Elder |
