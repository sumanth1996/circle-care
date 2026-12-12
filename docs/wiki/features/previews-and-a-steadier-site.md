# Previews & a steadier site

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-43 · See what someone sees, the list of copies that left, a calm error screen, two-step sign-in on Elder's home, a medicine's pharmacy, health details kept out of alerts and logs, and the demo's role tour and switcher |
| **Personas** | Elder (previews, disclosure log, two-step offer), Guardian (pharmacy, prints or shares the card), everyone (error screen), demo visitors (role tour, switcher, nightly reset) |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-383 See what they see · CC-385 Nothing changes while previewing · CC-352 Who received my information · CC-381 Calm error screen · CC-379 Two-step offer · CC-107 Pharmacy · CC-350 No health details in alerts and logs · CC-380 Nightly demo reset · CC-404 Role tour · CC-405 Role switcher · CC-398 to CC-401 site fixes |
| **Last updated** | 2026-12-12 (Sprint 47) |

</div>

## Overview

**What.** Elder can look at Circle Care exactly as one person in her circle sees it, read only. She sees a list of every copy of her information that left Circle Care. When one screen fails, only that screen shows a calm card with Reload, and Elder keeps SOS and Call. Elder's home offers two-step sign-in. Each medicine can name its pharmacy. Alerts, texts, emails, error logs and the access log never carry a health detail. The demo has a four-card role tour and a switcher that keeps the page.

**Why.** Elder should be able to check her privacy choices for herself, and a fault should never leave anyone stranded.

## User journey

1. In the **Privacy Center**, Elder taps **See what they see** next to a person. A banner reads **Previewing as Family member (Family member)**; anything she taps says **Preview only. Nothing was saved** and the person isn't told. **Exit preview** or Escape goes back.
2. Printing or sharing the emergency card, and downloading a copy of the data, first asks **Who is it for?**. Elder sees each one under **Who received my information**, newest first.
3. If a screen fails, it shows **This page didn't load** with **Reload** and **Go home**. The header and menu stay; Elder also keeps **SOS** and **Call**. Only the route, the time and the error's type are kept.
4. Elder's home shows **Keep your account safe**. **Turn on** walks through a demo authenticator and recovery codes; **Not now** asks again in a week.
5. On **Medicines**, Guardian taps **Link a pharmacy**, searches the demo directory or types one by hand. The card shows the pharmacy with a call link.
6. On the demo start page, **Take the role tour** shows the four people in turn. On any demo screen, **Switch person** keeps the same page when the other person has it.

## Functional details & business rules

| Rule | Value |
|---|---|
| Who previews | Elder only, as one active member at a time; every change is refused and the refusal is in the access log |
| Disclosure log | Elder only; the kind of copy, who it was for, who made it and when, never the content |
| Error record | Route pattern, time and error type name only; anything else is refused |
| Two-step offer | Elder only; Not now snoozes for 7 days |
| Pharmacy search | At least 2 letters; a typed pharmacy needs a name and a 10-digit phone |
| Health details | Alerts, texts and emails say only that something needs a look; the access log refers to records by id and the screen shows the name only to people allowed to read it; server logs keep the error type, code and file line only |
| Demo reset | A demo copy made before the last 3:00 AM Pacific starts fresh |

## Permissions & privacy

New resource `disclosures` (Elder reads; Elder and Guardian record with a copy they may already make). See the [permission matrix](../../security/permission-matrix.md), the [data inventory](../../compliance/09-data-inventory.md) and the [threat model](../../security/10-threat-model.md).

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint47-phi.test.ts` (client and server) | CC-350: a marker in every health field never reaches an alert title, text, email, audit entry or log line; CI runs it on every pull request |
| Unit — `sprint47-data.test.ts`, `sprint47-api.test.ts`, `sprint47-hsts.test.ts` | Previews, disclosure log, error records, pharmacies, two-step offer, demo reset, HSTS |
| Unit — `sprint47-ui.test.tsx` | Preview banner, disclosure log, pharmacy line, error card and boundary, role switcher and tour |
| E2E — `sprint47.py` | *Pharmacy* · *Two-step offer* · *Disclosure log* · *Preview and Escape* · *Calm error screen and Reload* · *Role switcher keeps the page* · *Role tour focus and Escape* |
