import type { State, Alert, CareTask, Persona, PlanB, PlanBRun } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { uid } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";
import { activeAway, backupCandidates, coverRule, summaryLines } from "./away";
import { activeBreak, breakLines } from "./breaks";
import { isUrgent } from "./calmAlerts";

// Sprint 34: Plan B (CC-300 – CC-302). Guardian picks one family member as her Plan B, and both they and Elder say
// yes first. If two urgent alerts to Guardian each sit unopened for 30 minutes, or Guardian taps "I can't right now",
// Plan B is asked "Can you take over?". Once they say yes, Guardian's alerts that their own role can see go to them
// (an SOS or urgent alert reaches both), the same way as away mode, until Guardian taps I'm back. A no, or no answer in
// 30 minutes, leaves everything with Guardian, and she's told. Plan B never widens what anyone can see, and it never
// starts while away mode or a covered break already covers Guardian.

/** CC-301 criterion 1: how long an urgent alert sits unopened before it counts, and how many it takes. */
export const PLAN_B_WAIT_MIN = 30;
export const PLAN_B_ALERTS = 2;
/** CC-301 criterion 5: how long Plan B has to answer. */
export const PLAN_B_ANSWER_MIN = 30;
/** CC-302 criterion 3: after this long, Guardian and Plan B are each asked once whether to keep it on. */
export const PLAN_B_KEEP_HOURS = 72;
/** CC-300 criterion 3. */
export const PAID_PROBLEM = "Only family can be Plan B. A paid caregiver's access stays limited to their shifts.";
/** CC-301 criterion 1: what Plan B reads after the generic lock-screen title. */
export const ASK_QUIET = "Guardian isn't answering. Can you take over?";
export const ASK_GUARDIAN = "Guardian can't answer right now. Can you take over?";

const plansOf = (s: State) => s.planB ?? [];
const runsOf = (s: State) => s.planBRuns ?? [];
const iso = (s: State) => clock(s).toISOString();
const ms = (t: string) => new Date(t).getTime();

/** Guardian's Plan B that hasn't ended: asked or ready. One at a time. */
export const currentPlanB = (s: State): PlanB | undefined => [...plansOf(s)].reverse().find((p) => p.status !== "ended");

/** Plan B once both the backup and Elder have said yes. */
export const readyPlanB = (s: State) => { const p = currentPlanB(s); return p?.status === "ready" ? p : undefined; };

/** The take-over that's asked or on, if any. */
export const liveRun = (s: State): PlanBRun | undefined => [...runsOf(s)].reverse().find((r) => r.status === "asked" || r.status === "on");

/** The take-over that's on now. */
export const activeRun = (s: State) => { const r = liveRun(s); return r?.status === "on" ? r : undefined; };

/** CC-300 criterion 3: only active family members can be Plan B, the same rule as an away backup (CC-229). */
export const planBCandidates = (s: State) => backupCandidates(s);

/** Why this person can't be Plan B, in plain words, or null. */
export function planBProblem(s: State, backupId: string): string | null {
  const m = s.members.find((x) => x.id === backupId);
  if (!m || m.status !== "active") return "Pick someone from the circle.";
  if (m.role === "pro") return PAID_PROBLEM;
  if (!planBCandidates(s).some((x) => x.id === backupId)) return "Only family can be Plan B.";
  return null;
}

function tell(s: State, id: string, a: Omit<Alert, "id" | "at" | "read" | "to">) {
  const p = personaOf(id);
  if (p) pushAlert(s, { ...a, to: [p] });
}

/** Marks an alert read for one person, so an answered request stops showing as new. */
function settle(s: State, key: string, who: string) {
  const p = personaOf(who);
  const a = s.alerts.find((x) => x.key === key);
  if (a && p && !a.read.includes(p)) a.read.push(p);
}

const backupLink = (_s: State, id: string) => `/app/${personaOf(id) ?? "family"}/plan-b`;

/* ---------------- CC-300: choosing Plan B ---------------- */

/**
 * CC-300: Guardian picks her Plan B. Only Guardian, only family, and not while a take-over is asked or on. The person
 * and Elder are each asked; Plan B is listed only once both say yes. Picking someone new ends the old one.
 */
