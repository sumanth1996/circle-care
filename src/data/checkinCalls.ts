import type { State, CallAttempt, CheckinCall } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { checkinToday, clock, quietFor, todayOf } from "./selectors";
import { fromMin, minutesOfDay, toMin, uid } from "../lib/time";
import { ELDER } from "./demo";

// Sprint 33: Phone Check-in (CC-285 – CC-287). A proof of concept: the call plays on a simulated call screen in the
// app, only labelled dummy numbers (555-0100 to 555-0199) are accepted, and nothing is ever dialled. A real build
// needs a telephony vendor with a BAA and call consent records, which is out of scope.
// CC-285: Elder or Guardian sets up a daily call inside Elder's check-in window. Calls start only after Elder says
// yes herself, and stop the same day when she says stop on a call or anyone turns them off. The number is masked in
// lists; only Elder and Guardian can see it in full.
// CC-286: on the call, 1 is a check-in (the same as the app's), 2 asks Guardian to call her, and 9 stops the calls.
// The call never names a medicine, a reading or a condition.
// CC-287: an unanswered call is retried once, 15 minutes later. Unanswered calls raise no alert of their own:
// Guardian gets the usual missed check-in alert when the window closes. A call that can't connect counts as
// unanswered and is in the audit history. An app check-in after a missed call sends Guardian the all-clear, and no
// more calls go out that day.

/* ---------------- Wording ---------------- */

export const SIM_LABEL = "Simulated call, no phone is dialled";
export const DEFAULT_TIME = "08:30";
/** CC-287: the one retry, this many minutes after the first call. */
export const RETRY_MIN = 15;
/** How long the simulated call rings before it counts as unanswered. */
export const RING_MIN = 2;
/** An answered call with no key pressed ends after this many minutes, and counts as unanswered. */
export const ANSWERED_MAX_MIN = 5;
export const CALL_ME_TITLE = "Elder asked you to call";
export const CALL_ME_DETAIL = "Elder pressed 2 on her check-in call. Please give her a call.";
export const ALL_CLEAR = "Elder checked in. All clear.";
export const NUMBER_ERROR = "Only demo numbers from 555-0100 to 555-0199 work here. Nothing is ever dialled.";
/** CC-286 criterion 3: everything the call says. No medicine, reading or condition, ever. */
export const SCRIPT = {
  hello: "Hello Elder. This is your Circle Care check-in call.",
  keys: "Press 1 if you're fine. Press 2 if you'd like Guardian to call you. Press 9 to stop these calls.",
  fine: "Thank you. Your check-in is saved. Have a good day.",
  callMe: "Thank you. We'll ask Guardian to call you.",
  stop: "Your check-in calls are off. You can turn them on again in the app.",
} as const;

const iso = (s: State) => clock(s).toISOString();

/* ---------------- CC-285: the number ---------------- */

/**
 * CC-285 criterion 4: a dummy number from 555-0100 to 555-0199, with or without an area code, or null.
 * Returns it written the same way every time: "(415) 555-0123", or "555-0123" without an area code.
 */
export function parseDummyNumber(text: string): string | null {
  if (/[^\d\s()+.-]/.test(text)) return null;
  let d = text.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  if (d.length !== 7 && d.length !== 10) return null;
  const local = d.slice(-7);
  const n = Number(local);
  if (n < 5550100 || n > 5550199) return null;
  const line = `${local.slice(0, 3)}-${local.slice(3)}`;
  return d.length === 10 ? `(${d.slice(0, 3)}) ${line}` : line;
}

/** CC-285 criterion 3: the number as lists show it. Only the last two digits. */
export const maskNumber = (n: string) => n.replace(/\d(?=(?:\D*\d){2})/g, "•");

/** Only Elder and Guardian can see the number in full, and only on asking. */
export const canSeeNumber = (s: State, viewer: string) => can(s, viewer, "read", "checkinCall.number");

/* ---------------- CC-285: the time ---------------- */

const windowOf = (s: State) => {
  const start = toMin(s.settings.checkinWindow.start);
  const len = (toMin(s.settings.checkinWindow.end) - start + 1440) % 1440;
  return { start, len };
};

