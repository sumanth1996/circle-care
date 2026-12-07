# Permission Matrix

Notion story: CC-18 Define role permissions (matrix)
Status: Implemented in the prototype (`src/data/policy.ts`, enforced through `can()` — CC-19) and covered by `src/__tests__/policy.test.ts`. Production server-side enforcement is **not built**: the accounts server exists, but care-circle data has no API yet (CC-202).

This page is a readable rendering of the `MATRIX` constant as of 2026-10-19. If the code changes, the code wins — regenerate this table.

## Roles

| Role | Who (demo) | How the role is decided |
|---|---|---|
| **Elder** | Elder | `Member.role = "elder"` |
| **Guardian** | Legal guardian, daughter, healthcare POA | `role = "guardian"`; legal documents verified by review team (CC-23/24) |
| **Family** | Family member, grandson | `role = "family"` |
| **Pro — on shift** | Caregiver (home care aide), Respite caregiver (respite, pending, access expires in 14 days) | `role = "pro"` **and** a visit today with `checkIn` set and no `checkOut` (`onShift()`) |
| **Pro — off shift** | same people when not checked in | `role = "pro"` only |
| **Reviewer** | Internal Trust & Safety review team | actor id `trust-safety` → `"reviewer"` |

Anyone not in the circle, or whose `status` is not `active` (pending or revoked), gets **nothing** (`roleOf()` returns null).

## Matrix

Legend: R read · W write · P propose (needs approval) · A approve · I invite · X revoke · E export · D delete · V review · S respond · C ask the circle to cover (Sprint 41) · — no access

