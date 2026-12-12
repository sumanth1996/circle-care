import type { CarePlan, CarePlanStep, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { clock, nameOf, todayOf } from "./selectors";
import { fmtShortDay, fmtTime, uid } from "../lib/time";

// Sprint 48: Guided care-plan setup (CC-158) and Elder reviews the care plan (CC-159).
// CC-158: six steps, each opening the screen that already does the job. Progress is kept, so Guardian picks up where
// she left off. The summary shows what's set up and what's missing; a skipped step shows as missing and blocks nothing.
// CC-159: Elder reads the plan in plain words, in large text, and says "This is right" (kept in the consent ledger as
// care_plan_review with the plan version) or "I'd like a change" (Guardian hears, with no health details in the
// title). When the plan changes, Elder is asked again.

export interface StepInfo { key: CarePlanStep; title: string; what: string; link: string; open: string }

export const STEPS: StepInfo[] = [
  { key: "meds", title: "Medicines", what: "Add each medicine with its times and dose.", link: "/app/guardian/meds", open: "Open Medicines" },
  { key: "tasks", title: "Daily tasks", what: "Add the everyday jobs, like meals and a short walk.", link: "/app/guardian/tasks", open: "Open Care tasks" },
  { key: "schedule", title: "Caregivers and schedule", what: "Set who visits and when.", link: "/app/guardian/schedule", open: "Open Schedule" },
  { key: "card", title: "Emergency card", what: "Fill in the card. Elder approves it before it's used.", link: "/app/guardian/card", open: "Open Emergency card" },
  { key: "appointments", title: "Appointments", what: "Add the next doctor visits.", link: "/app/guardian/calendar", open: "Open Calendar" },
  { key: "privacy", title: "Privacy with Elder", what: "Go through who sees what, with Elder.", link: "/app/guardian/privacy", open: "Open Privacy Center" },
];
export const SUMMARY_STEP = STEPS.length;

/** Whether the screen behind a step already has what it needs. */
function hasData(s: State, step: CarePlanStep): boolean {
  switch (step) {
    case "meds": return s.meds.length > 0;
    case "tasks": return s.tasks.some((t) => t.recurrence !== "once");
    case "schedule": return s.shifts.some((x) => !!x.caregiverId);
    case "card": return !!s.settings.emergencyCard.approvedByElder;
    case "appointments": return s.appointments.some((a) => a.date >= todayOf(s));
    case "privacy": return false;
  }
}

/** A step is set up when its screen has what it needs or Guardian marked it done. Skipped steps are missing. */
export function stepSet(s: State, step: CarePlanStep) {
  return s.carePlan?.marks[step] === "done" || hasData(s, step);
}
export const setUpCount = (s: State) => STEPS.filter((x) => stepSet(s, x.key)).length;
export const missingSteps = (s: State) => STEPS.filter((x) => !stepSet(s, x.key));

/** What the plan says, to notice a change. Order-free so a re-sort isn't a change. */
export function fingerprint(s: State): string {
  const meds = s.meds.map((m) => `${m.name}|${m.dose}|${m.times.join(",")}|${m.paused ? 1 : 0}`).sort();
  const tasks = s.tasks.filter((t) => t.recurrence !== "once").map((t) => `${t.title}|${t.time}|${t.recurrence}`).sort();
  const card = s.settings.emergencyCard;
  const appts = s.appointments.map((a) => `${a.date}|${a.time}|${a.title}`).sort();
  // Only a short hash is kept, so the plan record never holds a second copy of Elder's health details.
  const text = JSON.stringify([meds, tasks, [card.allergies, card.conditions, card.directives, card.bloodType], appts]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** CC-158: Guardian opens the setup. The first time starts it at step 1. */
export function startCarePlan(s: State, by: string): CarePlan | null {
  if (!allowed(s, by, "write", "carePlan")) return null;
  if (s.carePlan) return s.carePlan;
  s.carePlan = { step: 0, marks: {}, startedAt: clock(s).toISOString(), by, version: 1, fingerprint: fingerprint(s), reviews: [] };
  audit(s, by, "created", "the care-plan setup");
  return s.carePlan;
}

/** CC-158: move to a step (0 to 6). Kept, so Guardian comes back to it. */
export function goToStep(s: State, by: string, step: number) {
  if (!allowed(s, by, "write", "carePlan") || !s.carePlan) return;
  s.carePlan.step = Math.max(0, Math.min(SUMMARY_STEP, Math.round(step)));
}

/** CC-158: mark a step done or skipped, then go on to the next. Skipping never blocks the next step. */
export function markStep(s: State, by: string, step: CarePlanStep, mark: "done" | "skipped") {
  if (!allowed(s, by, "write", "carePlan")) return;
  const plan = s.carePlan ?? startCarePlan(s, by);
  if (!plan) return;
  plan.marks[step] = mark;
  const i = STEPS.findIndex((x) => x.key === step);
  plan.step = Math.min(SUMMARY_STEP, i + 1);
  audit(s, by, "updated", `the care-plan setup (${STEPS[i].title}: ${mark})`);
}

/* ---------- CC-159: Elder's review ---------- */

export type ReviewState = "none" | "ask" | "asked-change" | "agreed";

/** Elder sees the plan to review once Guardian has started it and at least one step is set up. */
export function reviewState(s: State): ReviewState {
  const plan = s.carePlan;
  if (!plan || !setUpCount(s)) return "none";
  const last = [...plan.reviews].reverse().find((r) => r.version === plan.version);
  if (!last) return "ask";
  return last.outcome === "agree" ? "agreed" : "asked-change";
}

/** The plan in plain words, for Elder. Her own information, so it can name medicines. */
export function planInWords(s: State): { title: string; lines: string[] }[] {
  const times = (ts: string[]) => ts.map((t) => fmtTime(t)).join(" and ");
  const meds = s.meds.filter((m) => !m.paused);
  const tasks = s.tasks.filter((t) => t.recurrence !== "once");
  const pros = [...new Set(s.shifts.filter((x) => x.caregiverId).map((x) => x.caregiverId!))];
  const next = s.appointments.filter((a) => a.date >= todayOf(s)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  const card = s.settings.emergencyCard;
  return [
    { title: "Your medicines", lines: meds.length ? meds.map((m) => `${m.name}${m.times.length ? ` at ${times(m.times)}` : ", when you need it"}`) : ["No medicines listed yet."] },
    { title: "Every day", lines: tasks.length ? tasks.map((t) => `${t.title} at ${fmtTime(t.time)}`) : ["No daily tasks yet."] },
    { title: "Who helps you", lines: pros.length ? pros.map((id) => `${nameOf(s, id)} visits on a set schedule`) : ["No caregiver visits set yet."] },
    { title: "Your emergency card", lines: [card.approvedByElder ? "You approved your emergency card." : "Your emergency card waits for your approval."] },
    { title: "Next appointment", lines: [next ? `${next.title}, ${fmtShortDay(next.date)} at ${fmtTime(next.time)}` : "No appointments booked."] },
  ];
}

/** CC-159: "This is right". Kept in the consent ledger with the plan version and the time. */
export function agreeToPlan(s: State, by: string): boolean {
  if (!allowed(s, by, "respond", "carePlan") || !s.carePlan) return false;
  const at = clock(s).toISOString();
  s.carePlan.reviews.push({ at, by, version: s.carePlan.version, outcome: "agree" });
  (s.consents ??= []).push({ id: uid("cn"), type: "care_plan_review", planVersion: s.carePlan.version, by, at });
  audit(s, by, "updated", `the care plan (agreed, version ${s.carePlan.version})`);
  pushAlert(s, { to: ["guardian"], severity: "info", title: "Elder looked at the care plan", detail: `${nameOf(s, by)} said the care plan is right.`, link: "/app/guardian/care-plan", key: `plan-agree-${s.carePlan.version}` });
  return true;
}

/** CC-159: "I'd like a change". Guardian hears; the title has no health details. */
export function askForChange(s: State, by: string): boolean {
  if (!allowed(s, by, "respond", "carePlan") || !s.carePlan) return false;
  s.carePlan.reviews.push({ at: clock(s).toISOString(), by, version: s.carePlan.version, outcome: "change" });
  audit(s, by, "updated", `the care plan (asked for a change, version ${s.carePlan.version})`);
  pushAlert(s, { to: ["guardian"], severity: "warning", title: "Elder would like a change", detail: `${nameOf(s, by)} asked to talk about the care plan.`, link: "/app/guardian/care-plan", key: `plan-change-${s.carePlan.version}` });
  return true;
}

/** CC-159: when the plan changes, the version goes up and Elder is asked to look again. Runs with the rules. */
export function runCarePlan(s: State) {
  const plan = s.carePlan;
  if (!plan) return;
  const f = fingerprint(s);
  if (f === plan.fingerprint) return;
  plan.fingerprint = f;
  plan.version += 1;
  if (plan.reviews.length) pushAlert(s, { to: ["elder"], severity: "info", title: "Your care plan changed", detail: "Please take a look and say if it's right.", link: "/app/elder", key: `plan-review-${plan.version}` });
}
