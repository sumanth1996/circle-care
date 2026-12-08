import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { can } from "../data/policy";
import { verifyChain } from "../data/audit";
import { STATE_CLASSIFICATION } from "../data/classification";
import { activePlan, startPlan } from "../data/comingHome";
import { postHelp, helpCandidates } from "../data/help";
import { safeWordCandidates } from "../data/safeWord";
import {
  ASK_LINE, NOT_ON_LIST, TAG, TAG_DAYS, addDischargeMed, applyChanges, canSeeDischarge, changedAfterHospital, changesToConfirm, compareLists, removeDischargeMed,
} from "../data/medChanges";
import {
  NOTICE, SIGNS_MAX, URGENT_TITLE, answerSign, answersOn, asking, elderSigns, lastAskDay, seeSignsNotice, setSigns, signsWaiting,
} from "../data/warningSigns";
import {
  NOT_STORED, advanceCareFor, approveCardLine, cardLine, cardProposal, cardShows, confirmAdvanceCare, declineCardLine, needsConfirm, proposeCardLine,
  saveAdvanceCare, setCardLine,
} from "../data/advanceCare";
import {
  addTextMember, approveTextInvite, declineTextInvite, inviteFor, invitesForElder, receiveText, removeTextMember, requestLine, sendText, textMembers, threadFor,
  welcomeText,
} from "../data/textMembers";
import { loadNothingLeftBehindDemo } from "../data/nothingLeftBehind";
import { PROMPTS, promptsWaiting } from "../pages/elder/homeStack";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { State } from "../data/types";

// Sprint 45 "Nothing Left Behind" (CC-215, CC-216, CC-220, CC-223 – CC-225), on dummy profiles only.
// Times are pinned to noon unless a test says otherwise.

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const at = (s: State, time: string) => { s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s)); };
const later = (s: State, minutes: number) => { s.clockOffsetMin += minutes; evaluate(s); };
const noon = () => { const s = seed(); at(s, "12:00"); evaluate(s); return s; };
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const today = (s: State) => ymd(clock(s));
/** A plan whose coming-home day is today. */
const withPlan = () => { const s = noon(); const p = startPlan(s, GUARDIAN, today(s))!; return { s, p }; };
const demo = () => { const s = noon(); loadNothingLeftBehindDemo(s); evaluate(s); return s; };
const sam = "demo45-sam";
const jordan = "demo45-jordan";

/* ---------------- CC-215: hospital medicine list ---------------- */

