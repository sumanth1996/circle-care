# Scam practice, voice calls & weekly calls

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-36 · Three things on Elder's side: practise spotting a scam with made-up examples, call someone or get help by voice, and see a regular weekly call from family on her home |
| **Personas** | Elder (practises, speaks to call, sees today's weekly call), Guardian (sets her own weekly call, sees every weekly call on her calendar, hears that Elder practised if Elder taps to tell her), Family member (sets, skips a week of, or stops their own weekly call) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-135 Practice spotting a scam · CC-137 Call or confirm by voice · CC-141 Family schedules a regular call |
| **Last updated** | 2026-12-07 (Sprint 41) |

</div>

## Overview

**What.** From **Is this a scam?** Elder opens **Practice spotting a scam**: ten made-up examples, one at a time, each answered with **Looks safe** or **Looks like a scam** and followed by a short, kind note on the clue. On her home, a **Speak** button lets her say "Call" and a name, or "Help". And when Guardian or a family member sets up a weekly call, her home shows it on the day with the caller's picture.

**Why.** Practice makes the weekly scam tips stick without the pressure of a real call. Speaking is easier than finding a button for some people, as long as her voice stays on her phone. A regular call she can see coming is something to look forward to, and tells her who will ring.

**Dummy data only.** Every practice example is invented: no real companies, banks, carriers, agencies, people, phone numbers or web addresses. Every phone number in the demo is a dummy 555 number, and the prototype never dials: a call opens the phone link, as tapping it on her call screen would.

## User journey

### Practice spotting a scam (CC-135)

1. Elder opens **Is this a scam?** from her home and taps **Practice spotting a scam** at the bottom.
2. She sees one example at her text size: a text message, a phone call, an email or someone at the door. "Example 1 of 10" says where she is.
3. She taps **Looks safe** or **Looks like a scam**. A short line says what the example was ("Well spotted. This one is a scam."), then two kind sentences on the clue. Nothing ever says wrong or failed.
4. **Next example** moves on; after ten, "That's all 10. Well done." The next practice comes in a new order.
5. "You practiced 7 today" shows at the top, for Elder only.
6. If she likes, she taps **Tell Guardian I practiced**. Guardian gets one update, "Elder practiced spotting scams today", and nothing more.

### Call or confirm by voice (CC-137)

1. On Elder's home, **Speak** shows only where this phone can recognise speech on the device itself.
2. She taps **Speak** and says "Call Family member". The screen shows **Calling Family member** with a 3-second ring and a large **Stop** button, and says it aloud.
3. After 3 seconds the phone link opens. If she taps **Stop**, or says "Stop", it doesn't.
4. She says "Help" or "Emergency": the SOS screen opens, where nothing is sent until she presses and holds.
5. She says a name nobody on her call screen has, or something else: she hears and sees "I didn't catch that. Tap who you'd like to call." and her call screen opens.

### A regular weekly call (CC-141)

1. Family member opens **Weekly call** from their menu, picks Sunday and 5 PM, and saves. The page lists the coming weeks and shows what Elder's home will say.
2. Guardian sees it on her **Calendar** on each Sunday, beside any weekly call of her own.
3. On Sunday Elder's home shows **Call with Family member at 5 PM** with their picture.
4. At 4:50 PM it says **Family member calls you in 10 minutes**, and Family member gets an in-app reminder.
5. Elder taps the line: her call screen opens with Family member first.
6. Family member can't make it one week and taps **Can't make it this week**. That Sunday Elder's home says "Family member can't call today and will call next Sunday." The week after is back to normal. **I can call after all** puts the week back.
7. Family member taps **Stop weekly call**. It leaves Elder's home and doesn't come back the next week.

## Functional details & business rules

| Rule | Value |
|---|---|
| Practice examples | 10: 6 scams, each from one of the weekly scam tips, and 4 safe. A text, a call, an email and someone at the door each appear as both. Shuffled every time |
| After each answer | One line on what the example was, then a clue of exactly two sentences. The words are kind either way |
| What practice keeps | Today's count only, for "You practiced 7 today". Which examples she saw and what she answered are never saved. Practice adds nothing to the access log and raises no alert |
| Tell Guardian I practiced | Optional, once a day, after at least one example. Guardian's update says only "Elder practiced spotting scams today", and waits for Guardian's quiet hours like her other updates |
| Speak button | Shows only when the browser says on-device recognition is available. Where recognition would go online, or isn't there, there is no button at all |
| Voice commands | "Call" (or "Phone", "Ring") and a name, a relation or the first words of a name from her call screen. "Help", "Emergency" or "SOS" anywhere means help. "Stop" or "Cancel" stops. A name two people share is treated as unknown |
| Calling countdown | 3 seconds, seen and heard, with a large Stop button that has focus. While it counts it listens for "Stop" only. Escape also stops it |
| What voice keeps | Nothing. No audio and no transcript is stored, and nothing she says reaches the app's data |
| Who sets a weekly call | Guardian or a family member, one each, for themselves. Elder and caregivers can't. While Elder pauses sharing, family can't see or change theirs |
| On Elder's home | From the morning of the day until an hour after the time. In the 10 minutes before, "calls you in N minutes" |
| Reminder | One in-app reminder to the caller, 10 minutes before. Guardian's waits for her quiet hours. None for a skipped week or a stopped call |
| Can't make it this week | Skips only the next call. Elder's line names the call's own weekday |
| Stopping | Only the person who set it up changes, skips or stops it. A stopped call leaves Elder's home at once and never returns; they can set a new one |

## Permissions & privacy

Practice uses Elder's own `tips` resource and needs no new permission. Weekly calls are a new resource, `weeklyCalls`: Elder reads, Guardian and family read and write their own, caregivers never see them. Setting up, changing, skipping and stopping a weekly call are in the access log with who and when only, never the day or time; every refusal is logged too. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`scamPractice` (today's date, today's count, and the day Elder last told Guardian) and `weeklyCalls` (who calls, the weekday and time, when it was set up or changed, the weeks skipped, and who stopped it and when). Voice keeps nothing.

## Demo

As Elder, open `/#/app/elder/scam-practice`, or **Is this a scam?** on her home. The demo has one weekly call: Family member calls every Sunday at 5 PM; as Family member, open `/#/app/family/weekly-call`. The **Speak** button shows only in a browser with on-device speech recognition.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint41-elder.test.tsx` | CC-135: ten examples, six from the tips and four safe, checked against a list of real brands, and for phone numbers, web addresses and amounts; two-sentence clues, never "wrong" or "failed"; reading level; the shuffle; the count, nothing logged or alerted, Elder only; the one update to Guardian and her quiet hours. CC-137: a fake recogniser for every phrase, Stop and an unknown name; the Speak button only on-device; the 3-second countdown, Stop by tap or voice; help opens SOS; the call screen after an unknown name. CC-141: who can set a call, the calendar, Elder's lines through the day, the reminder and quiet hours, skipping a week, the call screen with the caller first, stopping, and the access log |
| E2E — `sprint41_elder.py` | *Elder answers ten examples with a kind clue after each, and nothing is logged* · *A new order each time* · *Tell Guardian I practiced* · *Call Family member by voice* · *Stop by tap and by voice* · *Help opens SOS* · *An unknown name opens the call screen* · *No Speak button without on-device speech* · *Family member's and Guardian's weekly calls, on Guardian's calendar* · *Sunday on Elder's home* · *The reminder* · *Can't make it this week* · *Stopping it* |
| Accessibility — `a11y.py` | The practice screen, and the weekly call page for Guardian and Family member |
