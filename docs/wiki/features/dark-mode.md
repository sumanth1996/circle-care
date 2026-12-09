# Dark mode

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-41 · The website and the app follow the phone's light or dark setting |
| **Personas** | Everyone: Elder, Guardian, Caregiver, Family member, and visitors to the website |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-339 Dark mode that follows the phone |
| **Last updated** | 2026-12-09 (Sprint 46) |

</div>

## Overview

**What.** When the phone or computer is set to dark, Circle Care opens dark: a black background, dark grey cards, light text and a lighter action blue. There is no switch to find; it follows the device, the same way the phone's own apps do.

**Why.** Many older people and night-shift caregivers keep their phones dark to cut glare at night. A bright white screen at 2 AM is hard on the eyes and wakes the house.

**Business value.** The app looks finished and native on every phone, and it stays readable: every line of text keeps 4.5:1 contrast in dark mode, as in light mode.

## How it works

1. The token sheet from the design mockup gives the dark values: background `#000000`, surface `#1C1C1E`, text `#F5F5F7`, secondary text `#A1A1A6`, action `#4DA3FF` with dark text on it, SOS red, and a stronger ring glow (24% in light, 40% in dark).
2. `scripts/build-dark-css.mjs` writes `src/dark.css` from the app's own stylesheets. It copies every rule that paints a colour, in the order the app loads them, inside `@media screen and (prefers-color-scheme: dark)`, and turns each colour's lightness over while keeping its hue. Because every such rule is copied in the same order, dark mode can't drift from the light design: change a stylesheet, run `npm run dark:css`, and the unit tests fail until you do.
3. Colours that screens used to write inline (warnings, chart lines, ring tracks, card backgrounds) are now tokens, so they follow the phone too.
4. Printing always uses the light colours.

## Business rules

| Rule | Value |
|---|---|
| Follows | The device's setting (`prefers-color-scheme`). No in-app switch |
| Text contrast | At least 4.5:1 everywhere (3:1 for large text), checked on every screen |
| SOS | Stays the light-mode red `#D70015` with white text (5.4:1) and a red glow, so it is still the strongest button. Red text uses `#FF6961` (the mockup's `#FF453A` is 4.1:1 on the grey cards, under 4.5:1) |
| Charts and rings | Grid, axis text and ring tracks use dark tokens; the ring glow is brighter on black |
| Form controls and scroll bars | Drawn dark by the browser (`color-scheme: dark`) |

## Permissions & privacy

No new data and no new permissions. Nothing is stored: the app reads the device setting each time it opens.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint46-dark.test.ts` | `src/dark.css` is up to date; the token sheet's values; every light token has a dark value; 4.5:1 for each text token on the canvas, surface and tints; colour mapping and shadows; SOS keeps red and white at 4.5:1; no light-only inline text colours left |
| E2E — `darkmode.py` | AC1 the dark canvas, surface and light text in use, form controls dark · AC2 axe's colour contrast rule on every screen `a11y.py` audits, in dark mode · AC3 SOS red with white text at 4.5:1, the one red button on Elder's home |
