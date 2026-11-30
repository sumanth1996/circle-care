import type { State, ChangeArea, ChangeNote, HelpRequest, Appointment, VisitQuestion } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, changeNotesPeople, roleOf } from "./policy";
import { clock, nameOf, todayOf, todayVisit } from "./selectors";
import { addDays, at as atTime, minutesOfDay, toMin, uid, ymd } from "../lib/time";
import { ELDER, GUARDIAN, CAREGIVER, FAMILY } from "./demo";
import * as questions from "./visitQuestions";
import { DEMO_LABEL } from "./saferDoses";

// Sprint 29: Noticed a Change (CC-257 – CC-263). At the end of a shift a caregiver says "Nothing new" or notes a change
// in Elder: eating, sleeping, getting around, mood, memory or confusion, or something else, with a short note. Family member
// can do the same after his own visit. Each note is its own record, so Elder's list decides who reads it (CC-258):
// by default Guardian and the caregiver on shift. Guardian sees plain counts, never a trend or a score (CC-259), can put one
// on the next visit's question list (CC-260), and she or the writer can mark a note settled (CC-261). Today's notes
// get one line in Guardian's evening recap, in the app only (CC-262). Nothing here alerts anyone.

export { DEMO_LABEL };
export type { ChangeArea };

/** CC-257 criterion 5: everyday words people use, never a diagnosis. */
export const CHANGE_AREAS: { key: ChangeArea; label: string; word: string }[] = [
  { key: "eating", label: "Eating", word: "eating" },
  { key: "sleeping", label: "Sleeping", word: "sleeping" },
  { key: "moving", label: "Getting around", word: "getting around" },
  { key: "mood", label: "Mood", word: "mood" },
  { key: "memory", label: "Memory or confusion", word: "memory or confusion" },
  { key: "other", label: "Something else", word: "something else" },
];
const AREA_KEYS = new Set(CHANGE_AREAS.map((a) => a.key));
export const areaLabel = (a: ChangeArea) => CHANGE_AREAS.find((x) => x.key === a)?.label ?? a;
const areaWord = (a: ChangeArea) => CHANGE_AREAS.find((x) => x.key === a)?.word ?? a;

export const NOTE_MAX = 200;
export const WHY_MAX = 120;
/** CC-261 criterion 2: a settled note shows in history this long, then is removed. */
export const SETTLED_KEEP_DAYS = 90;
/** CC-257 criterion 6: Family member notes a change on the day of his visit or within 2 days after. */
export const FAMILY_VISIT_DAYS = 2;
/** CC-259 criterion 4. */
export const NOT_SHARING = "Elder isn't sharing change notes with you right now.";
/** CC-259 criterion 2. */
export const FOOTER = "These are notes from Elder's circle, not a medical check. If you're worried, call Elder's doctor's office. In an emergency, call 911.";
export const PICK_PROBLEM = "Pick what you noticed, or choose Nothing new.";
export const OTHER_PROBLEM = "Add a short note about what else you noticed.";
/** CC-262 criterion 3: the 7 PM lock-screen text never names a change. */
export const RECAP_DETAIL = "Your evening recap is ready.";

export type ChangeRange = 7 | 14;
export const emptyLine = (days: ChangeRange) => (days === 7 ? "No changes noticed this week." : "No changes noticed in the last 2 weeks.");

const DAY_MS = 86400000;
const notesOf = (s: State) => s.changeNotes ?? [];
const iso = (s: State) => clock(s).toISOString();
const plusDays = (date: string, n: number) => ymd(addDays(new Date(`${date}T12:00:00`), n));
const dayCount = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const monthDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "Caregiver", "Caregiver and Family member", "Caregiver, Family member and Respite caregiver". */
export function names(list: string[]) {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/* ---------------- CC-258: Elder decides who sees change notes ---------------- */

/** The people Elder can add or remove: everyone active in her circle but her. */
export const changeCandidates = (s: State) => s.members.filter((m) => m.status === "active" && m.role !== "elder");

/** Who sees change notes now (besides Elder, who always does). */
export const changePeople = (s: State) => changeNotesPeople(s);

/** Whether this person can read change notes at all. Elder always; everyone else only while on her list. */
export const canSeeChanges = (s: State, id: string) => can(s, id, "read", "changes");

/** CC-258 criteria 1 and 4: only Elder changes the list. Audited, and Guardian is told what changed. */
export function setChangeNotesTo(s: State, by: string, ids: string[]) {
  if (by !== ELDER) { audit(s, by, "denied", "change who sees change notes"); return false; }
  const ok = new Set(changeCandidates(s).map((m) => m.id));
  const before = changePeople(s);
  const next = [...new Set(ids)].filter((id) => ok.has(id));
  s.settings = { ...s.settings, changeNotesTo: next };
  const added = next.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !next.includes(id));
  if (!added.length && !removed.length) return true;
  audit(s, by, "updated", "who sees change notes");
  const who = (list: string[]) => names(list.map((id) => (id === GUARDIAN ? "you" : nameOf(s, id))));
  const lines = [
    added.length ? `Elder started sharing change notes with ${who(added)}.` : "",
    removed.length ? `Elder stopped sharing change notes with ${who(removed)}.` : "",
  ].filter(Boolean);
  // Each change gets its own key, so two changes in the same instant both reach Guardian.
  pushAlert(s, { key: uid(`changes-list-${iso(s)}`), to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: lines.join(" "), link: "/app/guardian/privacy" });
  return true;
}

