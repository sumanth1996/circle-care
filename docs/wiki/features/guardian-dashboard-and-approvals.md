# Guardian dashboard & approvals

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-06 · Guardian home, approvals, activity, weekly digest and settings |
| **Personas** | Legal guardian; Elder sees the outcome of every decision |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> — notification channels and quiet hours are stored but not delivered |
| **Related stories** | CC-61 today at a glance · CC-62 activity feed · CC-63 alert channels & quiet hours · CC-64 approve / decline requests (+ 24-hour reminder) · CC-65 elder sees decisions · CC-83 weekly family digest (approved addition) · CC-14, CC-42, CC-50, CC-52 settings |
| **Last updated** | 2026-10-19 |

</div>

## Overview

**What.** The guardian's command centre. **Home** answers "Is Mom OK today?" in seconds and lists only the things that need Guardian. **Approvals** is where medicine changes, new members and shift swaps wait for her decision. **Activity** is the full history; the **Weekly digest** is the summary; **Settings** controls how and when she is alerted.

**Why.** *"I find out about problems days later, from someone else."* (guardian hypothesis, CC-4). Remote decision-makers need signal, not noise — and the elder must be able to see what was decided about her.

**Business value.** Reduces anxiety-driven calls and missed problems; makes the guardian's legal role concrete (approvals) while keeping the elder informed. The digest is the retention loop for family buyers.

## User journey

### Home — today at a glance (CC-61, CC-329) {#home}

