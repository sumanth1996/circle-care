# Agents dashboard

Circle Care is built with ten role agents, from Researcher and Product Owner to QA and Production Support. Each one runs on a schedule or when a sprint is approved, and logs every run. This page shows a snapshot of their dashboard: who was working, who runs next, the day as a 24-hour dial, and the latest runs with what came of each.

!!! info "Snapshot as of Dec 7, 2026, 5:46 PM PT"
    This copy was taken at that moment and doesn't refresh. The working dashboard reads the run log every 2 minutes and stays private. Every time on it is Pacific (PT).

[Open the dashboard full screen](../agents-dashboard/index.html){ .md-button .md-button--primary }

<iframe class="cc-agents-frame" src="../../agents-dashboard/?theme=light" title="Circle Care agents dashboard, snapshot of Dec 7, 2026, 5:46 PM PT" loading="lazy"></iframe>

## What the snapshot holds

| Part | What it shows |
|---|---|
| At a glance | Who was working, who runs in the next 3 hours, and who runs later. |
| The dial | The whole day in Pacific time, with each run where it happened. |
| The ten agents | Each agent's role, its schedule, its runs that day and its last result. |
| Latest runs | The 12 newest runs from the run log, with the agents involved and a short summary. |

The snapshot holds agent names, schedules and run results only. Links to the private run log are removed, and a few summaries are shortened for a public reader. The full-screen page follows your device's light or dark setting; add `?theme=light` or `?theme=dark` to its address to pick one.

## How it is built

The dashboard's source, its QA checks and the script that makes this copy live in the [`agents-dashboard`](https://github.com/sumanth1996/circle-care/tree/main/agents-dashboard) folder of the repository. The copy reuses the dashboard's own page, styles and drawing code with a saved run log and a clock held at the snapshot time, so it needs no sign-in and reads nothing live.
