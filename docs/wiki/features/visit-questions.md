# Visit questions

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-17 · A shared list of questions for Elder's next doctor visit |
| **Personas** | Guardian (orders and prints), Elder (adds, hides), Family member and Caregiver on shift (add) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-217 shared question list for a visit |
| **Last updated** | 2026-11-16 (Sprint 17) |

</div>

## Overview

**What.** Each upcoming visit has a list: **Questions for the doctor**. Anyone who can see Elder's visits adds a question or something they noticed, and everyone sees who added what. Guardian sets the order and prints one page in large type to take in.

**Why.** Things noticed during the week are forgotten by the appointment. A shared list collects them in one place.

**Business value.** Better-prepared visits are a clear, everyday reason for the whole circle to use the app.

## User journey

1. Open **Visit questions** (guardian sidebar, caregiver **More**, family **Questions**, Elder's home link **Questions for the doctor**), or **Questions (n)** under an appointment in the calendar.
2. Pick the **Visit**. Until someone changes the list, the appointment's prep note shows as the first item, like *"Bring the glucose log."*
3. Type in **Add a question or something you noticed** and tap **Add**. A medicine, diagnosis or dose brings the health-detail hint with **Add anyway**.
4. Elder can **Hide** an item: *"Only Elder and Guardian see this."* Guardian uses **Move up** and **Move down**. The author or Guardian can remove an item.
5. **Print** opens one page with Guardian's order. Items Elder hid are left off unless Guardian turns on **Include items Elder hid**. Training questions Elder hasn't shared (F-24) are left off too, unless Guardian or Elder turns on **Include training questions**; when both kinds are there, one switch covers them.

## Functional details & business rules

| Rule | Value |
|---|---|
| Question length | 280 characters |
| Who sees the list | Needs both questions and appointments read. Caregiver only while on shift |
| Hidden items | Seen only by Elder and Guardian, and can't be removed by others |
| Print | Guardian and Elder |

## Permissions & privacy

`MATRIX.questions`: read and write for elder, guardian, family and pro on shift. Paused sharing hides it from family and pro.

## Data captured

`VisitQuestion` (`id, by, at, text, hidden`) on `Appointment.questions`. Listed in the [data inventory](../../compliance/09-data-inventory.md) and the regulatory memo §2.1. Adding, hiding, moving and removing are written to the access log.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint17.test.ts` | Prep note first, add with author, hide for Elder and Guardian only, Guardian's order, remove rules, print with and without hidden items, Caregiver on shift only, audit |
| E2E — `sprint17.py` | *Guardian adds a question past the health hint, Family member adds one, Elder hides it, Family member no longer sees it, Guardian prints with and without it* |

## Related pages

[After-visit notes](after-visit-notes.md) · [Care calendar](care-calendar.md) · [Privacy Center](privacy-center.md) · [Help board](help-board.md)
