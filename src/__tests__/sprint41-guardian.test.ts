// Sprint 41, Guardian slice. Dummy profiles only.
// CC-171: Guardian keeps each paid caregiver's HCA registration, CPR, TB screening and training hours as a name and an
// expiry date, sees Current, Expires soon or Expired, and an expired one keeps that caregiver off new shifts.
// CC-157: Guardian adds a document to the Documents list by its name and renewal date only, and gets calm reminders
// 60, 30 and 7 days before. Both use one shared helper for Current, Expires soon and Expired (data/expiry.ts).
// The real clock is frozen on Wednesday, October 21, 2026, the same day the browser tests use.
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Persona, State } from "../data/types";
import type { PatternInput } from "../data/rota";

const store = vi.hoisted(() => ({ current: null as null | { state: State; me: string } }));
vi.mock("../data/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/store")>();
  const { can } = await import("../data/policy");
  const actions = new Proxy({}, { get: () => () => undefined });
  return {
    ...actual,
    useStore: () => ({ state: store.current!.state, me: store.current!.me, actions }),
    useCan: (action: Parameters<typeof can>[2], resource: Parameters<typeof can>[3]) => can(store.current!.state, store.current!.me, action, resource),
  };
});

const { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER, RESPITE } = await import("../data/demo");
const { evaluate } = await import("../data/store");
const { MATRIX, can } = await import("../data/policy");
const { clock, meId, todayOf } = await import("../data/selectors");
const { addDays, minutesOfDay, toMin, ymd } = await import("../lib/time");
const { EXPIRY_LABEL, daysUntil, expiryStatus, fromToday, isDay, shortDate } = await import("../data/expiry");
const cred = await import("../data/credentials");
const rn = await import("../data/docRenewals");
const rota = await import("../data/rota");
const { badgeText, groupOf } = await import("../components/guardianMenu");
const { CredentialsPage, CredentialLine } = await import("../components/credentials");
const { DocRenewals } = await import("../components/docRenewals");

const ROOT = resolve(__dirname, "../..");
const SRC = (p: string) => readFileSync(resolve(ROOT, "src", p), "utf8");
afterEach(() => { vi.useRealTimers(); store.current = null; });

/** The demo on Wednesday, October 21, 2026 at a given local time. */
function at(hh: number, mm: number, change?: (s: State) => void) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 21, hh, mm));
  const s = seed();
  s.persona = "guardian";
  change?.(s);
  return s;
}
const noon = () => at(12, 0);
/** Moves the demo clock on by whole days, to a time of day. */
const later = (s: State, days: number, time = "12:00") => { s.clockOffsetMin += days * 1440 + toMin(time) - minutesOfDay(clock(s)); };
const day = (s: State, n: number) => ymd(addDays(clock(s), n));
const keyed = (s: State, prefix: string) => s.alerts.filter((a) => a.key?.startsWith(prefix));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const byId = (s: State, id: string) => cred.credentialsOf(s).find((c) => c.id === id)!;
/** Respite caregiver accepted the invitation, so they can be put on shifts. */
const respiteJoined = (s: State) => { s.members.find((m) => m.id === RESPITE)!.status = "active"; return s; };
const weekly = (s: State, caregiverId: string | null): PatternInput => ({
  rule: "weekly", days: [0, 1, 2, 3, 4, 5, 6], on: 0, off: 0, from: day(s, 1), start: "08:00", end: "12:00", type: "morning", caregiverId,
});
/** Draws a screen the way the server would, for one persona. Credentials Page unless another element is given. */
const page = (s: State, persona: Persona, el: ReactElement = createElement(CredentialsPage)) => {
  s.persona = persona;
  store.current = { state: s, me: meId(persona) };
  return renderToStaticMarkup(createElement(MemoryRouter, null, el));
};

/* ---------------- One shared helper ---------------- */