/** Minutes after the check-in window opens, or null if the time is outside it. */
function intoWindow(s: State, time: string) {
  const { start, len } = windowOf(s);
  const into = (toMin(time) - start + 1440) % 1440;
  return into < len ? into : null;
}

/** CC-285 criterion 1: the call, and its retry 15 minutes later, both fall inside Elder's check-in window. */
export function timeFits(s: State, time: string) {
  if (!/^\d{2}:\d{2}$/.test(time)) return false;
  const into = intoWindow(s, time);
  return into !== null && into + RETRY_MIN < windowOf(s).len;
}

/** The latest time a call can start and still have its retry inside the window. */
export const latestTime = (s: State) => fromMin(windowOf(s).start + windowOf(s).len - RETRY_MIN - 1);

/* ---------------- CC-285: setting it up, Elder's yes, turning it off ---------------- */

export type CallInput = { number: string; time: string };
export type SetUpResult = { ok: true; call: CheckinCall } | { ok: false; error: "number" | "time" | "denied" };

/**
 * CC-285 criterion 1: Elder or Guardian sets up the call (or changes it). Nothing rings until Elder says yes herself,
 * so a setup or change by Guardian always waits for Elder's yes, even if calls were on. Elder says yes as she saves.
 */
export function setUpCall(s: State, by: string, input: CallInput): SetUpResult {
  if (!allowed(s, by, "write", "checkinCall")) return { ok: false, error: "denied" };
  const number = parseDummyNumber(input.number);
  if (!number) return { ok: false, error: "number" };
  if (!timeFits(s, input.time)) return { ok: false, error: "time" };
  const byElder = by === ELDER;
  const at = iso(s);
  s.checkinCall = {
    number, time: input.time, setBy: by, setAt: at,
    on: byElder,
    ...(byElder ? { consentAt: at, consentBy: ELDER } : {}),
  };
  audit(s, by, "updated", byElder ? "her daily check-in call (said yes)" : "Elder's daily check-in call (waiting for her yes)");
  return { ok: true, call: s.checkinCall };
}

/** Guardian set it up (or changed it) and Elder hasn't answered yet. */
export const waitingForElder = (s: State) => {
  const c = s.checkinCall;
  return !!c && !c.on && !c.consentAt && !c.declinedAt && !c.offAt;
};

/** CC-285 criterion 1: only Elder herself turns the calls on. */
export function elderSaysYes(s: State, by: string) {
  const c = s.checkinCall;
  if (!c) return false;
  if (by !== ELDER) { audit(s, by, "denied", "turn on Elder's check-in calls"); return false; }
  Object.assign(c, { on: true, consentAt: iso(s), consentBy: ELDER, declinedAt: undefined, offAt: undefined, offBy: undefined, offHow: undefined });
  audit(s, by, "updated", "her daily check-in call (said yes)");
  return true;
}

export function elderSaysNo(s: State, by: string) {
  const c = s.checkinCall;
  if (!c || by !== ELDER) return false;
  c.declinedAt = iso(s);
  audit(s, by, "updated", "her daily check-in call (said no thanks)");
  return true;
}

/**
 * CC-285 criterion 2: off at once, so no more calls go out today; a call that is ringing stops. Elder can turn them
 * off on a call (by pressing 9) or in the app, and Guardian in the app. Only Elder turns them on again.
 */
export function turnOff(s: State, by: string, how: "call" | "app") {
  const c = s.checkinCall;
  if (!c || !c.on) return false;
  if (how === "call" ? by !== ELDER : !allowed(s, by, "write", "checkinCall")) return false;
  Object.assign(c, { on: false, consentAt: undefined, consentBy: undefined, offAt: iso(s), offBy: by, offHow: how });
  for (const a of todays(s)) if (!a.outcome) end(s, a, "cancelled");
  audit(s, by, "updated", how === "call" ? "her daily check-in call (turned off on the call)" : by === ELDER ? "her daily check-in call (turned off)" : "Elder's daily check-in call (turned off)");
  return true;
}

/** Guardian or Elder removes the setup altogether. */
export function removeCall(s: State, by: string) {
  if (!s.checkinCall || !allowed(s, by, "write", "checkinCall")) return false;
  for (const a of todays(s)) if (!a.outcome) end(s, a, "cancelled");
  s.checkinCall = undefined;
  audit(s, by, "deleted", "Elder's daily check-in call");
  return true;
}

