// Sprint 61 data rules, on the clearly labelled dummy profiles only: care words (CC-490) and the words matched in a note
// (CC-489), links to a task or an appointment (CC-563, CC-564), and My notes with sharing a copy (CC-567, CC-568).
import { describe, it, expect, afterEach } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock } from "../data/selectors";
import { can, MATRIX } from "../data/policy";
import { minutesOfDay, toMin } from "../lib/time";
import { cancelHelp } from "../data/help";
import { stopSharing } from "../data/apptPrivacy";
import { phiHint } from "../data/everyday";
import { search } from "../data/search";
import { leaveCircle, removeMember } from "../data/circleExit";
import { DEMO_WORD, setSafeWord } from "../data/safeWord";
import * as cw from "../data/careWords";
import * as il from "../data/itemLinks";
import * as pn from "../data/privateNotes";
import { parseItemPath, rememberOpen, takeOpen } from "../lib/itemLink";
import type { State } from "../data/types";

const noon = () => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const joined = (text: string) => cw.splitCareWords(text).map((p) => p.text).join("");
const words = (text: string) => cw.splitCareWords(text).filter((p) => p.word).map((p) => p.text);
const auditText = (s: State) => s.audit.map((a) => a.resource).join("\n");

describe("CC-490: the care words list", () => {
  it("has about 30 words, A to Z, each with one plain, general line", () => {
    expect(cw.CARE_WORDS.length).toBeGreaterThanOrEqual(28);
    expect(cw.CARE_WORDS.length).toBeLessThanOrEqual(34);
    const terms = cw.CARE_WORDS.map((w) => w.term);
    expect(new Set(terms.map((t) => t.toLowerCase())).size).toBe(terms.length);
    expect(cw.searchCareWords("").map((w) => w.term)).toEqual([...terms].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
    for (const w of cw.CARE_WORDS) {
      expect(w.meaning, w.term).toMatch(/^[A-Z][^\n]*\.$/);
      expect(w.meaning.length, w.term).toBeLessThanOrEqual(90);
    }
  });

  it("gives meanings only, never advice or anything about a dose", () => {
    for (const w of cw.CARE_WORDS) {
      expect(w.meaning, w.term).not.toMatch(/\b(should|must|take|give|stop|start|mg|mcg|dose|doses|try|call 911)\b/i);
      expect(cw.meaningLine(w).endsWith(cw.ASK_CARE_TEAM)).toBe(true);
    }
    expect(cw.ASK_CARE_TEAM).toBe("Ask the care team about Elder's own care.");
    expect(cw.careWord("prn")?.meaning).toBe("As needed.");
    expect(cw.careWord("BID")?.meaning).toBe("Twice a day.");
    expect(cw.careWord("adl")?.meaning).toBe("Everyday activities, like bathing, dressing and eating.");
    for (const t of ["Vitals", "Hospice", "Respite care"]) expect(cw.careWord(t), t).toBeTruthy();
  });

  it("narrows the list as you type, by the word or what its letters stand for", () => {
    expect(cw.searchCareWords("resp").map((w) => w.term)).toEqual(["Respite care"]);
    expect(cw.searchCareWords("  RESP ").map((w) => w.term)).toEqual(["Respite care"]);
    expect(cw.searchCareWords("as needed").map((w) => w.term)).toEqual(["PRN"]);
    expect(cw.searchCareWords("care").length).toBeGreaterThan(2);
    expect(cw.searchCareWords("zzzz")).toEqual([]);
  });

  it("says how many words show, and what to do when none match", () => {
    expect(cw.resultsLine(31, "")).toBe("31 care words, A to Z");
    expect(cw.resultsLine(1, "resp")).toBe("1 care word matches");
    expect(cw.resultsLine(4, "care")).toBe("4 care words match");
    expect(cw.resultsLine(0, "zzzz")).toBe("No care word matches. Try a shorter word.");
    expect(cw.NO_MATCH).toBe("No care word matches. Try a shorter word.");
  });
});

describe("CC-489: care words in a note", () => {
  it("finds listed words in any case, and gives the text back exactly as written", () => {
    const t = "Dummy profile note: the PRN list and the bid sheet are by the phone.";
    expect(words(t)).toEqual(["PRN", "bid"]);
    expect(joined(t)).toBe(t);
    expect(cw.splitCareWords(t).find((p) => p.text === "bid")?.word?.term).toBe("BID");
  });

  it("matches whole words only: a word joined to letters, digits, a dash or an underscore stays plain", () => {
    for (const t of ["PRNs are on the list", "pre-BID", "bidding today", "bid_1", "ADL2", "hospices"]) expect(words(t), t).toEqual([]);
    expect(words("(PRN), ADL; vitals!")).toEqual(["PRN", "ADL", "vitals"]);
  });

  it("prefers the longer listed phrase and reads spaces and line breaks inside it", () => {
    expect(words("Respite care on Friday")).toEqual(["Respite care"]);
    expect(words("Her blood\npressure check")).toEqual(["blood\npressure"]);
    expect(words("A follow-up on Monday")).toEqual(["follow-up"]);
    expect(joined("Her blood\npressure check")).toBe("Her blood\npressure check");
  });

  it("leaves text with no listed word as one plain piece, and an empty text as empty", () => {
    expect(cw.splitCareWords("We walked around the lake.")).toEqual([{ text: "We walked around the lake." }]);
    expect(cw.hasCareWords("We walked around the lake.")).toBe(false);
    expect(cw.hasCareWords("Hospice nurse came by.")).toBe(true);
    expect(joined("")).toBe("");
  });
});

describe("CC-563, CC-564: the shape of a link", () => {
  it("carries the item's id and nothing else, and reads back only what we make", () => {
    expect(il.itemPath("task", "help-ride")).toBe("/app/open/task/help-ride");
    expect(parseItemPath("/app/open/appt/appt-abc_1")).toEqual({ kind: "appt", id: "appt-abc_1" });
    for (const bad of ["/app/open/note/x", "/app/open/task/", "/app/open/task/a/b", "/app/open/task/..", "/app/open/task/a%2Fb",
      "/app/open/task/a?x=1", `/app/open/task/${"a".repeat(81)}`, "https://example.com/app/open/task/x", "/app/opens/task/x"]) {
      expect(parseItemPath(bad), bad).toBeNull();
    }
  });

  it("finds links in chat text: this app's own address, a bare path or a hash path; others stay plain text", () => {
    const origin = "http://localhost:4173";
    const text = `Can someone take this? ${origin}/#/app/open/task/help-ride and #/app/open/appt/appt-1 and /app/open/task/help-ride again`;
    expect(il.findItemLinks(text, origin)).toEqual([{ kind: "task", id: "help-ride" }, { kind: "appt", id: "appt-1" }]);
    expect(il.findItemLinks("https://evil.example/#/app/open/task/help-ride", origin)).toEqual([]);
    expect(il.findItemLinks("https://evil.example/#/app/open/task/help-ride")).toEqual([]);
    expect(il.findItemLinks("/app/open/task/a /app/open/task/b /app/open/task/c /app/open/task/d")).toHaveLength(il.MAX_CARDS);
    expect(il.findItemLinks("/app/open/note/x and /app/open/task/x/y")).toEqual([]);
  });
});

describe("CC-563, CC-564: who sees a linked item", () => {
  it("shows a task's title only to someone who may see it by the Help board's own rule", () => {
    const s = noon();
    expect(il.resolveItem(s, GUARDIAN, "task", "help-company")?.title).toBe("Company");
    expect(il.resolveItem(s, FAMILY, "task", "help-company")?.title).toBe("Company");
    expect(il.resolveItem(s, ELDER, "task", "help-company")).toBeTruthy();
    expect(il.resolveItem(s, CAREGIVER, "task", "help-company")).toBeNull();
    expect(il.resolveItem(s, GUARDIAN, "task", "no-such-task")).toBeNull();
    expect(il.resolveItem(s, GUARDIAN, "note", "help-company")).toBeNull();
    expect(il.resolveItem(s, GUARDIAN, "task", "../help-company")).toBeNull();
    cancelHelp(s, GUARDIAN, "help-company");
    expect(il.resolveItem(s, GUARDIAN, "task", "help-company")).toBeNull();
  });

  it("keeps an appointment Elder keeps private hers, and shows others by the appointments rule", () => {
    const s = noon();
    const a = s.appointments[0];
    expect(il.resolveItem(s, FAMILY, "appt", a.id)?.title).toBe(a.title);
    a.elderPrivate = true;
    expect(il.resolveItem(s, FAMILY, "appt", a.id)).toBeNull();
    expect(il.resolveItem(s, GUARDIAN, "appt", a.id)).toBeNull();
    expect(il.resolveItem(s, ELDER, "appt", a.id)?.title).toBe(a.title);
  });

  it("logs an open and a refusal without the title or the id", () => {
    const s = noon();
    expect(il.openItem(s, GUARDIAN, "task", "help-company")).toBeTruthy();
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "viewed", resource: "a Help board task from a shared link" });
    expect(il.openItem(s, CAREGIVER, "task", "help-company")).toBeNull();
    expect(lastAudit(s)).toMatchObject({ actorId: CAREGIVER, action: "denied", resource: "open a shared link" });
    expect(il.openItem(s, CAREGIVER, "task", "bad/id")).toBeNull();
    expect(auditText(s)).not.toMatch(/Company|help-company|Sit with Mom/);
    expect(il.NO_ACCESS).toBe("You don't have access to this");
  });

  it("copies a link with only the id, for someone who can see the item, and refuses anyone else", () => {
    const s = noon();
    expect(il.copyItem(s, GUARDIAN, "task", "help-company")).toBe("/app/open/task/help-company");
    expect(lastAudit(s)).toMatchObject({ action: "created", resource: "a link to a Help board task" });
    expect(il.copyItem(s, CAREGIVER, "task", "help-company")).toBeNull();
    expect(lastAudit(s)).toMatchObject({ action: "denied", resource: "copy a link to an item" });
  });

  it("gives a chat card with the title to a reader who can see the item, and none to anyone else", () => {
    const s = noon();
    const text = "Can someone take this? /app/open/task/help-company";
    expect(il.linkCards(s, GUARDIAN, text).map((c) => c.title)).toEqual(["Company"]);
    expect(il.linkCards(s, FAMILY, text).map((c) => c.title)).toEqual(["Company"]);
    expect(il.linkCards(s, CAREGIVER, text)).toEqual([]);
  });
});

