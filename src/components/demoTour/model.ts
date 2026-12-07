// CC-333 (Sprint 42): the guided three-minute demo, as plain data and pure rules.
// The coach (DemoTour.tsx) and the start page (Welcome.tsx) read these; the unit tests read them without a browser.
// The five steps follow the README's three-minute demo: Elder presses SOS, Guardian answers, a dose is missed,
// Caregiver marks it given, and the shift ends with a hand-off. Everyone in it is a fictional demo profile.

import type { Persona, State } from "../../data/types";
import { CAREGIVER } from "../../data/demo";
import { dosesFor, todayOf } from "../../data/selectors";
import { RING_COLORS } from "../ring";

/** Said on the start page and on the coach card. Not the homepage's sentence, which its own test counts. */
export const TOUR_NOTICE = "Everyone here is a fictional demo profile. Nothing leaves the demo.";
export const TOUR_TOTAL = 5;
/** The tour's progress lives in this tab only, so a new visitor on a shared laptop starts fresh. */
export const TOUR_KEY = "cc-demo-tour";
/** The dose the tour makes late in step 3, the same one the presenter's "Simulate a missed dose" uses. */
export const TOUR_MED = "med-lisinopril";

export type StepId = "sos" | "on-my-way" | "missed-dose" | "given" | "handoff";

export interface TourStep {
  id: StepId;
  /** The step as the start page and the coach name it. */
  title: string;
  /** One short line under the title on the start page. */
  sub: string;
  /** Whose screen the step happens on. */
  persona: Persona;
  /** Where the tour takes the visitor when the step starts. */
  route: string;
  /** That screen, in words. */
  where: string;
  /** The ring segment's colour. */
  arc: string;
  /** The number badge's colour (text-safe role colour). */
  ink: string;
}

export const ROLE_NAMES: Record<Persona, string> = { elder: "Elder", caregiver: "Caregiver", guardian: "Guardian", family: "Family member" };

export const TOUR_STEPS: TourStep[] = [
  { id: "sos", title: "Elder presses SOS", sub: "From Elder's home, with one press and hold", persona: "elder", route: "/app/elder", where: "Elder's home", arc: RING_COLORS[0], ink: "var(--elder)" },
  { id: "on-my-way", title: "Guardian answers I'm on my way", sub: "Elder's phone shows who is coming", persona: "guardian", route: "/app/guardian/sos", where: "Guardian's SOS screen", arc: RING_COLORS[3], ink: "var(--guard)" },
  { id: "missed-dose", title: "A dose is missed", sub: "The tour makes it happen for you", persona: "guardian", route: "/app/guardian", where: "Guardian's home", arc: RING_COLORS[2], ink: "var(--blue)" },
  { id: "given", title: "Caregiver marks it given", sub: "The dose alert closes for everyone", persona: "caregiver", route: "/app/caregiver", where: "Caregiver's Today screen", arc: RING_COLORS[1], ink: "var(--care)" },
  { id: "handoff", title: "The shift ends with a hand-off", sub: "The hand-off drafts itself for Guardian", persona: "caregiver", route: "/app/caregiver", where: "Caregiver's Today screen", arc: RING_COLORS[3], ink: "var(--guard)" },
];

/** One colour per ring segment, in step order. */
export const TOUR_ARCS = TOUR_STEPS.map((s) => s.arc);

/* ---------------- Progress ---------------- */

export interface TourProgress {
  /** The coach is showing. */
  active: boolean;
  /** 0 to 4 while a step runs; 5 once the tour is over. */
  step: number;
  /** When the tour started (ISO, demo clock). Only an SOS pressed after this counts. */
  tourSince?: string;
  /** When the current step started (ISO, demo clock). Only a hand-off sent after this counts. */
  since?: string;
  /** Step 3: the missed dose has been made late. */
  setupDone?: boolean;
  /** Step 3: the visitor has seen the flag and moved on. */
  acked?: boolean;
  /** All five steps are done. */
  finished?: boolean;
}

export const IDLE: TourProgress = { active: false, step: 0 };

