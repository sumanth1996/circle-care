# Contacts, medicine history & safe undo

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-46 · A care team contacts book, one search box, medicine history, a doctor-visit report, Recently deleted, private clinics, calendar feeds, a weekly check-in for carers, time zones, update cadence, signed-in devices and slow read aloud |
| **Personas** | Elder (private clinics, stop sharing, read aloud, feed contents), Guardian (contacts, report, history, search, undo), family member and caregiver (shared contacts, search, feeds, weekly check-in) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-406, CC-407 Contacts · CC-411 Medicine history · CC-412, CC-419 Search · CC-118 Doctor-visit report · CC-429, CC-430 Recently deleted · CC-109 Private clinics · CC-384 Stop sharing from the preview · CC-388, CC-390 Calendar feeds · CC-148 Weekly check-in · CC-441, CC-442 Time zones · CC-445 Update cadence · CC-431, CC-432 Signed-in devices · CC-447 Read aloud |
| **Last updated** | 2026-12-13 (Sprint 49) |

</div>

## Overview

**What.** One place for the care team's phone numbers, with Elder deciding who sees each one. One search box across tasks, notes, contacts, the family chat and appointments. A record of every medicine change, and a one-page summary Guardian prints for a doctor visit. Deleted tasks and notes wait 30 days in Recently deleted. Elder can keep one clinic's visits to herself, or stop sharing one thing with one person straight from her preview. Each person can add Elder's appointments to their own calendar app. Carers get a private weekly check-in. Times show in Elder's zone and the viewer's own, updates can arrive in batches, people can see and sign out their other devices, and Read aloud speaks slowly everywhere.

**Why.** Families lose numbers, can't find last week's note, forget why a dose changed and delete things by accident. Elder should control what each person sees, carers should be looked after too, and people in other time zones shouldn't do the maths.

## User journey

1. **Contacts** groups the doctor, pharmacy, clinics and neighbours. Each number is a call link. **Add a contact** asks for a name, type and phone. Elder picks **Guardian only**, **Family** or **Everyone** for each one.
2. **Search** finds matches as you type and groups them. It only shows what you may see, and says so.
3. **Medicine history** lists each medicine's changes with who recorded them and why. **Record a change** adds one; it never changes the reminders.
4. On the calendar, a doctor visit has **Prepare report**: current medicines, changes in 90 days, doses on time, readings, weight and notes. **Print or save as PDF** writes the print to the disclosure log.
5. **Delete** on a task or note asks first, then moves it to **Recently deleted**, where **Restore** brings it back for 30 days.
6. Elder's **My doctor visits** has a switch per clinic: **Keep visits at Eye doctor to myself**. Nobody else sees those visits, reminders or notes; Elder sees them marked **Only you**.
7. In **See what they see**, Elder taps **Stop sharing** on one item for one person; **Share again** undoes it.
8. **Calendar feed** gives a private link, shown once. **Turn off** stops it working; a new link replaces the old one. Elder chooses which kinds of event go in anyone's feed.
9. On Friday evening to Sunday, carers see **How was your week?**: four questions on a 1–5 scale, an 8-week trend, and support links after a heavy few weeks. Nobody else sees the answers.
10. **When updates arrive**: right away, a few times a day or once a day. SOS and missed doses always come at once.
11. **My account** lists **Signed-in devices** with **Sign out** for each, and a **Time zone** setting. Times then read like "9:00 AM for Elder · 12:00 PM for you".
12. On Elder's Home, each reminder and message has **Read aloud** (48px). A second tap stops it.

## Functional details & business rules

| Rule | Value |
|---|---|
| Contact visibility | Guardian only, family, or everyone; set only by Elder; new contacts start at Guardian only |
| Search | At least 2 characters; tasks, notes, contacts, chat and appointments; every hit passes the same permission check as its page |
| Medicine history | A record only; it never changes the schedule or reminders. Started, dose changed, stopped |
| Doctor report | Guardian only; sections Elder hasn't shared say so; each print is logged without its content |
| Recently deleted | 30 days, then removed for good; whoever could edit it can restore it |
| Private clinic | Per provider; covers future visits too; the audit entry names no clinic |
| Calendar feed | 30 days ahead; follows what the owner may read now; shown once; a new link replaces the old one. In this demo it's built from this browser's data |
| Weekly check-in | Open Friday 5 PM to Sunday; only the person who answered sees it |
| Update cadence | Few: 9 AM, 1 PM and 6 PM; daily: 6 PM, in the person's own zone; quiet hours hold a batch |
| Read aloud | Rate 0.8 everywhere through one helper; hidden on a device with no voice |
| Devices | Lists active sign-ins; signing out another device ends that session at once; this device signs you out here |

## Permissions & privacy

New resources `contacts`, `medHistory`, `wellbeingCheckin`, `calendarFeed` and `visitReport`. Elder's per-person stop sharing is checked inside `can()`. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint49-data.test.ts` | Private clinics; stop sharing; contacts and who sees them; history and the report; search permissions for every role; restore and purge; feeds; the weekly check-in; time zones across daylight saving; update cadence and quiet hours |
| Unit — `sprint49-ui.test.tsx` | Read aloud at 0.8, stop, hidden without a voice, 48px; contacts by role; the clinic switch; both times; the cadence radio group; routes |
| Unit — `server/__tests__/sprint49-devices.test.ts` | Signed-in devices, signing out one, and the account time zone on the server |
| E2E — `sprint49.py` | *Add a contact* · *Family sees shared contacts* · *Search* · *Delete and restore* · *History and report* · *Private clinic* · *Update cadence* · *Calendar feed link* · *Weekly check-in* · *Read aloud* |
