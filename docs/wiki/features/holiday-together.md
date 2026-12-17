# Holiday together

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-52 · A wish list the circle can claim, Guardian's safety suggestions, conversation starters, "Our year together", reading speed and voice, clash and quiet day warnings when planning a visit, a short message before a visit, a photo of the day, "Not today" for Elder, and dates to remember |
| **Personas** | Elder (the wish list, Elder's message for the recap, reading voice, photos, Not today, dates), Guardian (safety suggestions, planning, dates), family (claiming a wish, planning, visit messages, photos, dates), caregivers (starters, the recap, dates) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-369, CC-370 Wish list and safety suggestions · CC-372 Conversation starters · CC-396, CC-397 Our year together · CC-448 Reading speed and voice · CC-449, CC-450 Clash and quiet day warnings · CC-472 Visit message · CC-487, CC-488 Photo of the day · CC-522, CC-523 Not today · CC-532, CC-533 Dates to remember |
| **Last updated** | 2026-12-17 (Sprint 55) |

</div>

## Overview

**What.** A wish list Elder writes, where a family member can quietly claim a wish and everyone else just sees **Taken**. Guardian can suggest a safety idea, and Elder chooses **Accept** or **No thanks**. Up to three conversation starters from the life story parts Elder shared with the visitor. A December recap of the year in plain counts, with a message from Elder on top. Reading speed and voice for read-aloud. Gentle warnings when a planned visit overlaps Elder's appointment or lands on Elder's quiet day. A short message that shows on Elder's countdown. A photo of the day. **Not today** for Elder, which holds visits without cancelling them. Birthdays and other dates, with no year.

**Why.** The holidays bring more visits, gifts and messages. Elder stays in charge of the pace, and the circle gets small, warm ways to take part without anyone sharing more than Elder chose.

## User journey

1. **Wish list**: Elder adds a wish of up to 80 characters. Family taps **I'll get this**; others see **Taken**, and Elder never sees who. Guardian taps **Suggest to Elder**; Elder taps **Accept** or **No thanks**, and Guardian gets a short neutral note.
2. **Conversation starters**: on a day with a visit or shift, the visitor sees **Things to talk about today**, with the tip "Speak slowly, one idea at a time."
3. **Our year together**: in December, the page shows visits, help asks taken and thanks this year. Elder taps **Add to recap** to put a message on top.
4. **Reading voice**: in Elder's settings, pick **Slow**, **Normal** or **Fast** and a voice, then tap **Try it**.
5. **Planning a visit**: if it overlaps Elder's appointment, the planner sees the clash (or just **Busy** for a private one) and can tap **Save anyway**. On Elder's quiet day, the nearest open day is suggested; saving anyway adds a **Quiet day** mark.
6. **Visit message and photos**: the visitor writes a message of up to 80 characters for Elder's countdown; Elder taps **Hide message**. Family shares a photo of the day with a caption; Elder taps **Keep** or **Hide** and steps through with **Previous** and **Next**.
7. **Not today**: Elder taps **Not today** or **Not tomorrow**. Visits that day are held, and each visitor gets one calm note with **Send a message** and **Call**. **Visits are fine again** lifts it.
8. **Dates to remember**: add a name, day, month and kind. Members who turn on **Remind me 3 days before** get one calm note in the app.

## Decisions and differences from the stories

- CC-369: the wish list has no price, shop link or payment field, and text that looks like either is refused.
- CC-372: starters show for any visit or shift today, not only the first shift.
- CC-449, CC-450: caregivers don't plan family visits, so the warnings show to family and Guardian.
- CC-522, CC-523: the calm note goes to visitors with a held visit; lifting Not today doesn't send another note.
- CC-533: a date added late still gets one note if it is one to three days away.

## Privacy

Who claimed a wish never appears for Elder, in the activity log or in Elder's export. The recap counts visits, help and thanks only, and reads no health records. Not today gives no reason. Dates never hold a year. Notes are calm, wait out quiet hours and never send a push.