describe("CC-564 AC2: signed out, sign in first, then on to the item", () => {
  const store = new Map<string, string>();
  const shim = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
  afterEach(() => { store.clear(); delete (globalThis as { sessionStorage?: unknown }).sessionStorage; });

  it("remembers only a valid item path, once, for 30 minutes, and opens it in the signed-in person's app", () => {
    (globalThis as { sessionStorage?: unknown }).sessionStorage = shim;
    const t = 1_800_000_000_000;
    rememberOpen("/app/open/task/help-ride", t);
    expect(takeOpen("family", t + 60_000)).toBe("/app/family/item/task/help-ride");
    expect(takeOpen("family", t + 60_000)).toBeNull();
    rememberOpen("/app/guardian/settings", t);
    expect(takeOpen("guardian", t)).toBeNull();
    rememberOpen("/app/open/appt/a1", t);
    expect(takeOpen("guardian", t + 31 * 60_000)).toBeNull();
    store.set("cc-open-after-sign-in", JSON.stringify({ path: "/app/open/task/../../x", at: t }));
    expect(takeOpen("guardian", t)).toBeNull();
    store.set("cc-open-after-sign-in", "not json");
    expect(takeOpen("guardian", t)).toBeNull();
  });

  it("goes home when there's no storage at all", () => {
    rememberOpen("/app/open/task/help-ride");
    expect(takeOpen("guardian")).toBeNull();
  });
});