export function setPlanB(s: State, by: string, backupId: string): PlanB | null {
  if (by !== GUARDIAN) { audit(s, by, "denied", "choose Guardian's Plan B"); return null; }
  if (!allowed(s, by, "write", "away")) return null;
  if (planBProblem(s, backupId) || liveRun(s)) return null;
  const cur = currentPlanB(s);
  if (cur?.backupId === backupId) return cur;
  if (cur) {
    endPlan(s, cur, by);
    tell(s, cur.backupId, { key: `planb-replaced-${cur.id}`, severity: "info", title: "Update from Circle Care", detail: "Guardian picked someone else as her Plan B. You don't need to do anything.", link: backupLink(s, cur.backupId) });
  }
  const p: PlanB = { id: uid("planb"), backupId, by, at: iso(s), status: "asked" };
  s.planB = [...plansOf(s), p];
  audit(s, by, "created", "Plan B (asked)");
  const who = nameOf(s, backupId);
  tell(s, backupId, {
    key: `planb-request-${p.id}`, severity: "info", title: "You have a new request in Circle Care",
    detail: "Guardian asked you to be her Plan B. If she can't be reached, you'd be asked to take over her alerts.", link: backupLink(s, backupId),
  });
  // Criterion 2: Elder says yes before it's listed. Her home shows the question with large buttons, read aloud.
  pushAlert(s, { key: `planb-elder-ask-${p.id}`, to: ["elder"], severity: "info", title: "You have a new request in Circle Care", detail: `Guardian would like ${who} to take over if she can't be reached. Is that OK with you?`, link: "/app/elder" });
  return p;
}

function endPlan(s: State, p: PlanB, by: string) {
  const run = liveRun(s);
  if (run && run.planId === p.id) {
    if (run.status === "on") handBack(s, run, by);
    else cancelRun(s, run, by, by === GUARDIAN ? undefined : "Plan B has ended. You don't need to take over.");
  }
  p.status = "ended";
  p.endedAt = iso(s);
  p.endedBy = by;
}

