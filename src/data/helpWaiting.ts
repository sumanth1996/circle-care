import type { HelpRequest, State } from "./types";
import { allowed, audit } from "./store";
import { clock, todayOf } from "./selectors";
import { helpBoard } from "./help";
import { at as atTime, fmtShortDay, fmtTime } from "../lib/time";

// Sprint 60: Waiting On (CC-559) and a check-back date (CC-560). Dummy profiles only.
// Guardian marks an open Help board task as waiting on someone, in a few words ("Pharmacy"). It shows "Waiting on
// Pharmacy" and leaves the overdue list. "Back to open" puts it back as it was, with its own date. Everything here is
// worked out when read: a check-back day that has come puts it back on her list with "Check back today", and with no
// check-back day, 7 days of waiting asks her "Still waiting?". Nobody else is asked.

export const WAITING_MAX = 60;
export const STILL_WAITING_DAYS = 7;
export const CHECK_BACK_TODAY = "Check back today";
export const STILL_WAITING = "Still waiting?";

const day = (s: State) => todayOf(s);
const find = (s: State, id: string) => (s.help ?? []).find((x) => x.id === id);
const history = (s: State, r: HelpRequest, by: string, change: string) => r.history.push({ at: clock(s).toISOString(), by, change });

/** Whether an open task is waiting on someone. */
export const isWaiting = (r: HelpRequest) => r.status === "open" && !!r.waiting;

/** CC-559 AC1: "Waiting on Pharmacy". */
export const waitingLine = (r: HelpRequest) => (r.waiting ? `Waiting on ${r.waiting.on}` : "");

/** CC-559 AC3: who set it and when, in the circle's time. */
export const waitingSince = (r: HelpRequest, name: string) =>
  r.waiting ? `Set by ${name}, ${fmtShortDay(r.waiting.at)} at ${fmtTime(new Date(r.waiting.at))}` : "";

/**
 * CC-559 AC1, CC-560: mark an open task as waiting on someone, with an optional day to check back. Only Guardian (who
 * writes Help board requests). The words are trimmed and kept to 60 characters; the health-word check runs on the
 * screen before this, as in the family chat. Audited with who and when.
 */
export function setWaiting(s: State, by: string, id: string, on: string, checkBack?: string) {
  const r = find(s, id);
  const words = on.trim().replace(/\s+/g, " ");
  if (!allowed(s, by, "write", "help")) return false;
  if (!r || r.status !== "open" || !words || words.length > WAITING_MAX || r.breakWeekId) { audit(s, by, "denied", "mark a help request as waiting"); return false; }
  if (checkBack !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(checkBack) || checkBack < day(s))) { audit(s, by, "denied", "mark a help request as waiting"); return false; }
  r.waiting = { on: words, by, at: clock(s).toISOString(), ...(checkBack ? { checkBack } : {}) };
  history(s, r, by, `Waiting on ${words}`);
  audit(s, by, "updated", "a help request (waiting on someone)");
  return true;
}

/** CC-559 AC2: "Back to open" returns the task to normal, with its own due date. Audited. */
export function backToOpen(s: State, by: string, id: string) {
  const r = find(s, id);
  if (!allowed(s, by, "write", "help")) return false;
  if (!r || !isWaiting(r)) { audit(s, by, "denied", "put a help request back to open"); return false; }
  delete r.waiting;
  history(s, r, by, "Back to open");
  audit(s, by, "updated", "a help request (back to open)");
  return true;
}

/** CC-560 AC2: "Still waiting? Yes": asks again in 7 days. */
export function keepWaiting(s: State, by: string, id: string) {
  const r = find(s, id);
  if (!r || !isWaiting(r) || r.waiting!.by !== by) { audit(s, by, "denied", "keep a help request waiting"); return false; }
  r.waiting!.askedAt = clock(s).toISOString();
  audit(s, by, "updated", "a help request (still waiting)");
  return true;
}

/** CC-560 AC1: its check-back day has come (Pacific time), so it's back on the owner's list. */
export const checkBackDue = (s: State, r: HelpRequest) => isWaiting(r) && !!r.waiting!.checkBack && r.waiting!.checkBack <= day(s);

/** CC-560 AC1: whether this viewer sees the task back on their list today: only the person who set it waiting. */
export const backOnMyList = (s: State, viewer: string, r: HelpRequest) => checkBackDue(s, r) && r.waiting!.by === viewer;

/** CC-560 AC2: no check-back day and 7 days of waiting (since it was set, or since the last "yes"): ask the owner only. */
export function stillWaiting(s: State, viewer: string, r: HelpRequest) {
  if (!isWaiting(r) || r.waiting!.checkBack || r.waiting!.by !== viewer) return false;
  const since = new Date(r.waiting!.askedAt ?? r.waiting!.at).getTime();
  return clock(s).getTime() - since >= STILL_WAITING_DAYS * 86_400_000;
}

/** Whether an open task is past its day and time. A task waiting on someone isn't overdue (CC-559 AC1). */
export function isOverdue(s: State, r: HelpRequest) {
  if (r.status !== "open" || r.waiting || r.breakWeekId) return false;
  return atTime(r.date, r.anyTime ? "23:59" : r.time).getTime() < clock(s).getTime();
}

/** The overdue list: open tasks past their time that this viewer can see, not waiting on anyone. */
export const overdueHelp = (s: State, viewer: string) => helpBoard(s, viewer).filter((r) => isOverdue(s, r));

/** The waiting list this viewer sees, apart from tasks back on their own list today. */
export const waitingHelp = (s: State, viewer: string) => helpBoard(s, viewer).filter((r) => isWaiting(r) && !backOnMyList(s, viewer, r));
