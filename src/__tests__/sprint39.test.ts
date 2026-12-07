import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can, canRevealSafeWord } from "../data/policy";
import { verifyChain } from "../data/audit";
import { STATE_CLASSIFICATION } from "../data/classification";
import {
  ASK_FOR_WORD, CHANGED, CHECK_TITLE, DEMO_WORD, HAS_WORD, LATE_MIN, NO_WORD, SHOW_SECONDS, TALK_COUNT, TALK_DAYS, TALK_NOTE, WORD_WARNING,
  acceptSuggestion, answerCallCheck, answerLine, callCheckLog, callCheckPeople, canAnswer, checkScreenLine, checksThisWeek, checksToAnswer,
  declineSuggestion, elderCallChecks, hasSafeWord, lateLine, matchesSafeWord, questionFor, removeSafeWord, safeWordCandidates, safeWordFile,
  safeWordPeople, seeCallCheck, setSafeWord, setSafeWordPeople, startCallCheck, suggestSafeWord, viewSafeWord, viewSuggestion, wordProblem,
} from "../data/safeWord";
import {
  ASK_SUPPLIER, EMERGENCY_LINE, HELP_BUTTON, MASKED_TASK, MISSED_MIN, NAMES_HEADING, NEEDS_LINE, OK_BUTTON, WEATHER_BUTTON, WEATHER_QUESTION,
  addBackupLine, addPowerItem, answerWeatherCheck, approveCardLine, backupFor, backupOwners, canSeeNames, cardLine, cardProposal, cardShowsPower,
  declineCardLine, elderWeatherCard, equipmentFor, equipmentNamesPeople, loadSafeWordPowerDemo, powerShows, proposeCardLine, removeBackupLine,
  removePowerItem, setBackupOwner, setEquipmentNamesTo, startWeatherCheck, taskTitleFor, unownedLines, weatherStatus,
} from "../data/powerOut";
import { sendChat } from "../data/everydayActions";
import { editChat, scheduleChat } from "../data/circleMessages";
import { addAid } from "../data/memoryAids";
import { nextStepsFor } from "../data/visitNotes";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { State } from "../data/types";

// Sprint 39: Safe Word & Power-Out (CC-316 – CC-321), on dummy profiles and a made-up demo word.
// Times are pinned to noon unless a test says otherwise.

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const later = (s: State, minutes: number) => { s.clockOffsetMin += minutes; evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const onShift = (s: State) => {
  const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === ymd(clock(s)));
  if (v) { v.checkIn = "09:00"; v.checkOut = undefined; }
  else s.visits.push({ id: "v-test", shiftId: s.shifts.find((x) => x.caregiverId === CAREGIVER)!.id, caregiverId: CAREGIVER, date: ymd(clock(s)), checkIn: "09:00" });
  return s;
};
/** Elder sets the made-up demo word, known to Guardian and Family member. */
const withWord = (people = [GUARDIAN, FAMILY]) => { const s = noon(); setSafeWord(s, ELDER, DEMO_WORD, "file-1", people); return s; };
/** Everything the state could leak: alerts, the audit log, recaps built from it and the export, which copies it. */
const everywhere = (s: State) => JSON.stringify(s);

/* ---------------- CC-316: the family safe word ---------------- */