describe("CC-215: the hospital medicine list next to Elder's", () => {
  it("AC1: Guardian types the list; caregivers and family can't add to it or see it", () => {
    const { s, p } = withPlan();
    expect(addDischargeMed(s, GUARDIAN, p.id, { name: "Furosemide", strength: "20 mg", dose: "1 tablet", times: ["08:00"], status: "take" })).not.toBeNull();
    expect(addDischargeMed(s, CAREGIVER, p.id, { name: "X", strength: "", dose: "", times: [], status: "take" })).toBeNull();
    expect(addDischargeMed(s, FAMILY, p.id, { name: "X", strength: "", dose: "", times: [], status: "take" })).toBeNull();
    expect(canSeeDischarge(s, GUARDIAN)).toBe(true);
    expect(canSeeDischarge(s, ELDER)).toBe(true);
    expect(canSeeDischarge(s, CAREGIVER)).toBe(false);
    expect(canSeeDischarge(s, FAMILY)).toBe(false);
    expect(p.discharge!.meds).toHaveLength(1);
    expect(removeDischargeMed(s, GUARDIAN, p.id, p.discharge!.meds[0].id)).toBe(true);
    expect(p.discharge!.meds).toHaveLength(0);
  });

  it("AC2: each line is labelled New, Dose changed, Stopped or Same, and Elder's medicine missing from the list is flagged, never stopped", () => {
    const s = demo();
    const lines = compareLists(s, activePlan(s)!);
    const by = Object.fromEntries(lines.map((l) => [l.name, l.kind]));
    expect(by).toEqual({ Furosemide: "new", Metformin: "dose", Atorvastatin: "stopped", "Vitamin D3": "notOnList", Lisinopril: "same" });
    const vit = lines.find((l) => l.name === "Vitamin D3")!;
    expect(vit.key).toBeUndefined();
    expect(NOT_ON_LIST).toBe("Not on hospital list");
    expect(ASK_LINE).toBe("Questions? Ask the pharmacist or doctor.");
    expect(changesToConfirm(s, activePlan(s)!).map((l) => l.kind)).toEqual(["new", "dose", "stopped"]);
  });

  it("AC3: nothing changes until someone confirms, and only the lines picked change", () => {
    const s = demo();
    const p = activePlan(s)!;
    const before = JSON.stringify(s.meds);
    expect(JSON.stringify(s.meds)).toBe(before);
    const keys = changesToConfirm(s, p).filter((l) => l.kind !== "stopped").map((l) => l.key!);
    const applied = applyChanges(s, GUARDIAN, p.id, keys)!;
    expect(applied.map((c) => c.kind).sort()).toEqual(["dose", "new"]);
    const fur = s.meds.find((m) => m.name === "Furosemide")!;
    expect(fur.times).toEqual(["08:00"]);
    expect(fur.afterHospital?.change).toBe("new");
    expect(s.meds.find((m) => m.name === "Metformin")!.times).toEqual(["08:00"]);
    expect(s.meds.find((m) => m.name === "Atorvastatin")!.stopped).toBeFalsy();
    expect(s.meds.find((m) => m.name === "Vitamin D3")!.stopped).toBeFalsy();
    expect(p.discharge!.confirmedBy).toBe(GUARDIAN);
    expect(p.discharge!.confirmedAt).toBeTruthy();
    expect(lastAudit(s).action).toBe("approved");
    expect(lastAudit(s).resource).toContain("hospital medicine list (2 changes confirmed)");
    // Once confirmed, the list is kept as it was.
    expect(applyChanges(s, GUARDIAN, p.id, keys)).toBeNull();
    expect(addDischargeMed(s, GUARDIAN, p.id, { name: "Y", strength: "", dose: "", times: ["08:00"], status: "take" })).toBeNull();
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("AC3: a stopped line moves the medicine to the Stopped list with the hospital as the reason", () => {
    const s = demo();
    const p = activePlan(s)!;
    applyChanges(s, ELDER, p.id, changesToConfirm(s, p).map((l) => l.key!));
    const ator = s.meds.find((m) => m.name === "Atorvastatin")!;
    expect(ator.stopped).toBeTruthy();
    expect(JSON.stringify(ator)).toContain("On the hospital list to stop");
  });

  it("AC4: changed medicines show \"Changed after hospital\" for 14 days", () => {
    const s = demo();
    const p = activePlan(s)!;
    applyChanges(s, GUARDIAN, p.id, changesToConfirm(s, p).map((l) => l.key!));
    const met = s.meds.find((m) => m.name === "Metformin")!;
    const lis = s.meds.find((m) => m.name === "Lisinopril")!;
    expect(TAG).toBe("Changed after hospital");
    expect(changedAfterHospital(s, met)).toBe(true);
    expect(changedAfterHospital(s, lis)).toBe(false);
    later(s, (TAG_DAYS - 1) * 1440);
    expect(changedAfterHospital(s, met)).toBe(true);
    later(s, 2 * 1440);
    expect(changedAfterHospital(s, met)).toBe(false);
  });
});

/* ---------------- CC-216: warning signs ---------------- */

describe("CC-216: warning signs to watch for", () => {
  const signsPlan = () => {
    const { s, p } = withPlan();
    expect(setSigns(s, GUARDIAN, p.id, { items: ["Fever (demo)", "Swelling (demo)", ""], officeName: "Office (demo)", officePhone: "+1 (415) 555-0130" })).toBe(true);
    return { s, p };
  };

  it("AC1: Guardian lists up to 5 signs and the office number; nobody else can", () => {
    const { s, p } = signsPlan();
    expect(p.signs!.items.map((i) => i.text)).toEqual(["Fever (demo)", "Swelling (demo)"]);
    expect(setSigns(s, GUARDIAN, p.id, { items: ["a", "b", "c", "d", "e", "f", "g"], officeName: "", officePhone: "555-0130" })).toBe(true);
    expect(p.signs!.items).toHaveLength(SIGNS_MAX);
    expect(setSigns(s, CAREGIVER, p.id, { items: ["x"], officeName: "", officePhone: "555-0130" })).toBe(false);
    expect(setSigns(s, ELDER, p.id, { items: ["x"], officeName: "", officePhone: "555-0130" })).toBe(false);
    expect(setSigns(s, GUARDIAN, p.id, { items: ["x"], officeName: "", officePhone: "" })).toBe(false);
  });

  it("AC2: Elder is asked each day for 30 days, and told first that a Yes goes to Guardian", () => {
    const { s, p } = signsPlan();
    expect(asking(s, p)).toBe(true);
    const v = elderSigns(s)!;
    expect(v.noticeSeen).toBe(false);
    expect(NOTICE).toBe("If you answer Yes, Guardian is told straight away.");
    expect(signsWaiting(s)).toBe(true);
    expect(promptsWaiting(s)).toContain("signs");
    expect(seeSignsNotice(s, GUARDIAN)).toBe(false);
    expect(seeSignsNotice(s, ELDER)).toBe(true);
    expect(lastAskDay(p)).toBe(ymd(addDays(clock(s), 29)));
    later(s, 30 * 1440);
    expect(asking(s, p)).toBe(false);
    expect(elderSigns(s)).toBeNull();
  });

  it("AC3: a Yes tells Guardian at once with the office number; the lock-screen title names nothing", () => {
    const { s, p } = signsPlan();
    seeSignsNotice(s, ELDER);
    const fever = p.signs!.items[0];
    expect(answerSign(s, ELDER, fever.id, "yes")).toBe(true);
    const a = keyed(s, `sign-yes-${p.id}`);
    expect(a).toHaveLength(1);
    expect(a[0].to).toEqual(["guardian"]);
    expect(a[0].urgent).toBe(true);
    expect(a[0].title).toBe(URGENT_TITLE);
    expect(a[0].title).not.toContain("Fever");
    expect(a[0].detail).toContain("555-0130");
    // Answering Yes again the same day doesn't tell her twice.
    answerSign(s, ELDER, fever.id, "yes");
    expect(keyed(s, `sign-yes-${p.id}`)).toHaveLength(1);
  });

  it("AC3: only Elder answers, and only Elder and Guardian see the answers", () => {
    const { s, p } = signsPlan();
    const id = p.signs!.items[0].id;
    expect(answerSign(s, GUARDIAN, id, "no")).toBe(false);
    expect(answerSign(s, CAREGIVER, id, "no")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    answerSign(s, ELDER, id, "no");
    expect(answersOn(p, todayOf(s))).toHaveLength(1);
    expect(can(s, CAREGIVER, "read", "warningSigns")).toBe(false);
    expect(can(s, FAMILY, "read", "warningSigns")).toBe(false);
    expect(can(s, GUARDIAN, "read", "warningSigns")).toBe(true);
  });

  it("AC4: no answer by 11 AM nudges the caregiver on shift, without naming a sign", () => {
    const { s, p } = signsPlan();
    at(s, "10:59"); evaluate(s);
    expect(keyed(s, "sign-nudge")).toHaveLength(0);
    const v = s.visits.find((x) => x.caregiverId === CAREGIVER && x.date === ymd(clock(s)));
    if (v) { v.checkIn = "09:00"; v.checkOut = undefined; }
    else s.visits.push({ id: "v-test", shiftId: s.shifts.find((x) => x.caregiverId === CAREGIVER)!.id, caregiverId: CAREGIVER, date: ymd(clock(s)), checkIn: "09:00" });
    later(s, 2);
    const n = keyed(s, `sign-nudge-${p.id}`);
    expect(n).toHaveLength(1);
    expect(n[0].to).toEqual(["caregiver"]);
    for (const it of p.signs!.items) expect(JSON.stringify(n[0])).not.toContain(it.text);
    later(s, 60);
    expect(keyed(s, `sign-nudge-${p.id}`)).toHaveLength(1);
  });
});

/* ---------------- CC-220: advance-care papers ---------------- */

describe("CC-220: where Elder's advance-care papers are", () => {
  it("AC1: Elder or Guardian records whether there are papers, where and who to call; nobody else sees it", () => {
    const s = noon();
    expect(saveAdvanceCare(s, GUARDIAN, { hasPapers: "yes", where: "Blue folder (demo)", agentName: "Legal guardian", agentPhone: "555-0177" })).toBe(true);
    expect(advanceCareFor(s, ELDER)?.where).toBe("Blue folder (demo)");
    expect(advanceCareFor(s, CAREGIVER)).toBeUndefined();
    expect(advanceCareFor(s, FAMILY)).toBeUndefined();
    expect(saveAdvanceCare(s, FAMILY, { hasPapers: "no", where: "", agentName: "", agentPhone: "" })).toBe(false);
    expect(saveAdvanceCare(s, CAREGIVER, { hasPapers: "no", where: "", agentName: "", agentPhone: "" })).toBe(false);
    expect(NOT_STORED).toContain("doesn't keep the papers");
  });

  it("AC2: the card line appears only after Elder approves, and says only that papers exist and who to call", () => {
    const s = noon();
    saveAdvanceCare(s, GUARDIAN, { hasPapers: "yes", where: "Blue folder (demo)", agentName: "Legal guardian", agentPhone: "555-0177" });
    expect(proposeCardLine(s, GUARDIAN)).toBe(true);
    expect(cardShows(s)).toBe(false);
    expect(promptsWaiting(s)).toContain("advanceLine");
    expect(approveCardLine(s, GUARDIAN)).toBe(false);
    expect(approveCardLine(s, ELDER)).toBe(true);
    expect(cardShows(s)).toBe(true);
    expect(cardProposal(s)).toBeUndefined();
    expect(cardLine(s)).toBe("Advance-care papers: yes, call Guardian");
    expect(cardLine(s)).not.toContain("Blue folder");
    // Only Elder turns it off, and Guardian can't change the setting directly.
    expect(setCardLine(s, GUARDIAN, false)).toBe(false);
    expect(setCardLine(s, ELDER, false)).toBe(true);
    expect(cardShows(s)).toBe(false);
  });

  it("AC2: Elder can say no, and then nothing changes", () => {
    const s = noon();
    saveAdvanceCare(s, GUARDIAN, { hasPapers: "yes", where: "", agentName: "", agentPhone: "" });
    proposeCardLine(s, GUARDIAN);
    expect(declineCardLine(s, ELDER)).toBe(true);
    expect(cardShows(s)).toBe(false);
  });

  it("AC3: once a year, Guardian is asked once whether it's still right; Still right starts the year again", () => {
    const s = demo();
    expect(needsConfirm(s)).toBe(true);
    const asked = keyed(s, "advance-confirm");
    expect(asked).toHaveLength(1);
    later(s, 1440);
    expect(keyed(s, "advance-confirm")).toHaveLength(1);
    expect(confirmAdvanceCare(s, GUARDIAN)).toBe(true);
    expect(needsConfirm(s)).toBe(false);
  });
});

/* ---------------- CC-223 – CC-225: family by text ---------------- */

describe("CC-223: adding family by text", () => {
  it("AC1: Guardian adds someone; nothing is sent until Elder approves", () => {
    const s = noon();
    const m = addTextMember(s, GUARDIAN, { name: "Pat Demo", phone: "+1 (415) 555-0199", relation: "Neighbor" })!;
    expect(m.textOnly).toBe(true);
    expect(m.status).toBe("pending");
    expect(threadFor(s, m.id)).toHaveLength(0);
    expect(invitesForElder(s)).toHaveLength(1);
    expect(promptsWaiting(s)).toContain("textInvite");
    expect(addTextMember(s, FAMILY, { name: "X", phone: "+1 415 555 0198", relation: "Friend" })).toBeNull();
    const inv = inviteFor(s, m.id)!;
    expect(approveTextInvite(s, GUARDIAN, inv.id)).toBe(false);
    expect(approveTextInvite(s, ELDER, inv.id)).toBe(true);
    const t = threadFor(s, m.id);
    expect(t).toHaveLength(1);
    expect(t[0].body).toBe(welcomeText(s));
    expect(t[0].body).toContain("Circle Care");
    expect(t[0].body).toContain("Legal guardian");
    expect(t[0].body).toContain("STOP");
  });

  it("AC1: Elder says no, nothing is sent and they leave the circle", () => {
    const s = noon();
    const m = addTextMember(s, GUARDIAN, { name: "Pat Demo", phone: "+1 (415) 555-0199", relation: "Neighbor" })!;
    expect(declineTextInvite(s, ELDER, inviteFor(s, m.id)!.id)).toBe(true);
    expect(threadFor(s, m.id)).toHaveLength(0);
    expect(m.status).toBe("revoked");
  });

  it("AC2: YES joins and keeps the consent in the audit log; STOP leaves and tells Guardian", () => {
    const s = noon();
    const m = addTextMember(s, GUARDIAN, { name: "Pat Demo", phone: "+1 (415) 555-0199", relation: "Neighbor" })!;
    approveTextInvite(s, ELDER, inviteFor(s, m.id)!.id);
    receiveText(s, m.id, "yes");
    expect(m.status).toBe("active");
    expect(s.audit.some((a) => a.actorId === m.id && a.resource.includes("consent given by replying YES"))).toBe(true);
    receiveText(s, m.id, "STOP");
    expect(m.status).toBe("revoked");
    expect(threadFor(s, m.id).some((t) => t.kind === "stopped")).toBe(true);
    expect(s.alerts.some((a) => a.key?.startsWith(`text-stop-${m.id}`))).toBe(true);
    const n = threadFor(s, m.id).length;
    receiveText(s, m.id, "YES");
    expect(threadFor(s, m.id).filter((t) => t.dir === "out")).toHaveLength(threadFor(s, m.id).slice(0, n).filter((t) => t.dir === "out").length);
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("AC3: an invite with no YES lapses after 7 days", () => {
    const s = noon();
    const m = addTextMember(s, GUARDIAN, { name: "Pat Demo", phone: "+1 (415) 555-0199", relation: "Neighbor" })!;
    approveTextInvite(s, ELDER, inviteFor(s, m.id)!.id);
    later(s, 6 * 1440);
    expect(m.status).toBe("pending");
    later(s, 1440 + 1);
    expect(m.status).toBe("revoked");
    expect(inviteFor(s, m.id)!.lapsedAt).toBeTruthy();
  });

  it("someone by text gets no app access: not to records, the chat, the safe word or the rota", () => {
    const s = demo();
    for (const r of ["meds", "chat", "appointments", "vitals", "warningSigns", "advanceCare"] as const) expect(can(s, sam, "read", r), r).toBe(false);
    expect(can(s, sam, "read", "help")).toBe(true);
    expect(safeWordCandidates(s).map((m) => m.id)).not.toContain(sam);
    expect(helpCandidates(s).map((m) => m.id)).toContain(sam);
    expect(removeTextMember(s, FAMILY, sam)).toBe(false);
    expect(removeTextMember(s, GUARDIAN, sam)).toBe(true);
  });
});

describe("CC-224: what texts can say, and when", () => {
  it("AC1: a text with a health detail, a link or a code is held back, and Guardian is told", () => {
    const s = demo();
    expect(sendText(s, sam, "info", "Circle Care: see www.example.com")?.held).toBe(true);
    expect(sendText(s, sam, "info", "Circle Care: your code is 482913")?.held).toBe(true);
    expect(sendText(s, sam, "info", "Circle Care: Elder's Metformin dose changed")?.held).toBe(true);
    expect(threadFor(s, sam).filter((t) => t.held)).toHaveLength(3);
    expect(keyed(s, "text-held-")).toHaveLength(3);
    expect(keyed(s, "text-held-")[0].to).toEqual(["guardian"]);
    // A phone number is fine.
    expect(sendText(s, sam, "info", "Circle Care: call Guardian at +1 (415) 555-0177")?.held).toBeFalsy();
  });

  it("AC2: an SOS texts and calls everyone by text at once, even with sharing paused", () => {
    const s = demo();
    s.settings.sharingPaused = true;
    s.sos.push({ id: "sos-test", startedAt: clock(s).toISOString(), status: "active", step: 0, via: "app" });
    evaluate(s);
    const t = threadFor(s, sam).filter((x) => x.sosId === "sos-test");
    expect(t.map((x) => x.kind).sort()).toEqual(["call", "sos"]);
    expect(t.find((x) => x.kind === "sos")!.body).toContain("555-0177");
    evaluate(s);
    expect(threadFor(s, sam).filter((x) => x.sosId === "sos-test")).toHaveLength(2);
    // Jordan hasn't joined, so gets nothing.
    expect(threadFor(s, jordan)).toHaveLength(0);
  });

  it("AC3: at most one text a day that isn't urgent, only in the daytime, none while sharing is paused", () => {
    const s = demo();
    const reqs = threadFor(s, sam).filter((t) => t.kind === "request");
    expect(reqs).toHaveLength(1);
    // A second request the same day waits for tomorrow.
    postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: ymd(addDays(clock(s), 2)), time: "09:00", audience: [sam] });
    later(s, 30);
    expect(threadFor(s, sam).filter((t) => t.kind === "request")).toHaveLength(1);
    // The evening note doesn't go out on a day they already had a text.
    at(s, "18:30"); evaluate(s);
    expect(threadFor(s, sam).filter((t) => t.kind === "recap")).toHaveLength(0);
  });

  it("AC3: the evening note at 6 PM says only whether anything needs them", () => {
    const s = noon();
    s.settings.sharingPaused = false;
    const m = addTextMember(s, GUARDIAN, { name: "Pat Demo", phone: "+1 (415) 555-0199", relation: "Neighbor" })!;
    approveTextInvite(s, ELDER, inviteFor(s, m.id)!.id);
    receiveText(s, m.id, "YES");
    at(s, "18:01"); evaluate(s);
    const recap = threadFor(s, m.id).filter((t) => t.kind === "recap");
    expect(recap).toHaveLength(1);
    expect(recap[0].body).toBe("Circle Care evening note: nothing needs you today.");
  });
});

describe("CC-225: taking a request by text", () => {
  it("AC1: the request text shows only the kind and the time", () => {
    const s = demo();
    const r = s.help!.find((x) => x.id === "demo45-ride")!;
    const t = threadFor(s, sam).find((x) => x.kind === "request")!;
    expect(t.body).toBe(`Circle Care: ${requestLine(r)}. Reply YES to take it.`);
    expect(requestLine(r)).toMatch(/^Ride, (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 10:30 AM$/);
  });

  it("AC2: YES takes it, first come first served, and DONE finishes it", () => {
    const s = demo();
    receiveText(s, sam, "Yes!");
    const r = s.help!.find((x) => x.id === "demo45-ride")!;
    expect(r.status).toBe("claimed");
    expect(r.claimedBy).toBe(sam);
    expect(threadFor(s, sam).some((t) => t.kind === "claimed")).toBe(true);
    receiveText(s, sam, "done");
    expect(r.status).toBe("done");
    expect(threadFor(s, sam).some((t) => t.kind === "done")).toBe(true);
  });

  it("AC3: a YES after someone else took it is thanked and told it's covered", () => {
    const s = demo();
    const r = s.help!.find((x) => x.id === "demo45-ride")!;
    r.audience = [sam, FAMILY];
    r.status = "claimed"; r.claimedBy = FAMILY; r.rev += 1;
    receiveText(s, sam, "YES");
    const last = threadFor(s, sam).filter((t) => t.dir === "out").pop()!;
    expect(last.kind).toBe("covered");
    expect(last.body).toContain("covered");
  });

  it("HELP explains, anything else gets the short how-to", () => {
    const s = demo();
    receiveText(s, sam, "HELP");
    expect(threadFor(s, sam).filter((t) => t.dir === "out").pop()!.kind).toBe("info");
    receiveText(s, sam, "what?");
    expect(threadFor(s, sam).filter((t) => t.dir === "out").pop()!.body).toContain("reply YES");
  });
});

/* ---------------- The demo, privacy and wiring ---------------- */

describe("Sprint 45 demo and wiring", () => {
  it("loads labelled dummy profiles only, with 555-01xx numbers", () => {
    const s = demo();
    expect(s.demoScenario).toBe("nothing-left-behind");
    expect(textMembers(s).map((m) => m.name)).toEqual(["Sam Rivera", "Jordan Lee"]);
    const phones = JSON.stringify(s).match(/555-\d{4}/g) ?? [];
    for (const p of phones) expect(p).toMatch(/^555-01\d\d$/);
    for (const it of activePlan(s)!.signs!.items) expect(it.text).toContain("(demo sign)");
  });

  it("every new field is classified", () => {
    for (const k of ["DischargeList", "DischargeMed", "WarningSigns", "SignAnswer", "AdvanceCare", "TextInvite", "TextMessage"]) expect(STATE_CLASSIFICATION, k).toHaveProperty(k);
  });

  it("Elder's home lists the three new prompts", () => {
    const ids = PROMPTS.map((p) => p.id);
    expect(ids).toContain("signs");
    expect(ids).toContain("advanceLine");
    expect(ids).toContain("textInvite");
  });

  it("the screens are routed and on the Guardian menu", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('path="advance-care"');
    expect(app).toContain('path="text-members"');
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain('"/app/guardian/advance-care"');
    expect(shell).toContain('"/app/guardian/text-members"');
    expect(read("src/components/PersonaSheet.tsx")).toContain("Load the Nothing Left Behind scenario");
    expect(read("tests/e2e/a11y.py")).toContain("/app/guardian/text-members");
  });

  it("the data inventory lists the new records", () => {
    const inv = read("docs/compliance/09-data-inventory.md");
    for (const k of ["DischargeList", "WarningSigns", "AdvanceCare", "TextInvite", "TextMessage"]) expect(inv).toContain(k);
  });
});
