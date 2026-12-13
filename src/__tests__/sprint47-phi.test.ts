// Sprint 47, CC-350: tests that prove no health details leak into lock-screen alerts, texts or the audit log.
// Every free-text health field of the dummy seed is set to a marker (ZZ-PHI-0001, ZZ-PHI-0002, …). Then the rules run
// over two days and the common health events happen. No marker may reach a lock-screen title (the only part of an
// alert a push shows), a text message to someone who joined by text, or an audit entry. The server half (error logs,
// email) is in server/__tests__/sprint47-phi.test.ts. CI runs both on every pull request (AC4).
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { seed, GUARDIAN, ELDER, CAREGIVER, FAMILY } from "../data/demo";
import { evaluate, logDose, requestMedication, saveMedication } from "../data/store";
import { recordRefill, requestRefill } from "../data/everydayActions";
import { stopMed, restartMed } from "../data/saferDoses";
import { recordPrn } from "../data/asNeeded";
import { addCheckin, decideCheckin, visitsToCheckIn } from "../data/visitCheckins";
import { addTextMember, approveTextInvite, inviteFor, receiveText } from "../data/textMembers";
import { readRefs, ref, REF_FALLBACK } from "../data/phiRefs";
import { clock, todayOf } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import { verifyChain } from "../data/audit";
import type { State } from "../data/types";

const MARK = /ZZ-PHI-\d{4}/;
/** Free-text fields that hold health details, by the collection they sit in. */
const HEALTH_TEXT: Record<string, string[]> = {
  meds: ["name", "strength", "dose", "instructions"],
  appointments: ["title", "provider", "location", "prep", "notes"],
  notes: ["text"],
  docs: ["name"],
  tasks: ["title"],
  handoffs: ["mood", "meals", "concerns", "notes", "summary"],
  help: ["note"],
  changeNotes: ["note"],
  visitCheckins: ["note"],
  decisions: ["question"],
};

function marked(): { s: State; markers: string[] } {
  const s = seed();
  s.clockOffsetMin += toMin("06:00") - minutesOfDay(clock(s));
  let n = 0;
  const markers: string[] = [];
  const next = () => { const m = `ZZ-PHI-${String(++n).padStart(4, "0")}`; markers.push(m); return m; };
  const walk = (o: unknown, keys: string[]) => {
    if (Array.isArray(o)) { o.forEach((x) => walk(x, keys)); return; }
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (typeof v === "string" && v && keys.includes(k)) (o as Record<string, unknown>)[k] = next();
      else if (v && typeof v === "object") walk(v, keys);
    }
  };
  const st = s as unknown as Record<string, unknown>;
  for (const [field, keys] of Object.entries(HEALTH_TEXT)) walk(st[field], keys);
  // Elder's own words about herself, and her emergency card.
  for (const sec of s.aboutMe.sections) sec.text = next();
  const card = s.settings.emergencyCard;
  card.allergies = next(); card.conditions = next(); card.directives = next();
  // A reading the watch would flag, with a number to look for.
  s.health.overrides.push({ at: clock(s).toISOString(), hr: 173, spo2: 81, addedAt: clock(s).toISOString() });
  return { s, markers };
}