describe("Elder sets a family safe word (CC-316)", () => {
  it("AC1: Given Elder sets a word, Then she can pick only Guardian and family members, never a paid caregiver, and nobody knows it until picked", () => {
    const s = noon();
    expect(safeWordCandidates(s).map((m) => m.id)).toEqual([GUARDIAN, FAMILY]);
    expect(setSafeWord(s, ELDER, DEMO_WORD, "file-1", [])).toBe(true);
    expect(hasSafeWord(s)).toBe(true);
    for (const id of [GUARDIAN, FAMILY, CAREGIVER]) expect(canRevealSafeWord(s, id)).toBe(false);
    // A caregiver (or Elder herself) in the list is dropped.
    setSafeWordPeople(s, ELDER, [GUARDIAN, CAREGIVER, ELDER]);
    expect(safeWordPeople(s)).toEqual([GUARDIAN]);
    expect(canRevealSafeWord(s, GUARDIAN)).toBe(true);
    expect(canRevealSafeWord(s, FAMILY)).toBe(false);
    // Even forced into the record, a paid caregiver never can.
    s.safeWord!.people.push(CAREGIVER);
    expect(canRevealSafeWord(onShift(s), CAREGIVER)).toBe(false);
    // Picking someone tells them there's a word to see, never the word.
    const [picked] = keyed(s, "safeword-picked-");
    expect(picked.to).toEqual(["guardian"]);
    expect(picked.detail).not.toMatch(/purple|pelican/i);
  });

  it("AC1: Given anyone but Elder, Then they can't set the word or choose who knows it, and the refusal is audited", () => {
    const s = noon();
    expect(setSafeWord(s, GUARDIAN, DEMO_WORD, "file-x", [GUARDIAN])).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "set the family safe word" });
    expect(hasSafeWord(s)).toBe(false);
    setSafeWord(s, ELDER, DEMO_WORD, "file-1", []);
    expect(setSafeWordPeople(s, FAMILY, [FAMILY])).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(safeWordPeople(s)).toEqual([]);
  });

  it("AC1: a word must be 3 to 40 characters, at most 4 words, and not a number that could pass for a PIN", () => {
    expect(wordProblem("ab")).toMatch(/at least 3/);
    expect(wordProblem("x".repeat(41))).toMatch(/40 characters/);
    expect(wordProblem("one two three four five")).toMatch(/4 words/);
    expect(wordProblem("4821")).toMatch(/PIN/);
    expect(wordProblem(DEMO_WORD)).toBeNull();
    const s = noon();
    expect(setSafeWord(s, ELDER, "1234", "file-1", [GUARDIAN])).toBe(false);
    expect(hasSafeWord(s)).toBe(false);
  });

  it("AC2: Given a picked person passes \"Confirm it's you\", Then the word shows for 30 seconds; everyone else sees only \"Elder has a family safe word\"", () => {
    const s = withWord([FAMILY]);
    expect(SHOW_SECONDS).toBe(30);
    expect(HAS_WORD).toBe("Elder has a family safe word");
    expect(NO_WORD).toBe("Elder hasn't set a family safe word");
    expect(viewSafeWord(s, FAMILY)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "viewed", resource: "the family safe word" });
    expect(safeWordFile(s, FAMILY)).toBe("file-1");
    expect(safeWordFile(s, ELDER)).toBe("file-1");
    // Guardian wasn't picked this time.
    expect(viewSafeWord(s, GUARDIAN)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "see the family safe word" });
    expect(safeWordFile(s, GUARDIAN)).toBeNull();
    expect(safeWordFile(onShift(s), CAREGIVER)).toBeNull();
    // Every role may know there is a word.
    for (const id of [ELDER, GUARDIAN, FAMILY]) expect(can(s, id, "read", "safeWord")).toBe(true);
    // The screen: the check first, then 30 seconds, then hidden again.
    const ui = read("src/components/safeWord.tsx");
    expect(ui).toContain("Confirm it's you");
    expect(ui).toMatch(/SHOW_SECONDS/);
    expect(ui).toContain("Hide now");
    expect(ui).toMatch(/\{HAS_WORD\}|HAS_WORD :|HAS_WORD\b/);
  });

  it("AC3: Given a word is saved, viewed, changed, suggested or removed, Then it never appears in an alert, recap, audit entry or export", () => {
    const s = withWord();
    viewSafeWord(s, GUARDIAN);
    viewSafeWord(s, FAMILY);
    suggestSafeWord(s, GUARDIAN, "green lantern", "file-2");
    viewSuggestion(s, ELDER);
    acceptSuggestion(s, ELDER, [GUARDIAN]);
    setSafeWord(s, ELDER, "copper kettle", "file-3", [FAMILY]);
    removeSafeWord(s, ELDER);
    evaluate(s);
    for (const w of [DEMO_WORD, "green lantern", "copper kettle", "purple", "pelican", "lantern", "kettle"]) expect(everywhere(s).toLowerCase()).not.toContain(w);
    // The audit log says only who and when, and its chain still checks out.
    const views = s.audit.filter((e) => e.action === "viewed" && e.resource === "the family safe word");
    expect(views.map((e) => e.actorId)).toEqual([GUARDIAN, FAMILY]);
    expect(verifyChain(s.audit).ok).toBe(true);
    // Only a salted hash is kept, classed like an SSN; the word itself is in the encrypted file store.
    const t = withWord();
    expect(t.safeWord).toMatchObject({ fileId: "file-1", words: 2 });
    expect(t.safeWord!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.keys(t.safeWord!)).not.toContain("word");
    expect(STATE_CLASSIFICATION.SafeWord.fields.hash).toBe("Sensitive");
    expect(STATE_CLASSIFICATION.SafeWord.fields.salt).toBe("Sensitive");
    // Two families with the same word don't share a hash.
    expect(withWord().safeWord!.hash).not.toBe(t.safeWord!.hash);
  });

  it("AC4: Given someone types the word in the family chat, Then it isn't sent; the screen warns first, like the code check", () => {
    const s = withWord();
    expect(matchesSafeWord(s, "Our word is PURPLE pelican, ok?")).toBe(true);
    expect(matchesSafeWord(s, "purple  pélican")).toBe(true);
    expect(matchesSafeWord(s, "a purple coat")).toBe(false);
    expect(matchesSafeWord(s, "pelican purple")).toBe(false);
    const before = s.chat.messages.length;
    expect(sendChat(s, GUARDIAN, "the word is purple pelican")).toBe(false);
    expect(s.chat.messages.length).toBe(before);
    expect(sendChat(s, GUARDIAN, "Call Elder at 5")).toBe(true);
    // Editing a message or scheduling one is checked too.
    const mine = s.chat.messages[s.chat.messages.length - 1];
    expect(editChat(s, GUARDIAN, mine.id, "purple pelican")).toBe(false);
    expect(scheduleChat(s, GUARDIAN, "purple pelican", addDays(clock(s), 1).toISOString())).toBe(false);
    expect(WORD_WARNING).toBe("This looks like the family safe word. Please leave it out: others can read this.");
    // The composer, the voice sheet, edit and send-later all check before the health-detail hint.
    const chat = read("src/components/chat.tsx");
    expect(chat.indexOf("matchesSafeWord(state, t)")).toBeGreaterThan(-1);
    expect(chat.indexOf("matchesSafeWord(state, t)")).toBeLessThan(chat.indexOf("phiHint(state, t)"));
    expect(chat).toContain("<SafeWordWarning");
    expect(read("src/components/circleMessages.tsx").match(/matchesSafeWord\(state, t\)/g)).toHaveLength(2);
  });

  it("AC4: Given someone types the word in a memory-aid note, Then it isn't saved and the form warns", () => {
    const s = withWord();
    expect(addAid(s, GUARDIAN, { text: "Your word is purple pelican", kind: "always" })).toBeNull();
    expect(addAid(s, GUARDIAN, { text: "Your keys are in the blue bowl", kind: "always" })).not.toBeNull();
    const form = read("src/components/confident.tsx");
    expect(form).toMatch(/const word = !!text && matchesSafeWord\(state, text\)/);
    expect(form).toMatch(/!code && !word/);
  });

  it("AC5: Given Guardian suggests a word, When Elder hasn't said yes, Then nothing is saved", () => {
    const s = noon();
    expect(suggestSafeWord(s, GUARDIAN, "green lantern", "file-2")).toBe(true);
    expect(hasSafeWord(s)).toBe(false);
    expect(matchesSafeWord(s, "green lantern")).toBe(false);
    expect(keyed(s, "safeword-suggested-")[0]).toMatchObject({ to: ["elder"] });
    expect(keyed(s, "safeword-suggested-")[0].detail).toMatch(/Nothing changes until you say yes/);
    // Family members and caregivers can't suggest one.
    expect(suggestSafeWord(s, FAMILY, "red rover", "file-9")).toBe(false);
    // Elder says no: nothing is set and the suggestion's file is deleted.
    expect(declineSuggestion(s, ELDER)).toBe(true);
    expect(hasSafeWord(s)).toBe(false);
    expect(s.filesToDelete).toContain("file-2");
    // Elder says yes to the next one, and picks who knows it.
    suggestSafeWord(s, GUARDIAN, "green lantern", "file-4");
    expect(acceptSuggestion(s, GUARDIAN, [GUARDIAN])).toBe(false);
    expect(acceptSuggestion(s, ELDER, [GUARDIAN])).toBe(true);
    expect(s.safeWord).toMatchObject({ fileId: "file-4", people: [GUARDIAN] });
    expect(matchesSafeWord(s, "green lantern")).toBe(true);
  });

  it("AC6: Given Elder changes or removes the word, Then the people she picked are told \"The family safe word changed\", without the word", () => {
    const s = withWord([GUARDIAN]);
    expect(setSafeWord(s, ELDER, "copper kettle", "file-3", [GUARDIAN, FAMILY])).toBe(true);
    const [changed] = keyed(s, "safeword-changed-");
    expect(changed.to.sort()).toEqual(["family", "guardian"]);
    expect(changed.detail).toContain(CHANGED);
    expect(changed.detail).not.toMatch(/copper|kettle|purple|pelican/i);
    expect(s.filesToDelete).toContain("file-1");
    expect(matchesSafeWord(s, DEMO_WORD)).toBe(false);
    expect(matchesSafeWord(s, "copper kettle")).toBe(true);
    later(s, 1);
    expect(removeSafeWord(s, ELDER)).toBe(true);
    const [removed] = keyed(s, "safeword-removed-");
    expect(removed.detail).toContain(CHANGED);
    expect(removed.to.sort()).toEqual(["family", "guardian"]);
    expect(s.filesToDelete).toContain("file-3");
    expect(hasSafeWord(s)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "removed", resource: "the family safe word" });
  });
});

