# Holiday visits

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-39 · One visit plan the whole family shares, holidays with no one yet, and Elder's quiet day |
| **Personas** | Guardian (plans visits, marks holidays, asks the circle), Family member (plans visits, gets a kind note on a quiet day), Elder (sees who's coming this week, keeps a day quiet), Caregiver (never sees the plan) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-357 Shared visit plan · CC-358 Holidays with no one yet · CC-359 Elder's week and quiet day |
| **Last updated** | 2026-12-09 (Sprint 46) |

</div>

## Overview

**What.** Guardian and family add their visits to one plan for the next four weeks. A visit that overlaps someone else's still saves, with a gentle note naming who else is coming and a free day nearby. Guardian marks holidays; a holiday with no visit, weekly call or claimed help shows **No one yet**, and **Ask the circle** sends a help request for that day. Elder's home shows **Visiting this week** by name and day, and **I'd like a quiet day** keeps a day free.

**Why.** Families often double up on one weekend and leave a holiday empty. Elder should see who is coming, and be able to ask for a day to herself without explaining why.

**Business value.** Visits spread out across the month, holidays are covered before the day, and Elder stays in charge of her own time.

## User journey

1. Family member opens **Visits** and taps **Plan a visit**. Picking a time that overlaps Guardian's shows "Guardian is also visiting then. Tuesday, Dec 15 is free, if that suits you better." The visit still saves.
2. Guardian taps **Mark a holiday**, picks Dec 25 and names it "Christmas Day". With no one planned, the day shows **No one yet**, and the top of the plan says how many holidays have no one.
3. Guardian taps **Ask the circle**. The day shows **Asked**. Once a family member claims the request, or plans a visit or a weekly call that day, it shows who will be with Elder.
4. Elder's home shows **Visiting this week**: "Friday: Family member". She taps **I'd like a quiet day**, picks Friday and sees "Quiet day, your choice" with **Undo**.
5. Family member gets one note: "Elder would like a quiet day on Fri, Dec 11. Could you visit another day? Sat, Dec 12 is free." It never says why. Undo withdraws the note.

## Functional details & business rules

| Rule | Value |
|---|---|
| Plan window | Today and the next 27 days (4 weeks) |
| Who plans | Guardian, and family while Elder shares with them. Caregivers never see the plan |
| Who changes a visit | Whoever planned it, or Guardian. Anyone else is refused and the refusal is in the access log |
| Overlap | Never blocks a save. One note names who else is visiting and the nearest free day |
| Holiday name | Optional, up to 40 characters |
| Covered holiday | A visit, a weekly call that isn't skipped, or a claimed or done help request that day |
| Ask the circle | One help request ("Visit Elder on ...") to the family and Guardian's helpers, never paid caregivers |
| Elder's card | Today and the next 6 days, names and days only, at least 20px at every text size, checked at 200% text |
| Quiet day | Only Elder, within this week. One kind note per visitor that day, never a reason. Undo withdraws the notes |

## Permissions & privacy

New resource `visits`: read Elder, Guardian and family; write Guardian and family; propose Elder (her quiet day); approve Guardian (holidays and asking the circle). Pausing sharing hides the plan from family. A visit holds who and when, never why. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`familyVisits` (who, day, start, end, when added, changed or removed), `holidayDays` (day, optional name, who marked it, the help request it asked with) and `visitQuietDays` (day, when set or undone, which visits got a note). The access log keeps who and when only.

## Demo

The demo has Family member visiting in two days, Guardian in five and a "Family holiday" in nine days with no one yet. Every person is a dummy profile. Open `/#/app/guardian/visits` as Guardian, `/#/app/family/visits` as Family member and Elder's home.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint46-visits.test.ts` | Every acceptance criterion of CC-357 to CC-359: one plan for everyone, the 4-week window, caregivers refused, the overlap note and free day, who can move or remove, holidays with no one yet, Ask the circle and Asked, covered once claimed or visited, Elder's week, the quiet-day note that never says why, undo, the 20px rule, and the demo |
| E2E — `sprint46.py` | *Family member plans over Guardian's visit* · *Guardian asks the circle about a holiday* · *Elder keeps Friday quiet; the card at 200% text* · *Family member's kind note* · *Elder undoes it* · *Caregiver sees none of it* |
| Accessibility — `a11y.py` | `/app/guardian/visits` and `/app/family/visits` |
