import type { CorrectionKind, CorrectionRequest, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, member, personaOf } from "./selectors";
import { canSeeNote } from "./trash";
import { editNote } from "./revisions";
import { canReadNotes, hasPassed } from "./visitNotes";
import { CHECKIN_ITEMS, canReadCheckin } from "./visitCheckins";
import { ROLE_NAME } from "./onCall";
import { fmtShortDay, uid, ymd } from "../lib/time";

// Sprint 59: asking for a correction to a record (CC-351). Dummy profiles only. A plain product feature: no legal
// wording and no promises about rights or deadlines.
// AC1: on a medicine, a note, a visit's notes or a visit check-in, Elder (or Guardian with her beside her) taps "Ask for a
// correction" and says what's wrong. The person who can change that record gets the request: Guardian for a medicine,
// whoever wrote a note, a visit's notes or a check-in. Nobody asks themselves: Elder can change her own words already.
// AC2: accepted, the record is updated and the original stays visible, marked "Corrected" with who and when. A note's
// change also goes into its History (Sprint 51), as any other edit does. Every step is in the access log.
// AC3: declined, Elder sees the reason and can add her own statement, which stays with the record.
// AC4: a request with no answer after 30 days shows "Overdue" to Elder and Guardian. It's a reminder, worked out when
// read; nothing else changes.

export const WHAT_MAX = 500;
export const REASON_MAX = 300;
export const STATEMENT_MAX = 500;
export const OVERDUE_DAYS = 30;
export const ASK = "Ask for a correction";
export const CORRECTED = "Corrected";
export const OVERDUE = "Overdue";
export const OVERDUE_LINE = `No answer yet after ${OVERDUE_DAYS} days.`;
export const KIND_NAME: Record<CorrectionKind, string> = { med: "Medicine", note: "Note", visitNote: "Visit notes", checkin: "Visit check-in" };

const DAY_MS = 86_400_000;
const iso = (s: State) => clock(s).toISOString();
const clean = (t: string) => t.replace(/\s+/g, " ").trim();
const guardianId = (s: State) => s.members.find((m) => m.role === "guardian" && m.status === "active")?.id;
const dayOf = (at: string) => fmtShortDay(ymd(new Date(at)));
const roleName = (s: State, id?: string) => { const m = member(s, id); return m ? ROLE_NAME[m.role] : "Someone"; };
/** "Guardian" or "you", for the viewer. */
export const whoFor = (s: State, viewer: string, id?: string) => (id === viewer ? "you" : roleName(s, id));

/** The fields of a record that can be corrected, with the name people read. */
export function fieldsOf(s: State, kind: CorrectionKind, itemId: string): { key: string; label: string }[] {
  if (kind === "med") return [{ key: "instructions", label: "Instructions" }];
  if (kind === "note") return [{ key: "text", label: "Words" }];
  if (kind === "visitNote") return [{ key: "summary", label: "What the doctor said" }];
  const c = (s.visitCheckins ?? []).find((x) => x.id === itemId);
  return CHECKIN_ITEMS.filter((i) => c?.items[i.key]).map((i) => ({ key: i.key, label: i.label }));
}
export const fieldLabel = (s: State, kind: CorrectionKind, itemId: string, field: string) => fieldsOf(s, kind, itemId).find((f) => f.key === field)?.label ?? field;

/** The words a record holds now in one field, or null when there's no such record. */
export function recordText(s: State, kind: CorrectionKind, itemId: string, field: string): string | null {
  if (kind === "med") { const m = s.meds.find((x) => x.id === itemId); return m && field === "instructions" ? m.instructions ?? "" : null; }
  if (kind === "note") { const n = s.notes.find((x) => x.id === itemId); return n && field === "text" ? n.text : null; }
  if (kind === "visitNote") { const a = s.appointments.find((x) => x.id === itemId); return a?.notes && field === "summary" ? a.notes.summary ?? "" : null; }
  const c = (s.visitCheckins ?? []).find((x) => x.id === itemId);
  const it = c?.items[field as keyof typeof c.items];
  return it ? it.note ?? (it.status === "fine" ? "All fine" : "Noticed something") : null;
}

