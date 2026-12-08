import type { State, ComingHome, WarningSign, SignAnswer } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, onShift } from "./policy";
import { clock, todayOf } from "./selectors";
import { activePlan } from "./comingHome";
import { addDays, at as atTime, minutesOfDay, toMin, uid, ymd } from "../lib/time";
import { inQuietHours } from "./everyday";
import { CAREGIVER, ELDER, GUARDIAN } from "./demo";

// Sprint 45, CC-216: up to 5 warning signs Guardian copies from the hospital papers. For 30 days after Elder comes
// home, her check-in card asks each one with large Yes and No buttons. A Yes goes to Guardian at once with the doctor's
// office number; no answer by 11 AM nudges the caregiver on shift, or Guardian. Circle Care gives no medical advice:
// the signs are the hospital's words, and the wording is for the clinical advisor to review before launch.

export const SIGNS_MAX = 5;
export const SIGN_MAX = 100;
/** Asked for this many days, counting the coming-home day. */
export const ASK_DAYS = 30;
export const NUDGE_AT = "11:00";
export const URGENT_TITLE = "Circle Care needs your attention";
export const CALL_OFFICE = "Call the doctor's office";
export const NOTICE = "If you answer Yes, Guardian is told straight away.";
export const EMERGENCY = "If it's an emergency, call 911";
export const YES_THANKS = "Guardian has been told.";

/** Elder and Guardian see the signs; only Guardian is told about a Yes. */
export const canSeeSigns = (s: State, viewer: string) => (viewer === ELDER || viewer === GUARDIAN) && can(s, viewer, "read", "warningSigns");

function editable(s: State, by: string, planId: string) {
  const p = (s.plans ?? []).find((x) => x.id === planId);
  if (!p || p.archived) return undefined;
  if (!allowed(s, by, "write", "warningSigns")) return undefined;
  return p;
}

export type SignsInput = { items: string[]; officeName: string; officePhone: string };

/** Guardian saves the signs and the doctor's office. Blank lines are dropped; at most 5. */
export function setSigns(s: State, by: string, planId: string, input: SignsInput) {
  const p = editable(s, by, planId);
  if (!p) return false;
  const texts = input.items.map((t) => t.trim().slice(0, SIGN_MAX)).filter(Boolean).slice(0, SIGNS_MAX);
  const phone = input.officePhone.trim().slice(0, 30);
  if (!texts.length || !/\d{3}/.test(phone)) return false;
  const old = p.signs;
  const items: WarningSign[] = texts.map((text) => old?.items.find((x) => x.text === text) ?? { id: uid("sign"), text });
  p.signs = {
    items, officeName: input.officeName.trim().slice(0, 60) || "Doctor's office", officePhone: phone, by, at: clock(s).toISOString(),
    answers: old?.answers ?? [], nudged: old?.nudged ?? [], noticeSeenAt: old?.noticeSeenAt,
  };
  audit(s, by, old ? "updated" : "created", "the warning signs on the coming-home plan");
  return true;
}

/** The last day Elder is asked: 30 days counting the coming-home day. */
export const lastAskDay = (p: ComingHome) => ymd(addDays(atTime(p.date, "12:00"), ASK_DAYS - 1));

/** Whether the signs are asked today: from the coming-home day for 30 days, while the plan isn't archived. */
export function asking(s: State, p?: ComingHome) {
  if (!p || p.archived || !p.signs?.items.length) return false;
  const today = todayOf(s);
  return today >= p.date && today <= lastAskDay(p);
}

/** What Elder's check-in card asks today, with today's answers. Null when nothing is asked. */
export function elderSigns(s: State) {
  const p = activePlan(s);
  if (!asking(s, p) || !can(s, ELDER, "respond", "warningSigns")) return null;
  const signs = p!.signs!;
  const today = todayOf(s);
  const answered = new Map(signs.answers.filter((a) => a.date === today).map((a) => [a.signId, a] as const));
  return { plan: p!, signs, answered, open: signs.items.filter((i) => !answered.has(i.id)), noticeSeen: !!signs.noticeSeenAt };
}

/** Whether Elder still has a question waiting today (for her home's card stack). */
export const signsWaiting = (s: State) => { const v = elderSigns(s); return !!v && (v.open.length > 0 || !v.noticeSeen); };

/** CC-216: the first time she sees them, Elder is told that a Yes goes to Guardian. */
export function seeSignsNotice(s: State, by: string) {
  if (by !== ELDER) return false;
  const p = activePlan(s);
  if (!p?.signs || p.signs.noticeSeenAt) return false;
  p.signs.noticeSeenAt = clock(s).toISOString();
  return true;
}

/**
 * CC-216: Elder answers one sign. Only Elder answers. A Yes tells Guardian at once, even in her quiet hours, with
 * the doctor's office number; the lock screen says only "Circle Care needs your attention". An answer can be changed
 * the same day; a second Yes on the same sign doesn't tell Guardian twice.
 */
export function answerSign(s: State, by: string, signId: string, answer: "yes" | "no") {
  if (by !== ELDER) { audit(s, by, "denied", "answer a warning sign for Elder"); return false; }
  if (!allowed(s, by, "respond", "warningSigns")) return false;
  const p = activePlan(s);
  if (!asking(s, p)) return false;
  const signs = p!.signs!;
  const sign = signs.items.find((i) => i.id === signId);
  if (!sign) return false;
  const today = todayOf(s);
  const a: SignAnswer = { date: today, signId, answer, at: clock(s).toISOString() };
  signs.answers = [...signs.answers.filter((x) => !(x.date === today && x.signId === signId)), a];
  audit(s, by, "updated", `a warning-sign answer (${answer === "yes" ? "Yes" : "No"})`);
  if (answer === "yes" && can(s, GUARDIAN, "read", "warningSigns")) {
    pushAlert(s, {
      key: `sign-yes-${p!.id}-${today}-${signId}`, to: ["guardian"], severity: "critical", urgent: true, title: URGENT_TITLE,
      detail: `Elder answered Yes to "${sign.text}". ${CALL_OFFICE}: ${signs.officeName}, ${signs.officePhone}.`, link: "/app/guardian/coming-home",
    });
  }
  return true;
}

/** Elder's answers for one day, for Guardian's plan page. */
export function answersOn(p: ComingHome, date: string) {
  return (p.signs?.answers ?? []).filter((a) => a.date === date);
}

/**
 * Scheduler step. CC-216: if Elder hasn't answered by 11 AM, the caregiver on shift gets a nudge to check in with
 * her, or Guardian when nobody is on shift (outside her quiet hours). The nudge never names a sign.
 */
export function runSigns(s: State) {
  const p = activePlan(s);
  if (!asking(s, p)) return;
  const signs = p!.signs!;
  const today = todayOf(s);
  const nowMin = minutesOfDay(clock(s));
  if (nowMin < toMin(NUDGE_AT) || signs.nudged.includes(today)) return;
  if (signs.answers.some((a) => a.date === today)) return;
  const caregiver = onShift(s, CAREGIVER);
  if (!caregiver && inQuietHours(s.settings.quietHours, nowMin)) return;
  signs.nudged = [...signs.nudged, today];
  pushAlert(s, {
    key: `sign-nudge-${p!.id}-${today}`, to: [caregiver ? "caregiver" : "guardian"], severity: "info", title: "You have a reminder from Circle Care",
    detail: "Elder hasn't answered her check-in questions today. Please check in with her.", link: caregiver ? "/app/caregiver" : "/app/guardian/coming-home",
  });
}