/* ---------------- CC-317: "Is this really them?" ---------------- */

describe("\"Is this really them?\" during a suspicious call (CC-317)", () => {
  it("AC1: Given Elder picks who the caller claimed to be, Then that person and Guardian get an urgent \"Did you just call Elder?\" that quiet hours don't hold", () => {
    const s = seed(); at(s, "23:15"); evaluate(s);
    expect(s.settings.quietHours.on).toBe(true);
    expect(callCheckPeople(s).map((m) => m.id)).toEqual([GUARDIAN, FAMILY]);
    const c = startCallCheck(s, ELDER, FAMILY)!;
    expect(c).toBeTruthy();
    const [a] = keyed(s, "callcheck-cchk");
    expect(a).toMatchObject({ to: ["family", "guardian"], urgent: true, title: CHECK_TITLE, link: `/app/call-check/${c.id}` });
    expect(a.held).toBeUndefined();
    expect(checksToAnswer(s, FAMILY).map((x) => x.id)).toEqual([c.id]);
    expect(checksToAnswer(s, GUARDIAN).map((x) => x.id)).toEqual([c.id]);
    // Only Elder starts one, and never about a paid caregiver.
    expect(startCallCheck(s, ELDER, CAREGIVER)).toBeNull();
    expect(startCallCheck(s, GUARDIAN, FAMILY)).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied" });
  });

  it("AC2: Given the person answers, Then Elder sees it in large text and hears it read aloud, and the first answer counts", () => {
    const s = noon();
    const c = startCallCheck(s, ELDER, FAMILY)!;
    expect(answerCallCheck(s, FAMILY, c.id, "yes")).toBe(true);
    const [a] = keyed(s, "callcheck-answer-");
    expect(a).toMatchObject({ to: ["elder"], urgent: true, detail: "Yes, that was really Family member." });
    expect(answerLine(s, c)).toBe("Yes, that was really Family member.");
    expect(elderCallChecks(s).map((x) => x.id)).toEqual([c.id]);
    expect(answerCallCheck(s, GUARDIAN, c.id, "no")).toBe(false);
    expect(c.answer).toBe("yes");
    // Elder closes the card once she's read it.
    expect(seeCallCheck(s, ELDER, c.id)).toBe(true);
    expect(elderCallChecks(s)).toHaveLength(0);
    // The card reads the answer aloud once and keeps a Read again button.
    const ui = read("src/components/safeWord.tsx");
    expect(ui).toMatch(/export function ElderCallChecks[\s\S]*speak\(/);
    expect(ui).toContain("Read again");
  });

  it("AC3: Given Elder has a family safe word, When the check screen opens, Then it says \"Ask them for your family safe word\", never the word", () => {
    const s = noon();
    expect(checkScreenLine(s)).toBeNull();
    setSafeWord(s, ELDER, DEMO_WORD, "file-1", [FAMILY]);
    expect(checkScreenLine(s)).toBe(ASK_FOR_WORD);
    expect(ASK_FOR_WORD).toBe("Ask them for your family safe word");
    const page = read("src/components/safeWord.tsx").split("export function ElderCallCheckPage")[1].split("\nexport function")[0];
    expect(page).toContain("ASK_FOR_WORD");
    expect(page).not.toMatch(/getFile|safeWordFile|RevealWord/);
  });

  it("AC4: Given the answer is No, Then a scam report opens for Guardian with the kind set to Phone call", () => {
    const s = noon();
    const c = startCallCheck(s, ELDER, FAMILY)!;
    expect(answerCallCheck(s, FAMILY, c.id, "no")).toBe(true);
    const r = s.scams.find((x) => x.callCheckId === c.id)!;
    expect(r).toMatchObject({ kind: "call", by: ELDER, status: "open" });
    expect(c.scamId).toBe(r.id);
    const [g] = keyed(s, `scam-${r.id}`);
    expect(g).toMatchObject({ to: ["guardian"], urgent: true, link: `/app/guardian/scams/${r.id}` });
    expect(answerLine(s, c)).toBe("Family member says that wasn't them. Hang up. Don't send money or share codes. Guardian has been told.");
  });

  it("AC5: Given no answer in 10 minutes, Then Elder sees \"Don't send money or share codes yet. Guardian has been told.\" and Guardian gets one more urgent note", () => {
    const s = noon();
    const c = startCallCheck(s, ELDER, FAMILY)!;
    later(s, LATE_MIN - 1);
    expect(c.lateAt).toBeUndefined();
    expect(keyed(s, "callcheck-late-")).toHaveLength(0);
    later(s, 1);
    expect(c.lateAt).toBeTruthy();
    expect(lateLine(s)).toBe("Don't send money or share codes yet. Guardian has been told.");
    const late = keyed(s, "callcheck-late-");
    expect(late).toHaveLength(1);
    expect(late[0]).toMatchObject({ to: ["guardian"], urgent: true });
    later(s, 30);
    expect(keyed(s, "callcheck-late-")).toHaveLength(1);
    // A late answer still reaches Elder.
    expect(answerCallCheck(s, FAMILY, c.id, "yes")).toBe(true);
  });

  it("AC6: The app never keeps anything about the call, and the person asked sees only the question, never Elder's scam reports", () => {
    const s = noon();
    const c = startCallCheck(s, ELDER, FAMILY)!;
    expect(Object.keys(c).sort()).toEqual(["askedId", "at", "by", "id"]);
    expect(questionFor(s, FAMILY, c.id)).toEqual({ id: c.id, at: c.at, askedId: FAMILY, answer: undefined, answeredBy: undefined, answeredAt: undefined, mine: true });
    expect(questionFor(onShift(s), CAREGIVER, c.id)).toBeNull();
    expect(can(s, FAMILY, "read", "scams")).toBe(false);
    expect(can(s, FAMILY, "read", "callChecks")).toBe(false);
    // A family member can't answer a check about Guardian.
    const g = startCallCheck(s, ELDER, GUARDIAN)!;
    expect(canAnswer(s, FAMILY, g)).toBe(false);
    expect(questionFor(s, FAMILY, g.id)).toBeNull();
    expect(answerCallCheck(s, FAMILY, g.id, "no")).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied" });
    // Paused sharing doesn't stop him answering what Elder asked him herself.
    s.settings.sharingPaused = true;
    expect(answerCallCheck(s, FAMILY, c.id, "yes")).toBe(true);
    // No microphone, recording or call log anywhere in the feature.
    for (const f of ["src/data/safeWord.ts", "src/components/safeWord.tsx"]) expect(read(f)).not.toMatch(/getUserMedia|MediaRecorder|SpeechRecognition/);
  });
});

/* ---------------- CC-318: Scam help ---------------- */

describe("Guardian sees call checks in Scam help (CC-318)", () => {
  it("AC1: Given Elder ran a call check, When Guardian opens Scam help, Then she sees the time, who was asked and the answer, and nothing about the call", () => {
    const s = noon();
    const a = startCallCheck(s, ELDER, FAMILY)!;
    answerCallCheck(s, FAMILY, a.id, "yes");
    later(s, 5);
    const b = startCallCheck(s, ELDER, FAMILY)!;
    const log = callCheckLog(s, GUARDIAN);
    expect(log.map((x) => x.id)).toEqual([b.id, a.id]);
    expect(log[1]).toMatchObject({ at: a.at, asked: "Family member", answer: "Yes, it was them", tone: "green" });
    expect(log[0]).toMatchObject({ answer: "Waiting for an answer", tone: "orange" });
    expect(Object.keys(log[0]).sort()).toEqual(["answer", "answeredBy", "asked", "at", "id", "scamId", "tone"]);
    expect(read("src/components/safeWord.tsx")).toContain("Calls and scam checks");
  });

  it("AC2: Given three checks in 7 days, When the third is saved, Then Guardian gets one calm note, and no second one in the same 7 days", () => {
    const s = noon();
    expect(TALK_COUNT).toBe(3);
    startCallCheck(s, ELDER, FAMILY); later(s, 60 * 24);
    startCallCheck(s, ELDER, GUARDIAN); later(s, 60 * 24);
    expect(keyed(s, "callcheck-talk-")).toHaveLength(0);
    startCallCheck(s, ELDER, FAMILY);
    const notes = keyed(s, "callcheck-talk-");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ to: ["guardian"], severity: "info", detail: TALK_NOTE, link: "/app/guardian/scam-help" });
    expect(notes[0].urgent).toBeFalsy();
    expect(checksThisWeek(s)).toBe(3);
    later(s, 60); startCallCheck(s, ELDER, FAMILY);
    expect(keyed(s, "callcheck-talk-")).toHaveLength(1);
    // After 7 days, three more bring one more.
    later(s, TALK_DAYS * 24 * 60);
    startCallCheck(s, ELDER, FAMILY); later(s, 10); startCallCheck(s, ELDER, FAMILY); later(s, 10); startCallCheck(s, ELDER, FAMILY);
    expect(keyed(s, "callcheck-talk-")).toHaveLength(2);
  });

  it("AC3: Given a family member or caregiver, Then they never see the list of call checks", () => {
    const s = onShift(noon());
    startCallCheck(s, ELDER, FAMILY);
    expect(callCheckLog(s, FAMILY)).toEqual([]);
    expect(callCheckLog(s, CAREGIVER)).toEqual([]);
    expect(callCheckLog(s, ELDER)).toEqual([]);
    expect(callCheckLog(s, GUARDIAN)).toHaveLength(1);
    expect(can(s, CAREGIVER, "read", "callChecks")).toBe(false);
    // Scam help is only in Guardian's menu, and its route only under /app/guardian.
    const shell = read("src/components/AppShell.tsx");
    expect(shell.match(/scam-help/g)).toHaveLength(1);
    expect(read("src/App.tsx").match(/path="scam-help"/g)).toHaveLength(1);
  });
});

