# Safe word & power-out

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-30 · A family safe word and "Is this really them?" for calls that sound like family; a power plan, a weather check-in and an owned backup plan for storms and outages |
| **Personas** | Elder (sets the word, checks a call, answers the check-in, chooses who sees equipment names, approves the card line), Guardian (suggests a word, answers checks, sees Scam help, keeps the power plan, starts the check-in), Family member (answers a check about them, sees the word if picked, owns backup steps), Caregiver (sees "Needs power or cold: yes" and their steps on shift, never the word) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-316 Family safe word · CC-317 "Is this really them?" · CC-318 Call checks in Scam help · CC-319 What needs power or cold · CC-320 "Weather or power trouble" check-in · CC-321 Backup plan with owners |
| **Last updated** | 2026-12-07 (Sprint 39) |

</div>

## Overview

**What.** Elder sets a family safe word and picks who may know it: Guardian and family, never a paid caregiver. When a caller sounds like family and asks for money or a code, Elder taps **Is this really them?**, picks who they said they were, and that person and Guardian are asked "Did you just call Elder?" at once. On the power side, Elder and Guardian list what needs power or cold, Elder chooses who sees the names, Guardian can send a large **I'm OK** / **I need help** check-in during a storm or outage, and each step of the backup plan becomes someone's care task.

**Why.** Calls that copy a grandchild's voice are a common way to take money from older people, and a word only the family knows is a simple check. In an outage, the family needs to know who does what for the equipment and medicines that need power or cold, without those names going to everyone.

**Business value.** Elder can check a call in one tap instead of sending money or calling around. Guardian sees every check and scam report in one place. The family plans for an outage before it happens, and the plan has owners.

## User journey

1. Elder opens **Family safe word** from her home, types a word or short phrase and picks who may know it. The word is saved encrypted on her device. The people she picked are told she set one, without the word.
2. Guardian can **Suggest a word to Elder**. Elder sees "Guardian suggested a family safe word. Nothing changes until you say yes." and taps **Use this word** or **No thanks**.
3. A picked person taps **See the word**, passes **Confirm it's you**, and sees it for 30 seconds, with **Hide now**. Anyone else sees only "Elder has a family safe word".
4. If someone types the word in the family chat, a scheduled message or a memory-aid note, it isn't sent or saved: "This looks like the family safe word. Please leave it out: others can read this."
5. A caller sounds like Family member. Elder taps **Is this really them?**, picks Family member and taps **Ask Family member**. The screen says "Ask them for your family safe word", never the word.
6. Family member and Guardian get an urgent "Did you just call Elder?" with **Yes** and **No**, which quiet hours don't hold. The first answer counts. Elder sees it in large text and hears it read aloud once. A **No** opens a scam report for Guardian, kind **Phone call**.
7. With no answer in 10 minutes, Elder sees "Don't send money or share codes yet. Guardian has been told." and Guardian gets one more urgent note.
8. Guardian's **Scam help** lists every check (when, who was asked, the answer) and the open scam reports. After 3 checks in 7 days she gets one calm note: "It might help to talk with her about the calls she's getting."
9. Guardian or Elder lists what needs power or cold, such as an oxygen concentrator or insulin in the fridge. The app gives no medical advice and says "Ask the pharmacist or supplier how long it is safe without power or cold".
10. Guardian asks Elder to add "Power-dependent equipment: yes, call Guardian" to her emergency card; it changes only when Elder approves.
11. In a storm, Guardian taps **Weather or power trouble** and confirms. Elder gets "Is everything OK? There may be weather or power trouble." with **I'm OK** and **I need help**, read aloud. **I need help** sends a help request to the people she chose for help and shows "If it's an emergency, call 911". No answer in 30 minutes sends Guardian the missed check-in alert.
12. Guardian adds backup steps (a spare battery, where to go, who checks in) and picks who does each one. Each owned step becomes that person's care task; a step with nobody shows "Pick who does it".

## Functional details & business rules

