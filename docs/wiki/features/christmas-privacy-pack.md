# Christmas privacy pack, visit swaps & errand runs

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-49 · Leaving or being removed from the circle, a reset link and activity for calendar feeds, Elder's vaccine record, her usual day, meals and sleep, a second check on dose changes, voice notes, a printable medicine chart, a hospital stay, a fall record, who holds a spare key, pasting an appointment, asking someone to take a visit and errand runs |
| **Personas** | Elder (what she shares and with whom), Guardian (removing people, hospital stays, falls, second checks), family and caregivers (leaving, logging, voice notes, visits and errands) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-437, CC-438 Leaving the circle · CC-389 Calendar feed reset and activity · CC-439, CC-440 Vaccines · CC-443, CC-444 My usual day · CC-479, CC-480, CC-517, CC-518 Meals and sleep · CC-483 Second check · CC-491, CC-492 Voice notes · CC-495, CC-496 Medicine chart · CC-501, CC-502 Hospital stay · CC-503, CC-504 Falls · CC-507, CC-508 Spare keys · CC-509, CC-510 Paste an appointment · CC-513, CC-514 Swap a visit · CC-515, CC-516 Errand runs |
| **Last updated** | 2026-12-16 (Sprint 52) |

</div>

## Overview

**What.** Family members and caregivers can leave the circle themselves, and Guardian can remove someone; anything they looked after goes back to Guardian on one calm card. A calendar feed link can be reset, and everyone sees their own feed activity (Guardian sees the circle's). Elder keeps her vaccines, her usual day and who holds a spare key, and decides who sees each. Caregivers log meals, drinks and sleep, which Elder can share or keep to herself. Dose changes can wait for a second person to check them. The circle leaves short voice notes. A medicine chart prints for the fridge, with Elder's say on who prints it. A hospital stay pauses reminders while it runs. Falls are written down without raising an alarm. Pasting a clinic's confirmation fills in an appointment. Whoever planned a visit can ask someone to take it, and anyone going out can collect an errand list.

**Why.** Families change over the holidays: people come and go, visits move and someone is always going to the shops. Elder should stay in charge of what the circle sees about her, and the circle should know what matters without being alarmed by it.

## User journey

1. In **My settings**, a family member or caregiver taps **Leave the circle**; the sheet asks once and **Stay in the circle** is the safe choice. Guardian gets one card that lists what came back, with a way to give each to someone else.
2. In **Privacy Center**, Guardian removes someone the same way; **Keep {name}** has the focus, so a stray Enter keeps them.
3. On **Calendar feeds**, **Reset link** stops the old link at once. **Feed activity** lists who made, reset or turned off a feed, and when; the link itself never shows.
4. **Vaccines**: Elder or Guardian writes down the name, the day given, the next due day and where. Elder picks who else sees it. Fourteen days before one is due, one calm note offers **Book a visit**.
5. **My usual day**: Elder writes a line at a time, each starting as **Only me**, and shares a line with one tap. Caregivers see the shared lines, with those in today's shift marked.
6. **Meals and sleep**: a caregiver on shift logs None, Some or Most for each meal, cups drunk, and how Elder slept. The week view says **Not logged** where nobody wrote anything. Guardian can add a sleep line to the next visit's questions.
7. **Second check**: with it on, a dose or time change waits as **Waiting for a second check** until a different person confirms it or says **Doesn't match**.
8. **Voice notes**: up to 60 seconds, for everyone or one person, played at 0.75x, 1x or 1.5x. Without a microphone, a short typed note. Elder can delete any note for everyone.
9. **Medicine chart**: one page for this week, A4 or Letter. Elder prints whenever she likes; anyone else asks her first and she answers once for the week.
10. **Hospital stay**: Guardian marks the start. A calm banner shows the start day and the visiting note; reminders, check-in nudges and visit tasks pause, and SOS still works. Marking it over offers a Coming Home plan.
11. **Falls**: anyone writes down when, where and who was told. The form opens with **If someone is hurt, call emergency services.** Elder and Guardian see the list.
12. **Spare keys**: Elder ticks who holds one and who else may see the list. Door and alarm codes are never stored.
13. **New appointment** → **Paste a confirmation**: the date, time, who it's with and where are read on the device; anything it couldn't read says **Please check**.
14. **Swap a visit**: ask one person or anyone; the first to tap **I'll take it** becomes the visitor.
15. **Errand runs**: say where you're going and until when; others add a few words or pick from Elder's care supplies, and the runner ticks **Picked up**.

## Functional details & business rules

| Rule | Value |
|---|---|
| Leaving | Only family members and caregivers leave on their own; access, the family chat, the escalation list and the calendar feed end at once; Elder sees who left and when, never why |
| Calendar feeds | Reset stops the old link at once; feed activity keeps who, what and when, never the link |
| Vaccines | Elder and Guardian write; Guardian always sees; others only when Elder picks them; one note 14 days before a due day, with no vaccine named on the lock screen; not a medical record and not advice |
| Usual day | Up to 30 lines of 120 characters; each line starts as Only me |
| Meals and sleep | Sharing is Elder's choice, per kind; turning it on never shows what was logged while it was off; never guesses a missing day |
| Second check | Elder or Guardian turns it on; dose and time changes only; the person who made the change can withdraw it; the checking hint is a placeholder until the clinical advisor's wording comes in |
| Voice notes | Up to 60 seconds; the sound stays encrypted on the device; the record keeps who, when, how long and who it's for |
| Medicine chart | Monday to Sunday in Elder's time zone; every ask, answer and print is logged; the footer wording is a placeholder while legal wording is paused |
| Hospital stay | Ward and reason show only to Elder, the writer and the people Elder allows; nothing that fell during the stay comes back as late |
| Falls | A record, not an alarm; nobody is alerted |
| Spare keys | Unset means Guardian only; each holder sees their own line |
| Paste an appointment | Up to 4,000 characters, read on the device and never stored or sent |
| Swap a visit | One open ask a visit; someone asked directly can decline; an ask to anyone stays open until taken, withdrawn or past |
| Errand runs | Up to 20 items of 60 characters; no prices or addresses; the list never goes into the log or an alert; the run closes by itself |

## Permissions & privacy

Every new record is in the [data inventory](../../compliance/09-data-inventory.md) and the [permission matrix](../../security/permission-matrix.md) (footnote 48). Who and when are logged for each change; what was written (a vaccine, a meal, an errand) never goes into an alert.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint52-data.test.ts` | Leaving and removing; feed reset and activity; vaccines and the due note; usual day sharing; meals and sleep sharing; second check; voice notes; medicine chart asks; hospital stay pauses; falls; spare keys; reading a pasted appointment; visit swaps; errand runs |
| Unit — `sprint52-ui.test.tsx` | The new pages for each persona, the leave sheet, the hospital banner and the paste box |
| E2E — `sprint52.py` | *Leave the circle* · *Vaccines* · *Usual day* · *Meals and sleep* · *Hospital stay* · *Falls* · *Spare keys* · *Paste an appointment* · *Swap a visit* · *Errand runs* |
