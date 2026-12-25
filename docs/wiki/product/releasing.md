# Releasing a copy

How a new version of Circle Care goes live, and how to check it straight after. Times are Pacific (PT). Every person in the demo is a fictional, clearly labelled dummy profile.

## 1. Merge to main

Each sprint merges into `main` through its own pull request after one full round of end-to-end QA (the **Browser tests** workflow). A suite that failed once and passed when run again is named **flaky** on the run (see [Quality and testing](../architecture/quality-and-testing.md#flaky-suites)); a flaky suite doesn't block the merge, but it gets a story to fix its cause.

## 2. Publish

Every merge to `main` deploys to <https://circlecare.sumanthbalijepalli.com>, the one public address (Railway hosts it behind that domain). Nothing is published to any other site.

## 3. Smoke check the live address

Straight after publishing, run the smoke check against the live address. It takes under 3 minutes and only reads: it never sends an SOS, marks a dose, submits a real account form or changes anything on the server. The demo keeps its data in the test's own browser, which is thrown away afterwards.

**On GitHub:** Actions → **Smoke check** → **Run workflow**, paste the address and run it.

**On a computer with Python and Playwright:**

```
npm run smoke -- https://your-copy.example.com
```

It checks, in order:

| Step | What it checks |
|---|---|
| 1. Homepage | The homepage draws, with its heading and **Try the demo**. |
| 2. Guided demo | **Start the guided demo** opens Elder's home with its coach card, and **Exit tour** ends it. |
| 3. Dummy sign-in | Guardian signs in to the demo with the demo code. |
| 4. Elder's home | Elder signs in with the demo's Face ID button and the home draws. |
| 5. Caregiver's home | Caregiver signs in and the home draws. |
| 6. Guardian's home | Guardian signs in and the home draws. |

**When it fails,** the run names the step and the address it was on, and keeps a screenshot (`smoke-<step>.png`, in the run's **smoke-check-screenshots** download). It also fails when the whole check takes longer than 3 minutes. A failed smoke check means the release isn't ready: go back to the last good version and fix the cause before republishing.

The same smoke check runs on the local build in every **Browser tests** run, so a change that would break it is caught before it merges.
