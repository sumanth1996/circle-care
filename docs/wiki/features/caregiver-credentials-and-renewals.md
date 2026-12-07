# Caregiver credentials & renewal dates

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-33 · Guardian keeps each paid caregiver's credential dates, and the renewal dates of Elder's documents, with calm reminders before each one |
| **Personas** | Guardian (keeps both lists and gets the reminders), Caregiver (gets one reminder about their own credential), Elder and Family member (see neither list) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-171 Track caregiver credentials · CC-157 Renewal reminders for documents |
| **Last updated** | 2026-12-07 (Sprint 41) |

</div>

## Overview

**What.** Guardian opens **Caregiver credentials** and sees one card for each paid caregiver, with four rows: HCA registration, CPR, TB screening and training hours. Each row has the date it expires and one of three states: **Current**, **Expires soon** or **Expired**. In the Documents list of **Notes & documents**, Guardian keeps **Renewal dates**: a document's name and the date to renew it, nothing else. Both lists send calm reminders ahead of the date.

**Why.** Dates like these are easy to lose track of until the day has passed. A credential that has run out also matters for the rota, so the app keeps that caregiver off new shifts until Guardian enters the new date.

**Business value.** Fewer surprises for Guardian, and fewer last-minute gaps in the rota.

## User journey

1. Guardian opens **Caregiver credentials** from the menu (under *Plan ahead and more tools*). The menu item shows how many credentials have expired. Care circle shows the same thing on each paid caregiver's row, linked to the list.
2. On Caregiver's card, CPR shows **Expires soon**, "Expires Nov 4, in 14 days". Guardian and Caregiver each got one reminder about it.
3. On Respite caregiver's card, CPR shows **Expired** and the card says "Respite caregiver's CPR expired on Oct 18. Renew it to add Respite caregiver to new shifts."
4. In **Rota & coverage**, picking Respite caregiver for a new repeating rota shows the same line, and **Save rota** stays off. Shifts Respite caregiver already has stay where they are, marked "CPR expired".
5. Guardian taps **Renew** on that CPR row, enters the new expiry date and taps **Save date**. The row turns **Current**, the line about shifts goes away, and Respite caregiver can be added to shifts again.
6. In **Notes & documents**, Guardian adds "Car registration" with its renewal date. The name field takes up to 40 characters and asks for the name only, without any document number.
7. On the renewal date, Guardian's Calendar shows a yellow **Renew Car registration** entry (a yellow dot on a phone). Tapping the day shows it, linked back to the list.
8. Once it's renewed, Guardian taps **Renewed** and enters the next date. The old reminders stop and new ones are set for the new date.

## Functional details & business rules

| Rule | Value |
|---|---|
| Credentials kept | HCA registration, CPR, TB screening and training hours, one of each per paid caregiver |
| What is entered | The credential's name, the date it expires and who entered it (and who renewed it). No document, photo, number or result |
| Training hours | Kept as a date only; the app doesn't count hours |
| States (shared helper, `src/data/expiry.ts`) | **Expired** from the day after the date. **Expires soon** from 30 days before a credential's date, or 60 days before a document's renewal date, through the date itself. **Current** before that |
| Credential reminder | 30 days before the date: one reminder to Guardian and one to that caregiver (when they have their own app view). Never during Guardian's quiet hours; it waits for the morning |
| Expired credential | Keeps that caregiver off new shifts: a new repeating rota, a change or split that puts them on a shift, an ask to cover, saying yes to an earlier ask, a shift saved on the Shift schedule and approving a swap to them. The line reads "{Name}'s {credential} expired on {date}. Renew it to add {Name} to new shifts." Shifts they already have stay, marked "{credential} expired" |
| Renew | A new expiry date. Reminders for the old date are marked read; a new one goes out 30 days before the new date |
| Document name | 1 to 40 characters. A run of 4 or more digits is turned away: "Leave out numbers like the document number. The name is enough." The same name can't be added twice |
| Renewal date | Today or later |
| Document reminders | One at 60, 30 and 7 days before the date, to Guardian only, never during quiet hours. If the app wasn't opened for a while, only the latest one due goes out, and each new one marks the one before it read |
| Calendar | A yellow **Renew [name]** on the renewal date, on Guardian's Calendar only |
| Renewed | Takes a date later than the current one. The old reminders stop and new ones are set for the new date |
| Audit | Adding, renewing and removing are audited as "a caregiver credential" or "a document renewal date", never with the name or date, because Elder reads the access log |

## Permissions & privacy

Two new resources in `src/data/policy.ts`: `careCredentials` and `docs.renewals`, each read and written by Guardian only. Anyone else is refused and the refusal is audited. Credentials are kept in their own list (`state.credentials`), not on the circle's member records, because everyone in the circle can read those and Elder's data export includes them. Renewal dates are Guardian's alone because nothing in the app shares this list yet. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Notifications

| When | To | Lock screen | In the app |
|---|---|---|---|
| 30 days before a credential's date | Guardian | You have a reminder from Circle Care | "Caregiver's CPR expires on Nov 4. Add the new date once it's renewed." |
| 30 days before a credential's date | That caregiver | You have a reminder from Circle Care | "Your CPR expires on Nov 4. Let Guardian know the new date once it's renewed." |
| 60, 30 and 7 days before a renewal date | Guardian | You have a reminder from Circle Care | "Renew Elder's photo ID by Nov 15, in 25 days." |

## Accessibility

Every state is written out, never shown by colour alone. Each card is an article named for the caregiver, each list is labelled, and each button is named for what it acts on ("Renew Respite caregiver's CPR", "Renewed Elder's photo ID"). Every field has a visible label, and the name field's hint is read with it. Buttons are at least 44 px high. At 200% text on a phone, rows stack and buttons keep their words. The forms work from the keyboard: Enter adds a renewal date.

## Data captured

`credentials` (caregiver, credential name, expiry date, who entered it and when, who renewed it and when) and `docRenewals` (document name, renewal date, who added it and when, who renewed it and when).

## Demo

Caregiver's CPR expires in two weeks and Respite caregiver's CPR expired three days ago. Guardian's Renewal dates list has "Elder's photo ID" in 25 days and "Home insurance card" in 80 days. Every person, document and date is dummy data. Open `/#/app/guardian/credentials` and `/#/app/guardian/notes#renewals` as Guardian. Approve "Add Respite caregiver for 2 weeks" first to try picking Respite caregiver for a rota.

## Not included

No upload, photo, document number or test result for either list, and nothing about what a renewal costs. Sharing the renewal list with anyone else waits for a sharing feature.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint41-guardian.test.ts` | The shared Current / Expires soon / Expired helper; Guardian-only access for both lists; the four credentials and the demo's dates; adding, renewing and removing with audits that name nothing; one reminder each 30 days out, quiet hours and renewing; the shift block's wording and every way onto a shift; existing shifts kept and flagged; the 40-character name and the digit check; reminders at 60, 30 and 7 days with only the latest unread; the Calendar entry for Guardian only; Renewed stopping the old reminders |
| E2E — `sprint41_guardian.py` | *Guardian sees each caregiver's four credentials* · *One reminder about Caregiver's CPR and one about Elder's photo ID* · *The menu count and Care circle link* · *An expired credential blocks a new rota* · *Renewing makes it Current and lifts the block* · *The yellow Renew entry on the Calendar* · *Adding a document by name and date, by keyboard* · *Renewed sets a new date* · *Family member, Elder and Caregiver see neither list* |
| Accessibility — `a11y.py` | The credentials page and Notes & documents |
