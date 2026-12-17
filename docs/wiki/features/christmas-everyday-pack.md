# Announcements, weekly goal & everyday shortcuts

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-50 · Keyboard shortcuts, moving or handing over several tasks, drafts kept after a sign-out, pinned chat messages and who pinned them, taking back a message, uptime by day, a preferred name, Elder's weekly goal and cheers, scheduled messages, an announcements board, "Same as last visit", a share preview card, a Help menu and the day clock |
| **Personas** | Elder (her weekly goal, her name, the day clock), Guardian (announcements, moving and handing over tasks), family and caregivers (cheers, shortcuts, scheduled messages) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-435, CC-436 Keyboard shortcuts · CC-452 Move or hand over several tasks · CC-466 Drafts kept · CC-475, CC-476 Pinned messages · CC-478 Take back a message · CC-482 Uptime by day · CC-511, CC-512 Preferred name · CC-519, CC-520 Weekly goal and cheers · CC-524, CC-525 Scheduled messages · CC-530, CC-531 Announcements · CC-474 Same as last visit · CC-456 Share preview card · CC-470 Help menu and What's new · CC-464 Day clock |
| **Last updated** | 2026-12-17 (Sprint 53) |

</div>

## Overview

**What.** Guardian and Elder post house notices (visiting hours, plans for the holidays) on an announcements board that the whole circle reads. Elder sets one small goal for the week, chooses whether the circle sees it, and gets quiet cheers back. Everyone can pick the name the circle calls them. Guardian moves or hands over several upcoming tasks at once, and nothing changes unless every task can. Notes keep a draft if the page closes. Pinned chat messages say who pinned them and jump to the message. Messages can be scheduled and listed. The status page shows uptime by day. A Help menu in the header lists keyboard shortcuts and marks what's new.

**Why.** The holidays bring more people, more plans and more messages. These are small things that keep everyone on the same page without more alarms.

## User journey

1. **Announcements**: Guardian or Elder writes a title and a short note and taps **Post notice**. The author can edit, pin or archive it; archived notices sit under **Past**.
2. **Weekly goal**: Elder picks a suggestion or types her own and taps **Save goal**. **Hide from circle** keeps it to herself. Others tap **Cheer her on**; she is not sent an alert, and sees the names in **Cheers**. At the end of the week she taps **Mark done** or **Let it go**.
3. **Preferred name**: in Settings, each person writes the name the circle should use and how it sounds.
4. **Move several tasks**: on Care tasks, Guardian ticks tasks, picks a day or a person and taps **Move** or **Hand over**. If any task can't change, a list says why and nothing changes.
5. **Drafts**: a half-written note comes back with **Restore draft** until it is posted, or until a sign-out or a switch of person.
6. **Shortcuts**: press **?** for the list. Shortcuts can be turned off in Settings. Elder has none, so a stray key never does anything on her screens.

## Decisions and differences from the stories

- CC-435: **N** opens a new note, not a new task; Family has no **N** and Elder has no shortcuts.
- CC-475: Elder keeps the right to pin.
- CC-470: the app had no Help menu, so the header gained one.
- CC-466: drafts are kept per person and per form in the browser session, and cleared on sign-out or a switch of person.
- CC-482: daily uptime is kept in the database, with a self-check every 10 minutes.
- CC-456: the preview image uses the public address of the site.

## Privacy

Notices are house rules and plans, never health details. The weekly goal and its outcome are treated as health-adjacent and follow Elder's choice to hide it. Cheers record only who cheered and when.