/* ---------------- CC-319: home equipment ---------------- */

describe("What needs power or cold in Elder's home (CC-319)", () => {
  const withItems = () => {
    const s = onShift(noon());
    addPowerItem(s, GUARDIAN, { name: "Oxygen concentrator", kind: "power" });
    addPowerItem(s, ELDER, { name: "Insulin pens (fridge)", kind: "cold" });
    return s;
  };

  it("AC1: Given Guardian or Elder adds an oxygen concentrator and a fridge medicine, Then only people Elder picked see the names; everyone else sees \"Needs power or cold: yes\"", () => {
    const s = withItems();
    expect(equipmentFor(s, GUARDIAN)).toMatchObject({ names: true, items: [{ name: "Oxygen concentrator", kind: "power" }, { name: "Insulin pens (fridge)", kind: "cold" }] });
    expect(equipmentFor(s, FAMILY)).toEqual({ names: false, needs: true });
    expect(equipmentFor(s, CAREGIVER)).toEqual({ names: false, needs: true });
    expect(NEEDS_LINE).toBe("Needs power or cold: yes");
    expect(NAMES_HEADING).toBe("Home equipment names");
    // Elder picks Family member instead of Guardian.
    expect(setEquipmentNamesTo(s, GUARDIAN, [GUARDIAN, FAMILY])).toBe(false);
    expect(setEquipmentNamesTo(s, ELDER, [FAMILY])).toBe(true);
    expect(equipmentFor(s, FAMILY)).toMatchObject({ names: true });
    expect(equipmentFor(s, GUARDIAN)).toEqual({ names: false, needs: true });
    expect(canSeeNames(s, ELDER)).toBe(true);
    // Only Guardian and Elder add or remove items.
    expect(addPowerItem(s, FAMILY, { name: "Nebuliser", kind: "power" })).toBeNull();
    expect(removePowerItem(s, FAMILY, s.power!.items[0].id)).toBe(false);
    expect(removePowerItem(s, GUARDIAN, s.power!.items[0].id)).toBe(true);
    expect(s.power!.items).toHaveLength(1);
    // A caregiver off shift sees nothing at all.
    s.visits = s.visits.filter((v) => v.caregiverId !== CAREGIVER);
    expect(equipmentFor(s, CAREGIVER)).toBeNull();
  });

  it("AC2: Given Elder hasn't chosen yet, Then only Elder and Guardian see item names", () => {
    const s = withItems();
    expect(s.settings.equipmentNamesTo).toBeUndefined();
    expect(equipmentNamesPeople(s)).toEqual([GUARDIAN]);
    expect([ELDER, GUARDIAN, FAMILY, CAREGIVER].map((id) => canSeeNames(s, id))).toEqual([true, true, false, false]);
  });

  it("AC3: Given Guardian proposes the emergency card line, When Elder approves, Then the card says only \"Power-dependent equipment: yes, call Guardian\"; until then it doesn't change", () => {
    const s = withItems();
    expect(proposeCardLine(s, GUARDIAN)).toBe(true);
    expect(cardShowsPower(s)).toBe(false);
    expect(cardProposal(s)).toMatchObject({ by: GUARDIAN });
    expect(keyed(s, "card-power-")[0]).toMatchObject({ to: ["elder"], link: "/app/elder/card" });
    expect(approveCardLine(s, GUARDIAN)).toBe(false);
    expect(cardShowsPower(s)).toBe(false);
    expect(approveCardLine(s, ELDER)).toBe(true);
    expect(cardShowsPower(s)).toBe(true);
    expect(cardLine(s)).toBe("Power-dependent equipment: yes, call Guardian");
    // Elder can say no to a proposal: the card stays as it was.
    const t = withItems();
    proposeCardLine(t, GUARDIAN);
    expect(declineCardLine(t, ELDER)).toBe(true);
    expect(cardShowsPower(t)).toBe(false);
    expect(cardProposal(t)).toBeUndefined();
    // The card shows only that line, never a name.
    const card = read("src/components/powerOut.tsx").split("export function CardPowerLine")[1].split("\nexport function")[0];
    expect(card).toContain("cardLine(state)");
    expect(card).not.toMatch(/itemsOf|\.name\b/);
  });

  it("AC4: Given an item is added, Then the app gives no medical advice and shows \"Ask the pharmacist or supplier how long it is safe without power or cold\"", () => {
    expect(ASK_SUPPLIER).toBe("Ask the pharmacist or supplier how long it is safe without power or cold");
    const ui = read("src/components/powerOut.tsx");
    expect(ui).toContain("{ASK_SUPPLIER}");
    expect(ui).not.toMatch(/\b(hours? of battery|safe for \d|lasts? \d+ hours)\b/i);
  });

  it("AC5: Item names are health information and never appear in notifications, recaps or the audit log", () => {
    const s = withItems();
    proposeCardLine(s, GUARDIAN); approveCardLine(s, ELDER);
    const item = s.power!.items[0];
    addBackupLine(s, GUARDIAN, { kind: "battery", text: "Charge the spare oxygen battery", owner: FAMILY, itemId: item.id });
    later(s, 60 * 12);
    const out = JSON.stringify({ alerts: s.alerts, audit: s.audit });
    for (const w of ["Oxygen", "concentrator", "Insulin", "oxygen battery"]) expect(out).not.toContain(w);
    expect(STATE_CLASSIFICATION.PowerItem.fields.name).toBe("PHI");
    expect(STATE_CLASSIFICATION.BackupLine.fields.text).toBe("PHI");
  });
});