describe("CC-567: My notes", () => {
  it("is a rule of its own: every member may read and write their own", () => {
    expect(MATRIX.privateNotes).toEqual({ read: ["elder", "guardian", "family", "pro"], write: ["elder", "guardian", "family", "pro"] });
    const s = noon();
    for (const id of [ELDER, GUARDIAN, FAMILY, CAREGIVER]) expect(can(s, id, "write", "privateNotes"), id).toBe(true);
    expect(pn.ONLY_YOU).toBe("Only you can see this");
    expect(pn.EMPTY).toBe("Jot something down. Only you will see it.");
  });

  it("shows a note to its author only; anyone else, Elder included, is refused as if it weren't there", () => {
    const s = noon();
    const n = pn.addNote(s, GUARDIAN, "  Dummy profile note: ask about the porch rail.  ")!;
    expect(n.text).toBe("Dummy profile note: ask about the porch rail.");
    expect(pn.myNotes(s, GUARDIAN).map((x) => x.id)).toEqual([n.id]);
    for (const other of [ELDER, FAMILY, CAREGIVER]) {
      expect(pn.myNotes(s, other), other).toEqual([]);
      expect(pn.openNote(s, other, n.id), other).toBeNull();
      expect(lastAudit(s)).toMatchObject({ actorId: other, action: "denied", resource: "open a private note" });
    }
    expect(pn.openNote(s, GUARDIAN, n.id)?.id).toBe(n.id);
    expect(pn.openNote(s, GUARDIAN, "pn-none")).toBeNull();
  });

  it("lets only the author change or delete a note, and logs each step without the words", () => {
    const s = noon();
    const n = pn.addNote(s, FAMILY, "Dummy profile note: bring the photo album.")!;
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "created", resource: "a private note" });
    expect(pn.editNote(s, GUARDIAN, n.id, "changed")).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "change a private note" });
    expect(pn.deleteNote(s, ELDER, n.id)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "denied", resource: "delete a private note" });
    expect(pn.editNote(s, FAMILY, n.id, "Dummy profile note: bring the big photo album.")).toBe(true);
    expect(pn.myNotes(s, FAMILY)[0]).toMatchObject({ text: "Dummy profile note: bring the big photo album.", updatedAt: expect.any(String) });
    expect(lastAudit(s)).toMatchObject({ action: "updated", resource: "a private note" });
    expect(pn.editNote(s, FAMILY, n.id, "   ")).toBe(false);
    expect(pn.deleteNote(s, FAMILY, n.id)).toBe(true);
    expect(lastAudit(s)).toMatchObject({ action: "removed", resource: "a private note" });
    expect(pn.myNotes(s, FAMILY)).toEqual([]);
    expect(auditText(s)).not.toMatch(/photo album/);
    expect(pn.addNote(s, FAMILY, "   ")).toBeNull();
  });

  it("keeps the words out of search, for the author too", () => {
    const s = noon();
    pn.addNote(s, GUARDIAN, "Dummy profile note: zebra crossing idea.");
    for (const id of [GUARDIAN, FAMILY, ELDER]) expect(search(s, id, "zebra"), id).toEqual([]);
  });

  it("deletes a member's private notes when they leave or are removed, and keeps everyone else's", () => {
    const s = noon();
    s.chat.pros = [...s.chat.pros, CAREGIVER];
    pn.addNote(s, FAMILY, "Dummy profile note: family.");
    pn.addNote(s, CAREGIVER, "Dummy profile note: caregiver.");
    pn.addNote(s, GUARDIAN, "Dummy profile note: guardian.");
    expect(removeMember(s, GUARDIAN, FAMILY)).toBeTruthy();
    expect((s.privateNotes ?? []).map((n) => n.by).sort()).toEqual([CAREGIVER, GUARDIAN].sort());
    expect(leaveCircle(s, CAREGIVER)).toBeTruthy();
    expect((s.privateNotes ?? []).map((n) => n.by)).toEqual([GUARDIAN]);
    expect(auditText(s)).toContain("private notes of a member who is no longer in the circle");
    expect(auditText(s)).not.toMatch(/Dummy profile note/);
    expect(pn.dropNotesOf(s, FAMILY)).toBe(0);
  });
});

