import type { State, Persona, Feeling, Meal } from "./types";
import { audit, pushAlert, allowed } from "./store";
import { ref } from "./phiRefs"; // CC-350: audit names health records by reference
import { clock, nameOf, todayOf } from "./selectors";
import { unitsPerDose, dailyLogFor, dailyShared, chatAudience, inChat, CHAT_MAX } from "./everyday";
import { uid } from "../lib/time";
import { ELDER } from "./demo";
import { matchesSafeWord } from "./safeWord";

// Sprint 12 "Everyday Care" state changes. Each one checks the permission matrix first
// (refusals are audited and change nothing), so the store, the tests and a future API share them.

/** CC-120: a new bottle resets the count; the refill is logged on the medicine's history. */
export function recordRefill(s: State, by: string, medId: string, count: number) {
  if (!allowed(s, by, "write", "supply")) return;
  const med = s.meds.find((m) => m.id === medId);
  if (!med || !Number.isFinite(count) || count <= 0 || count > 1000) return;
  const at = clock(s).toISOString();
  const n = Math.round(count);
  med.supply = { perDose: unitsPerDose(med), pharmacy: med.supply?.pharmacy, count: n, countedAt: at, bottleId: `b-${at}` };
  med.history.push({ at, by, change: `New bottle: ${n} on hand` });
  // The automatic refill entry for the old bottle is no longer needed.
  for (const a of s.appointments) if (a.id.startsWith(`appt-auto-${med.id}-`) && a.status === "scheduled") a.status = "done";
  audit(s, by, "updated", `pill count for ${ref("med", med.id)}`);
}

/** CC-121: someone asked the pharmacy; no more low-supply reminders for this bottle. */
export function requestRefill(s: State, by: string, medId: string) {
  if (!allowed(s, by, "write", "supply")) return;
  const med = s.meds.find((m) => m.id === medId);
  if (!med?.supply || med.supply.requestedAt) return;
  const at = clock(s).toISOString();
  med.supply.requestedAt = at;
  med.supply.requestedBy = by;
  const pharmacy = med.supply.pharmacy ?? "the pharmacy";
  med.history.push({ at, by, change: `Asked ${pharmacy} for a refill (Circle Care does not contact pharmacies)` });
  audit(s, by, "updated", `refill request for ${ref("med", med.id)}`);
  const to = (["guardian", "caregiver"] as Persona[]).filter((p) => p !== s.persona);
  pushAlert(s, { to, severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} asked ${pharmacy} to refill ${med.name}.`, link: "/app/guardian/meds" });
}

export type DailyPatch = { feeling?: Feeling | null; water?: number; waterBy?: number; meal?: Meal };

/** CC-142: Elder's one-tap check-ins save as she taps. Tapping the same face again clears it. Skipping sends nothing. */
export function logDaily(s: State, by: string, patch: DailyPatch) {
  if (!allowed(s, by, "write", "wellbeing")) return;
  const today = todayOf(s);
  const at = clock(s).toISOString();
  const cur = dailyLogFor(s, today);
  const next = { ...cur, meals: [...cur.meals], updatedAt: at };
  if (patch.feeling !== undefined) {
    next.feeling = patch.feeling ?? undefined;
    next.feelingAt = patch.feeling ? at : undefined;
  }
  // waterBy adds to what's saved now, so a fast double tap or a stale screen never loses a glass.
  const water = patch.waterBy !== undefined ? cur.water + patch.waterBy : patch.water;
  if (water !== undefined && Number.isFinite(water)) next.water = Math.max(0, Math.min(20, Math.round(water)));
  // A day she starts while not sharing stays private, even if she turns sharing on later.
  if (cur.private || !dailyShared(s)) next.private = true;
  if (patch.meal) next.meals = next.meals.includes(patch.meal) ? next.meals.filter((m) => m !== patch.meal) : [...next.meals, patch.meal];
  s.dailyLogs = [...s.dailyLogs.filter((l) => l.date !== today), next];
}

/** CC-143: only Elder decides whether Guardian sees her feeling, water and meals. */
export function setDailySharing(s: State, by: string, on: boolean) {
  if (by !== ELDER) { audit(s, by, "denied", "change check-in sharing"); return; }
  if (s.settings.dailyLog.shareWithGuardian === on) return;
  const was = dailyShared(s);
  s.settings.dailyLog.shareWithGuardian = on;
  noteSharedSince(s, was);
  audit(s, ELDER, "updated", on ? "check-in sharing (on)" : "check-in sharing (off)");
  pushAlert(s, {
    to: ["guardian"], severity: "info", title: "Update from Circle Care",
    detail: !on ? "Elder stopped sharing her feeling, water and meal check-ins. Her “I'm OK” check-in works as before."
      : s.settings.sharingPaused ? "Elder will share her daily check-ins with you once she resumes sharing."
      : "Elder is sharing her daily check-ins with you again. Days she logged privately stay private.",
  });
}

/** CC-143: remember when Guardian gained access, so days she couldn't see never count against Elder. */
export function noteSharedSince(s: State, wasShared: boolean) {
  if (!wasShared && dailyShared(s)) s.settings.dailyLog = { ...s.settings.dailyLog, sharedSince: clock(s).toISOString() };
}

/* ---------------- CC-164 – CC-165: family chat ---------------- */

/**
 * CC-164: one message to the family chat. Empty messages and ones over 1000 characters are refused,
 * never cut. The lock screen only says "New message in Circle Care"; the words show inside the app.
 * In production messages are encrypted in transit and at rest, like the rest of Elder's record.
 */
export function sendChat(s: State, by: string, text: string, via?: "voice") {
  const t = text.trim();
  if (!t || t.length > CHAT_MAX) return false;
  // CC-316: the family safe word never goes in the chat, which people Elder didn't pick can read.
  if (matchesSafeWord(s, t)) return false;
  if (!allowed(s, by, "write", "chat")) return false;
  const at = clock(s).toISOString();
  s.chat.messages.push({ id: uid("msg"), by, at, text: t, ...(via ? { via } : {}) });
  s.chat.readAt[by] = at;
  const to = chatAudience(s, by);
  if (to.length) pushAlert(s, { to, severity: "info", title: "New message in Circle Care", detail: `${nameOf(s, by)} wrote in the family chat.`, link: "/app/chat" });
  return true;
}

/** Opening the chat marks it read. Someone who isn't in it is refused, and the refusal is audited. */
export function readChat(s: State, by: string) {
  if (!inChat(s, by)) { allowed(s, by, "read", "chat"); return; }
  s.chat.readAt[by] = clock(s).toISOString();
}

/** CC-165: paid caregivers join only when Elder or Guardian adds them. Switching off ends access at once. */
export function setChatPro(s: State, by: string, memberId: string, on: boolean) {
  if (!allowed(s, by, "invite", "chat")) return;
  const m = s.members.find((x) => x.id === memberId && x.role === "pro" && x.status === "active");
  if (!m || s.chat.pros.includes(memberId) === on) return;
  if (on) {
    s.chat.pros = [...s.chat.pros, memberId];
    // A caregiver sees the chat from the moment they join, not what the family said before.
    s.chat.joinedAt[memberId] = clock(s).toISOString();
  } else {
    s.chat.pros = s.chat.pros.filter((x) => x !== memberId);
    delete s.chat.readAt[memberId];
    delete s.chat.joinedAt[memberId];
  }
  audit(s, by, on ? "created" : "removed", `${m.name}'s place in the family chat`);
}
