# Thanks, visit check-ins & who helps

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-42 · Thank-you notes, check-ins after a visit, what each person can help with, and the minutes spent coordinating |
| **Personas** | Elder (thanks, decides who reads each visit note), Guardian (thanks, checks in, help profile, minutes), Family member (checks in, help profile, minutes, reads their thanks), Caregiver (help profile, reads their thanks) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-386 Say thanks · CC-387 My thanks · CC-364 Visit check-in · CC-365 Elder decides who reads it · CC-391 What I can help with · CC-367 I spent time on this |
| **Last updated** | 2026-12-12 (Sprint 47) |

</div>

## Overview

**What.** Elder and Guardian can thank whoever finished a help request or a care task with a short note that only the helper reads. Whoever visited Elder can leave a check-in about five everyday things; Elder sees it first and decides who else does. Everyone says what they can help with and when they're usually free. Guardian and family can note the minutes a call or task took, just for themselves.

**Why.** Helpers rarely hear thanks, visitors notice things nobody writes down, and the people doing the most coordination can't see how much it adds up to.

**Business value.** A warmer circle that keeps showing up, earlier signs that something at home has changed, and help asked of the right person.

## User journey

1. On the Help board's **Done** list or a care task's **Today** line, Elder or Guardian taps **Say thanks**, picks a ready note or writes their own (140 characters) and taps **Send thanks**. The button turns to **Thanked**. Everyone else sees only a small **Thanked** mark.
2. The helper opens **My thanks** from the menu: their notes, newest first, visible to nobody else.
3. After a visit ends, the visitor sees **Check in after your visit** on **Visit check-ins**. Each item (meals, medicines, mail and bills, home upkeep, mood) is **All fine** or **Noticed something**, with an optional note. **Save for Elder** keeps it private.
4. Elder sees **A note from a visit** on her home. On **Notes from visits** she picks **Share with Guardian**, **Share with people I pick** or **Keep private**. With no choice in 3 days it stays private and she gets one reminder.
5. On **My profile**, a person ticks what they can help with (driving, errands, meals, tech help, company) and when they're usually free. Elder opens **Who can help with what** from her home.
6. On a call log entry or a care task, Guardian or a family member taps **I spent time on this**, picks the kind of work and 15, 30, 60 or 90 minutes, with **Undo** for 10 seconds. **My week** adds it up by kind of work.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who sends thanks | Elder and Guardian, once per finished job each |
| Thanks note | A ready note or up to 140 characters; a note that names a health detail gets a gentle hint first |
| Who reads a thanks note | Only the helper it was sent to |
| Visit check-in | Within 7 days of a visit that has ended, one per visit, at least one item answered, notes up to 200 characters |
| Who reads a check-in | Elder first; then only the people she picks. A Guardian with verified legal authority reads it after Elder has seen it only when Elder turns that on in the Privacy Center |
| Help profile | Fixed lists only, never free text. Saving notifies nobody |
| Minutes | 15, 30, 60 or 90, and Phone calls, Scheduling, Refills or Other. Each person sees only their own. Never pay or money |

## Permissions & privacy

New resources `thanks`, `visitCheckins`, `helpProfile` and `coordTime`; see the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md). Thank-you notes and visit notes are free text that can mention care, so they are treated as health information. The access log names the action and an id only, never the note. No push, text or email ever carries a note.

## Demo

Family member visited yesterday and can check in; Guardian's check-in from two days ago waits for Elder. Elder already thanked Family member for the groceries. Family member has a help profile; the caregiver hasn't set one. Open `/#/app/family/visit-checkins`, `/#/app/elder/visit-checkins`, `/#/app/guardian/help` and `/#/app/family/thanks`.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint47-data.test.ts` | Every acceptance criterion of CC-364 to CC-367, CC-386, CC-387 and CC-391: who can send, read and decide, the 3-day default, the legal-guardian setting, fixed lists, own minutes only, undo |
| Unit — `sprint47-ui.test.tsx` | Say thanks and Thanked, the thanks shelf, what each role sees |
| E2E — `sprint47.py` | *Family member checks in* · *Elder keeps Guardian's note private* · *Guardian thanks once* · *Family member's shelf, Caregiver sees only a mark* · *Help profile* · *15 minutes on My week* |
| Accessibility — `a11y.py` | Every new page for each role |
