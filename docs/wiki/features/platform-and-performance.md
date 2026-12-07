# Unknown links, fast pages & longer text

<div class="cc-meta" markdown>

| | |
|---|---|
| **Feature ID / area** | F-37 · A friendly page for a link that doesn't exist, public pages that open quickly on a slow phone, and a test-only check that screens still fit when the text is longer, as it is in many translations |
| **Personas** | Everyone: visitors to the website, and Elder, Guardian, Caregiver, Family member and Respite caregiver in the app |
| **Status** | <span class="cc-badge cc-badge--built">Built in prototype</span> |
| **Related stories** | CC-326 Friendly page for unknown links · CC-327 App screens download when needed · CC-111 Check screens with longer translated text |
| **Last updated** | 2026-12-07 (Sprint 41) |

</div>

## Overview

**What.** Three platform changes that most people never notice until something goes wrong.

- **Unknown links (CC-326).** A mistyped or out-of-date link used to land on Home without a word. Now it opens a page that says "We can't find that page", in the website's own header, text sizes and fine print, with **Home** and **Sign in**. Inside the app, **Back to my circle** comes first and opens the person's own home.
- **Fast pages (CC-327).** The website (Home, How it works, Features, Who it's for, Privacy, Join the pilot) no longer downloads the app's screens. Each app screen downloads the first time it's needed. Once someone opens the app, the rest download quietly in the background, so moving around the app is as quick as before and the installed app still opens offline. Nothing looks or works differently.
- **Longer text (CC-111).** A browser test that makes every word about 40% longer, as Spanish or Tagalog text often is, and checks each page in the accessibility sweep for words that are cut off, spill out of their box or sit on top of other words. It also checks that the main buttons stay on screen at 200% text size. The longer text exists only inside the test; nobody using the app can switch to it.

**Why.** A dead link with no explanation makes people think the app is broken. Many visitors first open the site on a phone, often on a weak signal, and the website was downloading every app screen before it showed anything. Spanish and Tagalog are on the [roadmap](../roadmap.md), and longer words break layouts in ways that are hard to see in English.

**Business value.** Fewer "the link didn't work" moments, a homepage that shows on a slow phone in under 3 seconds, and a check that catches layouts that won't survive translation before any translation work starts.

## User journey

1. A visitor opens an old link to the website, such as `/#/old-page`. The page says "We can't find that page" and "This link may be out of date, or part of it may be missing." Focus starts on the heading, so a screen reader says it first. **Home** is the main button; **Sign in** sits beside it.
2. Guardian taps a link in an old message, such as `/#/app/guardian/no-such-screen`. The same page shows, with **Back to my circle** first. It opens Guardian's home.
3. A visitor on a slow phone opens Home. The heading and **Join the pilot** show within 3 seconds; none of the app's screens download.
4. The visitor taps **Try the demo** and signs in as Guardian. Guardian's home downloads and opens; a second or so later the rest of the app's screens download in the background.
5. Guardian opens a saved link straight to **Medicines & routines**. That screen downloads and opens, and the rest follow.
6. If a screen can't download (no connection, or the site was updated while the page was open), the page says "This page didn't open" and "Check your connection, then try again.", with **Try again**.

## Functional details & business rules

| Rule | Value |
|---|---|
| Which links show the page | Any link that matches no screen, on the website or under `/app`. The address in the browser stays as it was typed |
| Heading | "We can't find that page" (a level-1 heading, the website's large size). The browser tab says "Page not found - Circle Care" |
| Buttons | **Home** and **Sign in**; under `/app`, **Back to my circle** first. Each is at least 56px tall, never under 44px, and can be reached with Tab in that order |
| Back to my circle | The home of the person the link names (`/app/elder/...` opens Elder's home); otherwise the person signed in on this device; otherwise the demo start page to pick one |
| Sign in | The account sign-in where this copy of the site has accounts, otherwise the demo start page |
| Header and fine print | The website's own header, footer and fine print, once each, unchanged |
| Motion | The ring draws in once and the compass turns once, like the app's other icons; with reduced motion on, neither moves |
| Links that work | Every screen opens as before, including the app's own redirects (for example `/app/sos`) |
| First download | The website's pages, the page for unknown links, the app's layout, data and every stylesheet. App screens are separate downloads |
| Stylesheets | All of them stay in the first download, in the same order as before, so no screen looks different while it loads |
| Background download | Starts 1.2 seconds after the first app screen shows, once per visit. A screen that fails then tries again when it's opened |
| While a screen downloads | The screen you were on stays until the new one is ready; on a first visit the Circle Care mark shows in the middle of the page |
| Size budget | `scripts/bundle-budget.json` sets the most the homepage may download, gzipped and before compression. CI checks it right after the production build and prints every file with its size |
| Longer text | Each word gets about 40% more letters, taken from the word itself, so it stays readable in screenshots. Names in avatars, code and anything marked not to translate stay as they are |
| What the longer-text check looks for | Words cut off by their box or the screen edge, words that spill out of their own box, words that sit on other words, and pages that scroll sideways. Only what is new compared with the same page in normal text counts |
| 200% text size | At 390px, every main button that was on screen must still be fully on screen, with no sideways scrolling |
| Exceptions | `tests/e2e/longtext-exceptions.json`, the same format as `text-size-exceptions.json`. Each entry needs a reason |

## Permissions & privacy

No new permissions. The page for unknown links only reads which person is signed in on this device, to choose where **Back to my circle** goes. It writes nothing to the audit log, raises no alert and calls no server, so nothing about the visit is kept beyond the normal server log. Lazy loading changes when screens download, not who can open them: every screen keeps its own checks in `src/data/policy.ts`.

## Data captured

None. No new state, fields or stored values.

## Demo

Open `/#/no-such-page` for the website version and `/#/app/guardian/no-such-screen` for the app version (sign in as Guardian first to see **Back to my circle** open Guardian's home). To see the split downloads, open Home with the browser's network panel open: no file for an app screen loads until you open the app.

## Test coverage

| Suite | Covers |
|---|---|
| Unit — `sprint41-platform.test.tsx` | CC-326: the catch-all route, the buttons and their order for each kind of link, focus on the heading, button sizes, reduced motion, the website's header and fine print once each, the type scale, nothing written to the store, no dead links. CC-327: no app screen in the first download, every screen lazy, the stylesheets in the old order, the loading mark, the failed-download screen, the background download once, the budget file and the CI step order. CC-111: the longer text never appears in the app's code, the suite reads the accessibility sweep's page list, and the exceptions file's format |
| Size check — `scripts/check-bundle-size.mjs` | The homepage's first download against `scripts/bundle-budget.json`, gzipped and before compression |
| E2E — `sprint41_platform.py` | *A public link that doesn't exist opens the friendly page* and *Inside the app, Back to my circle comes first*, at 390px and 1280px (heading, focus, buttons, Tab order, sizes, header and fine print, axe) · *Opening a link that doesn't exist sends nothing to the server* · *Home, the website's pages and the app's links still open as before* · *The website's pages never download an /app screen* · *A deep link opens its screen, and the rest of the app follows in the background* · *On slow 4G, Home's heading and Join the pilot show within 3s* |
| E2E — `sprint41_longtext.py` | Every page in `a11y.py`, signed in and signed out, at 390px and 1280px with longer text, and at 200% text size at 390px. Names the page, the width and the element for each problem, saves a marked screenshot and prints a suggested exception |
| Accessibility — `a11y.py` | The page for unknown links, on the website and inside the app |

## Known limitations

- The size budget was set from an estimate, because the build couldn't run where the story was written. After the first CI run, set it to the measured size plus 10% (the check prints that figure).
- The first CI run of `sprint41_longtext.py` may need tuning: it is expected to find screens where long button labels and badges don't wrap, and the website's header at 200% text size. Those are listed for the team rather than fixed here, because fixing them changes shared styles.
- The slow-4G test serves the build itself, gzipped, because the preview server doesn't compress files. Timing on a real phone also depends on fonts and photos, which the test leaves out.
- An installed app that has never been opened online can't open a screen offline that it never downloaded; it shows "This page didn't open" with **Try again**.
- Account pages and pages reached only by following links are not part of the longer-text check.