/** Steps closed on the ring: finished tours count all five, a running tour counts the steps before the current one. */
export function doneCount(p: TourProgress): number {
  if (p.finished) return TOUR_TOTAL;
  if (!p.active) return 0;
  return Math.max(0, Math.min(TOUR_TOTAL, Math.floor(p.step)));
}

/** The ring's sentence for screen readers. */
export function ringLabel(done: number): string {
  if (done <= 0) return "Five steps, about three minutes. None done yet.";
  if (done >= TOUR_TOTAL) return "All 5 steps done.";
  return `${done} of 5 steps done.`;
}

const isIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** Reads saved progress, or IDLE when it is missing, broken or from an older shape. */
export function parseProgress(raw: string | null | undefined): TourProgress {
  if (!raw) return IDLE;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!v || typeof v !== "object" || typeof v.active !== "boolean" || typeof v.step !== "number" || !Number.isInteger(v.step)) return IDLE;
    const step = Math.max(0, Math.min(TOUR_TOTAL, v.step));
    const finished = v.finished === true || step >= TOUR_TOTAL;
    return {
      active: v.active,
      step: finished ? TOUR_TOTAL : step,
      ...(isIso(v.tourSince) ? { tourSince: v.tourSince } : {}),
      ...(isIso(v.since) ? { since: v.since } : {}),
      ...(v.setupDone === true ? { setupDone: true } : {}),
      ...(v.acked === true ? { acked: true } : {}),
      ...(finished ? { finished: true } : {}),
    };
  } catch {
    return IDLE;
  }
}

/** The step the coach is on, or null once the tour is over. */
export const currentStep = (p: TourProgress): TourStep | null => (p.active && !p.finished ? TOUR_STEPS[p.step] ?? null : null);

/* ---------------- When a step is done ---------------- */

const after = (at: string | undefined, since: string | undefined) => !!at && (!since || at >= since);

/** Step 3's dose: today's Lisinopril, at the time the tour made it late. */
export function tourDose(s: State) {
  return dosesFor(s).find((d) => d.med.id === TOUR_MED);
}

/** The dose is late enough for Guardian's home to flag it. */
export function doseFlagged(s: State): boolean {
  const d = tourDose(s);
  return !!d && (d.state === "late" || d.state === "escalated");
}

/** The tour's dose has been marked by someone today, at the time the tour set. */
export function doseMarked(s: State): boolean {
  const today = todayOf(s);
  const med = s.meds.find((m) => m.id === TOUR_MED);
  return !!med && s.doses.some((d) => d.medId === TOUR_MED && d.date === today && med.times.includes(d.time));
}

/**
 * True when the visitor has done what the step asks, read from the store as it is now.
 * 1: an SOS was sent after the tour began. 2: someone answered it. 3: the dose is flagged and the visitor moved on.
 * 4: the dose was marked. 5: Caregiver sent a hand-off after the step began.
 */
export function stepComplete(id: StepId, s: State, p: TourProgress): boolean {
  switch (id) {
    case "sos":
      return s.sos.some((e) => after(e.startedAt, p.tourSince));
    case "on-my-way":
      return s.sos.some((e) => after(e.startedAt, p.tourSince) && !!e.acknowledgedAt);
    case "missed-dose":
      return !!p.setupDone && !!p.acked;
    case "given":
      return !!p.setupDone && doseMarked(s);
    case "handoff":
      return s.handoffs.some((h) => h.by === CAREGIVER && after(h.at, p.since) && !!p.since);
  }
}

/** What the coach says for a moment once a step is done, before it moves on. */
export function doneNote(id: StepId, s: State): string {
  switch (id) {
    case "sos":
      return "SOS sent. Guardian and Caregiver are alerted.";
    case "on-my-way":
      return "Elder's phone now says Guardian is coming.";
    case "missed-dose":
      return "On to Caregiver, who is with Elder today.";
    case "given": {
      const today = todayOf(s);
      const taken = s.doses.some((d) => d.medId === TOUR_MED && d.date === today && d.status === "taken");
      return taken ? "Marked given. The dose alert is closed." : "Marked. Guardian can see what happened.";
    }
    case "handoff":
      return "Hand-off sent. Caregiver is checked out.";
  }
}