| Resource | What it is | Elder | Guardian | Family | Pro on shift | Pro off shift | Reviewer |
|---|---|---|---|---|---|---|---|
| `meds` | Medication list | R W | R W | R P | R P | — | — |
| `doses` | Dose confirmations | R W | R W | R W | R W | — | — |
| `tasks` | Care tasks, their steps and who was shown how ¹⁵ | R W | R W | R W P | R W P | — | — |
| `notes` | Care notes (everyone) | R W | R W | R W | R W | — | — |
| `notes.private` | Guardian-only notes | — | R W | W | W | — | — |
| `docs` | Care documents | R | R W | R W | R W | — | — |
| `docs.legal` | POA / guardianship papers | R | R W | — | — | — | V |
| `approvals` | Change requests | R | R A | P | P | P | — |
| `circle` | Members and roles | R I X | R I X | R | R | R | — |
| `schedule` | Shifts and the repeating rota ¹³ | R | R W | R P | R P | R P | — |
| `history` | Activity feed / check-ins | R | R | R | — | — | — |
| `digest` | Weekly digest | R | R | — | — | — | — |
| `audit` | Access log | R | R | — | — | — | — |
| `settings` | Circle settings | R | R W | — | — | — | — |
| `emergencyCard` | Allergies, conditions, contacts | R W | R P | R | R | R | — |
| `sos` | SOS events | R W | R S | R S | R S | R S | — |
| `data` | Export / close circle | E D | E D | — | — | — | — |
| `supply` | Pills on hand, refill requests (CC-120/121) | R W | R W | R W | R W | — | — |
| `wellbeing` | Daily check-ins: feeling, water, meals (CC-142/143) | R W | R ¹ | — | — | — | — |
| `careSupplies` | Care supplies list: pads, gloves and the like, separate from medicine supply (CC-322, CC-323) | R W S ²³ | R W S ²³ | R S ²³ | R S ²³ | — | — |
| `careSupplies.cost` | What restocking care supplies cost, by month (CC-323, CC-324) | R W | R W | W ²³ | W ²³ | — | — |
| `checkinCall` | Elder's daily check-in call: the time, on or off, today's calls (CC-285 to CC-287) | R W ²⁴ | R W ²⁴ | R ²⁴ | — | — | — |
| `checkinCall.number` | The check-in call's phone number in full (CC-285) | R W | R W | — | — | — | — |
| `chat` | Private family chat (CC-164/165) | R W I | R W I | R W | R W ² | R W ² | — |
| `help` | Help board requests (CC-209/210, CC-211, CC-149) | R P ⁴ | R W S | R S ³ | R S C ³ ²⁷ | R S ³ | — |
| `plan` | Coming Home plan (CC-213/214) | R | R W | — ⁵ | — ⁵ | — ⁵ | — |
| `questions` | Shared question list for a visit (CC-217) | R W ⁶ | R W ⁶ | R W | R W | — | — |
| `visitNotes` | After-visit notes and next steps (CC-218) | R W ⁷ | R W ⁷ | R W ⁷ | R W ⁷ | R W ⁷ | — |
| `calls` | Call log: organization, date, next step (CC-226 to CC-228) | R W | R W | R | R | — | — |
| `calls.admin` | Call outcome and person spoken to | R | R | R ⁸ | R ⁸ | — | — |
| `calls.ref` | Reveal a call's reference number in full | R | R | — | — | — | — |
| `aboutMe` | What matters to me sections (CC-219) | R W ⁹ | R W ⁹ | R ⁹ | R ⁹ | — | — |
| `away` | Guardian's away dates, her weekly break, her Plan B and who covers (CC-229 to CC-231, CC-279 to CC-281, CC-300 to CC-302) | R | R W | R ¹⁰ ¹⁴ ¹⁶ | — | — | — |
| `quietDays` | Elder's resting and away days (CC-129) | R W ¹¹ | R | R | — | — | — |
| `memoryAids` | Notes on Elder's home (CC-138, CC-139) | R ¹² | R W ¹² | R W ¹² | R | — | — |
| `scams` | "Is this a scam?" reports (CC-132, CC-133) | R W | R S ¹³ | — | — | — | — |
| `tips` | Weekly scam-awareness tips (CC-134) | R W | — | — | — | — | — |
| `decisions` | Family decisions: the question, Elder's view, picks and the record (CC-297 to CC-299) | R S ¹⁷ | R W S ¹⁷ | R S ¹⁷ | R S ¹⁷ | — ¹⁷ | — |
| `changes` | Changes people notice in Elder: eating, sleep, getting around, mood, memory (CC-257 to CC-263) | R ¹⁸ | R S ¹⁸ | R W S ¹⁸ | R W S ¹⁸ | — ¹⁸ | — |
| `careCheck` | The 3-month check: its counts, the three questions' answers and next steps (CC-303 to CC-305) | R W ¹⁹ | R W S ¹⁹ | R W ¹⁹ | — ¹⁹ | — ¹⁹ | — |
| `safeWord` | That Elder has a family safe word, and who may know it (CC-316) | R W ²⁰ | R P ²⁰ | R ²⁰ | R ²⁰ | R ²⁰ | — |
| `callChecks` | "Is this really them?" checks: who was asked, when and the answer (CC-317, CC-318) | R W | R S ²¹ | S ²¹ | — | — | — |
| `power` | What needs power or cold, and the outage backup plan (CC-319, CC-321) | R W ²² | R W ²² | R ²² | R ²² | — | — |
| `weatherCheck` | Guardian's "Weather or power trouble" check-in (CC-320) | R S | R W | — | — | — | — |
| `careCredentials` | Paid caregivers' credentials: HCA registration, CPR, TB screening, training hours, by name and expiry date only (CC-171) | — | R W ²⁵ | — | — ²⁵ | — ²⁵ | — |
| `docs.renewals` | Renewal dates in Guardian's Documents list, by name and date only (CC-157) | — | R W ²⁶ | — | — | — | — |
| `hours` | A caregiver's hours from check-in and check-out (CC-152) | — | R ²⁸ | — | R W ²⁸ | R W ²⁸ | — |
| `weeklyCalls` | A regular weekly call to Elder: who calls, the day and time, and skipped weeks (CC-141) | R ²⁹ | R W ²⁹ | R W ²⁹ | — | — | — |

