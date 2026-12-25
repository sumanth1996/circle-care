import type { HelpKind, State, StandingJob } from "./types";
import { allowed, pushAlert } from "./store";
import { can } from "./policy";
import { helpCandidates, postHelp } from "./help";
import { createJob, liveJobs } from "./standingJobs";
import { nameOf, personaOf, todayOf } from "./selectors";
import { addDays, ymd } from "../lib/time";

// Sprint 65: circle starters (CC-602), also shown in the guided demo (CC-603). Dummy profiles only.
// Three ready lists for a circle that is setting up: Back home after surgery, Caring from far away and Memory support.
// Each has a few practical tasks, which go on the Help board, and standing jobs. Everything starts unticked; only what
// Guardian ticks is made, and nobody owns any of it until someone takes it or Guardian gives it to them. No medical
// advice: rides, meals, papers and company only. Ticks live on the page, so nothing carries over a demo reset. The one
// note to the circle says how many tasks are new, never which starter was picked.

export type StarterKey = "surgery" | "far" | "memory";
export type StarterTask = { id: string; kind: "task"; title: string; help: HelpKind; inDays: number };
export type StarterJob = { id: string; kind: "job"; title: string; repeat: StandingJob["repeat"]; inDays: number };
export type StarterItem = StarterTask | StarterJob;
export type Starter = { key: StarterKey; title: string; line: string; items: StarterItem[] };

export const STARTERS_TITLE = "Circle starters";
export const STARTERS_LINE = "Pick what fits, tick what you need, and add it all at once. Nothing is added until you say so.";
export const NO_OWNER = "No owner until you or someone in the circle takes it.";
export const ADDED = "Already added";

const task = (id: string, title: string, help: HelpKind, inDays: number): StarterTask => ({ id, kind: "task", title, help, inDays });
const job = (id: string, title: string, repeat: StandingJob["repeat"], inDays: number): StarterJob => ({ id, kind: "job", title, repeat, inDays });

export const STARTERS: Starter[] = [
  {
    key: "surgery", title: "Back home after surgery", line: "The first weeks at home: rides, meals and company.",
    items: [
      task("su-bed", "Set up a comfortable spot near the bathroom", "other", 1),
      task("su-paths", "Clear the way from the bed to the kitchen", "other", 1),
      task("su-meals", "Bring dinners for the first week", "groceries", 2),
      task("su-ride", "Drive to the follow-up visit", "ride", 7),
      task("su-company", "Keep Elder company on the first evening", "company", 1),
      job("su-laundry", "Do the laundry", "weekly", 3),
      job("su-shop", "Do the weekly shop", "weekly", 4),
    ],
  },
  {
    key: "far", title: "Caring from far away", line: "Eyes and hands nearby when you can't be there.",
    items: [
      task("fa-key", "Give a neighbour a spare key", "other", 3),
      task("fa-list", "Write down who to call for house repairs", "other", 5),
      task("fa-phone", "Help set up video calls", "phone", 4),
      task("fa-visit", "Drop in and tell Guardian how things look", "visit", 6),
      job("fa-mail", "Go through the post", "weekly", 5),
      job("fa-call", "Plan next week's calls", "weekly", 6),
      job("fa-house", "Walk round the house and check it over", "monthly", 14),
    ],
  },
  {
    key: "memory", title: "Memory support", line: "Steady days, with clear labels and familiar faces.",
    items: [
      task("me-labels", "Label the kitchen cupboards", "other", 3),
      task("me-photos", "Put names on family photos", "other", 5),
      task("me-calendar", "Hang a large calendar by the kitchen table", "other", 2),
      task("me-walk", "Take Elder for a walk on a favourite route", "company", 4),
      task("me-music", "Make a playlist of songs Elder loves", "other", 7),
      job("me-calendar-week", "Write the week on the wall calendar", "weekly", 2),
      job("me-batteries", "Check clocks and remote batteries", "monthly", 10),
    ],
  },
];

export const starterOf = (key: string | null | undefined) => STARTERS.find((x) => x.key === key);
export const mayUseStarters = (s: State, by: string) => can(s, by, "write", "help") && can(s, by, "write", "standingJobs");

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** AC4: a task still open on the Help board, or a standing job still running, with the same name. */
export function alreadyAdded(s: State, i: StarterItem): boolean {
  if (i.kind === "job") return liveJobs(s).some((j) => same(j.title, i.title));
  return (s.help ?? []).some((r) => (r.status === "open" || r.status === "claimed") && !!r.title && same(r.title, i.title));
}

/** AC2: makes only the ticked items of one starter. Returns how many tasks and jobs were made. */
export function addStarter(s: State, by: string, key: StarterKey, ids: string[]): { tasks: number; jobs: number } {
  const none = { tasks: 0, jobs: 0 };
  const st = starterOf(key);
  if (!st || !allowed(s, by, "write", "help") || !allowed(s, by, "write", "standingJobs")) return none;
  const picked = st.items.filter((i) => ids.includes(i.id) && !alreadyAdded(s, i));
  const day = (n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
  const audience = helpCandidates(s).map((m) => m.id);
  const out = { ...none };
  for (const i of picked) {
    if (i.kind === "job") { if (createJob(s, by, { title: i.title, repeat: i.repeat, firstDue: day(i.inDays) })) out.jobs++; }
    else if (postHelp(s, by, { kind: i.help, note: "", title: i.title, date: day(i.inDays), time: "12:00", audience }, { quiet: true })) out.tasks++;
  }
  if (out.tasks) {
    const to = helpCandidates(s).filter((m) => m.id !== by && can(s, m.id, "read", "help")).map((m) => personaOf(m.id)).filter((p): p is NonNullable<typeof p> => !!p);
    if (to.length) {
      pushAlert(s, {
        to: [...new Set(to)], severity: "info", title: "Update from Circle Care",
        detail: `${nameOf(s, by)} added ${out.tasks === 1 ? "a task" : `${out.tasks} tasks`} to the Help board.`, link: "/app/help",
      });
    }
  }
  return out;
}

export function addedLine(n: { tasks: number; jobs: number }) {
  const parts = [n.tasks ? `${n.tasks} ${n.tasks === 1 ? "task" : "tasks"}` : "", n.jobs ? `${n.jobs} standing ${n.jobs === 1 ? "job" : "jobs"}` : ""].filter(Boolean);
  return parts.length ? `Added ${parts.join(" and ")}` : "Nothing was added";
}