/* ---------------- CC-286 – CC-287: the calls ---------------- */

export const todays = (s: State) => (s.callAttempts ?? []).filter((a) => a.date === todayOf(s));
/** The call ringing (or answered and waiting for a key) right now. */
export const liveCall = (s: State) => todays(s).find((a) => !a.outcome);
const unanswered = (a: CallAttempt) => a.outcome === "unanswered" || a.outcome === "failed";

function end(s: State, a: CallAttempt, outcome: NonNullable<CallAttempt["outcome"]>) {
  a.outcome = outcome;
  a.endedAt = iso(s);
}

/** Today's calls are over: Elder checked in, answered, or it's a resting or away day. */
function doneForToday(s: State) {
  const t = todays(s);
  return !!checkinToday(s) || !!quietFor(s, todayOf(s)) || t.some((a) => a.outcome && !unanswered(a)) || t.length >= 2;
}

function ring(s: State, n: 1 | 2, demo = false) {
  const c = s.checkinCall!;
  const a: CallAttempt = { id: uid("call"), date: todayOf(s), attempt: n, at: iso(s), ...(demo ? { demo: true } : {}) };
  s.callAttempts = [...(s.callAttempts ?? []), a];
  if (c.failNext) {
    // CC-287 criterion 3: a call that can't connect counts as unanswered, and is in the audit history.
    c.failNext = undefined;
    end(s, a, "failed");
    audit(s, "system", "updated", "a check-in call couldn't connect (counted as unanswered)");
  }
  return a;
}

/**
 * The rules engine's step. A call rings at Elder's time and, if nobody answers, once more 15 minutes later. Each
 * call starts within 15 minutes of its time, inside the window, or not at all (the app may have been closed).
 * Unanswered calls raise no alert: the missed check-in alert (CC-52) goes out as usual when the window closes.
 */
export function runCalls(s: State) {
  const now = clock(s).getTime();
  for (const a of todays(s)) {
    if (a.outcome) continue;
    if (!a.answeredAt && now - new Date(a.at).getTime() >= RING_MIN * 60000) {
      end(s, a, "unanswered");
      audit(s, "system", "updated", "a check-in call went unanswered");
    } else if (a.answeredAt && now - new Date(a.answeredAt).getTime() >= ANSWERED_MAX_MIN * 60000) {
      end(s, a, "unanswered");
      audit(s, "system", "updated", "a check-in call ended with no key pressed (counted as unanswered)");
    }
  }
  const c = s.checkinCall;
  if (!c?.on || liveCall(s) || doneForToday(s)) return;
  const n = (todays(s).length + 1) as 1 | 2;
  const due = toMin(c.time) + (n === 2 ? RETRY_MIN : 0);
  const into = intoWindow(s, fromMin(minutesOfDay(clock(s))));
  const dueInto = intoWindow(s, fromMin(due));
  if (into === null || dueInto === null) return;
  if (into >= dueInto && into < dueInto + RETRY_MIN) ring(s, n);
}

/** Whether a call could ring now: calls are on, none is ringing, and today's calls aren't over. */
export const canRingNow = (s: State) => !!s.checkinCall?.on && !liveCall(s) && !doneForToday(s);

/** Demo only: ring now, whatever the time, so a presenter can show the call. */
export function demoRing(s: State, by: string) {
  if (!allowed(s, by, "write", "checkinCall")) return null;
  if (!canRingNow(s)) return null;
  return ring(s, (todays(s).length + 1) as 1 | 2, true);
}

/** Demo only: the next call can't connect (CC-287 criterion 3). */
export function demoFailNext(s: State, by: string) {
  if (!s.checkinCall || !allowed(s, by, "write", "checkinCall")) return false;
  s.checkinCall.failNext = true;
  return true;
}

/** Elder picks up the simulated call. Only Elder answers her calls. */
export function answer(s: State, by: string, id: string) {
  const a = todays(s).find((x) => x.id === id);
  if (!a || a.outcome || by !== ELDER) return false;
  a.answeredAt = a.answeredAt ?? iso(s);
  return true;
}

