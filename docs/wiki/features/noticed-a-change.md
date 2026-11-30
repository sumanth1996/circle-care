# Noticed a change

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-27 · Small changes in Elder that her circle notices, kept calm and in her hands |
| **Personas** | Caregiver and other caregivers (note a change at the hand-off, only on shift), Family member and other family (note a change after their own visit), Guardian (reads the counts, asks at the visit, marks settled), Elder (chooses who sees the notes, reads every note about her) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-257 Note a change · CC-258 Elder chooses who sees · CC-259 Plain counts · CC-260 Ask at the visit · CC-261 Mark settled · CC-262 Evening recap · CC-263 Demo scenario |
| **Last updated** | 2026-11-30 (Sprint 29) |

</div>

## Overview

**What.** At the end of a shift, Caregiver answers one more question on the hand-off: **Did you notice a change in Elder?** She picks **Nothing new** or **Noticed a change**, ticks what she noticed (eating, sleeping, getting around, mood, memory or confusion, something else) and can add a short note. Family member gets the same question after a visit he took from the Help board. Guardian sees plain counts, such as "Eating: noticed on 3 days", and can put one on the next doctor visit's questions in one tap.

**Why.** Families often notice small changes one at a time, in passing, and nobody puts them together until something goes wrong. A single observation is easy to forget; three people noticing the same thing over a week is worth raising with the doctor.

**Business value.** The circle builds a shared, dated picture of everyday changes without turning Elder's life into a stream of alarms, and the doctor gets a concrete question instead of "she seems off".

## User journey

1. Caregiver opens **Hand-off** at the end of her shift. **Nothing new** is picked by default. She taps **Noticed a change**, picks **Eating** and writes "Left half of her breakfast." If her note mentions a medicine or a diagnosis, the health-details hint asks her to check it first. She sends the hand-off as usual.
2. The next caregiver sees the note under **Last hand-off from Caregiver** on Today, with what was noticed and the note.
3. After Family member's visit, his Help page asks **After your visit on …** and he notes a change in the same way, or **Nothing new**.
4. Guardian opens **Health** and sees **Changes noticed**: one line per area, such as "Eating: noticed on 3 days" and "Noted by Caregiver (2 days) and Family member (1 day)", for this week or the last 2 weeks. There are no trends, arrows or colours, and a footer says these are notes from Elder's circle, not a medical check.
5. Guardian taps **Ask at the visit** on a count. "Caregiver and Family member noticed a change in eating on 3 days (Nov 24 to 28)." goes on the next doctor visit's questions, or waits for the next one booked.
6. Guardian, or whoever wrote a note, taps **Settled** and can say why, such as "She missed her garden club. Back to herself." It leaves the counts and stays in **Settled** for 90 days.
7. Guardian's evening recap lists "Caregiver noticed a change today: eating" in the app. The 7 PM lock-screen text stays "Your evening recap is ready."
8. Elder opens **Notes about me** from her home, with **Read this to me** on every note. In her Privacy Center she turns change notes on or off for each person, and Guardian is told.

## Functional details & business rules

| Rule | Value |
|---|---|
| Areas | Eating, Sleeping, Getting around, Mood, Memory or confusion, Something else; Something else needs a note |
| Note | Optional, up to 200 characters; checked by the health-details hint before saving |
| Who writes | A caregiver at her own hand-off, while on shift; family only for their own Help board visits from the last 2 days; Guardian reads and responds but doesn't write notes |
| Nothing new | Saved once per visit; never counted |
| Counts | Days on which an area was noticed, this week or the last 2 weeks, and by whom; never compared with another week; settled and Nothing new notes don't count |
| Ask at the visit | Adds the count's sentence to the next doctor visit or review; once per sentence; waits for the next visit if none is booked |
| Settled | Guardian or the writer only, with an optional reason up to 120 characters; settled notes are removed 90 days after settling |
| Who sees | Elder always; Guardian, family and paid caregivers only once Elder adds them; caregivers only on shift. By default Guardian and paid caregivers |
| Alerts | None. A note never raises an alert or a phone notification; the recap lines are in the app only |

## Permissions & privacy

Change notes add a `changes` resource to `MATRIX` (footnote 18 of the [permission matrix](../../security/permission-matrix.md)). Elder reads every note about her. Guardian, family and caregivers read, and family and caregivers write, only when Elder has added them in `settings.changeNotesTo`, and caregivers only on shift. The list and the sharing pause apply to Guardian too. Only Elder changes the list, and Guardian is told. Every refusal is audited, and the wording never names a diagnosis.

## Data captured

`state.changeNotes` (`ChangeNote`) and `settings.changeNotesTo`, both listed in the [data inventory](../../compliance/09-data-inventory.md). A note links to its hand-off (`handoffId`, `visitId`) or Help visit (`helpId`). The areas, note and settled reason are health-related personal data about Elder.

## Demo scenario

Presenter controls → **Load the Noticed a Change scenario** loads a week of notes on dummy profiles, each labelled as demo data: eating noticed on 3 days by Caregiver and Family member, one sleeping note, a mood note Guardian settled, yesterday's hand-off note, and the eating count already on the next visit's questions. Family member visited today and hasn't noted it yet.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint29.test.ts` | Who sees notes by default, off shift and once Elder removes someone; noting at the hand-off and after a visit, Nothing new once per visit, the hint and the missing-area message; counts, ranges and the footer; the visit question and its guard; settling and the 90-day removal; the recap lines and the 7 PM text; the demo scenario |
| E2E — `sprint29.py` | *Guardian reads the counts* · *Ask at the visit* · *Mark settled* · *Caregiver notes a change at the hand-off* · *Family member notes one after his visit* · *The evening recap* · *Elder reads her notes and turns Family member off* |
| Accessibility — `a11y.py` | The hand-off and Elder's Notes about me |