/** Two days of the rules engine, every 15 minutes, with the common health events along the way. */
function run(s: State) {
  const step = (min: number) => { s.clockOffsetMin += min; evaluate(s); };
  evaluate(s);
  const [first, second] = s.meds.filter((m) => !m.prn);
  // A dose marked, a skipped dose with a reason, a change asked for and decided, a refill, a stop and restart.
  // Marked by Guardian, on a dose with no record yet. The seed already marks the doses that were due before the real
  // time the test runs, and the demo caregiver has no shift at 6 AM on weekends, so this used to depend on when it ran.
  if (first?.times[0]) {
    s.doses = s.doses.filter((d) => !(d.medId === first.id && d.date === todayOf(s) && d.time === first.times[0]));
    logDose(s, GUARDIAN, first.id, first.times[0], "taken");
  }
  if (second?.times[0]) logDose(s, ELDER, second.id, second.times[0], "skipped", "ZZ-PHI-9001");
  if (first) requestMedication(s, CAREGIVER, { ...first, times: ["09:00"] }, "ZZ-PHI-9002");
  if (first) { requestRefill(s, CAREGIVER, first.id); recordRefill(s, GUARDIAN, first.id, 30); }
  if (second) { stopMed(s, GUARDIAN, second.id, "ZZ-PHI-9003"); restartMed(s, GUARDIAN, second.id); }
  // A new medicine, and an as-needed one given too often.
  saveMedication(s, GUARDIAN, { id: "med-new", name: "ZZ-PHI-9004", strength: "ZZ-PHI-9005", dose: "ZZ-PHI-9006", times: ["13:00"], instructions: "ZZ-PHI-9007", history: [], critical: true } as unknown as State["meds"][number], true);
  const prn = s.meds.find((m) => m.prn);
  if (prn) for (let i = 0; i < 5; i++) recordPrn(s, FAMILY, prn.id);
  // A visit check-in with a health note, shared with Guardian.
  const visit = visitsToCheckIn(s, FAMILY)[0];
  if (visit) {
    const c = addCheckin(s, FAMILY, visit.id, { meals: { state: "noticed", note: "ZZ-PHI-9008" } } as never);
    if (c) decideCheckin(s, ELDER, c.id, "guardian");
  }
  // A neighbor who joined by text (dummy number), then an SOS, so they get the urgent text.
  const pat = addTextMember(s, GUARDIAN, { name: "Pat Demo", phone: "+1 (415) 555-0199", relation: "Neighbor" });
  if (pat) { approveTextInvite(s, ELDER, inviteFor(s, pat.id)!.id); receiveText(s, pat.id, "yes"); }
  // An SOS, so the people who joined by text get the urgent text.
  s.sos.push({ id: "sos-phi", startedAt: clock(s).toISOString(), status: "active", step: 0, via: "app" } as State["sos"][number]);
  for (let i = 0; i < 4 * 48; i++) step(15);
}

describe("CC-350: no health details in alerts, texts or the audit log", () => {
  const { s, markers } = marked();
  run(s);

  it("sets every free-text health field of the dummy seed to a marker", () => {
    expect(markers.length).toBeGreaterThan(30);
    expect(s.meds.every((m) => MARK.test(m.name))).toBe(true);
    expect(MARK.test(s.settings.emergencyCard.conditions)).toBe(true);
  });

  it("AC1: no lock-screen title carries a marker or the watch's numbers, and alerts did go out", () => {
    expect(s.alerts.length).toBeGreaterThan(10);
    const leaks = s.alerts.filter((a) => MARK.test(a.title) || /\b(173|81)\b/.test(a.title)).map((a) => a.title);
    expect(leaks).toEqual([]);
  });

  it("AC1: no text message to someone who joined by text carries a marker", () => {
    const out = (s.texts ?? []).filter((t) => t.dir === "out");
    expect(out.some((t) => t.kind === "sos")).toBe(true);
    expect(out.filter((t) => MARK.test(t.body)).map((t) => t.body)).toEqual([]);
  });

  it("AC3: no audit entry carries a marker, and the log still verifies", () => {
    expect(s.audit.length).toBeGreaterThan(10);
    expect(s.audit.filter((e) => MARK.test(e.resource)).map((e) => e.resource)).toEqual([]);
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("AC3: a medicine is named in the log by reference, and the Privacy Center shows its name only to who may read medicines", () => {
    const entry = s.audit.find((e) => e.resource.startsWith("a dose record for [med:"))!;
    expect(entry).toBeTruthy();
    const med = s.meds.find((m) => entry.resource.includes(ref("med", m.id)))!;
    expect(readRefs(s, GUARDIAN, entry.resource)).toBe(`a dose record for “${med.name}”`);
    // Someone who may not read medicines sees "a medicine", never the name.
    const ghost = "m-nobody";
    expect(readRefs(s, ghost, entry.resource)).toBe(`a dose record for ${REF_FALLBACK.med}`);
    // A medicine that's gone reads as "a medicine" too.
    expect(readRefs(s, GUARDIAN, `pill count for ${ref("med", "med-gone")}`)).toBe(`pill count for ${REF_FALLBACK.med}`);
  });
});

describe("CC-350 AC4: CI runs these on every pull request", () => {
  it("the quality gate runs on pull requests and runs every unit and API test, these two included", () => {
    const gate = readFileSync(".github/workflows/quality-gates.yml", "utf8");
    expect(gate).toMatch(/\bpull_request\b/);
    expect(gate).toContain("npm run test:coverage");
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["test:coverage"]).toBe("vitest run --coverage");
    expect(existsSync("src/__tests__/sprint47-phi.test.ts") && existsSync("server/__tests__/sprint47-phi.test.ts")).toBe(true);
  });
});
