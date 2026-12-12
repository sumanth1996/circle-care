// Sprint 47, CC-404: the role tour on the demo start page. Four steps, one per person, each naming the role and
// that it's a dummy profile. Plain data, so the unit tests can read it.

import type { Persona } from "../../data/types";

export const ROLE_TOUR_BUTTON = "Take the role tour";
export interface RoleStep { p: Persona; name: string; tone: string; lines: [string, string] }

export const ROLE_TOUR: RoleStep[] = [
  { p: "elder", name: "Elder", tone: "var(--elder)", lines: ["Elder is 80 and lives at home. Her screens use big text and one clear thing at a time.", "She decides who sees what, and can preview what each person sees."] },
  { p: "guardian", name: "Guardian", tone: "var(--guard)", lines: ["Guardian is Elder's daughter, with healthcare power of attorney.", "She keeps medicines, appointments and the circle in order, and approves bigger changes."] },
  { p: "caregiver", name: "Caregiver", tone: "var(--care)", lines: ["Caregiver is a home care aide who visits on a schedule.", "She sees today's plan only during her shifts, and ends each one with a hand-off."] },
  { p: "family", name: "Family member", tone: "var(--green)", lines: ["Family member is Elder's grandson.", "He takes help requests, plans visits and checks in after he's been round."] },
];