| Rule | Value |
|---|---|
| Who sets the safe word | Only Elder. Anyone else's try is refused and audited |
| Who may know it | Guardian and family members Elder picks. A paid caregiver can't be picked. Nobody until she picks |
| The word | 3 to 40 characters, at most 4 words, not a number that could pass for a PIN |
| Where it's kept | Encrypted in the device's file store. The state keeps a salted hash, the word count and who knows it, never the word |
| Seeing it | "Confirm it's you", then 30 seconds; the view is in the access history as who and when, never the word |
| Never in | Alerts, recaps, the access history, downloads and exports |
| Guardian's suggestion | Nothing is saved as Elder's word until she says yes, and she picks who knows it |
| Change or remove | The people she picked are told "The family safe word changed", without the word |
| "Is this really them?" | Elder picks Guardian or a family member, never a caregiver. That person and Guardian are asked; urgent; quiet hours don't hold it |
| What's kept about a call | Who was asked, when, who answered and the answer. Never the call, the number or what was said |
| No answer | After 10 minutes: the line for Elder and one more urgent note to Guardian |
| A No | Opens a scam report for Guardian, kind Phone call. The person asked never sees Elder's scam reports |
| Talk note | One calm note to Guardian at the third check in 7 days, then none for 7 days |
| Equipment names | Only Elder and the people she picks under **Home equipment names** (Guardian until she chooses). Everyone else sees "Needs power or cold: yes". Names never go in a notification, recap or the access log |
| Emergency card | Only "Power-dependent equipment: yes, call Guardian", never a name, and only after Elder approves |
| Weather check-in | Started by Guardian by hand; Circle Care doesn't watch the weather or outages. Urgent, so quiet hours don't hold it |
| Missed check-in | 30 minutes, marked as the weather check |
| Backup step owners | Guardian, family and caregivers whose role can take on a care task, never Elder |
| Steps about equipment | Their task title shows the item's name only to the people Elder picked; everyone else sees "Check the backup power" |

## Permissions & privacy

Four new resources: `safeWord` (read Elder, Guardian, family, caregiver; write Elder; propose Guardian), `callChecks` (read Elder and Guardian; write Elder; respond Guardian and family), `power` (read Elder, Guardian, family, caregiver on shift; write Elder and Guardian) and `weatherCheck` (read Elder and Guardian; write Guardian; respond Elder). Reading `safeWord` only tells you there is a word; seeing it needs Elder's pick (`canRevealSafeWord()` in `src/data/policy.ts`). `callChecks` is always shared, like SOS, so a check still works while Elder pauses sharing. Equipment names are narrowed further to `settings.equipmentNamesTo`, which only Elder changes. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`safeWord` (file id, salt, hash, word count, who knows it, when set and changed), `safeWordSuggestion`, `callChecks` (who was asked, when, the answer, who answered and when, the scam report it opened), `callCheckNoteAt`, `power` (items with name and kind, backup lines with kind, text, owner, item and task), `weatherChecks` (who sent it, when, the answer or the missed time), `settings.equipmentNamesTo` and `settings.emergencyCard.power`.

## Demo

Sign in as Guardian and open presenter controls: **Load the Safe Word & Power-Out scenario**. It sets the made-up word "purple pelican" known by Guardian and Family member, two earlier answered checks, an oxygen concentrator and fridge insulin, and a backup plan with one step nobody has yet. Every person and record is a dummy profile. Then open `/#/app/elder/call-check` as Elder, `/#/app/guardian/scam-help` and `/#/app/guardian/power` as Guardian.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint39.test.ts` | Every acceptance criterion of CC-316 to CC-321: who sets and sees the word, the word rules, the 30-second view, the word never in alerts, recaps, the audit log or exports, the chat and note checks, the suggestion, change and remove; the check's urgent question, first answer, read-aloud line, scam report and 10-minute line; Scam help and the talk note; names only for the people Elder picks, the card line, no medical advice; the check-in, its answers and the 30-minute miss; owned steps, masked titles and who can own a step; the demo |
| E2E — `sprint39.py` | *Guardian sees the word after Confirm it's you* · *a suggestion changes nothing until Elder says yes* · *only Guardian or family can know it, and a number isn't accepted* · *the word is caught in the chat and a note* · *Elder asks about Family member and sees the 10-minute line* · *Family member answers No* · *Elder sees and hears the answer once* · *Scam help, the Phone call report and the talk note* · *Guardian's power plan, an owner for the unowned step, the card request* · *the check-in: I'm OK, I need help with 911, and no answer* · *Family member sees names only once Elder shares them* · *Elder approves the card line* · *Caregiver on shift and off shift* |
| Accessibility — `a11y.py` | Every new screen, including both "Did you just call Elder?" pages by link |
