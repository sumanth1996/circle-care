# Circle Care agents dashboard

The live dashboard for the ten Circle Care role agents: who is working now, who runs in the next 3 hours, the day as a 24-hour dial, run by run, and the latest runs from the Agent Run Log in Notion. Every time is Pacific (PT).

This folder keeps the dashboard's source under version control. It is not part of the Circle Care app: the app's build and tests don't read it. The wiki shows a public snapshot of it, built from this folder (see below).

## What's here

| File | What it is |
| --- | --- |
| `index.html` | The page: styles, markup and the words on it. |
| `ag-core.js` | The ten agents, each routine's schedule (with its earlier schedules), the run log reader and the day model. |
| `ag-draw.js` | Everything drawn on the page: the simple view, the dial, the timeline, the agent cards and the run list. |
| `test/qa.cjs` | The QA checks, run in jsdom against a fixed clock. |
| `snapshot/runs.json` | The saved run log behind the wiki snapshot: names, times, routines, agents, results and summaries, with no page links. |
| `snapshot/shim.js` | The stand-in runtime for the snapshot: feeds the saved runs to the drawings and holds the clock at the snapshot time. |
| `snapshot/build.cjs` | Writes the snapshot into `docs/agents-dashboard` for the wiki. |
| `test/snapshot.cjs` | The snapshot's QA checks: matches its sources, holds nothing private, loads on its own in light and dark. |

## Run the QA checks

```
cd agents-dashboard
npm install
npm test
```

`npm test` runs the dashboard checks and then the snapshot checks.

The checks cover the page's static rules (no inline handlers, clean CSS), today's schedule, the Dec 7 slowdown, a later schedule change logged as a note, an ordinary day, and the loading and not-connected states. The command exits with 1 if any check fails.

## When a routine's schedule changes

1. In `ag-core.js`, give the routine its new `times` (and `days`), and move its old ones into `history` with `until` set to the PT time of the change and a `why`. Runs the old schedule still had later that day then show as dropped on purpose, not missed.
2. Set `SCHEDULE_AS_OF` to the time you checked the routines, and update the routine's `when` text and the agent cards' "When it runs" lists in `index.html`.
3. Log one row in the Agent Run Log named `Schedule changed (date)` with Result Quiet and Routine set to the routine (empty means all routines). Until the dashboard is updated, that note keeps the dropped runs from showing as missed.
4. Run `npm test`.

## Delivery slowed on purpose, Dec 7, 2026

At Sumanth's request on Dec 7, 2026, delivery was slowed on purpose: product building, production watch, daily ideas, platform review and the sprint proposal moved to night and evening times, and market scan went to Saturdays only. The runs the old schedule still had later that day show on the dashboard as "Schedule slowed on purpose (Dec 7)", and the Agent Run Log has a note row for it. They are not misses or failures.

## Publishing

The dashboard is published as a private Claude artifact. Publishing copies `index.html`, `ag-core.js` and `ag-draw.js` into the artifact's files of the same names. The artifact's runtime supplies d3 and the Notion connection.

## The public snapshot on the wiki

The wiki's Agents dashboard page shows a copy of this dashboard taken at one moment, so people without access to the private dashboard can see it. The copy lives in `docs/agents-dashboard` and is published with the wiki. It doesn't refresh.

To take a new snapshot:

1. Replace the rows in `snapshot/runs.json` with a fresh read of the Agent Run Log, and set `takenAt` (PT, as `YYYY-MM-DDTHH:MM`) and `label` to the time of the read. Keep only `Run`, `date:When:start`, `Routine`, `Agents`, `Result` and `Summary`, drop page links, and reword any summary that names people, links, private notes or legal and money matters.
2. Run `npm run snapshot` to rebuild `docs/agents-dashboard`.
3. Update the snapshot time on `docs/wiki/agents-dashboard.md`.
4. Run `npm test`, then publish the wiki.
