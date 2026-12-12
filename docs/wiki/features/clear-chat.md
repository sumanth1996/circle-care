# Clear chat

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-45 · Quick replies, @mentions with a Mentioned you list, and important updates that ask for Got it |
| **Personas** | Everyone in the family chat; Guardian edits the quick replies |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-423 Quick replies · CC-424 Edit quick replies · CC-421 @mentions · CC-422 Mentioned you · CC-425 Important updates · CC-426 Who confirmed |
| **Last updated** | 2026-12-12 (Sprint 48) |

</div>

## Overview

**What.** One tap sends a short reply like **On my way**, from the chat or from a task. Typing **@** names someone in the chat, and they get a notification of their own and a **Mentioned you** list. An update marked **Important** asks each reader for **Got it**, shows a closing ring of how many confirmed, and reminds whoever hasn't after a day.

**Why.** Busy family members need to answer in a second, know when something is meant for them, and know that the people who needed to see an update saw it.

## User journey

1. Under the composer, **On my way**, **Running 10 min late** and **Done** send with one tap. From a task, the message shows **From: the task** and **Done** also marks the task done today.
2. Guardian taps the pencil to **Edit quick replies**: up to six, each up to 40 characters, different from each other and free of health details.
3. Typing **@** opens a list of the people in the chat. Arrow keys move, Enter or Tab picks, Escape closes. The name shows highlighted in the message.
4. **Mentioned you** in the chat header shows how many are unread. Opening one jumps to it and marks it read for you only.
5. **Important** turns the next message into an important update. Each reader sees **Got it**; once tapped it reads **Confirmed**. The sender, Elder and Guardian see **1 of 2** and **Who confirmed**.

## Functional details & business rules

| Rule | Value |
|---|---|
| Quick replies | Everyone in the chat sends; Guardian edits; 1 to 6, 40 characters each, no health details |
| Mentions | Only people in the chat; naming anyone else is refused and logged; one notification per person named, without the message text |
| Important updates | The sender doesn't confirm their own; one Got it per person; one reminder after 24 hours, without the text |
| Who confirmed | The sender, Elder and Guardian; with Elder's read sharing off she isn't counted and her own updates show no count |

## Permissions & privacy

New resource `quickReplies` (everyone in the chat reads; Guardian writes). See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint48-data.test.ts` | Quick-reply rules and Done from a task; mentions, refusals and read state; Got it, reminders and who confirmed |
| E2E — `sprint48.py` | *@ picker from the keyboard* · *Send as important* · *Mentioned you* · *Got it* · *Quick reply* · *Edit quick replies* · *Who confirmed* |