¹ Only while Elder shares check-ins (`settings.dailyLog.shareWithGuardian`) and hasn't paused all sharing.
²³ Sprint 40 Shared Care Supplies (CC-322 – CC-324). Item names are narrowed further to Elder and the people she picks under Care supply names (`settings.careSupplyNamesTo`, Guardian until she chooses, changed only by Elder through `setSupplyNamesTo()` in `src/data/careSupplies.ts`, checked by `canSeeSupplyNames()` in `src/data/policy.ts`). Everyone else who can read the list sees only "Care supplies" and how many are running low, and can't flag items. Respond means Running low and Restocked, for people who see the names; a paid caregiver only on shift. Only Elder and Guardian add or remove items. Guardian turns a low item into a help request titled "Pick up care supplies" (`askPickup()`), which follows `help`; only the people who see the names see which item. Names never go in a notification, a help request's title or the access log. Costs are read only by Elder and Guardian: the family member or caregiver who finished a pick-up writes its cost once and never sees it again (`addPickupCost()`), and only Elder and Guardian add other costs (`addCost()`). There's no Share button until cost sharing (CC-169) is built. Every refusal is audited.
²⁴ Sprint 33 Phone Check-in (CC-285 – CC-287), a proof of concept: only dummy numbers 555-0100 to 555-0199, and nothing is ever dialled. Elder or Guardian sets up the call (`setUpCall()` in `src/data/checkinCalls.ts`), but only Elder turns it on (`elderSaysYes()`); a setup or change by Guardian waits for her yes. Elder turns it off by pressing 9 on a call or in the app, Guardian in the app (`turnOff()`). Family members see that a call is set up, with the number masked to its last two digits; the number in full needs `checkinCall.number`. Today's calls, and whether Elder answered, are shown to Elder and Guardian only (`callView()`). Only Elder answers a call or presses its keys. Every refusal is audited.
³ Only the requests Guardian shared with that person (`HelpRequest.audience`, checked by `canSeeHelp()` in `src/data/help.ts`). Respond means claim ("I'll do it"), give it back ("Can't anymore") and mark it done; only the person who claimed a request can give it back or finish it. A request tied to an appointment shows as an appointment only, and as just "Appointment" and the time to anyone without appointment access. Hidden from family and caregivers while sharing is paused.
⁴ Propose here means Elder asks for a hand herself (`askHelp`). It goes to the people she chose in her Privacy Center (`settings.helpFrom`, which only she can change, through `setHelpFrom`), and Guardian is told.
⁵ Others never see the plan. An item Guardian gives someone becomes a help request on their board, so they see that item only, under `help`.
⁶ Also needs appointment access (`canSeeQuestions()` in `src/data/visitQuestions.ts`). Only Elder can hide an item (then only she and Guardian see it); only Guardian sets the order; the person who added an item, or Guardian, can remove it.