/** CC-300 criteria 1, 2 and 4: the backup or Elder says yes, or no. Only those two; audited. */
export function answerPlanB(s: State, by: string, yes: boolean) {
  const p = currentPlanB(s);
  if (!p) return false;
  if (by !== p.backupId && by !== ELDER) { audit(s, by, "denied", "answer a Plan B request"); return false; }
  if (!yes) return leavePlanB(s, by);
  if (p.status !== "asked") return false;
  const now = iso(s);
  if (by === ELDER) {
    if (p.elderYesAt) return false;
    p.elderYesAt = now;
    audit(s, by, "approved", `${nameOf(s, p.backupId)} as Guardian's Plan B`);
    settle(s, `planb-elder-ask-${p.id}`, ELDER);
  } else {
    if (p.backupYesAt) return false;
    p.backupYesAt = now;
    audit(s, by, "approved", "being Guardian's Plan B");
    settle(s, `planb-request-${p.id}`, by);
  }
  if (p.backupYesAt && p.elderYesAt) {
    p.status = "ready";
    p.readyAt = now;
    const who = nameOf(s, p.backupId);
    pushAlert(s, { key: `planb-ready-${p.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: `${who} is your Plan B now. ${who} and Elder both said yes.`, link: "/app/guardian/plan-b" });
    tell(s, p.backupId, { key: `planb-ready-b-${p.id}`, severity: "info", title: "Update from Circle Care", detail: "You're Guardian's Plan B now. Nothing changes in what you can see unless you're asked to take over.", link: backupLink(s, p.backupId) });
  }
  return true;
}

/** CC-300 criterion 4: Elder or the backup says no, now or later. Plan B ends and Guardian is told. */
export function leavePlanB(s: State, by: string) {
  const p = currentPlanB(s);
  if (!p) return false;
  if (by !== p.backupId && by !== ELDER) { audit(s, by, "denied", "end Guardian's Plan B"); return false; }
  const who = nameOf(s, p.backupId);
  endPlan(s, p, by);
  audit(s, by, by === ELDER ? "declined" : "removed", by === ELDER ? `${who} as Guardian's Plan B` : "being Guardian's Plan B");
  settle(s, `planb-elder-ask-${p.id}`, ELDER);
  settle(s, `planb-request-${p.id}`, p.backupId);
  pushAlert(s, {
    key: `planb-no-${p.id}`, to: ["guardian"], severity: "warning", title: "Update from Circle Care",
    detail: by === ELDER ? `Elder would rather ${who} wasn't your Plan B, so ${who} isn't. Pick someone else if you like.` : `${who} can't be your Plan B. Pick someone else if you like.`,
    link: "/app/guardian/plan-b",
  });
  if (by === ELDER) tell(s, p.backupId, { key: `planb-elder-no-${p.id}`, severity: "info", title: "Update from Circle Care", detail: "You're not Guardian's Plan B anymore. You don't need to do anything.", link: backupLink(s, p.backupId) });
  return true;
}

/** Guardian removes her Plan B. Anything asked or on ends, and the backup is told. */
export function removePlanB(s: State, by: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "remove Guardian's Plan B"); return false; }
  const p = currentPlanB(s);
  if (!p || !allowed(s, by, "write", "away")) return false;
  endPlan(s, p, by);
  audit(s, by, "removed", "Plan B");
  tell(s, p.backupId, { key: `planb-removed-${p.id}`, severity: "info", title: "Update from Circle Care", detail: "Guardian removed you as her Plan B. You don't need to do anything.", link: backupLink(s, p.backupId) });
  return true;
}

/* ---------------- CC-301: when Plan B starts ---------------- */

/**
 * Urgent alerts that reached Guardian herself since Plan B was ready, that she hasn't opened, and that no earlier
 * take-over counted. Alerts sent to an away backup or a break's cover don't count (criterion 6).
 */
export function waitingOnGuardian(s: State, p: PlanB) {
  const used = new Set(runsOf(s).flatMap((r) => r.alertIds ?? []));
  return s.alerts.filter((a) =>
    a.to.includes("guardian") && !a.read.includes("guardian") && !a.resolved && !a.held?.includes("guardian") && isUrgent(a) &&
    !a.awayId && !a.breakId && !a.planBId && !a.key?.startsWith("planb-") && !!p.readyAt && a.at >= p.readyAt && !used.has(a.id));
}

/** Away mode or a covered break already has someone looking after Guardian's alerts (criterion 6). */
const coveredElsewhere = (s: State) => !!activeAway(s) || !!activeBreak(s);

function ask(s: State, p: PlanB, trigger: PlanBRun["trigger"], alertIds?: string[]) {
  const run: PlanBRun = { id: uid("pbrun"), planId: p.id, backupId: p.backupId, trigger, alertIds, askedAt: iso(s), status: "asked" };
  s.planBRuns = [...runsOf(s), run];
  audit(s, trigger === "guardian" ? GUARDIAN : "system", "created", "a Plan B take-over request");
  // Criterion 1: urgent, so it comes at once, also in quiet hours. The lock screen shows only the generic title.
  tell(s, p.backupId, { key: `planb-ask-${run.id}`, severity: "warning", urgent: true, title: "Circle Care needs your attention", detail: trigger === "guardian" ? ASK_GUARDIAN : ASK_QUIET, link: backupLink(s, p.backupId) });
  return run;
}

/** CC-301 criterion 3: Guardian taps "I can't right now". Plan B is asked the same way. Only Guardian. */
export function guardianCant(s: State, by: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "ask Plan B to take over"); return null; }
  const p = readyPlanB(s);
  if (!p || liveRun(s) || coveredElsewhere(s) || !allowed(s, by, "write", "away")) return null;
  return ask(s, p, "guardian");
}

