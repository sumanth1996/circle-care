# Elder experience

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-02 · Elder app (`/app/elder`) |
| **Personas** | Elder |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> — voice, in the dose check and the family chat, works only where the browser can recognize speech on the device; elsewhere it opens for typing |
| **Related stories** | CC-39 reminder card · CC-40 taken / skipped / refused · CC-48 SOS-list suggestion · CC-52 daily check-in · CC-65 decisions visible to the elder · CC-68 three-action home · CC-69 call my person · CC-70 text size & contrast · CC-71 colour contrast · CC-72 read-aloud · CC-73 voice confirmation · CC-14 elder lock option · CC-142 one-tap daily check-ins (Sprint 12) |
| **Last updated** | 2026-11-14 |

</div>

## Overview

**What.** A deliberately small app for the older adult: one home screen with **three large actions** — *What's next*, *SOS* and *Call my person* — plus a morning "I'm OK" check-in, medicine reminders that can be read aloud or answered by voice, a list of decisions made about her care, and simple display settings.

**Why.** The landing page puts it plainly: *"Designed for 81, not 21."* Older adults abandon apps with menus, small text and jargon. Every elder screen shows one thing at a time, in large type, with buttons of at least 48 px.

**Business value.** The elder is the person whose adoption the whole circle depends on. A simple, respectful experience increases dose confirmation and daily check-ins (both inputs to the North Star) and reduces worried phone calls for the guardian.

## User journey

1. Elder opens the app and sees today's date and a greeting — *"Hello, Elder"* (midnight to 5 AM), *"Good morning"* (until noon), *"Good afternoon"* (until 5 PM), *"Good evening"*.
2. From one hour before the check-in window opens until she checks in, a banner asks **"How are you this morning?"** (**"How are you doing?"** outside the morning). For a window that ends after midnight it stays until the window ends, and while last night's window is being followed up. — *"Let Guardian know you're OK."* She taps **I'm OK**. Toast and spoken confirmation: *"Guardian will see you're OK"*. The banner becomes *"You checked in at 8:40 AM"*.
3. The **What's next** tile shows the single most important item, e.g. *"Up next · 6:00 PM — Metformin — 1 tablet. Take with food."* A speaker button reads it aloud.
4. She taps the tile to open the **reminder card** (see below) and answers **I took it**, **Skip this time** or **I don't want to take it**.
5. The red **SOS** tile opens the hold-to-send screen ([SOS & emergency](sos-and-emergency.md)).
6. The green **Call my person** tile (*"Guardian and 2 more"*) opens **Who would you like to call?** with large photo cards for up to three favourite people; each is a one-tap phone call.
7. Below the tiles: **Updates about me** (a red dot when there is a new decision), **My privacy**, **Emergency card** and **Text size**.