describe("Sprint 41: one helper for Current, Expires soon and Expired", () => {
  it("names the three states the same way everywhere", () => {
    expect(EXPIRY_LABEL).toEqual({ current: "Current", soon: "Expires soon", expired: "Expired" });
    for (const file of ["data/credentials.ts", "data/docRenewals.ts"]) {
      expect(SRC(file)).toMatch(/from "\.\/expiry"/);
      expect(SRC(file)).toContain("EXPIRY_LABEL[");
      expect(SRC(file)).not.toMatch(/"Expires soon"|"Expired"|"Current"/);
    }
  });

  it("counts a date as good through the day itself, and expired from the day after", () => {
    expect(expiryStatus("2026-10-21", "2026-10-20", 30)).toBe("expired");
    expect(expiryStatus("2026-10-21", "2026-10-21", 30)).toBe("soon");
    expect(expiryStatus("2026-10-21", "2026-11-20", 30)).toBe("soon");
    expect(expiryStatus("2026-10-21", "2026-11-21", 30)).toBe("current");
    // Across the clocks going back on November 1.
    expect(daysUntil("2026-10-21", "2026-11-04")).toBe(14);
    expect(fromToday("2026-10-21", "2026-10-21")).toBe("today");
    expect(fromToday("2026-10-21", "2026-10-22")).toBe("tomorrow");
    expect(fromToday("2026-10-21", "2026-10-18")).toBe("3 days ago");
    expect(fromToday("2026-10-21", "2026-11-15")).toBe("in 25 days");
  });

  it("takes only real days and writes them short", () => {
    expect(isDay("2027-02-28")).toBe(true);
    expect(isDay("2027-02-30")).toBe(false);
    expect(isDay("27-02-28")).toBe(false);
    expect(isDay("")).toBe(false);
    expect(shortDate("2026-11-04", "2026-10-21")).toBe("Nov 4");
    expect(shortDate("2027-01-05", "2026-10-21")).toBe("Jan 5, 2027");
  });
});

/* ---------------- CC-171: caregiver credentials ---------------- */

