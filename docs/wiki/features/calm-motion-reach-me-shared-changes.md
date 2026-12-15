# Calm motion, reach me & shared changes

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-48 · A Full, Calm or Off choice for movement and glow, the best way and time to reach each person, a history of changes to notes, tasks and chat, shared checklists on care tasks, marking several tasks done at once, passkey sign-in, a public status page and a homepage strip that shows how each release is checked |
| **Personas** | Every member (Display choice, reach me, passkeys), Guardian and caregivers (change history, checklists, several done at once), website visitors (status page, release facts) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-497, CC-498 Calm motion · CC-499, CC-500 Best way to reach me · CC-433, CC-477 History of changes · CC-451 Several done at once · CC-493, CC-494 Checklists · CC-382 Passkeys · CC-481 Status page · CC-453 Release facts |
| **Last updated** | 2026-12-15 (Sprint 51) |

</div>

## Overview

**What.** Each person picks how much the app moves and glows: Full, Calm (each movement plays once and glows are softer) or Off. A phone set to reduce motion starts at Calm, and the person can still choose Full. Each person can say the best way and time to reach them, and the circle sees it on their card. Notes and care tasks can be changed in place, with a history of who changed what and when. Guardian sees who changed a chat message and when. Checklists are written once and added to any care task, with progress shown as a ring. Several of today's tasks can be marked done together, with ten seconds to undo. Members can sign in with a passkey. The website has a Status page and a short strip on the homepage that counts the checks run before each release.

**Why.** Motion that delights one person tires another. Families waste calls ringing at the wrong time. Changes to shared notes need to be visible. Routine care has repeatable steps. Signing in should be quick and safe. Visitors want to know the product works today.

## User journey

1. In **Settings**, under **Display**, the person picks **Full**, **Calm** or **Off** for **Motion and glow**. The change shows at once and is said in a short message.
2. Under **Best way to reach me**, the person picks **Chat**, **Call** or **Text** and a **From** and **Until** time, then **Save**. The circle sees it under their name on **Circle**, in each reader's own time zone.
3. On **Notes**, **Edit** opens the note; **History (n)** lists each change with who and when. On a care task, **Change task** edits the name, time or how often, and the history shows which fields changed.
4. In circle messages, Guardian sees **Edit history** on a changed message, with who changed it and when.
5. **Checklists** (Guardian, and caregivers who can read tasks) lists shared checklists. **New checklist** takes one step per line; pasting several lines makes several steps, up to 20.
6. On a care task, **Add checklist** adds one. Ticking steps fills the ring (**4 of 6 done**). When every step is done, the task offers **Mark done**.
7. On **Care tasks**, **Today: mark several done** lists today's open tasks with boxes. Tasks that can't be marked say why. **Mark done (n)** marks them all; **Undo** takes them back for ten seconds.
8. In **My account**, **Add a passkey on this device** saves one. On **Sign in**, **Sign in with a passkey** signs in without a password or code.
9. The website's **Status** page, in the footer, says **Up** or **Having trouble**, when it checked and when Circle Care was last updated, in Pacific time.

## Functional details & business rules

| Rule | Value |
|---|---|
| Motion and glow | Per person; Full, Calm or Off; a phone that asks for less motion starts at Calm, and a one-time note explains it; every change of state is still said in words or colour |
| Reach me | One way and the hours, set and cleared only by the person; no new number or address is collected; shown only to active members of the circle |
| Change history | Who and when for every change, newest first, up to 50 a note or task; tasks show which fields changed; chat history is for Guardian only and keeps who, when and the words before and after (PO decision Dec 15 2026); taking a message back clears them |
| Checklists | Up to 20 steps of up to 120 characters; Guardian and caregivers who can change tasks may write them; deleting one can be undone |
| Several done | Today's open tasks only; one undo for the whole group, for ten seconds |
| Passkeys | Up to 10 a person; the server keeps only the public key; works only on the public address's host; signing in with one is logged |
| Status page | Up when the database answers; kept for 30 seconds; never shows a server name, address or error text |
| Release facts | Counted at build time from the test files; hidden when the build wrote none; no promise about laws or standards |

## Permissions & privacy

Motion picks, reach-me preferences, change histories and checklists are stored with the circle; passkeys in `passkey_credentials`. See the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint51-data.test.ts` | Motion picks and the device's preference; reach-me checks and who sees it; change history; several done and undo; checklists and progress; release facts |
| Unit — `sprint51-ui.test.tsx` | Display picker, reach me, history and editing, several done, checklists, status page and release strip, passkey panel |
| Unit — `server/__tests__/sprint51.test.ts` | The status answer and its cache; adding, listing, removing and signing in with a passkey |
| E2E — `sprint51.py` | *Motion and glow* · *Reach me* · *Edit a note and see its history* · *Change a task* · *Checklists on a task* · *Several done and undo* · *Status page* |