/* ---------------- CC-320: weather or power check-in ---------------- */

describe("\"Weather or power trouble\" check-in (CC-320)", () => {
  it("AC1: Given Guardian taps \"Weather or power trouble\" and confirms, Then Elder gets an urgent large-button check-in, read aloud", () => {
    const s = noon();
    expect(WEATHER_BUTTON).toBe("Weather or power trouble");
    const c = startWeatherCheck(s, GUARDIAN)!;
    const [a] = keyed(s, `weather-${c.id}`);
    expect(a).toMatchObject({ to: ["elder"], urgent: true, link: "/app/elder" });
    expect(a.detail).toContain(WEATHER_QUESTION);
    expect(elderWeatherCard(s)?.id).toBe(c.id);
    // One at a time, and only Guardian sends it.
    expect(startWeatherCheck(s, GUARDIAN)).toBeNull();
    expect(startWeatherCheck(s, FAMILY)).toBeNull();
    expect(startWeatherCheck(onShift(s), CAREGIVER)).toBeNull();
    const ui = read("src/components/powerOut.tsx");
    expect(ui).toContain("Send Elder a check-in?");
    expect(ui).toMatch(/export function ElderWeatherCard[\s\S]*speak\(/);
    expect(ui).toContain("{OK_BUTTON}");
    expect(ui).toContain("{HELP_BUTTON}");
    expect([OK_BUTTON, HELP_BUTTON]).toEqual(["I'm OK", "I need help"]);
  });

  it("AC2: Given Elder taps \"I'm OK\", Then Guardian sees \"Elder is OK\" with the time", () => {
    const s = noon();
    const c = startWeatherCheck(s, GUARDIAN)!;
    later(s, 4);
    expect(answerWeatherCheck(s, GUARDIAN, c.id, "ok")).toBe(false);
    expect(answerWeatherCheck(s, ELDER, c.id, "ok")).toBe(true);
    const [a] = keyed(s, "weather-ok-");
    expect(a.to).toEqual(["guardian"]);
    expect(a.detail).toMatch(/^Elder is OK \(weather or power check-in, \d{1,2}:\d{2}/);
    expect(weatherStatus(c)).toMatchObject({ tone: "green" });
    expect(weatherStatus(c).text).toMatch(/^Elder is OK · /);
    expect(s.help.filter((r) => (r.title ?? "").startsWith("Weather"))).toHaveLength(0);
  });

  it("AC3: Given Elder taps \"I need help\", Then an urgent help request goes to the people she chose for help, and her screen shows \"If it's an emergency, call 911\"", () => {
    const s = noon();
    expect(s.settings.helpFrom).toEqual([FAMILY]);
    const c = startWeatherCheck(s, GUARDIAN)!;
    expect(answerWeatherCheck(s, ELDER, c.id, "help")).toBe(true);
    const r = s.help.find((x) => x.id === c.helpId)!;
    expect(r).toMatchObject({ by: ELDER, audience: [FAMILY], status: "open", date: todayOf(s) });
    expect(keyed(s, `help-new-${r.id}`)[0]).toMatchObject({ to: ["family"], urgent: true });
    expect(keyed(s, "weather-help-")[0]).toMatchObject({ to: ["guardian"], urgent: true, severity: "critical" });
    expect(EMERGENCY_LINE).toBe("If it's an emergency, call 911");
    expect(read("src/components/powerOut.tsx")).toMatch(/href="tel:911"/);
    expect(weatherStatus(c).tone).toBe("red");
  });

  it("AC4: Given no answer in 30 minutes, Then Guardian gets the missed check-in alert, marked as the weather check", () => {
    const s = noon();
    const c = startWeatherCheck(s, GUARDIAN)!;
    later(s, MISSED_MIN - 1);
    expect(keyed(s, "weathercheck-missed-")).toHaveLength(0);
    later(s, 1);
    const missed = keyed(s, "weathercheck-missed-");
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatchObject({ to: ["guardian"], title: "Circle Care needs your attention" });
    expect(missed[0].detail).toMatch(/^Elder hasn't checked in \(weather check, sent /);
    expect(weatherStatus(c).text).toMatch(/^No answer since/);
    later(s, 60);
    expect(keyed(s, "weathercheck-missed-")).toHaveLength(1);
    // A new check can go once the last one was missed.
    expect(startWeatherCheck(s, GUARDIAN)).not.toBeNull();
  });

  it("AC5: The POC uses a manual trigger only, with no weather or outage feed", () => {
    for (const f of ["src/data/powerOut.ts", "src/components/powerOut.tsx"]) expect(read(f)).not.toMatch(/fetch\(|XMLHttpRequest|api\.weather|noaa/i);
  });
});

/* ---------------- CC-321: the backup plan ---------------- */

describe("The outage backup plan becomes owned tasks (CC-321)", () => {
  it("AC1: Given Guardian saves a line with an owner, Then it becomes that person's care task", () => {
    const s = noon();
    const l = addBackupLine(s, GUARDIAN, { kind: "checkin", text: "Call Elder every 2 hours during an outage", owner: FAMILY })!;
    const t = s.tasks.find((x) => x.id === l.taskId)!;
    expect(t).toMatchObject({ title: "Call Elder every 2 hours during an outage", assignee: FAMILY, recurrence: "once", date: todayOf(s), backupLineId: l.id });
    expect(nextStepsFor(s, FAMILY).map((x) => x.task.id)).toContain(t.id);
    expect(keyed(s, `backup-${l.id}`)[0]).toMatchObject({ to: ["family"], link: "/app/family/power" });
    // Only Guardian fills the plan.
    expect(addBackupLine(s, FAMILY, { kind: "other", text: "x" })).toBeNull();
    expect(addBackupLine(s, ELDER, { kind: "other", text: "x" })).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    // Removing a line removes its task.
    expect(removeBackupLine(s, GUARDIAN, l.id)).toBe(true);
    expect(s.tasks.some((x) => x.id === t.id)).toBe(false);
  });

  it("AC2: Given a line has no owner, Then Guardian is asked to assign one, and the task follows the owner", () => {
    const s = noon();
    const l = addBackupLine(s, GUARDIAN, { kind: "place", text: "Go to the Sunset library: it has power" })!;
    expect(l.taskId).toBeUndefined();
    expect(unownedLines(s).map((x) => x.id)).toEqual([l.id]);
    expect(read("src/components/powerOut.tsx")).toMatch(/unownedLines\(state\)/);
    expect(setBackupOwner(s, GUARDIAN, l.id, CAREGIVER)).toBe(true);
    expect(unownedLines(s)).toHaveLength(0);
    const first = l.taskId;
    expect(s.tasks.find((t) => t.id === first)?.assignee).toBe(CAREGIVER);
    expect(setBackupOwner(s, GUARDIAN, l.id, FAMILY)).toBe(true);
    expect(s.tasks.some((t) => t.id === first)).toBe(false);
    expect(s.tasks.find((t) => t.id === l.taskId)?.assignee).toBe(FAMILY);
    expect(setBackupOwner(s, GUARDIAN, l.id, undefined)).toBe(true);
    expect(l.taskId).toBeUndefined();
  });

  it("AC3: Given a line names equipment, Then the task title follows Elder's names choice, and others see \"Check the backup power\"", () => {
    const s = noon();
    const item = addPowerItem(s, GUARDIAN, { name: "Oxygen concentrator", kind: "power" })!;
    const l = addBackupLine(s, GUARDIAN, { kind: "battery", text: "Charge the spare oxygen battery", owner: FAMILY, itemId: item.id })!;
    const t = s.tasks.find((x) => x.id === l.taskId)!;
    // Stored masked, so every other list (and the export) is safe.
    expect(t.title).toBe(MASKED_TASK);
    expect(MASKED_TASK).toBe("Check the backup power");
    expect(taskTitleFor(s, GUARDIAN, t)).toBe("Charge the spare oxygen battery");
    expect(taskTitleFor(s, FAMILY, t)).toBe(MASKED_TASK);
    expect(backupFor(s, FAMILY)?.[0].text).toBe(MASKED_TASK);
    setEquipmentNamesTo(s, ELDER, [GUARDIAN, FAMILY]);
    expect(taskTitleFor(s, FAMILY, t)).toBe("Charge the spare oxygen battery");
    // A line about something that isn't on the list is refused.
    expect(addBackupLine(s, GUARDIAN, { kind: "battery", text: "x", itemId: "nope" })).toBeNull();
    expect(read("src/components/visitNotes.tsx")).toContain("taskTitleFor(state, me, x.task)");
  });

  it("AC4: Given an owner is picked, Then the list offers Guardian, family and caregivers only, within what their role can do", () => {
    const s = noon();
    expect(backupOwners(s).map((m) => m.id).sort()).toEqual([CAREGIVER, FAMILY, GUARDIAN].sort());
    expect(addBackupLine(s, GUARDIAN, { kind: "other", text: "Fill the cooler", owner: ELDER })).toBeNull();
    s.members.find((m) => m.id === FAMILY)!.status = "revoked";
    expect(backupOwners(s).map((m) => m.id)).not.toContain(FAMILY);
    expect(addBackupLine(s, GUARDIAN, { kind: "other", text: "Fill the cooler", owner: FAMILY })).toBeNull();
  });
});

/* ---------------- The demo scenario ---------------- */

describe("The Safe Word & Power-Out demo (dummy profiles)", () => {
  it("loads a made-up word, two earlier checks, two items and a plan with one line nobody has yet", () => {
    const s = noon();
    loadSafeWordPowerDemo(s, "demo-file");
    evaluate(s);
    expect(s.demoScenario).toBe("safe-word-power");
    expect(s.safeWord).toMatchObject({ fileId: "demo-file", people: [GUARDIAN, FAMILY] });
    expect(matchesSafeWord(s, DEMO_WORD)).toBe(true);
    expect(everywhere(s)).not.toContain(DEMO_WORD);
    expect(callCheckLog(s, GUARDIAN)).toHaveLength(2);
    expect(s.power!.items).toHaveLength(2);
    expect(unownedLines(s)).toHaveLength(1);
    expect(powerShows(s, FAMILY)).toBe(true);
    expect(lastAudit(s).resource).toMatch(/dummy profiles/);
    // The next check is the third this week, so Guardian gets the calm note.
    startCallCheck(s, ELDER, FAMILY);
    expect(keyed(s, "callcheck-talk-")).toHaveLength(1);
    // Loading it twice doesn't double anything.
    loadSafeWordPowerDemo(s, "demo-file");
    expect(s.tasks.filter((t) => t.backupLineId?.startsWith("demo39-"))).toHaveLength(2);
    expect(s.callChecks!.filter((c) => c.id.startsWith("demo39-"))).toHaveLength(2);
  });
});