/** CC-301 criteria 2 and 5: Plan B says yes and takes over, or can't. Only the person asked; audited. */
export function answerTakeOver(s: State, by: string, yes: boolean) {
  const run = liveRun(s);
  if (!run || run.status !== "asked") return false;
  if (by !== run.backupId) { audit(s, by, "denied", "answer someone else's take-over request"); return false; }
  run.answeredAt = iso(s);
  settle(s, `planb-ask-${run.id}`, by);
  if (!yes) { notTaken(s, run, "declined"); return true; }
  run.status = "on";
  run.startedAt = run.answeredAt;
  audit(s, by, "approved", "taking over from Guardian (Plan B)");
  const who = nameOf(s, by);
  const persona = personaOf(by);
  // The urgent alerts that started it reach Plan B too, if their role can see them.
  for (const a of s.alerts) {
    if (!persona || !run.alertIds?.includes(a.id) || a.to.includes(persona)) continue;
    const rule = coverRule(a);
    if (rule && can(s, by, "read", rule.resource)) { a.to.push(persona); a.planBId = run.id; }
  }
  pushAlert(s, {
    key: `planb-on-${run.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care",
    detail: `${who} took over your alerts${run.trigger === "quiet" ? " because you weren't answering" : ""}. Tap I'm back when you're free.`, link: "/app/guardian/plan-b",
  });
  pushAlert(s, { key: `planb-elder-on-${run.id}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${who} is looking after things for now, until Guardian is back.`, link: "/app/elder" });
  return true;
}

/** CC-301 criterion 5: a no, or no answer in 30 minutes. Everything stays with Guardian and she's told. */
function notTaken(s: State, run: PlanBRun, status: "declined" | "lapsed") {
  run.status = status;
  run.endedAt = iso(s);
  const who = nameOf(s, run.backupId);
  if (status === "declined") audit(s, run.backupId, "declined", "taking over from Guardian (Plan B)");
  else {
    audit(s, "system", "updated", "a Plan B take-over request (no answer)");
    settle(s, `planb-ask-${run.id}`, run.backupId);
    tell(s, run.backupId, { key: `planb-lapsed-${run.id}`, severity: "info", title: "Update from Circle Care", detail: "The request to take over from Guardian has ended. Her alerts stay with her.", link: backupLink(s, run.backupId) });
  }
  pushAlert(s, { key: `planb-fail-${run.id}`, to: ["guardian"], severity: "warning", title: "Update from Circle Care", detail: `${who} couldn't take over. Your alerts are still with you.`, link: "/app/guardian/plan-b" });
}

function cancelRun(s: State, run: PlanBRun, by: string, detail = "Guardian is back. You don't need to take over.") {
  run.status = "cancelled";
  run.endedAt = iso(s);
  run.endedBy = by;
  settle(s, `planb-ask-${run.id}`, run.backupId);
  if (by !== run.backupId) tell(s, run.backupId, { key: `planb-cancel-${run.id}`, severity: "info", title: "Update from Circle Care", detail, link: backupLink(s, run.backupId) });
}

/**
 * CC-301: called by pushAlert after away mode and breaks. While Plan B has taken over, an alert meant for Guardian that
 * their role can read goes to them instead, marked as covering. An SOS or other urgent alert reaches both of them.
 * Anything else (approvals, the recap, security notices) stays with Guardian.
 */
export function routeForPlanB(s: State, a: Omit<Alert, "id" | "at" | "read">): Omit<Alert, "id" | "at" | "read"> {
  if (!a.to.includes("guardian") || a.awayId || a.breakId || a.key?.startsWith("planb-") || coveredElsewhere(s)) return a;
  const run = activeRun(s);
  if (!run) return a;
  const rule = coverRule(a);
  const persona = personaOf(run.backupId);
  if (!rule || !persona || !can(s, run.backupId, "read", rule.resource)) return a;
  // Criterion 4: an SOS reaches everyone it always did, Guardian included, and Plan B too.
  if (rule.prefix === "sos-" || isUrgent(a)) return { ...a, to: a.to.includes(persona) ? a.to : [...a.to, persona], planBId: run.id };
  const to: Persona[] = a.to.filter((p) => p !== "guardian");
  if (!to.includes(persona)) to.push(persona);
  const link = rule.prefix === "call-overdue-" ? rule.link(persona) : `/app/${persona}/plan-b`;
  return { ...a, to, detail: `Plan B: covering for Guardian. ${a.detail}`, link, planBId: run.id, coverLink: a.link };
}

/** Guardian's one-off tasks due by today show for Plan B while they've taken over (criterion 2). */
export const planBTaskCovered = (s: State, personId: string, t: Pick<CareTask, "date">) => {
  const run = activeRun(s);
  return !!run && run.backupId === personId && !!t.date && t.date <= todayOf(s);
};

/* ---------------- CC-302: handing back ---------------- */

/** What Plan B did while they'd taken over, within their own role. The same counts as the away-mode summary. */
export function planBSummary(s: State, run: PlanBRun) {
  const from = run.startedAt ?? run.askedAt;
  const to = run.endedAt ?? iso(s);
  const alerts = s.alerts.filter((x) => x.planBId === run.id);
  const tasksDone = s.taskLogs.filter((l) => l.by === run.backupId && l.at >= from && l.at <= to).length;
  const sos = s.sos.filter((e) => e.startedAt >= from && e.startedAt <= to).length;
  return { alerts, tasksDone, sos };
}

/** CC-302 criteria 1 and 2: everything goes back to Guardian, with one short summary, and Plan B is thanked. */
function handBack(s: State, run: PlanBRun, by: string) {
  const now = iso(s);
  run.status = "ended";
  run.endedAt = now;
  run.endedBy = by;
  const persona = personaOf(run.backupId);
  const open = s.alerts.filter((x) => x.planBId === run.id && !x.resolved && !!persona && !x.read.includes(persona) && !x.to.includes("guardian"));
  for (const x of open) { x.to.push("guardian"); x.movedToGuardian = now; }
  const sum = planBSummary(s, run);
  run.summary = { alerts: sum.alerts.length, tasksDone: sum.tasksDone, sos: sum.sos, open: open.length };
  audit(s, by, "updated", by === GUARDIAN ? "Plan B ended (Guardian is back)" : "Plan B ended (handed back to Guardian)");
  const who = nameOf(s, run.backupId);
  const still = open.length ? ` ${open.length === 1 ? "One alert that was still open is" : `${open.length} alerts that were still open are`} yours now.` : "";
  pushAlert(s, {
    key: `planb-back-${run.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care",
    detail: by === GUARDIAN ? `Welcome back. ${who} covered for you.${still}` : by === run.backupId ? `${who} handed your alerts back to you.${still}` : `Plan B has ended, so your alerts come to you again.${still}`,
    items: breakLines(sum, who), link: "/app/guardian/plan-b",
  });
  if (persona) pushAlert(s, { key: `planb-thanks-${run.id}`, to: [persona], severity: "info", title: "Update from Circle Care", detail: "Thank you for taking over for Guardian. Her alerts go to her again.", items: summaryLines(sum), link: backupLink(s, run.backupId) });
  pushAlert(s, { key: `planb-elder-back-${run.id}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: "Guardian is back. She's your first call again.", link: "/app/elder" });
}

/** CC-302 criterion 1: Guardian taps I'm back. A request not yet answered is cancelled. Only Guardian. */
export function imBackPlanB(s: State, by: string) {
  if (by !== GUARDIAN) { audit(s, by, "denied", "end Plan B for Guardian"); return false; }
  const run = liveRun(s);
  if (!run) return false;
  if (run.status === "on") handBack(s, run, by);
  else { cancelRun(s, run, by); audit(s, by, "removed", "a Plan B take-over request"); }
  return true;
}

/**
 * CC-302 criterion 3: after 72 hours Guardian and Plan B are each asked once whether to keep it on. It stays on until
 * one of them answers: Keep, or end it (Guardian is back, or Plan B hands back).
 */
export function keepPlanB(s: State, by: string, keep: boolean) {
  const run = activeRun(s);
  if (!run || (by !== GUARDIAN && by !== run.backupId)) { if (run) audit(s, by, "denied", "keep Plan B on"); return false; }
  if (!run.keepAskedAt || run.keptAt) return false;
  settle(s, `planb-keep-${run.id}`, GUARDIAN);
  settle(s, `planb-keep-b-${run.id}`, run.backupId);
  if (!keep) { handBack(s, run, by); return true; }
  run.keptAt = iso(s);
  run.keptBy = by;
  audit(s, by, "updated", "Plan B (kept on)");
  return true;
}

/** Guardian has seen that Plan B couldn't take over (criterion 5). */
export function seenPlanBFail(s: State, by: string, runId: string) {
  if (by !== GUARDIAN) return false;
  const run = runsOf(s).find((r) => r.id === runId);
  if (!run || (run.status !== "declined" && run.status !== "lapsed") || run.failSeenAt) return false;
  run.failSeenAt = iso(s);
  settle(s, `planb-fail-${run.id}`, GUARDIAN);
  return true;
}

/** Guardian has read the summary after Plan B handed back. */
export function seenPlanBSummary(s: State, by: string, runId: string) {
  if (by !== GUARDIAN) return false;
  const run = runsOf(s).find((r) => r.id === runId);
  if (!run || run.status !== "ended" || run.summarySeenAt) return false;
  run.summarySeenAt = iso(s);
  return true;
}

/** The last take-over that didn't start, whose note Guardian hasn't seen. */
export const unseenFail = (s: State) => [...runsOf(s)].reverse().find((r) => (r.status === "declined" || r.status === "lapsed") && !r.failSeenAt);

/** The last hand-back whose summary Guardian hasn't read. */
export const unseenPlanBSummary = (s: State) => [...runsOf(s)].reverse().find((r) => r.status === "ended" && !!r.summary && !r.summarySeenAt);

/* ---------------- The scheduler ---------------- */

/**
 * Runs on every tick: a request with no answer lapses after 30 minutes (CC-301 criterion 5), the 72-hour note goes
 * out once (CC-302 criterion 3), and Plan B is asked when two urgent alerts have each sat unopened for 30 minutes
 * (CC-301 criterion 1), unless away mode or a covered break already covers Guardian (criterion 6).
 */
export function runPlanB(s: State) {
  if (!s.planB?.length) return;
  const now = clock(s).getTime();
  const run = liveRun(s);
  if (run?.status === "asked" && now - ms(run.askedAt) >= PLAN_B_ANSWER_MIN * 60000) notTaken(s, run, "lapsed");
  if (run?.status === "on" && !run.keepAskedAt && now - ms(run.startedAt ?? run.askedAt) >= PLAN_B_KEEP_HOURS * 3600000) {
    run.keepAskedAt = iso(s);
    const who = nameOf(s, run.backupId);
    pushAlert(s, { key: `planb-keep-${run.id}`, to: ["guardian"], severity: "info", title: "You have a reminder from Circle Care", detail: `${who} has covered for you for 3 days. Keep Plan B on?`, link: "/app/guardian/plan-b" });
    tell(s, run.backupId, { key: `planb-keep-b-${run.id}`, severity: "info", title: "You have a reminder from Circle Care", detail: "You've covered for Guardian for 3 days. Keep Plan B on?", link: backupLink(s, run.backupId) });
  }
  const p = readyPlanB(s);
  if (!p || liveRun(s) || coveredElsewhere(s)) return;
  const waiting = waitingOnGuardian(s, p).filter((a) => now - ms(a.at) >= PLAN_B_WAIT_MIN * 60000);
  if (waiting.length >= PLAN_B_ALERTS) ask(s, p, "quiet", waiting.map((a) => a.id));
}

/* ---------------- What each person sees ---------------- */

/** Guardian's view: her Plan B, the take-over asked or on, and the last one. */
export function guardianPlanB(s: State) {
  const run = liveRun(s);
  return { plan: currentPlanB(s), run, alerts: run ? s.alerts.filter((x) => x.planBId === run.id) : [] };
}

/** What a family member sees of Plan B: the request to them, a take-over asked of them or on, and the last one. */
export function backupPlanB(s: State, viewerId: string) {
  const p = currentPlanB(s);
  const plan = p?.backupId === viewerId ? p : undefined;
  const r = liveRun(s);
  const run = r?.backupId === viewerId ? r : undefined;
  const last = [...runsOf(s)].reverse().find((x) => x.backupId === viewerId && x.status === "ended");
  return { plan, run, last, alerts: run ? s.alerts.filter((x) => x.planBId === run.id) : [] };
}

/** Whether the Plan B page is worth a menu entry for this person. */
export const showsPlanB = (s: State, viewerId: string) => {
  const v = backupPlanB(s, viewerId);
  return !!v.plan || !!v.run || !!v.last;
};