/** Whether this person may see the record at all, by its own rule. */
export function canSeeRecord(s: State, viewer: string, kind: CorrectionKind, itemId: string): boolean {
  if (kind === "med") return !!s.meds.find((x) => x.id === itemId) && can(s, viewer, "read", "meds");
  if (kind === "note") { const n = s.notes.find((x) => x.id === itemId); return !!n && canSeeNote(s, viewer, n); }
  if (kind === "visitNote") {
    const a = s.appointments.find((x) => x.id === itemId);
    return !!a?.notes && hasPassed(s, a) && canReadNotes(s, viewer) && (!a.elderPrivate || viewer === s.elderId);
  }
  const c = (s.visitCheckins ?? []).find((x) => x.id === itemId);
  return !!c && canReadCheckin(s, viewer, c);
}

/** A short name for the record, as this viewer may see it. */
export function recordLabel(s: State, kind: CorrectionKind, itemId: string): string {
  if (kind === "med") return `Medicine: ${s.meds.find((x) => x.id === itemId)?.name ?? "a medicine"}`;
  if (kind === "note") { const n = s.notes.find((x) => x.id === itemId); return n ? `Note from ${roleName(s, n.by)}, ${dayOf(n.at)}` : "A note"; }
  if (kind === "visitNote") { const a = s.appointments.find((x) => x.id === itemId); return a ? `Visit notes: ${a.title}, ${fmtShortDay(a.date)}` : "Visit notes"; }
  const c = (s.visitCheckins ?? []).find((x) => x.id === itemId);
  return c ? `Visit check-in from ${roleName(s, c.by)}, ${dayOf(c.at)}` : "A visit check-in";
}

/** AC1: the person who can change the record and so gets the request. */
export function responderFor(s: State, kind: CorrectionKind, itemId: string): string | undefined {
  const active = (id?: string) => (id && member(s, id)?.status === "active" ? id : undefined);
  if (kind === "med") return guardianId(s);
  if (kind === "note") { const n = s.notes.find((x) => x.id === itemId); return n ? active(n.by) ?? guardianId(s) : undefined; }
  if (kind === "visitNote") { const a = s.appointments.find((x) => x.id === itemId); return a?.notes ? active(a.notes.updatedBy ?? a.notes.by) ?? guardianId(s) : undefined; }
  const c = (s.visitCheckins ?? []).find((x) => x.id === itemId);
  return c ? active(c.by) : undefined;
}

const list = (s: State) => s.corrections ?? [];
export const waitingOn = (s: State, kind: CorrectionKind, itemId: string, field: string) =>
  list(s).find((r) => r.kind === kind && r.itemId === itemId && r.field === field && r.status === "waiting");

/** Only Elder, or Guardian asking with her. */
const asker = (s: State, by: string) => roleOf(s, by) === "elder" || roleOf(s, by) === "guardian";

/** AC1: whether this person may ask for a correction to this record now. */
export function canAsk(s: State, by: string, kind: CorrectionKind, itemId: string): boolean {
  if (!asker(s, by) || !can(s, by, "write", "corrections") || !canSeeRecord(s, by, kind, itemId)) return false;
  const to = responderFor(s, kind, itemId);
  return !!to && to !== by && to !== s.elderId && fieldsOf(s, kind, itemId).some((f) => !waitingOn(s, kind, itemId, f.key));
}

export type AskInput = { kind: CorrectionKind; itemId: string; field: string; what: string; withElder?: boolean };