/** Elder hangs up. Without a key pressed it counts as unanswered (CC-287), and the retry still goes. */
export function hangUp(s: State, by: string, id: string) {
  const a = todays(s).find((x) => x.id === id);
  if (!a || a.outcome || by !== ELDER) return false;
  end(s, a, "unanswered");
  audit(s, ELDER, "updated", "her check-in call: hung up with no key pressed (counted as unanswered)");
  return true;
}

/**
 * CC-286: Elder presses a key on the call. 1 is her check-in, the same as tapping "I'm OK" in the app. 2 sends
 * Guardian "Elder asked you to call". 9 turns the calls off. Any other key changes nothing (the call says the keys again).
 * Returns what the call says next, or null.
 */
/** What the call says after a key: 1, 2 and 9 end the call; any other key repeats the choices. */
export const lineFor = (key: string) => key === "1" ? SCRIPT.fine : key === "2" ? SCRIPT.callMe : key === "9" ? SCRIPT.stop : SCRIPT.keys;

export function press(s: State, by: string, id: string, key: string): string | null {
  const a = todays(s).find((x) => x.id === id);
  if (!a || a.outcome || by !== ELDER) return null;
  a.answeredAt = a.answeredAt ?? iso(s);
  if (key === "1") {
    end(s, a, "fine");
    recordCheckin(s, "call");
    audit(s, ELDER, "updated", "her daily check-in (by phone)");
    return lineFor(key);
  }
  if (key === "2") {
    end(s, a, "callMe");
    pushAlert(s, { key: `call-me-${a.id}`, to: ["guardian"], severity: "warning", title: CALL_ME_TITLE, detail: CALL_ME_DETAIL, link: "/app/guardian/check-in-call" });
    audit(s, ELDER, "updated", "asked Guardian to call (by phone)");
    return lineFor(key);
  }
  if (key === "9") {
    end(s, a, "stop");
    turnOff(s, ELDER, "call");
    return lineFor(key);
  }
  return lineFor(key);
}

/**
 * Elder's check-in, from the app or from a call (CC-286 criterion 1: the same record either way). After a call that
 * went unanswered or couldn't connect, Guardian gets the all-clear (CC-287 criterion 2), and a call still ringing stops.
 */
export function recordCheckin(s: State, via: "app" | "call", mood?: string) {
  const today = todayOf(s);
  s.checkins = s.checkins.filter((c) => c.date !== today);
  s.checkins.push({ date: today, at: iso(s), ...(mood ? { mood } : {}), ...(via === "call" ? { via } : {}) });
  for (const a of todays(s)) if (!a.outcome) end(s, a, "cancelled");
  if (todays(s).some(unanswered)) {
    pushAlert(s, { key: `call-clear-${today}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: ALL_CLEAR, link: "/app/guardian" });
  }
}

/* ---------------- What each person sees ---------------- */

export type CallView = {
  number: string;
  time: string;
  on: boolean;
  waiting: boolean;
  declined: boolean;
  setBy: string;
  offBy?: string;
  offHow?: "call" | "app";
  today: CallAttempt[];
};

/** The setup as a viewer may see it: the number masked (CC-285 criterion 3), or null if they can't see it at all. */
export function callView(s: State, viewer: string): CallView | null {
  const c = s.checkinCall;
  if (!c || !can(s, viewer, "read", "checkinCall")) return null;
  const role = roleOf(s, viewer);
  return {
    number: maskNumber(c.number), time: c.time, on: c.on, waiting: waitingForElder(s), declined: !!c.declinedAt && !c.on,
    setBy: c.setBy, offBy: c.offBy, offHow: c.offHow,
    // Today's calls say whether Elder answered: Elder and Guardian only.
    today: role === "elder" || role === "guardian" ? todays(s) : [],
  };
}

/** The full number, for Elder and Guardian only (CC-285 criterion 3). */
export function fullNumber(s: State, viewer: string) {
  if (!s.checkinCall || !canSeeNumber(s, viewer)) return null;
  return s.checkinCall.number;
}

export const outcomeText: Record<NonNullable<CallAttempt["outcome"]>, string> = {
  fine: "Elder pressed 1: checked in",
  callMe: "Elder pressed 2: asked Guardian to call",
  stop: "Elder pressed 9: calls turned off",
  unanswered: "No answer",
  failed: "Couldn't connect (counts as no answer)",
  cancelled: "Stopped: Elder checked in or calls were turned off",
};