describe("CC-171 criterion 1 and 5: Guardian sees each paid caregiver's credentials; Family and Elder see none", () => {
  it("is its own resource that only Guardian reads and writes", () => {
    expect(MATRIX.careCredentials).toEqual({ read: ["guardian"], write: ["guardian"] });
    const s = noon();
    expect(can(s, GUARDIAN, "read", "careCredentials")).toBe(true);
    for (const who of [ELDER, FAMILY, CAREGIVER, RESPITE]) {
      expect(can(s, who, "read", "careCredentials"), who).toBe(false);
      expect(cred.showsCredentials(s, who), who).toBe(false);
    }
  });

  it("keeps the four credentials apart from the circle list, which everyone reads and Elder exports", () => {
    expect(cred.CREDENTIAL_NAMES).toEqual(["HCA registration", "CPR", "TB screening", "Training hours"]);
    const s = noon();
    for (const m of s.members) expect(Object.keys(m).filter((k) => /^cred/i.test(k)), m.id).toEqual([]);
  });

  it("shows each credential with its status and expiry date, on the demo", () => {
    const s = noon();
    expect(cred.paidCaregivers(s).map((m) => m.id).sort()).toEqual([CAREGIVER, RESPITE].sort());
    const line = (id: string) => `${cred.statusLabel(s, byId(s, id))} ${byId(s, id).expiresOn}`;
    expect(line("cred-demo-2")).toBe(`Expires soon ${day(s, 14)}`);
    expect(line("cred-demo-6")).toBe(`Expired ${day(s, -3)}`);
    expect(line("cred-demo-1")).toBe(`Current ${day(s, 210)}`);
    expect(cred.credentialsFor(s, CAREGIVER).map((c) => c.name)).toEqual(cred.CREDENTIAL_NAMES);
    expect(cred.missingFor(s, RESPITE)).toEqual(["Training hours"]);
    expect(cred.credentialLine(s, byId(s, "cred-demo-6"))).toBe("CPR, expired Oct 18");
    expect(cred.expiredCount(s)).toBe(1);
  });

  it("CC-171 criterion 6: the demo has one caregiver whose credential expires in 2 weeks and one with an expired credential", () => {
    const s = noon();
    expect(cred.soonFor(s, CAREGIVER).map((c) => [c.name, daysUntil(todayOf(s), c.expiresOn)])).toEqual([["CPR", 14]]);
    expect(cred.expiredFor(s, CAREGIVER)).toEqual([]);
    expect(cred.expiredFor(s, RESPITE).map((c) => [c.name, daysUntil(todayOf(s), c.expiresOn)])).toEqual([["CPR", -3]]);
  });

  it("draws one card per paid caregiver for Guardian, with 44px buttons named for what they renew", () => {
    const html = page(noon(), "guardian");
    expect(html).toContain("<h1>Caregiver credentials</h1>");
    expect(html.match(/class="panel cred-card/g)).toHaveLength(2);
    for (const label of ["Current", "Expires soon", "Expired"]) expect(html).toContain(`>${label}</span>`);
    expect(html).toContain('aria-label="Renew Caregiver&#x27;s CPR"');
    expect(html).toContain('aria-label="Add a date for Respite caregiver&#x27;s Training hours"');
    expect(html).toContain("Respite caregiver&#x27;s CPR expired on Oct 18. Renew it to add Respite caregiver to new shifts.");
    expect(html).toContain("not joined yet");
    // .btn is 44px high; the 34px .btn.sm is never used here.
    expect(html).not.toMatch(/class="btn[^"]*\bsm\b/);
    expect(SRC("components/sprint41-guardian.css")).toMatch(/\.cred-line[^}]*min-height: 44px/);
  });

  it("shows Family, Elder and Caregiver no credentials, on the page or in the circle", () => {
    for (const p of ["family", "elder", "caregiver"] as const) {
      const s = noon();
      const html = page(s, p);
      expect(html, p).toContain("Only Guardian sees caregiver credentials.");
      expect(html, p).not.toMatch(/CPR|HCA|TB screening|Training hours/);
      const caregiver = s.members.find((m) => m.id === CAREGIVER)!;
      expect(page(s, p, createElement(CredentialLine, { m: caregiver })), p).toBe("");
    }
    const s = noon();
    const line = page(s, "guardian", createElement(CredentialLine, { m: s.members.find((m) => m.id === RESPITE)! }));
    expect(line).toContain("CPR expired Oct 18");
    expect(line).toContain('href="/app/guardian/credentials"');
  });

  it("puts Caregiver credentials in Guardian's menu, with how many have expired", () => {
    expect(groupOf("/app/guardian/credentials")).toBe("more");
    expect(badgeText({ to: "/app/guardian/credentials", badge: 1 })).toBe("1 expired");
  });
});

