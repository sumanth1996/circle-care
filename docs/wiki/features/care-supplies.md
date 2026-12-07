# Care supplies

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-31 · A shared list of Elder's everyday care supplies (separate from medicines), restock pick-ups through the Help board, and a monthly view of what they cost |
| **Personas** | Elder (chooses who sees the item names, sees her list and the costs), Guardian (keeps the list, asks someone to pick items up, sees the month's costs), Family member (sees "Care supplies" unless Elder shares the names, flags items, picks them up and adds what they cost), Caregiver (sees and flags items only while on shift) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-322 Shared care supplies list · CC-323 Restock pick-up through the Help board · CC-324 Monthly care supply costs |
| **Last updated** | 2026-12-07 (Sprint 40) |

</div>

## Overview

**What.** Guardian keeps a shared list of the everyday things Elder uses for her care, such as pads, disposable gloves or wipes. Anyone allowed can flag an item as running low, and low items show first with who flagged them and when. Guardian taps **Ask someone to pick it up** and the request goes to the Help board for the people she picks. Whoever picks it up can add what it cost, and Elder and Guardian see each month's total and the cost of each item.

**Why.** Care supplies run out between visits, and nobody knows who is buying them or what they cost. The names of these items say a lot about Elder's care, so Elder decides who sees them. Everyone else sees only "Care supplies".

**Business value.** Fewer last-minute runs to the store, a clear owner for each restock, and a monthly figure Guardian can plan around or later share with the family.

## User journey

1. Guardian opens **Care supplies** from her menu, adds items by name and sees what's running low first. The menu item shows how many are low.
2. Caregiver, on shift, notices the wipes are almost gone and taps **Mark running low**. Guardian gets "Care supplies running low" with "Caregiver flagged care supplies as running low. Open the list to see what." The notification never names the item.
3. Guardian taps **Ask someone to pick it up** on the wipes and picks Family member. Each person's line says what they will see: "Pick up wipes" for someone Elder lets see the names, "Pick up care supplies" for everyone else.
4. Family member sees "Pick up care supplies" on his Help board, taps **I'll do it** and later **Mark done**. The wipes are no longer low, and the row shows who restocked them.
5. On the done request he can add what it cost (optional). It says "Saved. Only Elder and Guardian see what it cost."
6. Guardian's **Spent on care supplies** shows the month's total and each item's cost, with earlier months one tap back.
7. Elder opens **My care supplies** from her home. In **My privacy**, under **Care supply names**, she chooses who sees the names.
8. Off shift, Caregiver sees "You can see the care supplies list while you're on shift." and nothing else.

## Functional details & business rules

| Rule | Value |
|---|---|
| Medicines | Not on this list. Medicine supply and refills stay where they were (CC-121) |
| Who keeps the list | Elder and Guardian add and remove items. Names are 1 to 40 characters; the same name can't be added twice |
| Who sees item names | Elder, and the people she picks under **Care supply names**. Until she chooses, only Guardian. Only Elder can change it, and only people who can read the list can be picked (never a pending or time-limited caregiver) |
| What everyone else sees | "Care supplies" and how many are running low, never a name |
| Who can flag low or restocked | Elder, Guardian, family members who see the names, and a caregiver who sees the names while on shift |
| Order | Low items first, the one flagged longest ago first, then the rest A to Z |
| The low notification | Goes to Guardian when someone else flags an item. Title "Care supplies running low"; it never names the item |
| Asking for a pick-up | Only Guardian, from a low item. A help request (CC-209) for today, to the people she picks. Its title is "Pick up care supplies" for anyone who can't see the names |
| One request at a time | While an item has an open or taken pick-up, flagging it again or asking again makes no second request |
| Done | Marking the request done restocks the item, with who did it and when |
| What it cost | Optional, once per pick-up, within 30 days, by the person who did it (or Elder or Guardian). Up to $1,000.00 |
| Costs | Only Elder and Guardian see them, as a month's total and each item's cost. Family members and caregivers never do |
| Share | Hidden until cost sharing (CC-169) is built; then it sends the month's total there |
| Pause sharing | While Elder pauses sharing, family members and caregivers can't open the list |

## Permissions & privacy

Two new resources: `careSupplies` (read Elder, Guardian, family, caregiver on shift; write Elder and Guardian; respond Elder, Guardian, family, caregiver on shift) and `careSupplies.cost` (read Elder and Guardian; write Elder, Guardian, family, caregiver on shift). Reading `careSupplies` shows the list; seeing item names needs Elder's pick as well (`canSeeSupplyNames()` in `src/data/policy.ts`), so names are narrowed to `settings.careSupplyNamesTo`, which only Elder changes. Item names and costs are health information. A cost can be added, but only Elder and Guardian can read it back. See the [permission matrix](../../security/permission-matrix.md) and the [data inventory](../../compliance/09-data-inventory.md).

## Data captured

`careSupplies` (name, who added it and when, low, who flagged it and when, who restocked it and when, the open pick-up), `supplyCosts` (item, amount in cents, month, the pick-up it came from, who added it and when), `help[].supplyId` and `settings.careSupplyNamesTo`.

## Demo

The demo has three care supplies (pads, disposable gloves and wipes); Caregiver flagged the wipes yesterday. Elder lets Guardian and Caregiver see the names, so Family member sees "Care supplies". Last month's and this month's costs are filled in. Every person, item and amount is dummy data. Open `/#/app/guardian/supplies` as Guardian, `/#/app/family/supplies` as Family member and `/#/app/elder/supplies` as Elder.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint40.test.ts` | Every acceptance criterion of CC-322 to CC-324: who sees names and who sees "Care supplies", Elder's default and who she can pick, low items first with who and when, a notification that names no item, the on-shift rule, adding, removing and pause sharing; the pick-up's titles for each person, no second request, restocking on done, adding a cost once and within 30 days; the month's total and each item's cost, never for family or caregivers, and no Share button yet; the demo's opaque ids |
| E2E — `sprint40.py` | *Guardian sees low wipes first and the month's costs, no Share* · *Guardian asks Family member, who will see "Pick up care supplies"* · *Family member sees only "Care supplies", picks them up and adds what it cost* · *Guardian sees the wipes restocked and the new total* · *Elder shares the names from My privacy and opens her list from home* · *Caregiver, on shift, flags the pads and Guardian's alert names no item* · *Caregiver off shift* |
| Accessibility — `a11y.py` | The care supplies page for all four people |