describe("CC-568: sharing a private note with the circle", () => {
  it("posts a copy to the family chat through the chat's own path and marks the day; the note stays private", () => {
    const s = noon();
    const n = pn.addNote(s, GUARDIAN, "Dummy profile note: the spare blanket is in the hall closet.")!;
    const before = s.chat.messages.length;
    expect(pn.cantShare(s, GUARDIAN, n)).toBeNull();
    expect(pn.shareNote(s, GUARDIAN, n.id)).toBe(true);
    expect(s.chat.messages).toHaveLength(before + 1);
    expect(s.chat.messages[s.chat.messages.length - 1]).toMatchObject({ by: GUARDIAN, text: n.text });
    // The demo clock follows the real one, so allow the millisecond or two that passed since the share.
    expect(Math.abs(Date.parse(pn.myNotes(s, GUARDIAN)[0].sharedAt ?? "") - clock(s).getTime())).toBeLessThan(1000);
    expect(pn.sharedLine(pn.myNotes(s, GUARDIAN)[0])).toMatch(/^Shared on [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
    expect(lastAudit(s)).toMatchObject({ action: "created", resource: "a copy of a private note in the family chat" });
    for (const other of [ELDER, FAMILY]) expect(pn.myNotes(s, other)).toEqual([]);
  });

  it("lets only the author share, and posts nothing otherwise", () => {
    const s = noon();
    const n = pn.addNote(s, GUARDIAN, "Dummy profile note: hello.")!;
    const before = s.chat.messages.length;
    expect(pn.shareNote(s, FAMILY, n.id)).toBe(false);
    expect(pn.cantShare(s, FAMILY, n)).toMatch(/Only the person who wrote/);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "denied", resource: "share a private note" });
    expect(s.chat.messages).toHaveLength(before);
  });

  it("follows the chat's rules: who is in the chat, Elder's sharing choices and the family safe word", () => {
    const s = noon();
    const cg = pn.addNote(s, CAREGIVER, "Dummy profile note: from the caregiver.")!;
    const before = s.chat.messages.length;
    expect(pn.cantShare(s, CAREGIVER, cg)).toMatch(/family chat/);
    expect(pn.shareNote(s, CAREGIVER, cg.id)).toBe(false);
    expect(pn.myNotes(s, CAREGIVER)[0].sharedAt).toBeUndefined();

    const fam = pn.addNote(s, FAMILY, "Dummy profile note: from the family.")!;
    expect(stopSharing(s, ELDER, FAMILY, "chat")).toBe(true);
    expect(pn.cantShare(s, FAMILY, fam)).toMatch(/family chat/);
    expect(pn.shareNote(s, FAMILY, fam.id)).toBe(false);

    setSafeWord(s, ELDER, DEMO_WORD, "file-1", [GUARDIAN]);
    const word = pn.addNote(s, GUARDIAN, `Dummy profile note: the word is ${DEMO_WORD}.`)!;
    expect(pn.cantShare(s, GUARDIAN, word)).toMatch(/safe word/);
    expect(pn.shareNote(s, GUARDIAN, word.id)).toBe(false);
    expect(s.chat.messages).toHaveLength(before);
  });

  it("runs the same health-word check as any chat message before sharing", () => {
    const s = noon();
    expect(phiHint(s, "Dummy profile note: her blood pressure was up today.").length).toBeGreaterThan(0);
    expect(phiHint(s, "Dummy profile note: the spare blanket is in the hall closet.")).toEqual([]);
  });
});