describe("CC-171 criterion 2: adding or renewing keeps only the name, the date and who entered it, and is audited", () => {
  it("adds a credential and audits it without naming it", () => {
    const s = noon();
    expect(cred.removeCredential(s, GUARDIAN, "cred-demo-4")).toBe(true);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "removed", resource: "a caregiver credential" });
    const c = cred.addCredential(s, GUARDIAN, CAREGIVER, "Training hours", day(s, 200))!;
    expect(c).toBeTruthy();
    expect(Object.keys(c).sort()).toEqual(["at", "by", "expiresOn", "id", "memberId", "name"]);
    expect(c).toMatchObject({ memberId: CAREGIVER, name: "Training hours", expiresOn: day(s, 200), by: GUARDIAN });
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "a caregiver credential" });
    // One of each per caregiver: a second is a renewal.
    expect(cred.addCredential(s, GUARDIAN, CAREGIVER, "Training hours", day(s, 300))).toBeNull();
  });

  it("refuses anyone who isn't a paid caregiver, a name off the list and a date that isn't one", () => {
    const s = noon();
    expect(cred.credentialProblem(s, FAMILY, "CPR", day(s, 30))).toBe("Pick a paid caregiver.");
    expect(cred.credentialProblem(s, RESPITE, "First aid", day(s, 30))).toBe("Pick a credential.");
    expect(cred.credentialProblem(s, RESPITE, "Training hours", "2027-02-30")).toBe("Pick the date it expires.");
    expect(cred.addCredential(s, GUARDIAN, FAMILY, "CPR", day(s, 30))).toBeNull();
  });

  it("renews with the new date, records who renewed it, and audits it without naming it", () => {
    const s = noon();
    expect(cred.renewCredential(s, GUARDIAN, "cred-demo-6", day(s, 365))).toBe(true);
    const c = byId(s, "cred-demo-6");
    expect(c).toMatchObject({ expiresOn: day(s, 365), by: GUARDIAN, renewedBy: GUARDIAN });
    expect(Object.keys(c).sort()).toEqual(["at", "by", "expiresOn", "id", "memberId", "name", "renewedAt", "renewedBy"]);
    expect(cred.statusLabel(s, c)).toBe("Current");
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated", resource: "a caregiver credential (renewed)" });
    expect(cred.renewCredential(s, GUARDIAN, "cred-demo-6", day(s, 365))).toBe(false);
    for (const e of s.audit) expect(e.resource).not.toMatch(/CPR|HCA|TB screening|Training hours|Respite/);
  });

  it("refuses anyone but Guardian and audits the refusal", () => {
    for (const who of [ELDER, FAMILY, CAREGIVER, RESPITE]) {
      const s = noon();
      const before = JSON.stringify(s.credentials);
      expect(cred.addCredential(s, who, RESPITE, "Training hours", day(s, 100))).toBeNull();
      expect(lastAudit(s)).toMatchObject({ actorId: who, action: "denied", resource: "write careCredentials" });
      expect(cred.renewCredential(s, who, "cred-demo-6", day(s, 365))).toBe(false);
      expect(cred.removeCredential(s, who, "cred-demo-6")).toBe(false);
      expect(JSON.stringify(s.credentials)).toBe(before);
    }
  });
});