⁷ Reading also needs appointment access, so Elder's paused sharing hides the notes from family and caregivers (`canReadNotes()` in `src/data/visitNotes.ts`). Writing is limited to Elder, Guardian and the person recorded as taking Elder to that visit; anyone else is refused and audited. Each next step becomes a one-off care task for its owner.
⁸ Only the family members and caregivers Elder picks for "Insurance and admin details" in her Privacy Center (`settings.adminTo`, which only she changes, through `setAdminTo`). Everyone else sees a call's organization, date and next step only, and reference numbers show masked to their last 4.
⁹ Each section only for the people Elder picks (`AboutSection.sharedWith`, checked by `canSeeSection()` in `src/data/aboutMe.ts`); a new one is shared with no one but its writer until she picks. Only Elder changes who sees a section. Guardian writes only while Elder lets her (`aboutMe.guardianCanEdit`), and only sections shared with her or not yet written.
¹⁰ Only family can be asked to cover, never a paid caregiver. While the person covering has said yes and the dates have started, the alerts Guardian would get that their own role can already read go to them, they take Guardian's place in the SOS order and can finish Guardian's one-off next steps due before the end date (`routeForCover()`, `escalationOrder()` in `src/data/away.ts`). Away mode adds no read rights: settings, approvals and the Privacy Center stay with Guardian and Elder. Only Guardian sets or ends it, only the person asked answers, and only Elder asks for someone else; every refusal is audited.
¹¹ No reason is asked or kept. A resting or away day pauses the missed check-in prompt, Guardian's missed check-in alert, the 7 PM nothing-logged reminder and the no-meals note; medicine, SOS and late-caregiver alerts never pause (`quietFor()` in `src/data/selectors.ts`). Only Elder sets or ends one, and every refusal is audited.
¹³ Sprint 28 rota (CC-264 – CC-271) uses `schedule` too. Only Guardian sets, changes or ends a repeating rota, changes a shift, edits the task lists, posts a gap to the Help board or asks someone to cover (`createPattern()`, `changeShift()`, `askToCover()` in `src/data/rota.ts`); every refusal is audited. Propose here also covers a caregiver or family member marking days they can't work (`markUnavailable()`); the reason is shown only to them and never goes in an alert or the access log. Only the person on a shift finishes its tasks, on the day; only the person asked answers a request to cover.
¹² Only the writer or Guardian changes or removes a note, and only Elder turns one off (`setAidOn()` in `src/data/memoryAids.ts`). A note that looks like a PIN, door code or password is refused (`looksLikeCode()`). Hidden from family and caregivers while sharing is paused.
¹³ Respond means tick the shared checklist and mark the report resolved, with or without a note for Elder (`checkScam()`, `resolveScam()` in `src/data/scams.ts`). The note and photo Elder adds never reach family or caregivers and are never written to the access log; the photo is deleted 30 days after the report is resolved. Circle Care never contacts a bank or agency itself.
¹⁴ Sprint 32 weekly break (CC-279 – CC-281). Only Guardian sets, changes, moves, skips or deletes her weekly break, and only family can be asked to cover it (`setBreak()`, `moveWeek()`, `skipWeek()` in `src/data/breaks.ts`); every refusal is audited. Each week becomes a help request for the people she asked, 7 days ahead. While the person who claimed it is covering, the alerts Guardian would get that their own role can already read go to them instead, and SOS, urgent and critical alerts reach both of them (`routeForBreak()`); away mode, when on, wins. Like away mode, a break adds no read rights.
¹⁵ Sprint 32 training (CC-282 – CC-284). The steps on a task, its "Shown how" record and its training requests are read only by people who can read `tasks` at that moment, so a paid caregiver sees them only on shift (`taskView()` in `src/data/training.ts`). Only Guardian adds or removes steps (one https link at most) and records who was shown how; anyone else is refused and audited. Anyone but Elder who can see a task can ask for training; the question goes on the next visit's list, seen by Elder, Guardian and the people who asked until Elder shares it (`visibleTo()` in `src/data/visitQuestions.ts`).
¹⁶ Sprint 34 Plan B (CC-300 – CC-302). Only Guardian picks, asks or ends her Plan B, and only an active family member can be it, never a paid caregiver (`setPlanB()`, `guardianCant()`, `imBackPlanB()` in `src/data/planB.ts`). It is listed only once that person and Elder both say yes; either can say no later. When Plan B has taken over, the alerts Guardian would get that their own role can already read go to them, and SOS and urgent alerts reach both (`routeForPlanB()`); approvals, the recap and security notices stay with Guardian. It never starts while away mode or a covered break already covers Guardian. Like away mode, Plan B adds no read rights, and every refusal is audited.
¹⁷ Sprint 34 family decisions (CC-297 – CC-299). Family and caregivers read and respond only when Elder adds them in her Privacy Center (`settings.decisionsTo`, checked in `can()`), and a paid caregiver only on shift; by default only Elder and Guardian see decisions. Respond means Elder's view (only Elder) or a pick (anyone else who can see it). Only Guardian posts and marks a decision decided, only Elder changes who sees decisions or reopens one (`postDecision()`, `decide()`, `reopenDecision()` in `src/data/decisions.ts`); every refusal is audited. Follow-ups become care tasks and follow `tasks`.
¹⁸ Sprint 29 Noticed a Change (CC-257 – CC-263). Elder always reads every note about her. Guardian, family and paid caregivers (only on shift) read, write and respond only once Elder adds them in her Privacy Center (`settings.changeNotesTo`, checked in `can()`); by default that's Guardian and paid caregivers. The list and the sharing pause apply to Guardian too, as with the access rule from CC-143. Write means noting a change: a caregiver at her own hand-off, family only after their own visit (`noteAtHandoff()`, `noteAfterVisit()` in `src/data/changeNotes.ts`); Guardian reads and responds but doesn't write notes. Respond means Settled (only the writer or Guardian) and Ask at the visit. Only Elder changes the list (`setChangeNotesTo()`), and Guardian is told. Notes never raise an alert; every refusal is audited.
¹⁹ Sprint 35 3-Month Care Check (CC-303 – CC-305). Elder, Guardian and family are asked the three questions (write); a paid caregiver is never asked and reads nothing, on shift or off. Only Guardian runs the review: Later, Continue, next steps and Finish (respond, in `laterCareCheck()`, `continueCareCheck()`, `addStep()` and `finishCareCheck()` in `src/data/careCheck.ts`). Who reads each answer is narrowed further: Elder's go only to the people she picks (`settings.careCheckAnswersTo`, Guardian by default, changed only by Elder through `setAnswersTo()`), and anyone else's go to Guardian and Elder. Pausing sharing pauses family's access, as for every resource. The counts show only what Guardian can already see, and the changes line follows `changes`. Every refusal is audited.
²⁰ Sprint 39 family safe word (CC-316). Reading `safeWord` tells you only that Elder has one. Seeing the word needs Elder to have picked you (`canRevealSafeWord()` in `src/data/policy.ts`): Guardian and family only, never a paid caregiver. The word is encrypted in the device's file store and the state keeps a salted hash, so it never reaches an alert, recap, the access log or an export; a view is logged as who and when. Only Elder sets, changes or removes it and picks who knows it (`setSafeWord()`, `setSafeWordPeople()`, `removeSafeWord()` in `src/data/safeWord.ts`); Guardian's suggestion (propose) changes nothing until Elder accepts it. Every refusal is audited.
²¹ Sprint 39 "Is this really them?" (CC-317, CC-318). Only Elder starts a check, about Guardian or a family member, never a caregiver. Respond means Yes or No: the person asked answers their own question, and Guardian can answer any (`canAnswer()` in `src/data/safeWord.ts`); the first answer counts. The person asked sees only the question, never the list of checks or Elder's scam reports. `callChecks` is in `ALWAYS_SHARED`, so a check still works while sharing is paused. Nothing about the call itself is kept. Every refusal is audited.
²² Sprint 39 power plan (CC-319, CC-321). Item names are narrowed further to Elder and the people she picks under Home equipment names (`settings.equipmentNamesTo`, Guardian until she chooses, changed only by Elder through `setEquipmentNamesTo()` in `src/data/powerOut.ts`); everyone else sees "Needs power or cold: yes", and a backup step about equipment shows as "Check the backup power". Names never go in a notification, recap or the access log. Only Guardian adds backup steps and picks owners; each owned step becomes the owner's care task and follows `tasks`. The emergency card line is proposed by Guardian under `emergencyCard` and set only when Elder approves. Every refusal is audited.
²⁵ Sprint 41 caregiver credentials (CC-171). Guardian alone reads and writes the list (`addCredential()`, `renewCredential()`, `removeCredential()` in `src/data/credentials.ts`); Elder, family and caregivers never see it, and it is kept apart from `Member` so the circle list and Elder's export never carry it. Only a credential's name, its expiry date and who entered it are stored: never a document, a number or a result. The caregiver a credential belongs to gets one reminder of their own 30 days before it expires, naming it and the date, but still can't open the list. An expired credential keeps that caregiver off new shifts, repeating rotas, cover requests and swaps (`shiftBlock()`, used by `src/data/rota.ts` and the store); shifts they already have stay and are flagged. The access log says only "a caregiver credential", never which one or its date. Every refusal is audited.
²⁶ Sprint 41 document renewal dates (CC-157). Guardian alone reads and writes the list (`addRenewal()`, `markRenewed()`, `removeRenewal()` in `src/data/docRenewals.ts`); there is no sharing for it yet, so it stays Guardian's. It is separate from uploaded documents (`docs`), which the circle reads. Reminders at 60, 30 and 7 days and the Calendar's yellow "Renew [name]" go to Guardian only. The access log says only "a document renewal date". Every refusal is audited.
²⁷ Sprint 41 Ask the circle (CC-149). Asking is its own action (`ask` on `help`), so a paid caregiver never gets `help` write. Only while checked in, she asks the circle to cover a care task on today's list that's hers and not done, or one of her upcoming rota shifts (`askCircle()` in `src/data/help.ts`). The ask goes to the people Guardian ticks under "Who a caregiver can ask" (`state.askCircleTo`, changed only by Guardian through `setAskCircleTo()`), or to everyone Guardian could pick for help requests until she does; a shift ask goes only to people who work shifts. The caregiver sees her own ask, can take it back while no one has it, and can't take it herself. The first "I'll do it" wins: a task leaves her list, and a shift moves to that person through the rota's `reassign()`, marked as changed; it goes back to her if they give it back or Guardian cancels. Guardian is told of every ask. The access log names what was asked about, never the note. Every refusal is audited.
²⁸ Sprint 41 hours (CC-152), hours only: nothing here pays, rates, approves or disputes a week (that's CC-153). A caregiver reads and writes only her own hours, on shift or off; Guardian reads every caregiver's; Elder and family members see none (`canSeeHours()` in `src/data/hours.ts`). Hours are worked out from visit check-in and check-out. A correction is a new record with a reason from a fixed list (`correctHours()`): the visit keeps its own time, and the access log keeps the time before. A week the caregiver sends to Guardian (`sendHours()`) is locked. Hidden from caregivers while sharing is paused. Every refusal is audited.
²⁹ Sprint 41 Weekly calls (CC-141). Guardian or a family member sets up their own weekly call to Elder (`setWeeklyCall()` in `src/data/weeklyCalls.ts`); only that person changes it, skips one week ("Can't make it this week", `skipWeek()`) or stops it (`stopWeeklyCall()`). Elder sees the day's call on her home and can't change it. Ten minutes before, the caller gets an in-app reminder, which waits for Guardian's quiet hours like her other updates. The access log keeps only who changed a weekly call and when. Caregivers never see it, and Elder's paused sharing hides it from family. Every refusal is audited.
² Only once Elder or Guardian adds that caregiver (`state.chat.pros`); switching them off, removing them from the circle or their time limit ending takes them out at once. Pausing sharing also takes family and caregivers out of the chat, like every other non-emergency resource.

## Rules explained

### `pro@shift` — minimum necessary for paid caregivers

The matrix uses a special rule, `pro@shift`, for anything about the elder's health or daily care. A professional caregiver matches it only while checked in to a visit today (`onShift()`): `visit.caregiverId === actor && visit.date === today && checkIn && !checkOut`. When the shift ends, access to medicines, doses, tasks, notes and documents ends with it. Off shift, a caregiver still sees what they need to do their job safely: the circle (who to call), their schedule, the emergency card, SOS — and they can propose schedule changes and swaps.

### Sharing paused — `ALWAYS_SHARED`

When the elder turns on **Pause sharing** in the Privacy Center (`settings.sharingPaused`, CC-81), `can()` refuses every action by **family** and **pro** roles except on four resources:

```ts
const ALWAYS_SHARED: Resource[] = ["sos", "emergencyCard", "circle", "callChecks"];
```

So emergencies still work (SOS and the emergency card), people still know who is in the circle, and Elder's "Is this really them?" check still reaches the person she asked about (Sprint 39). The **guardian keeps access** while sharing is paused because they hold legal authority; the public FAQ says the guardian "is told sharing is paused." The elder's own access is never affected.

### Refused actions are logged

Sprint 12 actions live in `src/data/everydayActions.ts` and use `allowed()` from the store, which does the same check and writes the same `denied` entry.

Most change actions in the store go through `guard()` in `src/data/store.tsx` (recordDose, verifyDose, saveMed, requestMedChange, decide, task actions, sosAcknowledge, saveShift, requestSwap, reviewDoc, invite, revoke, settings, exported — exceptions listed under Coverage gaps): if `can()` returns false, nothing changes and an `audit` entry with action `"denied"` is written. Three denials by one person within 10 minutes raise a security notice to the guardian (CC-35). Read access in the UI is checked with `AccessGuard` / `useCan`, which call the same `can()`.

### Notable design choices to review

1. **The elder cannot read guardian-only notes** (`notes.private` read = guardian only). This conflicts with "the elder owns her data" and may conflict with a right of access where HIPAA applies (CC-8 Q13). Product decision needed.
2. **The elder can read but not write circle settings** (`settings` write = guardian). The store makes an explicit exception: the elder may change her own fields in `ELDER_SETTINGS` (`textSize`, `highContrast`, `readAloud`, `sharingPaused`, `elderLockMin`, `emergencyCard`, `toured`, the chat settings from Sprint 12 and Sprint 27, and `elderHiddenTiles` from Sprint 30) without the matrix check, and only she may. Sprint 30's suggested home layout (`elderTileSuggestion`) can't be written through settings at all: Guardian suggests it with `suggestHomeLayout()` (her `settings` write) and only Elder accepts or keeps it (`src/data/homeTiles.ts`). Confirm whether she should also control things like her check-in window and quiet hours.
3. **Family can write doses**, i.e., confirm a dose remotely. Consider requiring presence or limiting to "taken with me".
4. **Approvals are proposable by an off-shift pro** (`"pro"` listed explicitly), unlike meds/tasks.

## Coverage gaps (prototype)

Closed on 2026-10-19 for the actions below. The CC-10 threat model (2026-11-15) found three that are still open: `acceptInvite` has no check, `invite` accepts any role from the caller, and the review queue at `/app/review` has no route guard. The demo controls (`skipAhead`, `simulate`, `resetDemo`, persona switching) are unguarded on purpose. All of these move to the server in CC-202.

| Action | Check |
|---|---|
| `addNote`, `addDoc` | `notes` / `notes.private` write by visibility; `docs` / `docs.legal` write |
| `submitHandoff`, `acknowledgeHandoff` | new `handoffs` resource — write: pro@shift; read/ack: guardian, family, pro |
| `closeCircle` | `data` delete |
| `visitCheckIn` | professional caregivers only |
| `elderCheckin`, `elderAsk`, `elderSuggest` | the elder only |
| `sosResolve` | the elder (`sos` write) or a responder (`sos` respond) |
| `acceptShift` | the caregiver the shift was offered to |
| `acceptConsent` | the elder; or a verified guardian with a written reason |
| `addCredential`, `renewCredential`, `removeCredential` | `careCredentials` write (Guardian only); adding someone to a shift checks `shiftBlock()` (CC-171) |
| `addDocRenewal`, `renewDoc`, `removeDocRenewal` | `docs.renewals` write (Guardian only) (CC-157) |

`sosStart` stays open so the presenter can trigger SOS in the demo; in production only the elder's device can raise it. All of these must still be enforced server-side.

## How it's tested

`src/__tests__/policy.test.ts` generates one test per cell: for every resource × action, it checks elder, guardian and family against the matrix, and checks the professional caregiver both on shift and off shift. It also checks:

- unknown and revoked people get nothing;
- pausing sharing limits family and caregivers to emergencies while the guardian keeps access;
- only the review team can review legal documents.

Run `npm test`. On 2026-10-19 the full suite reported **180 tests passed** across 4 files.

## Production enforcement (not built)

- The same `MATRIX` and `can()` must run **in the API** on every request (CC-19); the client copy is for UX only and can be bypassed.
- On-shift status must come from server-recorded check-ins, not the device clock.
- Reviewer access must be a separate internal app with its own authentication, MFA and audit.
- Field-level filtering in responses (e.g., strip `notes.private` for non-guardians) rather than hiding in the UI.
