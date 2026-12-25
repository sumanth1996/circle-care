// Sprint 47, CC-405: switching person on the demo keeps the page when the other person has the same one.
// ROLE_ROUTES lists each demo app's pages as App.tsx names them (a unit test checks the two agree), so this file
// can answer without downloading any screen.

import type { Persona } from "../../data/types";
import { routePersona } from "./routePersona";
import { S52_FOR } from "../s52Paths"; // Sprint 52: icon-free list of the new pages
import { S53_FOR } from "../s53Paths"; // Sprint 53
import { S54_FOR } from "../s54Paths"; // Sprint 54
import { S55_FOR } from "../s55Paths"; // Sprint 55
import { S57_FOR } from "../s57Paths"; // Sprint 57
import { S58_FOR } from "../s58Paths"; // Sprint 58
import { S59_FOR } from "../s59Paths"; // Sprint 59
import { ITEM_ROUTE, S61_FOR } from "../s61Paths"; // Sprint 61
import { S65_FOR } from "../s65Paths"; // Sprint 65
import { S62_FOR } from "../s62Paths"; // Sprint 62

export const DUMMY_PROFILE = "Dummy profile";
export const SWITCH_LABEL = "Switch person";
export const SWITCH_REFUSED_REAL = "Switching person is only on the demo.";

/** Every page under /app/<persona>/, by its route pattern. "" is the person's home. */
export const ROLE_ROUTES: Record<Persona, readonly string[]> = {
  elder: ["", "next", "sos", "call", "privacy", "settings", "my-home", "decisions", "supplies", "check-in-call", "card", "chat", "help", "ask", "scam", "scam-practice", "safe-word", "call-check", "advance-care", "power", "questions", "visit-notes/:id", "calls", "about-me", "family-decisions", "care-check", "change-notes", "questions/print/:id", "visit-checkins", "helpers", "preview/:memberId", "contacts", "med-history", "rides", "pill-looks", "my-visits", "calendar-feed", ...S52_FOR.elder, ...S53_FOR.elder, ...S54_FOR.elder, ...S55_FOR.elder, ...S57_FOR.elder, ...S58_FOR.elder, ...S59_FOR.elder, ...S61_FOR.elder, ...S62_FOR.elder, ...S65_FOR.elder, ITEM_ROUTE],
  caregiver: ["", "handoff", "schedule", "hours", "notes", "card", "alerts", "sos", "chat", "help", "supplies", "questions", "visit-notes/:id", "calls", "about-me", "tasks/:id", "memory-aids", "family-decisions", "safe-word", "power", "visit-checkins", "profile", "thanks", "emergency-access", "contacts", "med-history", "rides", "pill-looks", "recently-deleted", "search", "my-checkin", "calendar-feed", "my-settings", "checklists", ...S52_FOR.caregiver, ...S53_FOR.caregiver, ...S54_FOR.caregiver, ...S55_FOR.caregiver, ...S57_FOR.caregiver, ...S58_FOR.caregiver, ...S59_FOR.caregiver, ...S61_FOR.caregiver, ...S62_FOR.caregiver, ...S65_FOR.caregiver, ITEM_ROUTE],
  family: ["", "chat", "supplies", "check-in-call", "weekly-call", "visits", "jobs", "card", "alerts", "sos", "questions", "visit-notes/:id", "calls", "about-me", "breaks", "tasks/:id", "away", "plan-b", "family-decisions", "care-check", "memory-aids", "doses", "safe-word", "call-check/:id", "power", "visit-checkins", "profile", "thanks", "my-week", "shifts", "contacts", "med-history", "rides", "pill-looks", "recently-deleted", "search", "my-checkin", "calendar-feed", "my-settings", ...S52_FOR.family, ...S53_FOR.family, ...S54_FOR.family, ...S55_FOR.family, ...S57_FOR.family, ...S58_FOR.family, ...S59_FOR.family, ...S61_FOR.family, ...S62_FOR.family, ...S65_FOR.family, ITEM_ROUTE, "second-check"],
  guardian: ["", "meds", "health", "calendar", "approvals", "circle", "schedule", "rota", "feed", "digest", "notes", "privacy", "card", "settings", "tools", "alerts", "sos", "chat", "help", "supplies", "credentials", "check-in-call", "weekly-call", "visits", "jobs", "coming-home", "advance-care", "text-members", "questions", "visit-notes/:id", "calls", "about-me", "breaks", "tasks", "tasks/:id", "away", "plan-b", "family-decisions", "care-check", "memory-aids", "scams/:id", "scam-help", "safe-word", "call-check/:id", "power", "questions/print/:id", "visit-checkins", "profile", "thanks", "my-week", "care-plan", "contacts", "med-history", "rides", "pill-looks", "recently-deleted", "search", "my-checkin", "calendar-feed", "report/:apptId", "checklists", ...S52_FOR.guardian, ...S53_FOR.guardian, ...S54_FOR.guardian, ...S55_FOR.guardian, ...S57_FOR.guardian, ...S58_FOR.guardian, ...S59_FOR.guardian, ...S61_FOR.guardian, ...S62_FOR.guardian, ...S65_FOR.guardian, ITEM_ROUTE, "load-board"],
};

/** Pages that belong to one person only, even when another has a page of the same shape (an id means theirs). */
const STAY_HOME = new Set(["preview/:memberId", "call-check/:id"]);

const matches = (pattern: string, rest: string) => {
  const p = pattern.split("/").filter(Boolean);
  const r = rest.split("/").filter(Boolean);
  return p.length === r.length && p.every((seg, i) => seg.startsWith(":") || seg === r[i]);
};

/** Where picking `to` takes someone who is on `path`: the same page if `to` has it, else `to`'s home. */
export function matchingPath(path: string, to: Persona): string {
  const home = `/app/${to}`;
  const from = routePersona(path);
  if (!from) return home;
  const rest = path.slice(`/app/${from}`.length).replace(/^\/+|\/+$/g, "");
  if (!rest) return home;
  const pattern = ROLE_ROUTES[to].find((p) => p && matches(p, rest));
  if (!pattern || STAY_HOME.has(pattern)) return home;
  return `${home}/${rest}`;
}

/** The switcher shows on the demo apps, and never for someone signed in to a real account outside the demo. */
export function showsSwitcher(path: string, realAccount: boolean, demo: boolean | undefined): boolean {
  if (!routePersona(path)) return false;
  return !realAccount || demo === true;
}
