import type { State, CallCheck, Member, SafeWord, SafeWordSuggestion, ScamReport } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, canRevealSafeWord, roleOf } from "./policy";
import { clock, member, nameOf, personaOf } from "./selectors";
import { uid } from "../lib/time";
import { sha256 } from "../lib/sha256";
import { ELDER } from "./demo";
import { scamGuardians } from "./scams";

// Sprint 39: Safe Word & Power-Out, the scam half (CC-316 – CC-318).
// CC-316: Elder sets a family safe word and picks the guardians and family members who may know it, never a paid
// caregiver. The word is encrypted in the device's file store (the screens write it there); the state keeps only a
// salted hash, so the app can warn when someone types it in the family chat or a memory-aid note, and never puts it
// in an alert, a recap, the audit log or an export. Seeing it takes "Confirm it's you" and it hides after 30 seconds.
// CC-317: when a caller says they're family, Elder taps "Is this really them?" and that person (and Guardian) is asked
// "Did you just call Elder?". The app never records the call. A No opens a scam report for Guardian.
// CC-318: Guardian sees every check in Scam help, and one calm note on the third check in 7 days.

/* ---------------- Wording (CC-316 – CC-318) ---------------- */

export const HAS_WORD = "Elder has a family safe word";
export const NO_WORD = "Elder hasn't set a family safe word";
export const CHANGED = "The family safe word changed";
export const SHOW_SECONDS = 30;
export const WORD_MIN = 3;
export const WORD_MAX = 40;
export const WORD_WARNING = "This looks like the family safe word. Please leave it out: others can read this.";
export const PICK_NOTE = "Only the people you pick can see the word. A paid caregiver can't be picked.";
export const ASK_FOR_WORD = "Ask them for your family safe word";
export const CHECK_TITLE = "Did you just call Elder?";
/** CC-317 criterion 5: minutes before Elder is told to wait and Guardian gets one more note. */
export const LATE_MIN = 10;
/** CC-318 criterion 2: the third check in 7 days brings one note, at most once in 7 days. */
export const TALK_COUNT = 3;
export const TALK_DAYS = 7;
export const TALK_NOTE = "Elder has checked 3 calls in the last 7 days. It might help to talk with her about the calls she's getting.";

const iso = (s: State) => clock(s).toISOString();
const checksOf = (s: State) => s.callChecks ?? [];
const findCheck = (s: State, id: string) => checksOf(s).find((c) => c.id === id);
const guardianName = (s: State) => scamGuardians(s)[0]?.short ?? "Guardian";

/* ---------------- CC-316: the word itself ---------------- */

