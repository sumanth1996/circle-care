# Call log

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-19 · Calls with insurers, pharmacies and agencies, so nobody has to call twice |
| **Personas** | Guardian and Elder (write), the rest of the circle (reads what Elder allows), each step's owner (gets a task) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> — reminders are simulated in the browser |
| **Related stories** | CC-226 log a call · CC-227 next step becomes a task · CC-228 filter by organization |
| **Last updated** | 2026-11-16 (Sprint 19) |

</div>

## Overview

**What.** Guardian or Elder writes down each call about Elder's care: the organization, the day, who they spoke with, what was agreed, the reference number and the next step. Everyone in the circle who can see the log sees who was called, when, and the next step. What was said stays with Elder and Guardian unless Elder shares her **Insurance and admin details**.

**Why.** Calls to insurers and pharmacies are long, repeat themselves and live in one person's notebook. A shared log with a reference number means the next person who calls starts where the last one stopped.

**Business value.** It takes on the admin work that wears family caregivers down, without spreading Elder's insurance details further than she wants.

## User journey

1. **Call log** in the menu (Guardian, Family member, Caregiver), or **Calls about my care** on Elder's home.
2. **Log a call** (Elder: **Write down a call**): Organization, Date of the call, Spoke with, What they agreed, Reference number and an optional Next step with **Who** and **By when**. **Save call**. Text that names a medicine, a diagnosis or a dose gets the health-detail hint first, with **Save anyway**.
3. In the list, a reference shows its last 4 only. Elder and Guardian tap **Show** to see it in full; each reveal is in the access history.
4. A next step becomes a task for its owner on that day, with *"You have a new task in Circle Care"*, a reminder the day before and **From the call log** under **Your next steps**. If it's past its day, Guardian hears once after 8 AM.
5. **Filter by organization** narrows the log, by typing or by tapping an organization. *"No calls with this organization yet"* when nothing matches.
6. In her Privacy Center, Elder picks who else sees **Insurance and admin details**.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who writes | Elder and Guardian. Anyone else is refused and the refusal audited |
| Who reads | Elder, Guardian, Family member, and Caregiver during her shift. Paused sharing hides it from family and caregivers |
| Insurance and admin details | Who was spoken with and what was agreed. Only Elder, Guardian and the people Elder picks (`settings.adminTo`) |
| Reference numbers | Shown as the last 4; only Elder and Guardian can show one in full |
| Lengths | Organization and contact 80, outcome 1,000, reference 40, step 120 characters |
| Dates | A call can't be in the future; a step is today or later |
| Next step task | Titled "Organization: step", never the reference number. A done step stays as it was when the call changes |
| Alerts | Generic lock-screen titles; one reminder the day before; one overdue notice to Guardian |

## Permissions & privacy

`MATRIX.calls` (read: elder, guardian, family, pro on shift; write: elder, guardian), `calls.admin` (with `settings.adminTo` for family and caregivers) and `calls.ref` (elder, guardian). Logic in `src/data/callLog.ts`.

## Data captured

`CallEntry` (`org, date, contact, outcome, ref, nextStep, by, at, updatedBy, updatedAt`) and `CallStep` (`text, owner, date, taskId`) in `state.calls`, `CareTask.callId`, and `Settings.adminTo`. Listed in the [data inventory](../../compliance/09-data-inventory.md) and the regulatory memo §2.1. Adding, changing, removing a call and revealing a reference are in the access log.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint19.test.ts` | Who writes and reads, admin details only by Elder's choice, masked and revealed references, validation, steps become tasks and tell the owner, reminders and overdue notice, done steps kept, filters, paused sharing, audit |
| E2E — `sprint19.py` | *Guardian logs a call* · *filters by organization* · *Family member gets the step and sees only who, when and the step* · *Caregiver on shift sees no admin details* · *Elder shares admin details with Family member* |
| Accessibility — `a11y.py` | Guardian's and Elder's call log |