<div class="cc-pair" markdown>
<figure markdown="span" class="cc-phone">
  ![Elder home screen with greeting, check-in confirmation, What's next tile for Metformin, a large red SOS button and a green Call my person tile](../assets/screens/elder-home.webp){ loading=lazy }
  <figcaption>Elder home: three actions and four small links.</figcaption>
</figure>
<figure markdown="span" class="cc-phone">
  ![Reminder card for Metformin 500 mg with I took it, Skip this time, I don't want to take it and Answer with my voice buttons](../assets/screens/elder-reminder.webp){ loading=lazy }
  <figcaption>Reminder card with voice answer.</figcaption>
</figure>
</div>

### Reminder card (CC-39, CC-40, CC-73)

8. The card shows a badge (**Time to take it · time** when due, **Coming up · time** otherwise), a drawing of the pill in its real colour and shape, name, strength and dose, instructions and *"For your blood sugar. Prescribed by Primary care doctor."*
9. **I took it** → *"Great — marked as taken"*. **Skip this time** → *"OK — marked as skipped"*.
10. **I don't want to take it** → *"That's your choice. Would you like to tell Guardian why? (optional)"* with a free-text box (*"For example: it upsets my stomach"*) → **Send** → *"Got it. Guardian will see your note"*.
11. **Answer with my voice** → *"Listening… say "I took it" or "skip""*. The answer is recorded the same way as a tap.
12. **Later today** lists up to five upcoming doses and tasks.
13. When the next item is a task (e.g. *Drink a glass of water*), the card shows a single **Done** button → *"Nice work!"*.

### Updates about me (CC-65)

14. **Updates about your care** lists every decided request: *"Guardian said yes on Mon, Oct 19. Caregiver asked for this."*, Guardian's note, and a **New** badge until Elder taps **OK, got it**.
15. **I have a question** opens a text box → **Send to Guardian**. Guardian sees *"Elder has a question"* at the top of Approvals.

<figure markdown="span" class="cc-phone">
  ![Updates about your care screen listing approved decisions with New badges and OK got it and I have a question buttons](../assets/screens/elder-decisions.webp){ loading=lazy }
  <figcaption>Every decision about Elder is visible to her.</figcaption>
</figure>

### Make it easier to see (CC-70, CC-14, CC-48)

16. **Text size**: *Large*, *Larger* (default) or *Largest* text, each shown at its real size.
17. **High contrast** and **Read things aloud** switches.
18. **Lock Circle Care**: *Never lock* (default), *After 5 minutes*, *After 15 minutes* — *"If other people use your phone, Circle Care can lock itself when you're not using it."*
19. **Who we call when you press SOS** shows the numbered escalation list. **Want a change? Tell Guardian.** sends a suggestion (*"For example: call Respite caregiver before Family member"*).

<div class="cc-pair" markdown>
<figure markdown="span" class="cc-phone">
  ![Make it easier to see screen with Large, Larger and Largest text options, high contrast and read aloud switches and lock options](../assets/screens/elder-settings.webp){ loading=lazy }
  <figcaption>Display, lock and SOS-list settings.</figcaption>
</figure>
<figure markdown="span" class="cc-phone">
  ![Who would you like to call screen with large cards for Guardian, Caregiver and Family member](../assets/screens/elder-call.webp){ loading=lazy }
  <figcaption>Call my person — up to three favourites.</figcaption>
</figure>
</div>

## Functional details & business rules

### "What's next" selection (`nextUp()` in `src/data/selectors.ts`)

| Priority | Shown when | Label |
|---|---|---|
| 1 | Any dose that is due, late or escalated (not yet recorded) | *Time for your medicine · time* (amber text) |
| 2 | The earliest upcoming dose, if it is no later than the next open task | *Up next · time* |
| 3 | The next task not yet done whose time is no more than 60 minutes ago | *Up next · time* — *"With Caregiver"* or *"Just for you"* |
| 4 | Nothing left | *Nothing else today — Enjoy your day.* |

### Dose states used by the reminder

| State | Rule (minutes after scheduled time) |
|---|---|
| Upcoming | More than 15 minutes before the time |
| Due | From 15 minutes before until the caregiver threshold (30 min; 15 for high-priority) |
| Late | Until the guardian threshold (60 min; 30 for high-priority) |
| Escalated | After the guardian threshold |
| Taken / Skipped / Refused | A dose record exists |

A gentle repeat reminder is pushed to the elder **10 minutes** after an unconfirmed dose time (CC-39).

### Daily check-in

| Rule | Value |
|---|---|
| Window | 08:00–10:00 by default (guardian Settings) |
| Banner appears | From window start − 60 minutes until she checks in |
| Mood | Since Sprint 12 the "I'm OK" button records no mood. How she feels comes from the optional *My day* faces below (CC-142). Older check-ins in the demo seed still carry a mood. |
| Missed | After the window ends, one more prompt to Elder; 15 minutes later, the guardian is alerted ([Alerts](alerts-and-notifications.md)) |
| Only Elder | `elderCheckin` refuses any other actor and logs a `denied` entry |

### My day: one-tap check-ins (CC-142, Sprint 12)

An optional card on the elder home, under the three big actions. Nothing is required and there's no Submit button: every tap saves.

| Row | What she taps | Rule |
|---|---|---|
| How do you feel? | One of six drawn faces: *Great, Good, Calm, Okay, Not great, Low* (no emoji) | Tapping the chosen face again clears it. The time she tapped is kept. |
| Water | **−** and **+** round buttons, with glass icons toward the goal | Each tap adds or takes one glass from what's saved, so quick taps never lose one. 0 to 20 glasses. Goal 6 (`settings.dailyLog.waterGoal`). A toast says *"That's your goal for today"* when she reaches it. |
| Meals | Breakfast, Lunch, Dinner | Tap to tick, tap again to un-tick. |

| Rule | Value |
|---|---|
| Who can log | Elder only (`wellbeing: write`). Anyone else is refused, logged as `denied`, and nothing changes. |
| Evening reminder | At or after 7 PM, **once a day**, only if she added nothing that day: *"If you like, tap how you feel, your water and your meals. You can skip it."* |
| Footer | *"Guardian can see this. Change it in My privacy."* while she shares, *"Only you can see this."* while she doesn't, and *"Today stays private, because you started it while not sharing."* on a private day |
| Private days | A day she starts while not sharing (or while all sharing is paused) stays private for the whole day, even if she turns sharing on later. Guardian sees *"Not shared today"*, never zero counts. |
| Storage | One `DailyLog` per day (`date`, `feeling`, `feelingAt`, `water`, `meals`, `updatedAt`), encrypted on the device with the rest of the state. Saved demo data moves to version 8. |

Demo: the presenter sheet's *Simulate no check-ins by 7 PM* clears today's log and moves the clock to 7 PM so the reminder shows. Mockup: [daily check-ins](../../design/sprint-12/README.md).

### Circle Messages (CC-249 – CC-256, Sprint 27)

The family chat (CC-164, CC-165) gains the everyday tools families asked for. Rules live in `src/data/circleMessages.ts`; screens in `src/components/circleMessages.tsx`.

- **Pinned notes (CC-249).** Elder and Guardian can pin up to 3 messages; they show at the top, in large text for Elder with a Read aloud button. A fourth asks which one to unpin. Pinning a message that looks like a health detail asks first ("Pin anyway"). Family member and caregivers see pins but can't change them.
- **Seen by (CC-250).** Each pinned note says "Seen by Caregiver, Family member. Not yet: Elder", from when each person last opened the chat. Elder can turn off "Show when I've read" in her Privacy Center; then she shows as "not shared", never as unread, and is left out of "Read by" too. Only Elder can change it.
- **Edit or take back (CC-251).** The sender can edit or take back a message for 5 minutes. Edits show "edited"; a message taken back shows "Message removed by Guardian". The audit log records only who and when (PO decision, Nov 20 2026). Since Sprint 51 (CC-477, PO decision Dec 15 2026) the earlier words of an edited message are kept in its edit history, which only Guardian can open; taking a message back clears them there too. An edit goes through the health-detail check again.
- **Send later (CC-252).** Pick a time; only the sender sees "Scheduled for tomorrow at 8:00 AM", with Send now, Change and Cancel. It goes out as a normal message, with quiet hours (CC-208) holding Guardian's notice. A message from someone who has left the chat is dropped, not sent. In this web POC it sends while the app is open; server sending waits for CC-205.
- **Mute (CC-253).** "Until tomorrow morning" (8 AM) or "For 24 hours". Messages still arrive without a notice; safety alerts are never muted. A banner offers Unmute.
- **Read aloud (CC-254).** When Elder opens the chat, pinned notes and then new messages, oldest first, are read with big Read to me, Pause and Next buttons. "Names only" in her settings says just who wrote.
- **Search (CC-255).** Finds words in messages you can already read, newest first; a caregiver added later never finds older messages, and messages taken back are never found. Tapping a result jumps to it.
- **Demo scenario (CC-256).** Demo mode → Load the Circle Messages scenario adds a week of chat on the fictional circle, labelled "Dummy profile (demo)", with a pinned note, a message taken back and a scheduled message.

Tests: `sprint27.test.ts` (19 unit tests) and `tests/e2e/sprint27.py` (browser, with axe and 44 px target checks on Elder's screens).

### Voice confirmation (`src/lib/voice.ts`)

| Rule | Value |
|---|---|
| When shown | Only if the browser exposes a speech-recognition API with an on-device availability check |
| On-device only | Recognition runs with `processLocally = true`. If the browser reports recognition is not available on device (or the check takes over 4 seconds), voice stays off: *"Voice answers aren't available on this device without sending your voice to the internet, so we've left them off. Please tap a button."* |
| "Taken" words | took, taken, take, done, yes, did |
| "Skipped" words | skip, later, not now, no (checked first) |
| Anything else | *"I heard "…". Please tap a button instead."* or *"I didn't catch that. Please tap a button instead."* |
| Storage | No audio or transcript is stored |

### Text sizes

| Option | Base font size |
|---|---|
| Large text | 19 px |
| Larger text (default) | 22 px |
| Largest text | 26 px |

The elder app also follows the phone's own text-size setting.

## Permissions & privacy

| Action | Rule (`src/data/policy.ts` and store guards) |
|---|---|
| Record her own dose | `doses: write` — elder allowed |
| Complete her own task | `tasks: write` — elder allowed |
| Check in, ask about a decision, suggest SOS-list changes | Elder only (actor check in the store) |
| Log her feeling, water and meals (CC-142) | `wellbeing: write` — elder only |
| Share daily check-ins with Guardian (CC-143) | Elder only (`setDailySharing`), in her Privacy Center |
| Change her display, lock, sharing and emergency-card settings | Allowed for the elder via the `ELDER_SETTINGS` allow-list even though `settings: write` is guardian-only |
| Read decisions | `approvals: read` — elder and guardian |

!!! note "Her choice is respected"
    *"I don't want to take it"* is recorded as **Refused** with her optional reason, not as a failure. Caregivers see *"Declined"* and the guardian sees the reason in the activity feed and weekly digest.

The elder's own views are logged in the access log (e.g. *"viewed her home screen"*) but excluded from suspicious-access detection.

## Notifications

| Trigger | Recipient | Lock-screen text | In-app detail |
|---|---|---|---|
| Dose 10 minutes past due, unconfirmed | Elder | You have a reminder from Circle Care | Time for *Medicine* — *dose*. *Instructions* |
| Check-in window ended | Elder | You have a reminder from Circle Care | Good morning, Elder. Tap "I'm OK" so Guardian knows you're fine. |
| Elder asks about a decision | Guardian | You have a new message in Circle Care | Elder has a question about "*title*": *question* |
| Elder suggests an SOS-list change | Guardian | You have a new message in Circle Care | Elder suggested a change to her SOS list: "*text*" |
| New appointment added | Elder | Update from Circle Care | New appointment: *title* on *date* at *time*. |
| 7 PM and nothing logged today (CC-142), once a day | Elder | You have a reminder from Circle Care | If you like, tap how you feel, your water and your meals. You can skip it. |

The elder app has no notification bell; banners appear briefly and tapping one returns to the relevant elder screen.

## Accessibility

- Three primary targets, each the full width of the screen; all elder touch targets ≥ 48 px; settings rows ≥ 64–72 px.
- Text sizes up to 26 px base (≈ 200% of standard), high-contrast mode, and respect for *reduce motion*.
- Read-aloud uses the browser's on-device speech synthesis at a slightly slower rate (0.92).
- Every tile has a full spoken label, e.g. *"Up next · 6:00 PM: Metformin. 1 tablet. Take with food."*
- Radio groups for text size and lock use `role="radio"` with `aria-checked`.
- Colours tuned to WCAG 2.1 AA 4.5:1 including on soft tints (CC-71); avatar initials switch between white and near-black for contrast.
- axe-core: `/app/elder`, `/app/elder/next`, `/app/elder/privacy`, `/app/elder/settings` — 0 violations.

## Data captured

| Field | Entity | Written by |
|---|---|---|
| `date`, `at` (`mood` only in older records) | `Checkin` | I'm OK |
| `date`, `feeling`, `feelingAt`, `water`, `meals`, `updatedAt` | `DailyLog` | My day (CC-142) |
| `medId`, `date`, `time`, `status`, `by`, `at`, `verified=false`, `reason` | `DoseLog` | Reminder card |
| `taskId`, `date`, `by`, `at` | `TaskLog` | Task Done |
| `elderSeen`, `elderQuestion` | `Approval` | Updates about me |
| `textSize`, `highContrast`, `readAloud`, `elderLockMin` | `Settings` | Settings |

## Edge cases & error states

| Situation | Behaviour |
|---|---|
| Speech synthesis unsupported | Speaker buttons are hidden |
| Voice not available on device | Voice button disappears after the first attempt with an explanation |
| Dose recorded twice | The newer record replaces the earlier one for that dose slot |
| Elder answers a dose that is only "Coming up" | Allowed — the record is saved with the current time |
| No favourites active | Call tile shows *"Family"* with a phone icon |
| All items done | *"You're all done for today"* |
| She logs only water or a meal | The day counts as logged, so no evening reminder |
| She ticks and un-ticks the same meal | The day counts as empty again, so the reminder can still go out |

## Test coverage

| Type | Test |
|---|---|
| E2E | *Elder holds SOS, countdown, sends* (signs in as elder, checks *Call my person*) · *Guardian approves request; elder sees decision* (**New** badge, **OK, got it**) · *CC-14 elder lock option; CC-48 elder suggests SOS-list change* |
| Unit | `rules.test.ts` — repeat dose reminder to the elder; missed check-in prompts the elder first (CC-52). `health.test.ts` — mood mapping from check-in faces. `everyday.test.ts` — CC-142: taps save, un-tick and clear, water limits, elder-only writes, one 7 PM reminder, no reminder once anything is logged |
| Accessibility | axe-core on four elder screens |

## Known limitations & production gaps

| In the prototype | In production (planned) |
|---|---|
| Reminders appear only while the app is open | Native or web push with exact-time scheduling; critical alerts for SOS ([Roadmap R2](../roadmap.md)) |
| The home check-in always records 😊 | Choose a face (the mood scale already supports six) |
| Voice works only where on-device recognition exists (few browsers today) | Native on-device speech on iOS and Android |
| Calls are `tel:` links | Native calling, video calls ([R4](../roadmap.md)) |
| English only | Spanish, Chinese and Tagalog ([R2](../roadmap.md)) |
| Elder lock uses the same simulated Face ID | Platform biometrics |

## Related pages

- [SOS & emergency](sos-and-emergency.md)
- [Medications & tasks](medications-and-tasks.md)
- [Privacy Center](privacy-center.md)
- [Guardian dashboard & approvals](guardian-dashboard-and-approvals.md)