/* ---------------- The one control to press ---------------- */

/**
 * How the coach finds the control for a step on the screen that is showing. The first spec whose route matches
 * and whose control is on the page wins. `text` is matched against a control's accessible text (aria-label, else
 * its words); `near` keeps only a control inside the same row as those words. `look` marks something to look at
 * rather than press.
 */
export interface TargetSpec {
  route: RegExp;
  selector?: string;
  text?: RegExp;
  near?: RegExp;
  look?: boolean;
  say: string;
}

export const TARGETS: Record<StepId, TargetSpec[]> = {
  sos: [
    { route: /^\/app\/elder\/sos$/, text: /^send now$/i, say: "Tap Send now, or let the 10-second countdown finish." },
    { route: /^\/app\/elder\/sos$/, selector: "button[aria-label*='hold' i]", say: "Press and hold SOS for 2 seconds." },
    { route: /^\/app\/elder\/?$/, selector: "a[href$='/app/elder/sos']", say: "Tap SOS on Elder's home." },
    { route: /^\/app\/elder\/?$/, text: /^sos\b/i, say: "Tap SOS on Elder's home." },
  ],
  "on-my-way": [
    { route: /^\/app\/guardian\/sos$/, text: /^i'm on my way$/i, say: "Tap I'm on my way." },
    { route: /^\/app\/guardian(\/.*)?$/, selector: ".sos-bar", say: "Tap the SOS bar to answer Elder." },
    { route: /^\/app\/guardian(\/.*)?$/, text: /^elder pressed sos/i, say: "Tap the SOS bar to answer Elder." },
  ],
  "missed-dose": [
    { route: /^\/app\/guardian\/?$/, text: /lisinopril not confirmed/i, look: true, say: "Guardian's home flags the late Lisinopril dose. Nobody had to report it." },
    { route: /^\/app\/guardian\/?$/, text: /lisinopril/i, near: /late|overdue|missed|not (yet )?(taken|confirmed)/i, look: true, say: "Guardian's home flags the late Lisinopril dose. Nobody had to report it." },
  ],
  given: [
    { route: /^\/app\/caregiver\/?$/, text: /^(mark (as |it )?)?given$/i, near: /lisinopril/i, say: "Under Medicines, tap Given next to Lisinopril." },
    { route: /^\/app\/caregiver\/?$/, text: /^check in$/i, say: "Tap Check in first. Caregiver sees medicines only on shift." },
  ],
  handoff: [
    { route: /^\/app\/caregiver\/handoff$/, text: /^send (the )?hand-?off/i, say: "The hand-off drafted itself from the shift. Tap Send hand-off and check out." },
    { route: /^\/app\/caregiver\/?$/, text: /^end (my |the |this )?shift\b/i, say: "Tap End shift." },
  ],
};

/** What the coach says when the step's screen is not showing: another person's app, or another screen of theirs. */
export function awayHint(step: TourStep, here: Persona | null): string {
  return here === step.persona ? `This step happens on ${step.where}.` : `This step happens on ${ROLE_NAMES[step.persona]}'s screen. Go there to carry on.`;
}

/** Plain words a control is known by: its aria-label, else its text, with curly quotes and spaces tidied. */
export function normalizeName(s: string | null | undefined): string {
  return (s ?? "").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
}

/** The person a path belongs to, if it is inside one of the four demo apps. */
export function routePersona(path: string): Persona | null {
  const m = /^\/app\/(elder|caregiver|guardian|family)(\/|$)/.exec(path);
  return m ? (m[1] as Persona) : null;
}

/** The fictional-demo notice shows on every screen of the demo apps and their sign-in pages. */
export function showsNotice(path: string): boolean {
  return routePersona(path) !== null || /^\/app\/(sign-in|invite|review|pilot)(\/|$)/.test(path);
}