/** AC1: send the request to the person who can change the record. One waiting request per field. */
export function askCorrection(s: State, by: string, input: AskInput): CorrectionRequest | null {
  if (!allowed(s, by, "write", "corrections")) return null;
  const what = clean(input.what).slice(0, WHAT_MAX);
  const guardianAsks = roleOf(s, by) === "guardian";
  if (!canAsk(s, by, input.kind, input.itemId) || !fieldsOf(s, input.kind, input.itemId).some((f) => f.key === input.field)
    || waitingOn(s, input.kind, input.itemId, input.field) || (guardianAsks && !input.withElder)) {
    audit(s, by, "denied", "ask for a correction to a record");
    return null;
  }
  if (!what) return null;
  const to = responderFor(s, input.kind, input.itemId)!;
  const r: CorrectionRequest = { id: uid("cr"), kind: input.kind, itemId: input.itemId, field: input.field, what, by, ...(guardianAsks ? { withElder: true } : {}), at: iso(s), to, status: "waiting" };
  (s.corrections ??= []).push(r);
  audit(s, by, "created", `a correction request (${KIND_NAME[input.kind].toLowerCase()})`);
  const p = personaOf(to);
  if (p) pushAlert(s, { key: `correction-${r.id}`, to: [p], severity: "info", title: "Update from Circle Care", detail: `${guardianAsks ? "Guardian, with Elder," : "Elder"} asked for a correction to a record you can change.`, link: `/app/${p}/corrections` });
  return r;
}

/** Whether this person answers this request now. A caregiver answers while they can see the record (on shift). */
export const canAnswer = (s: State, by: string, r: CorrectionRequest) =>
  r.status === "waiting" && r.to === by && can(s, by, "respond", "corrections") && canSeeRecord(s, by, r.kind, r.itemId);

const tellElder = (s: State, r: CorrectionRequest, words: string) => {
  const to: ("elder" | "guardian")[] = ["elder"];
  if (r.withElder && r.to !== r.by) to.push("guardian");
  pushAlert(s, { key: `correction-answer-${r.id}`, to, severity: "info", title: "Update from Circle Care", detail: words, link: "/app/elder/corrections" });
};

/** AC2: accept. The record takes the new words; the original is kept with the request, marked Corrected. */
export function acceptCorrection(s: State, by: string, id: string, words: string): boolean {
  const r = list(s).find((x) => x.id === id);
  if (!r || !canAnswer(s, by, r)) { audit(s, by, "denied", "answer a correction request"); return false; }
  // Visit notes keep their own write rule (visitNotes.ts).
  if (r.kind === "visitNote" && !can(s, by, "write", "visitNotes")) { audit(s, by, "denied", "answer a correction request"); return false; }
  const after = words.trim();
  const before = recordText(s, r.kind, r.itemId, r.field);
  if (!after || before === null || after === before) return false;
  if (r.kind === "med") {
    const m = s.meds.find((x) => x.id === r.itemId)!;
    m.instructions = after.slice(0, 200);
    m.history.push({ at: iso(s), by, change: "Instructions corrected after Elder asked" });
  } else if (r.kind === "note") {
    // A note's own edit path: its writer or Guardian, and the change goes into the note's History.
    if (!editNote(s, by, r.itemId, { text: after })) return false;
  } else if (r.kind === "visitNote") {
    const a = s.appointments.find((x) => x.id === r.itemId)!;
    a.notes!.summary = after.slice(0, 2000);
    a.notes!.updatedBy = by;
    a.notes!.updatedAt = iso(s);
  } else {
    const c = (s.visitCheckins ?? []).find((x) => x.id === r.itemId)!;
    const it = c.items[r.field as keyof typeof c.items]!;
    it.note = after.slice(0, 200);
  }
  Object.assign(r, { status: "accepted", answeredBy: by, answeredAt: iso(s), before, after: recordText(s, r.kind, r.itemId, r.field) ?? after });
  audit(s, by, "updated", `a record after a correction request (${KIND_NAME[r.kind].toLowerCase()}, corrected)`);
  tellElder(s, r, `${roleName(s, by)} corrected the record you asked about.`);
  return true;
}

/** AC3: decline, with a reason Elder sees. */
export function declineCorrection(s: State, by: string, id: string, reason: string): boolean {
  const r = list(s).find((x) => x.id === id);
  if (!r || !canAnswer(s, by, r)) { audit(s, by, "denied", "answer a correction request"); return false; }
  const why = clean(reason).slice(0, REASON_MAX);
  if (!why) return false;
  Object.assign(r, { status: "declined", answeredBy: by, answeredAt: iso(s), reason: why });
  audit(s, by, "declined", `a correction request (${KIND_NAME[r.kind].toLowerCase()})`);
  tellElder(s, r, `${roleName(s, by)} answered your correction request. You can read why and add your own statement.`);
  return true;
}

