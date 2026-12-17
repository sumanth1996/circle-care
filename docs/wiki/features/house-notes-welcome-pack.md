# House notes, welcome guide & life story

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-51 · House notes by room, a welcome guide for new members, Guardian's welcome note, Elder's life story, a printable care binder Elder approves, a review of key information, patterns from visit check-ins, who fits a help ask, restoring a note version and search type chips |
| **Personas** | Elder (her life story, what may go in the binder), Guardian (house notes, the welcome note, the binder, the key info review), family and caregivers (house notes, the welcome guide, life story parts, help asks) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-413, CC-414 House notes · CC-415, CC-416 Welcome guide and note · CC-371 Life story · CC-393, CC-394 Care binder · CC-409, CC-410 Key info review · CC-366 Visit check-in patterns · CC-392 Good fit for a help ask · CC-434 Restore a note version · CC-420 Search type chips |
| **Last updated** | 2026-12-17 (Sprint 54) |

</div>

## Overview

**What.** Practical notes about Elder's home, grouped by room, with a Family-only option that paid caregivers never see. A short three-step guide the first time a new Caregiver or Family member opens Circle Care, opening with Guardian's own welcome note. Elder's life story, where anyone can add a part but nobody else sees it until Elder approves it and picks who. A care binder for a stand-in helper that prints only the sections Elder approved. A card on Guardian's Home when medicines, contacts or the emergency card haven't been checked in 90 days. A card when visitors noticed the same thing three times in 60 days, with one tap to ask about it at the next appointment.

**Why.** More people come and go over the holidays. New helpers need the house basics and the people, and the circle needs its key information to stay current, without anyone sharing more than Elder chose.

## User journey

1. **House notes**: pick a room, write the note, tick **Family only** if paid caregivers shouldn't see it, and tap **Add note**. Codes and passwords are refused, with a hint to write who to ask instead.
2. **Welcome guide**: after accepting an invite, a new member sees **Who's in the circle**, **Where you can help** and **What Elder shares with you**, then **Finish**. It shows once. Guardian writes the opening note on **Welcome note** and taps **See what they see**.
3. **Life story**: family and caregivers tap **Send to Elder**; Elder taps **Approve**, ticks who sees the part and taps **Approve and share**. Elder's own parts start private.
4. **Care binder**: Guardian taps **Ask Elder**; Elder taps **Approve** or **Leave out** for contacts, daily routine and medicines; Guardian taps **Print binder**.
5. **Key info review**: on Guardian's Home, **Still correct** records today's date, shown as **Checked on** on that page; **Not now** waits 30 days.
6. **Check-in patterns**: on Visits and visit check-ins, **Ask at the next visit** adds a plain question to the next appointment and the card goes away.

## Decisions and differences from the stories

- CC-393: the binder holds only contacts shared with everyone, Elder's usual day from About me and current medicines; it prints with the browser's own print, and nothing is sent anywhere.
- CC-366: only check-ins Elder chose to share count, and the card goes away once someone asks, until it is noticed again.
- CC-415: the guide shows once from the app, and the invite page gains **Show me around** for the demo's respite caregiver.
- CC-392: **Good fit** is a hint from each person's help profile; anyone the ask is shown to can still take it.

## Privacy

House notes may not hold codes or passwords. Life story parts and the binder follow Elder's choices section by section. The log records that a note, part or binder changed, never the words.