/** Lower case, letters and digits only, one space between words. "Blue  Kite!" and "blue kite" are the same word. */
export function normalize(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** A random salt, so the same word in two families hashes differently. */
function newSalt() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const hashOf = (salt: string, normalized: string) => sha256(`${salt}:${normalized}`);

/** What's wrong with a word, or null. 3 to 40 characters, at most 4 words, and not a PIN or a password. */
export function wordProblem(word: string): string | null {
  const n = normalize(word);
  if (n.replace(/ /g, "").length < WORD_MIN) return `Use at least ${WORD_MIN} letters.`;
  if (word.trim().length > WORD_MAX) return `Use ${WORD_MAX} characters or fewer.`;
  if (n.split(" ").length > 4) return "Use 4 words or fewer.";
  if (/^\d+$/.test(n.replace(/ /g, ""))) return "Use words, not a number. A number could be mistaken for a PIN.";
  return null;
}

/** The made-up word the demo scenario uses. Dummy data: never a real family's word. */
export const DEMO_WORD = "purple pelican";

/** The salt, hash and word count kept for a word. Exported for the demo scenario. */
export function sealed(word: string) {
  const n = normalize(word);
  const salt = newSalt();
  return { salt, hash: hashOf(salt, n), words: n.split(" ").length };
}

/** The guardians and family members Elder can pick. Never a paid caregiver or Elder herself. */
export const safeWordCandidates = (s: State): Member[] =>
  s.members.filter((m) => m.status === "active" && !m.textOnly && (m.role === "guardian" || m.role === "family"));

/** The people who know the word now: those Elder picked who are still active guardians or family. */
export function safeWordPeople(s: State) {
  const ok = new Set(safeWordCandidates(s).map((m) => m.id));
  return (s.safeWord?.people ?? []).filter((id) => ok.has(id));
}

export const hasSafeWord = (s: State) => !!s.safeWord;

/** Tell people by alert. Never the word. */
function tell(s: State, ids: string[], key: string, detail: string) {
  const to = [...new Set(ids.map((id) => personaOf(id)).filter((p): p is NonNullable<typeof p> => !!p && p !== "elder" && p !== "caregiver"))];
  if (to.length) pushAlert(s, { key, to, severity: "info", title: "Update from Circle Care", detail, link: "/app/safe-word" });
}

function cleanPeople(s: State, ids: string[]) {
  const ok = new Set(safeWordCandidates(s).map((m) => m.id));
  return [...new Set(ids)].filter((id) => ok.has(id));
}

function elderOnly(s: State, by: string, what: string) {
  if (by !== ELDER) { audit(s, by, "denied", what); return false; }
  return allowed(s, by, "write", "safeWord");
}

/** Put a new word in place, removing the old one's file. Tells the people who knew the old one, and the new ones. */
function install(s: State, rec: Omit<SafeWord, "setAt" | "changedAt">) {
  const old = s.safeWord;
  if (old && old.fileId !== rec.fileId) s.filesToDelete = [...(s.filesToDelete ?? []), old.fileId];
  s.safeWord = { ...rec, setAt: old?.setAt ?? iso(s), ...(old ? { changedAt: iso(s) } : {}) };
  if (old) {
    // CC-316 criterion 6: everyone who knew it, or knows it now, hears it changed. Never the word.
    tell(s, [...old.people, ...rec.people], `safeword-changed-${s.safeWord.changedAt}`, `${CHANGED}. Ask Elder for the new one, or open it if she picked you.`);
  } else {
    tell(s, rec.people, `safeword-picked-${rec.fileId}`, "Elder picked you to know the family safe word. You can see it in Circle Care.");
  }
}

/**
 * CC-316: Elder sets or changes the word and picks who knows it. The screen has already written the word, encrypted,
 * to the file store under `fileId`; here it's only hashed. Nothing else keeps it.
 */
export function setSafeWord(s: State, by: string, word: string, fileId: string, people: string[]) {
  if (!elderOnly(s, by, "set the family safe word")) return false;
  if (wordProblem(word) || !fileId) return false;
  const changing = !!s.safeWord;
  install(s, { fileId, ...sealed(word), people: cleanPeople(s, people) });
  audit(s, by, changing ? "updated" : "created", "the family safe word");
  return true;
}

/** CC-316 criterion 1: Elder changes who knows the word. Someone newly picked is told there's a word to see. */
export function setSafeWordPeople(s: State, by: string, ids: string[]) {
  if (!elderOnly(s, by, "change who knows the family safe word")) return false;
  if (!s.safeWord) return false;
  const before = new Set(s.safeWord.people);
  const people = cleanPeople(s, ids);
  s.safeWord = { ...s.safeWord, people };
  const added = people.filter((id) => !before.has(id));
  if (added.length) tell(s, added, `safeword-picked-${s.safeWord.fileId}-${added.join("-")}`, "Elder picked you to know the family safe word. You can see it in Circle Care.");
  audit(s, by, "updated", "who knows the family safe word");
  return true;
}

/** CC-316 criterion 6: Elder removes the word. Its file is deleted and the people who knew it are told. */
export function removeSafeWord(s: State, by: string) {
  if (!elderOnly(s, by, "remove the family safe word")) return false;
  const old = s.safeWord;
  if (!old) return false;
  s.filesToDelete = [...(s.filesToDelete ?? []), old.fileId];
  s.safeWord = undefined;
  tell(s, old.people, `safeword-removed-${iso(s)}`, `${CHANGED}. Elder doesn't have one now.`);
  audit(s, by, "removed", "the family safe word");
  return true;
}

/** CC-316 criterion 5: Guardian suggests a word. Nothing is set until Elder says yes. */
export function suggestSafeWord(s: State, by: string, word: string, fileId: string) {
  if (!allowed(s, by, "propose", "safeWord")) return false;
  if (wordProblem(word) || !fileId) return false;
  const old = s.safeWordSuggestion;
  if (old) s.filesToDelete = [...(s.filesToDelete ?? []), old.fileId];
  const sug: SafeWordSuggestion = { fileId, ...sealed(word), by, at: iso(s) };
  s.safeWordSuggestion = sug;
  audit(s, by, "created", "a family safe word suggestion");
  pushAlert(s, { key: `safeword-suggested-${fileId}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} suggested a family safe word. Nothing changes until you say yes.`, link: "/app/elder/safe-word" });
  return true;
}

/** CC-316 criterion 5: Elder says yes, and picks who knows it. */
export function acceptSuggestion(s: State, by: string, people: string[]) {
  if (!elderOnly(s, by, "accept a family safe word suggestion")) return false;
  const sug = s.safeWordSuggestion;
  if (!sug) return false;
  install(s, { fileId: sug.fileId, salt: sug.salt, hash: sug.hash, words: sug.words, people: cleanPeople(s, people) });
  s.safeWordSuggestion = undefined;
  audit(s, by, "approved", "a family safe word suggestion");
  tell(s, [sug.by], `safeword-yes-${sug.fileId}`, "Elder said yes to the family safe word you suggested.");
  return true;
}

/** Elder says no: the suggestion and its file are removed, and Guardian is told. */
export function declineSuggestion(s: State, by: string) {
  if (!elderOnly(s, by, "decline a family safe word suggestion")) return false;
  const sug = s.safeWordSuggestion;
  if (!sug) return false;
  s.filesToDelete = [...(s.filesToDelete ?? []), sug.fileId];
  s.safeWordSuggestion = undefined;
  audit(s, by, "declined", "a family safe word suggestion");
  tell(s, [sug.by], `safeword-no-${sug.fileId}`, "Elder said no to the family safe word you suggested. Nothing changed.");
  return true;
}

/**
 * CC-316 criteria 2 and 3: after "Confirm it's you", someone Elder picked opens the word. The audit log says only who
 * and when. Anyone else is refused, and the refusal is audited.
 */
export function viewSafeWord(s: State, by: string) {
  if (!canRevealSafeWord(s, by)) { audit(s, by, "denied", "see the family safe word"); return false; }
  audit(s, by, "viewed", "the family safe word");
  return true;
}

/** Elder opens Guardian's suggestion to decide. Audited like a view. */
export function viewSuggestion(s: State, by: string) {
  if (by !== ELDER || !s.safeWordSuggestion || !can(s, by, "write", "safeWord")) { audit(s, by, "denied", "see a family safe word suggestion"); return false; }
  audit(s, by, "viewed", "a family safe word suggestion");
  return true;
}

/** The file to open for someone allowed to see it, or null. */
export const safeWordFile = (s: State, viewer: string) => (canRevealSafeWord(s, viewer) ? s.safeWord!.fileId : null);

/**
 * CC-316 criterion 4: whether a message or note holds the family safe word, checked against the salted hash. Any run
 * of words the same length as the word is checked, so "our word is blue kite ok" matches "blue kite".
 */
export function matchesSafeWord(s: State, text: string) {
  const w = s.safeWord;
  if (!w || !text) return false;
  const tokens = normalize(text).split(" ").filter(Boolean);
  for (let i = 0; i + w.words <= tokens.length; i++) {
    if (hashOf(w.salt, tokens.slice(i, i + w.words).join(" ")) === w.hash) return true;
  }
  return false;
}

/* ---------------- CC-317: "Is this really them?" ---------------- */

/** Who Elder can ask about: Guardian and family. Never a paid caregiver. */
export const callCheckPeople = (s: State): Member[] =>
  s.members.filter((m) => m.status === "active" && !m.textOnly && (m.role === "guardian" || m.role === "family"));

/** CC-317 criterion 3: the check screen asks for the word when there is one, and never shows it. */
export const checkScreenLine = (s: State) => (hasSafeWord(s) ? ASK_FOR_WORD : null);

/**
 * CC-317 criterion 1: Elder picks who the caller said they were. That person and Guardian get an urgent "Did you just
 * call Elder?" with Yes and No, which quiet hours don't hold. Nothing about the call is kept.
 */
export function startCallCheck(s: State, by: string, askedId: string): CallCheck | null {
  if (by !== ELDER) { audit(s, by, "denied", "start a call check for Elder"); return null; }
  if (!allowed(s, by, "write", "callChecks")) return null;
  if (!callCheckPeople(s).some((m) => m.id === askedId)) return null;
  const c: CallCheck = { id: uid("cchk"), askedId, by, at: iso(s) };
  s.callChecks = [...checksOf(s), c];
  audit(s, by, "created", "an \"Is this really them?\" check");
  const asked = personaOf(askedId);
  const to = [...new Set([...(asked && asked !== "elder" && asked !== "caregiver" ? [asked] : []), "guardian" as const])];
  pushAlert(s, {
    key: `callcheck-${c.id}`, to, severity: "warning", urgent: true, title: CHECK_TITLE,
    detail: `Elder got a call from someone saying they're ${nameOf(s, askedId)}. Answer Yes or No so she knows if it's really them.`,
    link: `/app/call-check/${c.id}`,
  });
  talkNote(s, c);
  return c;
}

/** CC-318 criterion 2: the third check in 7 days brings Guardian one calm note, and no second one in the same 7 days. */
function talkNote(s: State, c: CallCheck) {
  const now = clock(s).getTime();
  const week = TALK_DAYS * 86400000;
  const recent = checksOf(s).filter((x) => now - new Date(x.at).getTime() < week);
  if (recent.length < TALK_COUNT) return;
  if (s.callCheckNoteAt && now - new Date(s.callCheckNoteAt).getTime() < week) return;
  s.callCheckNoteAt = iso(s);
  pushAlert(s, { key: `callcheck-talk-${c.id}`, to: ["guardian"], severity: "info", title: "Update from Circle Care", detail: TALK_NOTE, link: "/app/guardian/scam-help" });
}

/** Who can answer: the person asked, or a guardian. A family member only their own question. */
export function canAnswer(s: State, viewer: string, c: CallCheck) {
  if (!can(s, viewer, "respond", "callChecks")) return false;
  return viewer === c.askedId || roleOf(s, viewer) === "guardian";
}

/**
 * CC-317 criteria 2 and 4: the first answer counts. Elder sees it in large text, read aloud. A No opens a scam report
 * for Guardian, kind Phone call, with nothing about the call in it.
 */
export function answerCallCheck(s: State, by: string, id: string, answer: "yes" | "no") {
  const c = findCheck(s, id);
  if (!c) return false;
  if (!canAnswer(s, by, c)) { audit(s, by, "denied", "answer an \"Is this really them?\" check"); return false; }
  if (c.answer || (answer !== "yes" && answer !== "no")) return false;
  c.answer = answer;
  c.answeredBy = by;
  c.answeredAt = iso(s);
  audit(s, by, "updated", "answered an \"Is this really them?\" check");
  pushAlert(s, { key: `callcheck-answer-${c.id}`, to: ["elder"], severity: answer === "no" ? "warning" : "info", urgent: true, title: "Update from Circle Care", detail: answerLine(s, c), link: "/app/elder" });
  if (answer === "no") {
    const r: ScamReport = { id: uid("scam"), kind: "call", by: c.by, at: iso(s), checked: [], status: "open", callCheckId: c.id };
    s.scams = [...(s.scams ?? []), r];
    c.scamId = r.id;
    audit(s, "system", "created", "a scam report");
    pushAlert(s, {
      key: `scam-${r.id}`, to: ["guardian"], severity: "warning", urgent: true, title: "Circle Care needs your attention",
      detail: `${nameOf(s, by)} said the call Elder asked about wasn't ${by === c.askedId ? "them" : nameOf(s, c.askedId)}. Call Elder before she sends money or shares a code.`,
      link: `/app/guardian/scams/${r.id}`,
    });
  }
  return true;
}

/** What Elder sees, large and read aloud, once someone answers. */
export function answerLine(s: State, c: CallCheck) {
  const who = nameOf(s, c.askedId);
  const self = c.answeredBy === c.askedId;
  const by = nameOf(s, c.answeredBy);
  const g = scamGuardians(s)[0];
  const told = g && g.id !== c.answeredBy ? ` ${g.short} has been told.` : "";
  if (c.answer === "yes") return self ? `Yes, that was really ${who}.` : `${by} says that was really ${who}.`;
  return `${self ? `${who} says that wasn't them.` : `${by} says that wasn't ${who}.`} Hang up. Don't send money or share codes.${told}`;
}

/** CC-317 criterion 5: what Elder sees after 10 minutes with no answer. */
export const lateLine = (s: State) => `Don't send money or share codes yet. ${guardianName(s)} has been told.`;

/** The line on Elder's card while she waits. */
export const waitingLine = (s: State, c: CallCheck) => `We asked ${nameOf(s, c.askedId)}. Stay on the line or hang up, and don't share codes or send money until they answer.`;

/** Runs on every tick. CC-317 criterion 5: after 10 minutes with no answer, Guardian gets one more urgent note. */
export function runCallChecks(s: State) {
  const now = clock(s).getTime();
  for (const c of checksOf(s)) {
    if (c.answer || c.lateAt) continue;
    if (now - new Date(c.at).getTime() < LATE_MIN * 60000) continue;
    c.lateAt = iso(s);
    pushAlert(s, {
      key: `callcheck-late-${c.id}`, to: ["guardian"], severity: "warning", urgent: true, title: "Circle Care needs your attention",
      detail: `No answer yet to Elder's "Is this really them?" check about ${nameOf(s, c.askedId)}. Please call Elder.`,
      link: "/app/guardian/scam-help",
    });
  }
}

/** Elder's cards: checks she hasn't closed, from the last day. */
export function elderCallChecks(s: State) {
  const now = clock(s).getTime();
  return checksOf(s).filter((c) => !c.seenAt && now - new Date(c.at).getTime() < 86400000);
}

/** Elder closes a card once there's an answer or the 10 minutes have passed. */
export function seeCallCheck(s: State, by: string, id: string) {
  const c = findCheck(s, id);
  if (!c || by !== ELDER || (!c.answer && !c.lateAt)) return false;
  c.seenAt = iso(s);
  return true;
}

/** The answer was read aloud once. */
export function spokeCallCheck(s: State, by: string, id: string) {
  const c = findCheck(s, id);
  if (!c || by !== ELDER || !c.answer) return false;
  c.spokenAt = iso(s);
  return true;
}

/** What the person asked sees: only the question. Never Elder's scam reports or anyone else's checks. */
export function questionFor(s: State, viewer: string, id: string) {
  const c = findCheck(s, id);
  if (!c || !canAnswer(s, viewer, c)) return null;
  return { id: c.id, at: c.at, askedId: c.askedId, answer: c.answer, answeredBy: c.answeredBy, answeredAt: c.answeredAt, mine: viewer === c.askedId };
}

/** Open checks a person can answer now. */
export const checksToAnswer = (s: State, viewer: string) => checksOf(s).filter((c) => !c.answer && canAnswer(s, viewer, c));

/* ---------------- CC-318: the log in Scam help ---------------- */

/** CC-318 criteria 1 and 3: Guardian's list, newest first: when, who was asked and the answer. Nobody else sees it. */
export function callCheckLog(s: State, viewer: string) {
  if (roleOf(s, viewer) !== "guardian" || !can(s, viewer, "read", "callChecks")) return [];
  return [...checksOf(s)].sort((a, b) => b.at.localeCompare(a.at)).map((c) => ({
    id: c.id, at: c.at, asked: nameOf(s, c.askedId),
    answer: c.answer === "yes" ? "Yes, it was them" : c.answer === "no" ? "No, it wasn't them" : c.lateAt ? "No answer after 10 minutes" : "Waiting for an answer",
    tone: c.answer === "yes" ? "green" : c.answer === "no" ? "red" : "orange",
    answeredBy: c.answeredBy && c.answeredBy !== c.askedId ? nameOf(s, c.answeredBy) : undefined,
    scamId: c.scamId,
  }));
}

/** Checks in the last 7 days, for the Scam help heading. */
export function checksThisWeek(s: State) {
  const now = clock(s).getTime();
  return checksOf(s).filter((c) => now - new Date(c.at).getTime() < TALK_DAYS * 86400000).length;
}

/** The person a check is about, for the screens. */
export const askedMember = (s: State, c: CallCheck) => member(s, c.askedId);
