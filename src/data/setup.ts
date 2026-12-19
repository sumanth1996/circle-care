import type { State } from "./types";
import { clock } from "./selectors";

/* CC-335 (Sprint 42): a new Guardian account no longer opens on a blocking welcome tour. Home shows a
   "Set up Elder's circle" checklist with a ring instead. Each step is ticked from what is really there (a medicine
   on the list, a Caregiver invited, Elder's agreement), so the ring moves as Guardian works, and the list goes away
   once every step is done or Guardian hides it. Only an account that starts setup carries `settings.setup`. */

export type SetupStepId = "account" | "profile" | "caregiver" | "meds" | "sharing" | "alerts";

export type SetupStep = { id: SetupStepId; title: string; sub: string; action: string; to: string; done: boolean };

export function setupSteps(s: State): SetupStep[] {
  const caregiver = s.members.some((m) => m.role === "pro" && m.status !== "revoked");
  return [
    { id: "account", title: "Create your account", sub: "You're signed in as Guardian.", action: "", to: "", done: true },
    { id: "profile", title: "Add Elder's profile", sub: "What helps people care for her, in her words where you can.", action: "Add profile", to: "/app/guardian/about-me", done: s.aboutMe.sections.some((x) => x.text.trim().length > 0) },
    { id: "caregiver", title: "Invite a Caregiver", sub: "They see Elder's care details only during their shifts.", action: "Invite", to: "/app/guardian/circle", done: caregiver },
    { id: "meds", title: "Add medicines", sub: "Elder gets a reminder at each time you set.", action: "Add medicines", to: "/app/guardian/meds", done: s.meds.length > 0 },
    { id: "sharing", title: "Elder chooses who sees what", sub: "She agrees on her own phone the first time she opens Circle Care.", action: "See how", to: "/app/guardian/privacy", done: !!s.settings.consent },
    // Sprint 58, CC-553: picked right here on the list, with Calm, Balanced or Every update. Skipping picks Calm.
    { id: "alerts", title: "How loud should alerts be?", sub: "You can change this later in Settings.", action: "", to: "", done: !!s.settings.alertLevel },
  ];
}

/** "2 of 5 setup steps done". */
export const setupLabel = (done: number, total: number) => `${done} of ${total} setup steps done`;

/** AC1, AC4: shown on a new account until every step is done or Guardian hides it. */
export function setupShows(s: State) {
  const setup = s.settings.setup;
  if (!setup || setup.hidden) return false;
  return setupSteps(s).some((x) => !x.done);
}

export function hideSetup(s: State) {
  if (s.settings.setup) s.settings.setup.hidden = true;
}

/** Presenter control: the demo as a family that has just signed up. Only Guardian's account exists so far:
 *  no medicines, no Caregiver, no profile and no agreement from Elder yet. Reset demo brings the full demo back. */
export function loadNewAccountDemo(s: State) {
  const now = clock(s).toISOString();
  s.settings.setup = { startedAt: now };
  s.settings.consent = undefined;
  delete s.settings.alertLevel; // Sprint 58, CC-553
  s.meds = [];
  s.doses = [];
  s.approvals = [];
  s.aboutMe = { ...s.aboutMe, sections: [] };
  s.members = s.members.map((m) => (m.role === "pro" ? { ...m, status: "revoked" as const } : m));
  s.shifts = [];
  s.visits = [];
  s.handoffs = [];
  // Sprint 41, CC-171 and CC-157: a new account has no caregiver credentials or renewal dates yet.
  s.credentials = [];
  s.docRenewals = [];
}