describe("CC-171 criterion 3: one reminder each, 30 days before, outside quiet hours", () => {
  it("sends Guardian and Caregiver one calm reminder each about the CPR that expires in 2 weeks", () => {
    const s = noon();
    evaluate(s);
    evaluate(s);
    const g = keyed(s, "cred-g-");
    const c = keyed(s, "cred-c-");
    expect(g).toHaveLength(1);
    expect(c).toHaveLength(1);
    expect(g[0]).toMatchObject({
      key: `cred-g-cred-demo-2-${day(s, 14)}`, to: ["guardian"], severity: "info", title: cred.REMINDER_TITLE,
      detail: "Caregiver's CPR expires on Nov 4. Add the new date once it's renewed.", link: "/app/guardian/credentials",
    });
    expect(c[0]).toMatchObject({ to: ["caregiver"], severity: "info", title: cred.REMINDER_TITLE, detail: "Your CPR expires on Nov 4. Let Guardian know the new date once it's renewed." });
    // The title never says what it's about; the expired one has no reminder, it has the block instead.
    expect(cred.REMINDER_TITLE).toBe("You have a reminder from Circle Care");
    expect(s.alerts.some((a) => a.key?.includes("cred-demo-6"))).toBe(false);
  });

  it("waits for the end of quiet hours", () => {
    const s = at(23, 0);
    evaluate(s);
    expect(keyed(s, "cred-")).toHaveLength(0);
    later(s, 1, "08:00");
    evaluate(s);
    expect(keyed(s, "cred-g-")).toHaveLength(1);
    expect(keyed(s, "cred-c-")).toHaveLength(1);
  });

  it("reminds only Guardian about a caregiver without their own app view", () => {
    const s = noon();
    byId(s, "cred-demo-7").expiresOn = day(s, 10);
    evaluate(s);
    expect(keyed(s, "cred-g-cred-demo-7-")).toHaveLength(1);
    expect(keyed(s, "cred-c-cred-demo-7-")).toHaveLength(0);
    expect(keyed(s, "cred-g-cred-demo-7-")[0].detail).toMatch(/^Respite caregiver's TB screening expires on /);
  });

  it("stops the old reminders on renewal and sends new ones 30 days before the new date", () => {
    const s = noon();
    evaluate(s);
    expect(cred.renewCredential(s, GUARDIAN, "cred-demo-2", day(s, 40))).toBe(true);
    for (const a of keyed(s, "cred-")) expect(a.read).toEqual(expect.arrayContaining(a.to));
    evaluate(s);
    expect(keyed(s, "cred-")).toHaveLength(2);
    later(s, 15);
    evaluate(s);
    const fresh = keyed(s, "cred-g-cred-demo-2-").filter((a) => !a.read.includes("guardian"));
    expect(fresh).toHaveLength(1);
    expect(fresh[0].key).toBe(`cred-g-cred-demo-2-${day(s, 25)}`);
  });
});

describe("CC-171 criterion 4: an expired credential blocks new shifts and rota entries; existing shifts are flagged", () => {
  it("says what expired and what to do, with no gendered pronoun", () => {
    const s = noon();
    expect(cred.shiftBlock(s, RESPITE)).toBe("Respite caregiver's CPR expired on Oct 18. Renew it to add Respite caregiver to new shifts.");
    expect(cred.shiftBlock(s, RESPITE)).not.toMatch(/\b(she|he|her|him|his|hers)\b/i);
    for (const who of [CAREGIVER, FAMILY, GUARDIAN, null, undefined]) expect(cred.shiftBlock(s, who), String(who)).toBeNull();
    expect(cred.shiftFlag(s, RESPITE)).toBe("CPR expired");
    expect(cred.shiftFlag(s, CAREGIVER)).toBeNull();
  });

  it("keeps the caregiver off a new repeating rota until Guardian enters the new date", () => {
    const s = respiteJoined(noon());
    expect(rota.patternProblem(s, weekly(s, RESPITE))).toBe(cred.shiftBlock(s, RESPITE));
    expect(rota.createPattern(s, GUARDIAN, weekly(s, RESPITE))).toBeNull();
    expect(rota.previewPattern(s, weekly(s, RESPITE))).toEqual([]);
    cred.renewCredential(s, GUARDIAN, "cred-demo-6", day(s, 365));
    expect(rota.patternProblem(s, weekly(s, RESPITE))).toBeNull();
    expect(rota.createPattern(s, GUARDIAN, weekly(s, RESPITE))).toBeTruthy();
  });

  it("refuses a change, an ask to cover or a split that puts them on a shift", () => {
    const s = respiteJoined(noon());
    const p = rota.createPattern(s, GUARDIAN, weekly(s, null))!;
    const open = s.rota!.shifts.find((x) => x.patternId === p.id)!;
    expect(rota.askToCover(s, GUARDIAN, open.id, RESPITE)).toBe(false);
    expect(rota.changeShift(s, GUARDIAN, open.id, "one", { start: "08:00", end: "12:00", caregiverId: RESPITE })).toBe(false);
    expect(rota.changeShift(s, GUARDIAN, open.id, "after", { start: "08:00", end: "12:00", caregiverId: RESPITE })).toBe(false);
    expect(rota.previewSplit(s, open.id, { start: "08:00", end: "12:00", caregiverId: RESPITE })).toEqual([]);
    expect(s.rota!.shifts.some((x) => x.caregiverId === RESPITE || x.askedTo === RESPITE)).toBe(false);
    // Caregiver's CPR expires soon but hasn't expired, so Caregiver can still be asked and added.
    const other = s.rota!.shifts.find((x) => x.patternId === p.id && x.id !== open.id)!;
    expect(rota.askToCover(s, GUARDIAN, other.id, CAREGIVER)).toBe(true);
    expect(rota.changeShift(s, GUARDIAN, open.id, "one", { start: "08:00", end: "12:00", caregiverId: CAREGIVER })).toBe(true);
  });

  it("doesn't let an ask from before the credential expired put them on the shift", () => {
    const s = respiteJoined(noon());
    byId(s, "cred-demo-6").expiresOn = day(s, 60);
    const p = rota.createPattern(s, GUARDIAN, weekly(s, null))!;
    const open = s.rota!.shifts.find((x) => x.patternId === p.id)!;
    expect(rota.askToCover(s, GUARDIAN, open.id, RESPITE)).toBe(true);
    byId(s, "cred-demo-6").expiresOn = day(s, -1);
    expect(rota.answerCover(s, RESPITE, open.id, true)).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: RESPITE, action: "denied", resource: "cover a shift" });
    expect(open.caregiverId ?? null).toBeNull();
    expect(rota.answerCover(s, RESPITE, open.id, false)).toBe(true);
  });

  it("keeps shifts they already have, flagged, and still lets Guardian change their times", () => {
    const s = respiteJoined(noon());
    byId(s, "cred-demo-6").expiresOn = day(s, 60);
    const p = rota.createPattern(s, GUARDIAN, weekly(s, RESPITE))!;
    const mine = () => s.rota!.shifts.filter((x) => x.patternId === p.id && x.caregiverId === RESPITE);
    const before = mine().length;
    expect(before).toBeGreaterThan(0);
    byId(s, "cred-demo-6").expiresOn = day(s, -1);
    evaluate(s);
    expect(mine()).toHaveLength(before);
    expect(cred.shiftFlag(s, RESPITE)).toBe("CPR expired");
    expect(rota.changeShift(s, GUARDIAN, mine()[0].id, "one", { start: "09:00", end: "12:00", caregiverId: RESPITE })).toBe(true);
  });

  it("doesn't approve a swap to them, and shows why on the screens that add people to shifts", () => {
    const store = SRC("data/store.tsx");
    expect(store).toMatch(/approve && a\.kind === "shift-swap" && credentials\.shiftBlock\(s, /);
    expect(store).toMatch(/saveShift:[\s\S]{0,400}credentials\.shiftBlock\(s, sh\.caregiverId\)\) return;/);
    for (const file of ["pages/guardian/Rota.tsx", "pages/guardian/Schedule.tsx", "pages/guardian/Approvals.tsx"]) {
      expect(SRC(file), file).toMatch(/shiftBlock\(state, /);
      expect(SRC(file), file).toContain("cred-block");
    }
    expect(SRC("pages/guardian/Rota.tsx")).toMatch(/shiftFlag\(state, /);
  });
});

/* ---------------- CC-157: renewal reminders for documents ---------------- */

describe("CC-157 criterion 1: a document is added by its name and renewal date only", () => {
  it("is Guardian's alone, because nothing shares the list yet", () => {
    expect(MATRIX["docs.renewals"]).toEqual({ read: ["guardian"], write: ["guardian"] });
    const s = noon();
    expect(rn.showsRenewals(s, GUARDIAN)).toBe(true);
    for (const who of [ELDER, FAMILY, CAREGIVER, RESPITE]) expect(rn.showsRenewals(s, who), who).toBe(false);
  });

  it("takes a name up to 40 characters and turns away anything that looks like a document number", () => {
    const s = noon();
    expect(rn.NAME_MAX).toBe(40);
    expect(rn.nameProblem(s, "   ")).toBe("Add the document's name.");
    expect(rn.nameProblem(s, "a".repeat(40))).toBeNull();
    expect(rn.nameProblem(s, "a".repeat(41))).toBe("Keep the name to 40 characters.");
    for (const n of ["Photo ID 1234", "Card 12 34 56", "ID 123-456-789"]) expect(rn.nameProblem(s, n), n).toBe(rn.NUMBER_PROBLEM);
    expect(rn.nameProblem(s, "Form 2 for the car")).toBeNull();
    expect(rn.nameProblem(s, "elder's PHOTO id")).toBe("That document is already on the list.");
    expect(rn.NAME_HINT).toMatch(/Leave out any document number/);
  });

  it("takes a renewal date of today or later", () => {
    const s = noon();
    expect(rn.dateProblem(s, day(s, -1))).toBe("Pick today or a later date.");
    expect(rn.dateProblem(s, "2026-13-01")).toBe("Pick the renewal date.");
    expect(rn.dateProblem(s, todayOf(s))).toBeNull();
  });

  it("keeps only the name, the date and who added it, and audits without the name", () => {
    const s = noon();
    const r = rn.addRenewal(s, GUARDIAN, "  Car   registration ", day(s, 90))!;
    expect(Object.keys(r).sort()).toEqual(["at", "by", "id", "name", "renewOn"]);
    expect(r).toMatchObject({ name: "Car registration", renewOn: day(s, 90), by: GUARDIAN });
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "a document renewal date" });
    for (const e of s.audit) expect(e.resource).not.toMatch(/Car registration|photo ID|insurance/i);
    expect(rn.addRenewal(s, GUARDIAN, "Photo ID 12345678", day(s, 90))).toBeNull();
  });

  it("refuses anyone but Guardian and audits the refusal", () => {
    for (const who of [ELDER, FAMILY, CAREGIVER]) {
      const s = noon();
      expect(rn.addRenewal(s, who, "Car registration", day(s, 90))).toBeNull();
      expect(lastAudit(s)).toMatchObject({ actorId: who, action: "denied", resource: "write docs.renewals" });
      expect(rn.markRenewed(s, who, "rn-demo-1", day(s, 400))).toBe(false);
      expect(rn.removeRenewal(s, who, "rn-demo-1")).toBe(false);
      expect(rn.renewalsOf(s)).toHaveLength(2);
    }
  });

  it("has two generically named documents in the demo", () => {
    const s = noon();
    expect(rn.sortedRenewals(s).map((r) => [r.name, rn.renewalLabel(s, r), daysUntil(todayOf(s), r.renewOn)])).toEqual([
      ["Elder's photo ID", "Expires soon", 25],
      ["Home insurance card", "Current", 80],
    ]);
    expect(rn.renewalLine(s, rn.renewalsOf(s)[0])).toBe("Renew by Nov 15, in 25 days");
  });

  it("draws the list in Guardian's Documents, with a labelled name field, no upload, photo or number field", () => {
    const html = page(noon(), "guardian", createElement(DocRenewals));
    expect(html).toContain('id="renewals"');
    expect(html).toContain("Renewal dates");
    expect(html).toMatch(/maxlength="40"/i);
    expect(html).toContain('aria-describedby="rn-name-hint"');
    expect(html).toContain("<span>Document name</span>");
    expect(html).toContain("<span>Renewal date</span>");
    expect(html).toContain('aria-label="Renewed Elder&#x27;s photo ID"');
    expect(html).not.toMatch(/type="file"|capture=|accept=|type="number"|inputMode="numeric"/i);
    expect(html).not.toMatch(/class="btn[^"]*\bsm\b/);
    expect(html.match(/<input /g)).toHaveLength(2);
    expect(SRC("pages/shared/Notes.tsx")).toContain("<DocRenewals />");
    for (const p of ["family", "elder", "caregiver"] as const) expect(page(noon(), p, createElement(DocRenewals)), p).toBe("");
  });
});

