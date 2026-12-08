# Nothing left behind: after a hospital stay, advance-care papers and family by text

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-38 · The hospital medicine list next to Elder's, warning signs to watch for after a stay, where Elder's advance-care papers are, and family members who get Circle Care only by text |
| **Personas** | Elder (answers the warning-sign questions, approves people by text and the card line), Guardian (types the hospital list, lists the signs, keeps the advance-care record, adds people by text), Caregiver (nudged on shift if Elder hasn't answered; never sees the list, the signs or the papers), Family by text (gets texts, replies YES, DONE, HELP or STOP) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> (texting is simulated) |
| **Related stories** | CC-215 Hospital medicine list · CC-216 Warning signs after a stay · CC-220 Advance-care papers · CC-223 Add family by text · CC-224 What texts can say, and when · CC-225 Take a request by text |
| **Last updated** | 2026-12-07 (Sprint 45) |

</div>

## Overview

**What.** On the coming-home plan, Guardian types the medicine list from the hospital papers and sees it next to Elder's, line by line: New, Dose changed, Stopped, Same, or "Not on hospital list". Nothing changes until someone ticks the lines and presses **Confirm these changes**. She also lists up to five warning signs from the papers; for 30 days Elder is asked about each one, and a Yes tells Guardian at once with the doctor's office number. Elder and Guardian note whether there are advance-care papers, where they are and who to call; with Elder's approval, her emergency card says only that papers exist and who to call. Family who don't use the app can join by text: Elder approves first, they reply YES, and they get a text when someone needs a hand.

**Why.** The days after a hospital stay are when medicines get mixed up and warning signs get missed. Papers that nobody can find are no help in an emergency. And some of the people most willing to help never install an app.

**Business value.** Fewer medicine mix-ups after discharge, warning signs caught early, papers found when they matter, and a wider circle of helpers with no app to install.

## User journey

1. Guardian opens **Coming home**, then **Hospital medicine list**, and adds each medicine from the papers (take, with strength, dose and times, or stop).
2. Each line shows against Elder's list. A medicine of Elder's that the hospital list doesn't mention says "Not on hospital list" and "Nothing changes by itself". Every screen says "Questions? Ask the pharmacist or doctor."
3. Guardian unticks anything she wants to ask about and taps **Confirm these changes**. New medicines get reminders, changed ones get the hospital's dose and times, stopped ones move to the Stopped list. Each shows "Changed after hospital" for 14 days, to Elder and Guardian only.
4. Guardian adds **Warning signs to watch for** and the doctor's office number. The first time, Elder reads "If you answer Yes, Guardian is told straight away." Then she gets one question at a time: "Today, have you had …?" with **Yes** and **No**.
5. A Yes alerts Guardian at once, even in her quiet hours ("Circle Care needs your attention" on the lock screen, never the sign). Elder keeps **Call the doctor's office** and **If it's an emergency, call 911** on her home for the day.
6. If Elder hasn't answered by 11 AM, the caregiver on shift is asked to check in with her (or Guardian, outside her quiet hours). The nudge never names a sign.
7. Under **Advance-care papers**, Elder or Guardian notes Yes, No or Not sure, where they are and who to call. Circle Care keeps no copy and gives no explanation. Guardian can **Ask Elder to add it** to the card; only Elder approves or removes it. After a year, Guardian is asked once whether it's still right.
8. Under **Family by text**, Guardian adds a name and mobile number. Elder sees "Add … by text?" and approves or says no. Only then does one welcome text go out, naming Circle Care and Guardian and how to stop. YES joins; STOP leaves at any time; no reply in 7 days and the invite lapses.
9. When a help request is picked for them, they get "Circle Care: Ride, Tue 10:30 AM. Reply YES to take it." YES takes it (first come, first served), DONE finishes it. Someone who replies after it's taken is thanked and told it's covered.

## Functional details & business rules

- The comparison matches medicines by name. Only lines with something to confirm have a tick box; "Not on hospital list" is never stopped automatically.
- A confirmed list is kept as it was; who confirmed and when is on the plan and in the audit log.
- Signs: at most 5, up to 100 characters each; asked from the coming-home day for 30 days. Only Elder answers; changing an answer the same day doesn't alert twice.
- Advance-care: the card line is "Advance-care papers: yes, call Guardian". It never says where the papers are. Saving "No" or "Not sure" turns the line off.
- Texts never carry a link, a code or a health detail: every text goes through one gateway that runs the family chat's health-detail check and holds back anything it finds, telling Guardian.
- At most one text a day that isn't urgent, between 8 AM and 8 PM, and none while Elder has paused sharing. An SOS always sends an urgent text and a call to everyone who joined by text.
- At 6 PM, people by text get "Circle Care evening note: nothing needs you today." (or "something still needs you today"), unless they already had a text that day.
- Someone by text has no app and no sign-in. They can only see and take help requests, through their texts; they're left out of the safe word, decisions, rota, supplies and every other picker.

## Permissions & privacy

- Hospital list and "Changed after hospital": Elder and Guardian only.
- Warning signs: Guardian writes them; only Elder answers; Elder and Guardian see the answers. The Privacy Center says so.
- Advance-care record: Elder and Guardian. The card line shows only after Elder approves it.
- Family by text: Guardian adds and removes; Elder approves. The consent (reply YES, with the time) is kept in the tamper-evident audit log.
- See the [permission matrix](../../security/permission-matrix.md) rows `discharge`, `warningSigns`, `advanceCare` and `textMembers`.

## Data captured

`DischargeList`, `DischargeMed`, `DischargeChange`, `WarningSigns`, `WarningSign`, `SignAnswer`, `AdvanceCare`, `TextInvite`, `TextMessage`, and `Medication.afterHospital`, `Member.textOnly` and `Settings.emergencyCard.advanceCare`. Each is listed in the [data inventory](../../compliance/09-data-inventory.md).

## Not in this build

- A real texting provider: texts are simulated until a provider is chosen with a signed BAA and counsel's review. Replies are demo buttons on Guardian's page.
- Clinical advisor review of the wording for the hospital list and warning signs.
- Uploading the advance-care papers, or any explanation of them, and counsel's review of that screen.

## Demo

Demo mode → **Load the Nothing Left Behind scenario**. Elder came home two days ago. The hospital list has one new medicine, one changed, one to stop, and one of Elder's that isn't on it; three demo signs; an advance-care record just over a year old; Sam Rivera joined by text with a ride request; Jordan Lee waits for Elder's approval. Every person and number is made up.

## Test coverage

- Unit: `src/__tests__/sprint45.test.ts`.
- Browser: `tests/e2e/sprint45.py`, plus the three new screens in the accessibility sweep (`tests/e2e/a11y.py`).