/** AC3: after a decline, Elder (or Guardian with her) adds her own statement, kept with the record. Once. */
export function addStatement(s: State, by: string, id: string, text: string): boolean {
  const r = list(s).find((x) => x.id === id);
  const ok = !!r && r.status === "declined" && !r.statement && can(s, by, "write", "corrections")
    && (roleOf(s, by) === "elder" || (roleOf(s, by) === "guardian" && r.by === by)) && canSeeRecord(s, by, r.kind, r.itemId);
  if (!ok) { audit(s, by, "denied", "add a statement to a record"); return false; }
  const words = clean(text).slice(0, STATEMENT_MAX);
  if (!words) return false;
  r!.statement = { text: words, by, at: iso(s) };
  audit(s, by, "created", `a statement on a record (${KIND_NAME[r!.kind].toLowerCase()})`);
  return true;
}

/** AC4: no answer after 30 days. A reminder only. */
export const isOverdue = (s: State, r: CorrectionRequest) => r.status === "waiting" && clock(s).getTime() - Date.parse(r.at) >= OVERDUE_DAYS * DAY_MS;

/** Who sees a request: Elder; Guardian while she can see the record; whoever asked; and the person it's for. */
export function canSeeRequest(s: State, viewer: string, r: CorrectionRequest) {
  if (!can(s, viewer, "read", "corrections")) return false;
  if (roleOf(s, viewer) === "elder") return true;
  if (viewer === r.by || viewer === r.to) return canSeeRecord(s, viewer, r.kind, r.itemId) || r.status === "waiting";
  return roleOf(s, viewer) === "guardian" && canSeeRecord(s, viewer, r.kind, r.itemId);
}

/** The requests this person may see, newest first. */
export const requestsFor = (s: State, viewer: string) => list(s).filter((r) => canSeeRequest(s, viewer, r)).sort((a, b) => b.at.localeCompare(a.at));
/** Requests waiting on this person's answer. */
export const askedOf = (s: State, viewer: string) => requestsFor(s, viewer).filter((r) => r.to === viewer && r.status === "waiting");

/** AC2, AC3: what anyone who can see the record sees on it: each correction and each statement. */
export function marksOn(s: State, viewer: string, kind: CorrectionKind, itemId: string) {
  if (!canSeeRecord(s, viewer, kind, itemId)) return [];
  return list(s).filter((r) => r.kind === kind && r.itemId === itemId && (r.status === "accepted" || !!r.statement))
    .sort((a, b) => (a.answeredAt ?? a.at).localeCompare(b.answeredAt ?? b.at));
}

/** "Corrected by Guardian on Fri, Dec 18". */
export const correctedLine = (s: State, viewer: string, r: CorrectionRequest) =>
  `${CORRECTED} by ${whoFor(s, viewer, r.answeredBy)} on ${r.answeredAt ? dayOf(r.answeredAt) : ""}`.trim();

/** The records Elder (or Guardian with her) could ask about, for the Corrections page, by kind. */
export function askableRecords(s: State, viewer: string): { kind: CorrectionKind; itemId: string }[] {
  const out: { kind: CorrectionKind; itemId: string }[] = [];
  for (const m of s.meds) if (!m.stopped) out.push({ kind: "med", itemId: m.id });
  for (const n of [...s.notes].sort((a, b) => b.at.localeCompare(a.at))) out.push({ kind: "note", itemId: n.id });
  for (const a of [...s.appointments].sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time))) if (a.notes) out.push({ kind: "visitNote", itemId: a.id });
  for (const c of [...(s.visitCheckins ?? [])].sort((a, b) => b.at.localeCompare(a.at))) out.push({ kind: "checkin", itemId: c.id });
  return out.filter((x) => canSeeRecord(s, viewer, x.kind, x.itemId));
}