describe("CC-157 criterion 2: calm reminders at 60, 30 and 7 days, and a yellow Renew entry on the Calendar", () => {
  it("picks the reminder due by how many days are left", () => {
    const today = "2026-10-21";
    const due = (n: number) => rn.dueReminder(today, ymd(addDays(new Date(2026, 9, 21, 12), n)));
    expect([61, 60, 31, 30, 8, 7, 1, 0, -1].map(due)).toEqual([null, 60, 60, 30, 30, 7, 7, 7, null]);
  });

  it("sends one reminder at each of 60, 30 and 7 days, with only the latest unread", () => {
    const s = noon();
    const r = rn.addRenewal(s, GUARDIAN, "Car registration", day(s, 61))!;
    const sent: string[] = [];
    for (let i = 0; i <= 62; i++) {
      evaluate(s);
      for (const a of keyed(s, `renew-${r.id}-`)) if (!sent.includes(a.key!)) sent.push(a.key!);
      later(s, 1);
    }
    expect(sent).toEqual([60, 30, 7].map((t) => `renew-${r.id}-${r.renewOn}-${t}`));
    const all = keyed(s, `renew-${r.id}-`);
    expect(all.filter((a) => !a.read.includes("guardian"))).toHaveLength(1);
    for (const a of all) expect(a).toMatchObject({ to: ["guardian"], severity: "info", title: rn.REMINDER_TITLE, link: "/app/guardian/notes#renewals" });
  });

  it("sends the demo's 30-day reminder once, outside quiet hours, to Guardian only", () => {
    const s = at(23, 30);
    evaluate(s);
    expect(keyed(s, "renew-")).toHaveLength(0);
    later(s, 1, "07:30");
    evaluate(s);
    evaluate(s);
    const sent = keyed(s, "renew-");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ key: `renew-rn-demo-1-${day(s, 24)}-30`, to: ["guardian"], detail: "Renew Elder's photo ID by Nov 15, in 24 days." });
  });

  it("puts a Renew entry on Guardian's Calendar on the renewal date, and on nobody else's", () => {
    const s = noon();
    expect(rn.calendarTitle("Elder's photo ID")).toBe("Renew Elder's photo ID");
    expect(rn.renewalsOn(s, GUARDIAN, day(s, 25)).map((r) => r.id)).toEqual(["rn-demo-1"]);
    expect(rn.renewalsOn(s, GUARDIAN, day(s, 24))).toEqual([]);
    for (const who of [ELDER, FAMILY, CAREGIVER]) expect(rn.renewalsOn(s, who, day(s, 25)), who).toEqual([]);
    const cal = SRC("pages/guardian/Calendar.tsx");
    expect(cal).toMatch(/renewalsOn\(state, viewer, /); // the signed-in person, so others get nothing
    expect(cal).not.toMatch(/renewalsOn\(state, GUARDIAN/);
    expect(cal).toContain('className="cal-chip chip-renew"');
    expect(SRC("components/sprint41-guardian.css")).toMatch(/\.chip-renew\s*{[^}]*--yellow/);
  });
});

