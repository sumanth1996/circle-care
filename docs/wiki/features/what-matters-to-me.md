# What matters to me

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-20 · Elder's own words on how she likes things done |
| **Personas** | Elder (writes and shares), Guardian (helps write while Elder lets her), Family member and Caregiver (read the parts shared with them) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-219 What matters to me |
| **Last updated** | 2026-11-16 (Sprint 19) |

</div>

## Overview

**What.** Four short sections in Elder's words: **My day**, **Food I like**, **How to help me** and **Things I don't want**. She picks who sees each one. Caregiver sees the parts shared with her on her Today screen during her shift, with **How to help me** first.

**Why.** A new caregiver learns how Elder likes to be treated from Elder, not from a handoff note written about her.

**Business value.** It keeps Elder at the center of her own care and makes every new caregiver useful faster.

## User journey

1. **What matters to me** on Elder's home, **What matters to Elder** in the menu for everyone else.
2. **Write** or **Change** a section, type or dictate with the keyboard microphone, then **Save**. A new section is seen by nobody else until Elder picks.
3. Under each section, Elder turns on who sees it (*Guardian sees My day*, *Caregiver sees Things I don't want*). The same choices are in her Privacy Center.
4. **Guardian can help write this** lets Guardian add or change the sections shared with her. Elder is told when Guardian adds one, and sees **Changes since you last looked** with the before and after.
5. Caregiver, on shift, sees **What matters to Elder** on Today. Off shift she sees nothing.

## Functional details & business rules

| Rule | Value |
|---|---|
| Sections | My day, Food I like, How to help me, Things I don't want; 1,500 characters each |
| Who sees a section | Elder, and the people in its `sharedWith` list, which only Elder changes |
| Who writes | Elder; Guardian only while `guardianCanEdit` is on, and only sections shared with her or not written yet |
| A section Guardian adds | Shared with Guardian only until Elder picks; Elder is told |
| Clearing a section | Elder only |
| Shift screen order | How to help me, My day, Food I like, Things I don't want |

## Permissions & privacy

`MATRIX.aboutMe` (read: elder, guardian, family, pro on shift; write: elder, guardian), narrowed per section in `src/data/aboutMe.ts`. Refused changes are audited as "change Elder's What matters to me".

## Data captured

`AboutMe` (`sections, guardianCanEdit, elderSeenAt`) and `AboutSection` (`key, text, by, at, sharedWith, changedBy, changedAt, before`) in `state.aboutMe`. Listed in the [data inventory](../../compliance/09-data-inventory.md) and the regulatory memo §2.1. Every save and sharing change is in the access log.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint19.test.ts` | Per-section sharing, Guardian's editing switch, new sections private until Elder picks, Elder told of Guardian's additions, before and after kept, only Elder clears or reshares, shift screen order and off-shift hiding, audit |
| E2E — `sprint19.py` | *Elder writes and shares Things I don't want* · *Caregiver sees her parts on shift* · *Guardian edits My day and can't see an unshared part* · *Elder sees the change and turns Guardian's editing off* |
| Accessibility — `a11y.py` | Guardian's and Elder's What matters to me |