/* ---------------- CC-257: note a change ---------------- */

export type ChangeInput = { nothingNew?: boolean; areas: ChangeArea[]; note?: string };

/** Why a note can't be saved, in plain words, or null. */
export function changeProblem(input: ChangeInput): string | null {
  if (input.nothingNew) return null;
  if (!input.areas.length) return PICK_PROBLEM;
  if (input.areas.some((a) => !AREA_KEYS.has(a))) return PICK_PROBLEM;
  const note = (input.note ?? "").trim();
  if (note.length > NOTE_MAX) return `Keep the note to ${NOTE_MAX} characters.`;
  if (input.areas.includes("other") && !note) return OTHER_PROBLEM;
  return null;
}

/** A family visit is over or under way: done by them, or claimed by them and its time has come. */
function visitStarted(s: State, r: HelpRequest) {
  const today = todayOf(s);
  if (r.status === "done") return true;
  return r.date < today || (r.date === today && (r.anyTime || toMin(r.time) <= minutesOfDay(clock(s))));
}

/** CC-257 criterion 6: Family member's own visits from the last 2 days, from the Help board. */
export function familyVisits(s: State, by: string): HelpRequest[] {
  const today = todayOf(s);
  const from = plusDays(today, -FAMILY_VISIT_DAYS);
  return s.help
    .filter((r) => r.kind === "visit" && (r.status === "claimed" || r.status === "done") && (r.claimedBy === by || r.doneBy === by))
    .filter((r) => r.date <= today && r.date >= from && visitStarted(s, r))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** Family member's visits still waiting for "Noticed a change" or "Nothing new". */
export function visitsToNote(s: State, by: string) {
  if (roleOf(s, by) !== "family" || !can(s, by, "write", "changes")) return [];
  return familyVisits(s, by).filter((r) => !notesOf(s).some((n) => n.helpId === r.id));
}

function save(s: State, by: string, input: ChangeInput, link: Partial<ChangeNote>): ChangeNote {
  const note = (input.note ?? "").trim();
  const n: ChangeNote = {
    id: uid("chg"), by, at: iso(s), date: todayOf(s),
    areas: input.nothingNew ? [] : CHANGE_AREAS.map((a) => a.key).filter((k) => input.areas.includes(k)),
    ...(input.nothingNew ? { nothingNew: true } : note ? { note } : {}),
    ...link,
  };
  s.changeNotes = [...notesOf(s), n];
  audit(s, by, "created", n.nothingNew ? "a change check (nothing new)" : "a change note");
  return n;
}

/**
 * CC-257: a paid caregiver, on shift and on Elder's list, says what they noticed at hand-off: a change or Nothing
 * new. One per visit. Nothing alerts anyone (CC-259 criterion 3).
 */
export function noteAtHandoff(s: State, by: string, input: ChangeInput): ChangeNote | null {
  if (roleOf(s, by) !== "pro") { audit(s, by, "denied", "note a change at a hand-off"); return null; }
  if (!allowed(s, by, "write", "changes") || changeProblem(input)) return null;
  const v = todayVisit(s, by);
  if (!v?.checkIn || v.checkOut || notesOf(s).some((n) => n.visitId === v.id)) return null;
  return save(s, by, input, { visitId: v.id });
}

/** CC-257 criterion 6: Family member notes a change the same way, only for his own visit. */
export function noteAfterVisit(s: State, by: string, helpId: string, input: ChangeInput): ChangeNote | null {
  if (roleOf(s, by) !== "family") { audit(s, by, "denied", "note a change after a family visit"); return null; }
  if (!allowed(s, by, "write", "changes") || changeProblem(input)) return null;
  const r = familyVisits(s, by).find((x) => x.id === helpId);
  if (!r) { audit(s, by, "denied", "note a change for a visit that isn't theirs"); return null; }
  if (notesOf(s).some((n) => n.helpId === r.id)) return null;
  return save(s, by, input, { helpId: r.id });
}

/** Links a caregiver's note to the hand-off it was sent with. */
export function linkHandoff(s: State, noteId: string, handoffId: string) {
  const n = notesOf(s).find((x) => x.id === noteId);
  if (n) n.handoffId = handoffId;
}

/** "Noticed a change: Eating, Mood" or "Nothing new noticed". */
export const changeLine = (n: ChangeNote) => (n.nothingNew ? "Nothing new noticed" : `Noticed a change: ${n.areas.map(areaLabel).join(", ")}`);

/** CC-257 criterion 3: what the next caregiver sees at the top of the last hand-off, if they may. */
export function handoffChange(s: State, viewer: string, handoffId: string, visitId?: string) {
  if (!canSeeChanges(s, viewer)) return undefined;
  return notesOf(s).find((n) => n.handoffId === handoffId || (!!visitId && n.visitId === visitId));
}

/** Every note this person may read, newest first. Elder reads them all (CC-258 criterion 3). */
export function changeNotesFor(s: State, viewer: string): ChangeNote[] {
  if (!canSeeChanges(s, viewer)) return [];
  return [...notesOf(s)].sort((a, b) => b.at.localeCompare(a.at));
}

/** A person's own notes, newest first, while they may still see change notes. */
export const myChangeNotes = (s: State, viewer: string) => changeNotesFor(s, viewer).filter((n) => n.by === viewer);

/* ---------------- CC-259: plain counts ---------------- */

export type AreaCount = {
  area: ChangeArea; label: string; days: number; dates: string[];
  by: { id: string; name: string; days: number }[];
  line: string; byLine: string;
};

/** The days counted: today and the 6 (or 13) before it. */
export function rangeOf(s: State, days: ChangeRange) {
  const to = todayOf(s);
  return { from: plusDays(to, -(days - 1)), to };
}

/** Notes that count: a change (not Nothing new), not settled, noticed within the range. */
function counted(s: State, days: ChangeRange) {
  const { from, to } = rangeOf(s, days);
  return notesOf(s).filter((n) => !n.nothingNew && !n.settledAt && n.date >= from && n.date <= to);
}

/**
 * CC-259: for each area, on how many days someone noticed it, and who: "Eating: noticed on 3 days", "Noted by Caregiver
 * (2 days) and Family member (1 day)". Plain counts in a fixed order, never compared with another week. Null when this
 * person can't see change notes (criterion 4).
 */
export function changeCounts(s: State, viewer: string, days: ChangeRange = 7): AreaCount[] | null {
  if (!canSeeChanges(s, viewer)) return null;
  const list = counted(s, days);
  const out: AreaCount[] = [];
  for (const a of CHANGE_AREAS) {
    const notes = list.filter((n) => n.areas.includes(a.key));
    if (!notes.length) continue;
    const dates = [...new Set(notes.map((n) => n.date))].sort();
    const people = [...new Set(notes.map((n) => n.by))]
      .map((id) => ({ id, name: nameOf(s, id), days: new Set(notes.filter((n) => n.by === id).map((n) => n.date)).size }))
      .sort((x, y) => x.name.localeCompare(y.name));
    out.push({
      area: a.key, label: a.label, days: dates.length, dates, by: people,
      line: `${a.label}: noticed on ${dayCount(dates.length)}`,
      byLine: `Noted by ${names(people.map((p) => `${p.name} (${dayCount(p.days)})`))}`,
    });
  }
  return out;
}

/* ---------------- CC-260: take it to the next visit ---------------- */

/** "Feb 10" or "Feb 10 to 16" or "Jan 30 to Feb 2". */
function span(dates: string[]) {
  const a = dates[0], b = dates[dates.length - 1];
  if (a === b) return monthDay(a);
  const [ma] = monthDay(a).split(" "), [mb, db] = monthDay(b).split(" ");
  return `${monthDay(a)} to ${ma === mb ? db : `${mb} ${db}`}`;
}

/** "Caregiver and Family member noticed a change in eating on 3 days (Feb 10 to 16)." It names no one else and no diagnosis. */
export function visitText(c: AreaCount) {
  const what = c.area === "other" ? "something else" : `a change in ${areaWord(c.area)}`;
  return `${names(c.by.map((p) => p.name))} noticed ${what} on ${dayCount(c.days)} (${span(c.dates)}).`;
}

/** The next doctor visit or review that can take questions, for this person. */
export function nextVisitFor(s: State, viewer: string): Appointment | undefined {
  return questions.upcomingVisits(s, viewer).find((a) => a.kind === "doctor" || a.kind === "review");
}

export type AskResult = { ok: false; already?: boolean } | { ok: true; appt?: Appointment; waiting?: boolean };

/** Whether this count's question is already on the next visit's list or waiting for one. */
export function alreadyAsked(s: State, viewer: string, c: AreaCount) {
  const text = visitText(c);
  const appt = nextVisitFor(s, viewer);
  const onList = appt ? questions.questionsFor(s, viewer, appt.id).some((q) => q.text === text) : false;
  return onList || (s.waitingQuestions ?? []).some((q) => q.text === text);
}

/**
 * CC-260: "Ask at the visit" puts the count on the next appointment's shared list (CC-217). With no visit booked it
 * waits on the same list as CC-247 and joins the next one booked. The visit list's own rules then decide who sees it.
 */
export function askChangeAtVisit(s: State, by: string, area: ChangeArea, days: ChangeRange = 7): AskResult {
  if (!canSeeChanges(s, by) || !allowed(s, by, "write", "questions")) return { ok: false };
  const c = changeCounts(s, by, days)?.find((x) => x.area === area);
  if (!c) return { ok: false };
  if (alreadyAsked(s, by, c)) return { ok: false, already: true };
  const text = visitText(c);
  const appt = nextVisitFor(s, by);
  if (appt) {
    if (!questions.addQuestion(s, by, appt.id, text)) return { ok: false };
    return { ok: true, appt };
  }
  if (!questions.canSeeQuestions(s, by)) return { ok: false };
  const q: VisitQuestion = { id: uid("q"), by, at: iso(s), text };
  s.waitingQuestions = [...(s.waitingQuestions ?? []), q];
  audit(s, by, "created", "a question waiting for the next visit");
  return { ok: true, waiting: true };
}

/* ---------------- CC-261: mark settled ---------------- */

/** Criterion 3: only Guardian or whoever wrote it, while they can see change notes. */
export const canSettle = (s: State, viewer: string, n: ChangeNote) =>
  !n.nothingNew && !n.settledAt && (viewer === GUARDIAN || viewer === n.by) && can(s, viewer, "respond", "changes");

/** CC-261: Guardian or the writer marks a note settled, with an optional short reason. It leaves the counts. Audited. */
export function settleChange(s: State, by: string, id: string, why = "") {
  const n = notesOf(s).find((x) => x.id === id);
  if (!n || n.nothingNew || n.settledAt) return false;
  if (by !== GUARDIAN && by !== n.by) { audit(s, by, "denied", "mark a change note settled"); return false; }
  if (!allowed(s, by, "respond", "changes")) return false;
  const reason = why.trim();
  if (reason.length > WHY_MAX) return false;
  n.settledAt = iso(s);
  n.settledBy = by;
  if (reason) n.settledWhy = reason;
  audit(s, by, "updated", "a change note (settled)");
  return true;
}

/** "Settled by Guardian on Feb 12: she's fine now." */
export const settledLine = (s: State, n: ChangeNote) =>
  n.settledAt ? `Settled by ${nameOf(s, n.settledBy)} on ${monthDay(ymd(new Date(n.settledAt)))}${n.settledWhy ? `: ${n.settledWhy}` : ""}` : "";

/** Settled notes this person may see, newest first (CC-261 criterion 2: history for 90 days). */
export const settledFor = (s: State, viewer: string) => changeNotesFor(s, viewer).filter((n) => !!n.settledAt);

/** Runs on every tick: settled notes go 90 days after they were settled (CC-261 criterion 2). */
export function runChangeNotes(s: State) {
  if (!s.changeNotes?.length) return;
  const now = clock(s).getTime();
  const keep = s.changeNotes.filter((n) => !n.settledAt || now - new Date(n.settledAt).getTime() < SETTLED_KEEP_DAYS * DAY_MS);
  if (keep.length === s.changeNotes.length) return;
  s.changeNotes = keep;
  audit(s, "system", "removed", "settled change notes (90 days after settling)");
}

/* ---------------- CC-262: the evening recap ---------------- */

/**
 * CC-262: "Caregiver noticed a change today: eating", one line for each person, for whoever may read change notes. Shown
 * in the app only: the 7 PM lock-screen text stays "Your evening recap is ready." and no text message carries it.
 */
export function recapChanges(s: State, viewer: string): string[] {
  if (!canSeeChanges(s, viewer)) return [];
  const today = notesOf(s).filter((n) => n.date === todayOf(s) && !n.nothingNew && !n.settledAt);
  const out: string[] = [];
  for (const id of [...new Set(today.map((n) => n.by))]) {
    const areas = CHANGE_AREAS.filter((a) => today.some((n) => n.by === id && n.areas.includes(a.key))).map((a) => a.word);
    out.push(`${id === viewer ? "You" : nameOf(s, id)} noticed a change today: ${areas.join(", ")}`);
  }
  return out;
}

/* ---------------- CC-263: demo scenario ---------------- */

const DEMO_HELP = "help-demo-chg-";

/**
 * CC-263: a week of change notes on dummy profiles. Elder has added Family member. Caregiver and Family member noticed less interest in
 * eating on 3 days, Caregiver noticed a sleeping change once, a mood note was settled by Guardian, yesterday's hand-off says
 * eating, and the eating count is already on the next visit's list. Family member visited today and hasn't noted it yet.
 */
export function loadNoticedChangeDemo(s: State) {
  s.changeNotes = notesOf(s).filter((n) => !n.demo);
  s.help = s.help.filter((r) => !r.id.startsWith(DEMO_HELP));
  s.waitingQuestions = (s.waitingQuestions ?? []).filter((q) => !q.id.startsWith("q-demo-chg"));
  for (const a of s.appointments) if (a.questions) a.questions = a.questions.filter((q) => !q.id.startsWith("q-demo-chg"));
  s.settings = { ...s.settings, changeNotesTo: [GUARDIAN, CAREGIVER, FAMILY] };
  const today = todayOf(s);
  const day = (n: number) => plusDays(today, -n);
  const stamp = (n: number, time: string) => atTime(day(n), time).toISOString();
  const visit = (n: number, status: "claimed" | "done", time: string): HelpRequest => ({
    id: `${DEMO_HELP}${n}`, kind: "visit", note: "Sit with Elder for the afternoon.", date: day(n), time, audience: [FAMILY],
    by: GUARDIAN, at: stamp(n + 2, "09:00"), status, claimedBy: FAMILY, claimedAt: stamp(n + 2, "10:00"),
    ...(status === "done" ? { doneBy: FAMILY, closedAt: stamp(n, "17:00") } : {}), rev: 1,
    history: [{ at: stamp(n + 2, "09:00"), by: GUARDIAN, change: "Posted" }],
  });
  const earlier = visit(4, "done", "14:00");
  // Today's visit started at 9 AM, so Family member can note it.
  const todays = visit(0, "claimed", "09:00");
  s.help.push(earlier, todays);
  const lastHandoff = [...s.handoffs].filter((h) => h.by === CAREGIVER).sort((a, b) => b.at.localeCompare(a.at))[0];
  const note = (n: number, by: string, time: string, areas: ChangeArea[], text: string, extra: Partial<ChangeNote> = {}): ChangeNote => ({
    id: uid("chg"), by, at: stamp(n, time), date: day(n), areas, ...(text ? { note: text } : {}), demo: true, ...extra,
  });
  const notes: ChangeNote[] = [
    note(6, CAREGIVER, "13:55", [], "", { nothingNew: true }),
    note(5, CAREGIVER, "13:55", ["eating"], "Left half of her lunch."),
    note(4, FAMILY, "17:05", ["eating"], "Didn't want dinner.", { helpId: earlier.id }),
    note(3, CAREGIVER, "13:55", ["mood"], "Quieter than usual.", { settledAt: stamp(2, "18:30"), settledBy: GUARDIAN, settledWhy: "She missed her garden club. Back to herself." }),
    note(2, CAREGIVER, "13:55", ["sleeping"], "Said she was up very early."),
    note(1, CAREGIVER, "13:55", ["eating"], "Only had soup at lunch.", lastHandoff ? { handoffId: lastHandoff.id, visitId: lastHandoff.visitId } : {}),
  ];
  s.changeNotes = [...s.changeNotes, ...notes];
  // One count already on the next visit's question list (or waiting for one).
  const c = changeCounts(s, GUARDIAN, 7)?.find((x) => x.area === "eating");
  if (c) {
    const q: VisitQuestion = { id: uid("q-demo-chg"), by: GUARDIAN, at: stamp(1, "19:10"), text: visitText(c) };
    const appt = nextVisitFor(s, GUARDIAN);
    if (appt) questions.appendQuestions(appt, [q]);
    else s.waitingQuestions = [...(s.waitingQuestions ?? []), q];
  }
  s.demoScenario = "noticed-change";
  audit(s, GUARDIAN, "created", "the Noticed a Change demo scenario (dummy profiles)");
  return true;
}

/** CC-263 criterion 1: in the demo every note carries the label. */
export const changeTag = (n: { demo?: boolean }) => (n.demo ? DEMO_LABEL : undefined);