describe("CC-157 criterion 3: Renewed, with a new date, stops the old reminders and sets new ones", () => {
  it("marks the old reminder read and reminds again before the new date", () => {
    const s = noon();
    evaluate(s);
    const old = keyed(s, "renew-rn-demo-1-");
    expect(old).toHaveLength(1);
    expect(rn.markRenewed(s, GUARDIAN, "rn-demo-1", day(s, 25))).toBe(false);
    expect(rn.markRenewed(s, GUARDIAN, "rn-demo-1", day(s, 100))).toBe(true);
    expect(old[0].read).toContain("guardian");
    const r = rn.renewalsOf(s).find((x) => x.id === "rn-demo-1")!;
    expect(r).toMatchObject({ renewOn: day(s, 100), renewedBy: GUARDIAN });
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated", resource: "a document renewal date (renewed)" });
    expect(rn.renewalLabel(s, r)).toBe("Current");
    evaluate(s);
    expect(keyed(s, "renew-rn-demo-1-")).toHaveLength(1);
    later(s, 40);
    evaluate(s);
    const next = keyed(s, "renew-rn-demo-1-").filter((a) => !a.read.includes("guardian"));
    expect(next.map((a) => a.key)).toEqual([`renew-rn-demo-1-${r.renewOn}-60`]);
  });

  it("stops every reminder when a document is taken off the list", () => {
    const s = noon();
    evaluate(s);
    expect(rn.removeRenewal(s, GUARDIAN, "rn-demo-1")).toBe(true);
    for (const a of keyed(s, "renew-rn-demo-1-")) expect(a.read).toContain("guardian");
    expect(lastAudit(s)).toMatchObject({ action: "removed", resource: "a document renewal date" });
  });
});