1. Guardian opens **Home** on Elder's day as one closing ring (Sprint 42, CC-329): *"Good afternoon, Guardian"*, the headline *"7 of 9 moments closed"* and one plain sentence such as *"Elder checked in at 8:40 AM, and next is medicines at 6:00 PM."* The ring counts today's moments: the morning check-in (not on a day Elder said she's resting or away), each medicine time, each care task and each covered caregiver visit. A screen reader hears *"7 of 9 moments closed today"*. The North Star stays a team metric and is no longer shown on Home or in the weekly digest.
2. Under the ring, everything open is one list, titled *"3 things need you"*, *"1 thing needs you"* or *"Nothing needs you right now"*. Each row has one action: **Respond** (an active SOS), **Check in** (late or overdue doses, a missed check-in, a caregiver who hasn't arrived), **Reply** (new family chat messages), **Review** (hand-offs nobody has read in the last 3 days, pending approvals), **Refill** (a medicine running low) and **Find cover** (uncovered shifts this week). At 390px the ring and the first row are on the first screen.
3. A new account sees **Set up Elder's circle** here instead of a welcome tour (Sprint 42, CC-335): a small ring (*"1 of 5 setup steps done"*) and five steps, each with one action: *Create your account* (ticked), *Add Elder's profile*, *Invite a Caregiver*, *Add medicines* and *Elder chooses who sees what* (ticked once Elder agrees on her own phone). Steps tick themselves from what is really there, the list goes once every step is done or Guardian taps **Hide this list**, and **I'd like a free setup call** is at its foot. The presenter control **Load the New Account scenario** shows it.
4. Seven tiles, each linking to detail:

    | Tile | Shows |
    |---|---|
    | Check-in | *I'm OK 😊 at 8:40 AM · 4-day streak*, or *Not yet* / *Missed* with the window |
    | Medicines | Ring *3/3*, *3 given*, *2 still to come today* |
    | Tasks | *5 of 6 done* and the next two open tasks |
    | With Elder now | The checked-in caregiver and check-in time, or *No one* |
    | Health | Latest heart rate · blood oxygen and *N unusual readings today* (only while Elder shares readings) |
    | Next appointment | Title and *Today at 4:30 PM* |
    | Alerts | *4 new* — *Notifications never show health details* |

5. **Latest activity** shows the six most recent events with **See all**.
6. **Evening recap** (CC-191), from 6 PM: a headline (*"A calm day for Elder."*, *"1 dose needs a look."*, *"1 dose is due now."*, *"Elder didn't check in today."*, *"Elder's check-in is still to come."*, *"One refill to sort out."* or *"2 refills to sort out."*) and five cells. **Medicines** gives doses given so far, names each dose not confirmed, skipped or refused with its time and any dose due now, or gives the next dose on a calm day. **Check-in** gives the time, *Not yet* while the window is open or *Missed* after it, and routines done. **Visits** lists today's caregiver visits. **Her day** shows Elder's feeling, water and meals only while she shares them, otherwise **Private**. **Tomorrow** shows the first appointment and its prep note, else the first caregiver visit, else *Nothing booked*. Under it: a refill line for each low medicine (with its Calendar date, or *Not on the Calendar yet*), **Review medicines** on a day with a dose that needs a look, a dose due now or a refill, **See the week** (weekly digest) and a chat chip when there are new messages.

<figure markdown="span">
  ![Guardian home with headline 4 things need you, seven status tiles and a Needs your attention list](../assets/screens/guardian-home.webp){ loading=lazy }
  <figcaption>Home on a desktop: status tiles and a short attention list.</figcaption>
</figure>

<figure markdown="span" class="cc-phone">
  ![Guardian home on a phone with tiles stacked and a bottom tab bar with Home, Health, Calendar, Chat and More](../assets/screens/guardian-home-mobile.webp){ loading=lazy }
  <figcaption>On phones the side menu becomes a tab bar: Home, Health, Calendar, Chat and More. More shows how many requests wait in Approvals.</figcaption>
</figure>

### Approvals (CC-64, CC-65) {#approvals}

5. **Approvals** has three parts: a **Elder has a question** panel (if she asked one) with **Call Elder**; **Waiting for you**; and **Decided**.
6. Each pending request shows its type icon, title, requester and age (*"Requested by Caregiver · 7 hr ago"*), the reason, a note box (*"Add a note (optional) — Elder and the requester will see it"*), **Approve** and **Decline**.
7. **Approve** → *"Approved — Elder has been told"*. The change is applied immediately (medicine schedule, member activated, or shift reassigned).
8. **Decided** lists past decisions with the date and note, and a badge **Elder notified** or **Elder saw it** once she taps *OK, got it*.

<figure markdown="span">
  ![Approvals page with two pending requests, Move evening Metformin to 6:30 PM and Add Respite caregiver for 2 weeks, each with Approve and Decline, and a Decided section](../assets/screens/guardian-approvals.webp){ loading=lazy }
  <figcaption>Two pending requests from the demo seed, and one decided request Elder hasn't opened yet.</figcaption>
</figure>

### Activity (CC-62)

9. **Activity** — *"Everything that happened"* — groups events by day with filters: **Today / 7 days / All** and a type menu (*Medicines, Tasks, Visits, Hand-offs, Check-ins, Notes, SOS, Approvals*).

<figure markdown="span">
  ![Activity feed grouped by day with coloured icons for doses, tasks, visits and check-ins](../assets/screens/guardian-activity-feed.webp){ loading=lazy }
  <figcaption>The chronological activity feed.</figcaption>
</figure>

### Weekly digest (CC-83)

10. **Elder's week** shows the past 7 days: a ring with the percentage of doses taken (green at 90% or above, orange below), *doses taken*, *caregiver visits completed*, *check-in streak* and the North Star.
11. **Doses taken each day** charts daily adherence as one bar per day, its height in proportion to the doses taken; days below 90% are orange.
12. **Worth knowing** lists every dose not taken (with the reason) and any SOS that week.
13. **The email Guardian receives** previews the PHI-free email: *"Elder's weekly update is ready. This week: 85% of scheduled items completed, 6 visits, and a 4-day check-in streak. Open Circle Care to see the details."* — *"To protect Elder's privacy, this email never includes medicine names, conditions or notes."*

<figure markdown="span">
  ![Elder's week with 85 percent of doses taken, 6 caregiver visits, a 4-day streak, a bar for each day's doses (orange below 90 percent) and a Worth knowing list](../assets/screens/guardian-weekly-digest.webp){ loading=lazy }
  <figcaption>Weekly digest. In this capture a notification banner overlaps the date range and the daily bar chart rendered as a narrow column; the numbers are correct.</figcaption>
</figure>

### Settings {#settings}

14. **Settings** groups everything Guardian controls:

<figure markdown="span">
  ![Guardian settings with sections How we reach you, Elder's daily check-in, When a dose isn't confirmed, Health readings, Security and Elder's agreement](../assets/screens/guardian-settings.webp){ loading=lazy }
  <figcaption>Guardian settings.</figcaption>
</figure>

## Functional details & business rules

### Settings reference

| Section | Setting | Default | Options |
|---|---|---|---|
| How we reach you | Push notifications / Text messages / Email | On / On / Off | On, off |
| | Quiet hours — *"Non-urgent alerts wait until morning"* | On, 22:00–07:00 | Any times |
| | Emergencies break through silent mode — *"SOS and missed high-priority doses always alert you"* | On | On, off |
| Evening recap | Update at 7 PM — *"One notification with no health details"* (skipped for the evening when quiet hours cover 7 PM; the card shows either way) | On | On, off |
| Elder's daily check-in | Window | 08:00–10:00 | Any times |
| When a dose isn't confirmed | Alert the caregiver after | 30 minutes | 15, 30, 45 |
| | Alert you after | 60 minutes | 45, 60, 90, 120 |
| | SOS: next person after | 2 minutes | 1, 2, 3, 5 |
| Health readings | See [Health insights](health-insights.md#alert-settings) | | |
| Security | Lock the app after | 15 minutes | 1, 5, 15 |
| | Two-step sign-in | Always on | — |
| Elder's agreement | Shows version, date and who agreed; **Agree on Elder's behalf** (verified guardian only, reason ≥ 10 characters) | | |

### Approval types

| Kind | Example (seed) | Requested by | On approve |
|---|---|---|---|
| `med-change` | *Move evening Metformin to 6:30 PM* | Caregiver (on shift) | Time 18:00 → 18:30; history entry *"(requested by Caregiver)"* |
| `member` | *Add Respite caregiver for 2 weeks* | Family member | Respite caregiver's status pending → active |
| `shift-swap` | *Swap 08:00–14:00 shift to Family member* | Caregiver or family | Shift reassigned |

Direct guardian edits also create an **already-approved** record so that Elder sees them in *Updates about me*.

### Attention list rules

| Item | Condition |
|---|---|
| SOS | Any SOS not resolved |
| Medicine not confirmed | Dose state *late* or *escalated* |
| Missed check-in | No check-in and the window has ended |
| Caregiver hasn't arrived | See late check-in rule ([Shifts](caregiver-shifts-and-handoffs.md)) |
| Hand-off not read | Not acknowledged, sent in the last 3 days |
| Requests need approval | Any pending approval |
| Uncovered shifts | Coverage gaps in the next 7 days |

### Metrics shown

| Metric | Definition (`src/data/selectors.ts`) |
|---|---|
| North Star | Doses taken within 60 minutes of schedule + task completions, last 7 days (`northStar`) |
| Check-in streak | Consecutive days with a check-in, counting back from today (or yesterday if not yet today) |
| Daily adherence | Taken ÷ scheduled doses per day; today counts only doses already due (`adherenceByDay`) |
| Visits completed | Visits with a check-out in the last 7 days |

## Permissions & privacy

| Resource | Read | Write / act |
|---|---|---|
| `approvals` | elder, guardian | approve: guardian · propose: family, pro@shift, pro |
| `history` (activity) | elder, guardian, family | — |
| `digest` | elder, guardian | — |
| `settings` | elder, guardian | guardian (elder only for her own display, lock, sharing and emergency-card fields) |

!!! note "The elder sees every decision"
    Each decision sets `elderSeen = false`, which puts a **New** badge and a red dot on Elder's *Updates about me*. She can ask a question about any decision.

Viewing Home, Approvals, Activity and the Digest each writes a *"viewed …"* entry to the access log (at most once every 10 minutes per screen).

## Notifications

| Trigger | Recipient | Lock-screen text | In-app detail |
|---|---|---|---|
| New request | Guardian | You have a new request in Circle Care | Caregiver asked to move evening Metformin to 6:30 PM. |
| Request waiting > 24 hours (CC-64) | Guardian | You have a reminder from Circle Care | "*title*" has been waiting for your decision for over a day. |
| Request decided | Caregiver | You have an update in Circle Care | Guardian approved your request: *title* |
| Elder asks a question | Guardian | You have a new message in Circle Care | Elder has a question about "*title*": *question* |

## Accessibility

- Tiles are links with visible text values, not colour-only status.
- The digest's daily chart has an `aria-label` summarising every day (e.g. *"Daily adherence: Tue 80%, Wed 60%…"*).
- Approval note field has an accessible label (*Note*).
- `/app/guardian`, `/app/guardian/approvals`, `/app/guardian/digest` and `/app/guardian/settings` pass axe-core.

## Data captured

| Entity | Fields |
|---|---|
| `Approval` | `kind`, `title`, `detail`, `requestedBy`, `at`, `status`, `decidedAt`, `note`, `payload`, `elderSeen`, `elderQuestion` |
| `Settings` | `channels`, `quietHours`, `criticalBypass`, `checkinWindow`, `doseEscalation`, `escalationDelayMin`, `sessionLockMin`, `consent` |
| `AuditEvent` | `approved` / `declined` entries with the request title |

## Edge cases & error states

| Situation | Behaviour |
|---|---|
| Nothing pending | *"Nothing to approve right now."* |
| No activity for a filter | *"Nothing here for these filters."* |
| Guardian not verified | **Agree on Elder's behalf** disabled — *"Available once your legal authority is verified."* |
| Health sharing off | Home hides the Health tile |
| Elder paused sharing | Banner: *"Elder has paused sharing. You still have access as her legal guardian; other members only receive emergency alerts."* |
| Request decided by Family member's approval | The decision alert is sent to the caregiver view (the demo has no family app) |

## Test coverage

| Type | Test |
|---|---|
| E2E | *Guardian sign-in with MFA* (greeting) · *Guardian approves request; elder sees decision* · *Weekly digest renders* · *CC-64 24-hour approval reminder* · *CC-22 guardian consents on the elder's behalf with a reason* · *Missed dose escalates…* (*Lisinopril not confirmed* on Home) |
| Unit | `rules.test.ts` — *reminds the guardian about requests older than a day (CC-64)*. `policy.test.ts` — `approvals`, `history`, `digest`, `settings` for every role |

## Known limitations & production gaps

| In the prototype | In production (planned) |
|---|---|
| Channels and quiet hours are saved but not applied | Delivery service that honours channels, quiet hours and critical bypass |
| The digest is a page; no email is sent | Scheduled Sunday email (PHI-free) through a vendor with a BAA if needed; open/click tracking disabled |
| Decision notifications go to the caregiver view only | Notify the actual requester on their channel |
| One guardian per circle | Co-guardians and delegated helpers |
| No AI summaries | Weekly AI health summary — non-diagnostic ([R3](../roadmap.md)) |

## Related pages

- [Medications & tasks](medications-and-tasks.md) · [Caregiver shifts & hand-offs](caregiver-shifts-and-handoffs.md)
- [Health insights](health-insights.md) · [Care calendar](care-calendar.md)
- [Alerts & notifications](alerts-and-notifications.md)
- [Elder experience — Updates about me](elder-experience.md#updates-about-me-cc-65)
