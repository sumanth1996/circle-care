import type { State, AdvanceCare } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock, nameOf, personaOf } from "./selectors";
import { addDays } from "../lib/time";
import { ELDER, GUARDIAN } from "./demo";

// Sprint 45, CC-220: a record, not a document store. It says only whether Elder has advance-care papers, where they're
// kept, and who her agent is with a phone number. Elder and Guardian alone see it. The emergency card line says only
// "Advance-care papers: yes, call Guardian", and only when Elder approves it. Circle Care doesn't keep the papers or
// explain them; uploading them and any legal explanation are left out until privacy counsel reviews them.

export const WHERE_MAX = 120;
export const NAME_MAX = 60;
/** A record older than this asks Guardian once whether it's still right. */
export const CONFIRM_DAYS = 365;
export const NOT_STORED = "Circle Care doesn't keep the papers or explain them. It only notes that they exist and where they are.";
export const HAS_LABEL: Record<AdvanceCare["hasPapers"], string> = { yes: "Yes", no: "No", unsure: "Not sure" };

const guardianShort = (s: State) => nameOf(s, GUARDIAN);
export const cardLine = (s: State) => `Advance-care papers: yes, call ${guardianShort(s)}`;
export const cardShows = (s: State) => !!s.settings.emergencyCard.advanceCare && s.advanceCare?.hasPapers === "yes";
export const cardProposal = (s: State) => (s.advanceCare?.cardProposedAt ? { by: s.advanceCare.cardProposedBy!, at: s.advanceCare.cardProposedAt } : undefined);

/** Elder and Guardian only, never family or caregivers. */
export const canSeeAdvanceCare = (s: State, viewer: string) => (viewer === ELDER || viewer === GUARDIAN) && can(s, viewer, "read", "advanceCare");

export function advanceCareFor(s: State, viewer: string) {
  return canSeeAdvanceCare(s, viewer) ? s.advanceCare ?? null : undefined;
}

export type AdvanceInput = { hasPapers: AdvanceCare["hasPapers"]; where: string; agentName: string; agentPhone: string };

/** Elder or Guardian saves the record. Saving it again counts as confirming it's still right. */
export function saveAdvanceCare(s: State, by: string, input: AdvanceInput) {
  if (by !== ELDER && by !== GUARDIAN) { audit(s, by, "denied", "write advanceCare"); return false; }
  if (!allowed(s, by, "write", "advanceCare")) return false;
  if (!["yes", "no", "unsure"].includes(input.hasPapers)) return false;
  const yes = input.hasPapers === "yes";
  const prev = s.advanceCare;
  s.advanceCare = {
    hasPapers: input.hasPapers,
    where: yes ? input.where.trim().slice(0, WHERE_MAX) : "",
    agentName: input.agentName.trim().slice(0, NAME_MAX),
    agentPhone: input.agentPhone.trim().slice(0, 30),
    by, at: clock(s).toISOString(),
    ...(prev?.cardProposedAt && yes ? { cardProposedBy: prev.cardProposedBy, cardProposedAt: prev.cardProposedAt } : {}),
  };
  // Without papers there's nothing for the card to say.
  if (!yes && s.settings.emergencyCard.advanceCare) s.settings = { ...s.settings, emergencyCard: { ...s.settings.emergencyCard, advanceCare: false } };
  audit(s, by, prev ? "updated" : "created", "the advance-care record");
  return true;
}

/** "Still right": keeps the record as it is and starts the year again. */
export function confirmAdvanceCare(s: State, by: string) {
  if (by !== ELDER && by !== GUARDIAN) { audit(s, by, "denied", "write advanceCare"); return false; }
  if (!allowed(s, by, "write", "advanceCare") || !s.advanceCare) return false;
  s.advanceCare = { ...s.advanceCare, by, at: clock(s).toISOString(), askedAt: undefined };
  audit(s, by, "updated", "the advance-care record (confirmed still right)");
  return true;
}

/** Guardian asks Elder to add the line to her emergency card. Nothing changes until Elder approves. */
export function proposeCardLine(s: State, by: string) {
  if (!allowed(s, by, "propose", "advanceCare")) return false;
  const r = s.advanceCare;
  if (!r || r.hasPapers !== "yes" || cardShows(s) || cardProposal(s)) return false;
  r.cardProposedBy = by;
  r.cardProposedAt = clock(s).toISOString();
  audit(s, by, "created", "an emergency card change for Elder to approve (advance-care line)");
  pushAlert(s, { key: `card-advance-${r.cardProposedAt}`, to: ["elder"], severity: "info", title: "Update from Circle Care", detail: `${nameOf(s, by)} asked to add a line to your emergency card. Nothing changes until you approve it.`, link: "/app/elder/card" });
  return true;
}

function answer(s: State, by: string, yes: boolean) {
  if (by !== ELDER) { audit(s, by, "denied", "approve an emergency card change"); return false; }
  if (!allowed(s, by, "write", "emergencyCard")) return false;
  const prop = cardProposal(s);
  if (!prop || !s.advanceCare) return false;
  s.advanceCare = { ...s.advanceCare, cardProposedBy: undefined, cardProposedAt: undefined };
  if (yes) s.settings = { ...s.settings, emergencyCard: { ...s.settings.emergencyCard, advanceCare: true } };
  audit(s, by, yes ? "approved" : "declined", "an emergency card change (advance-care line)");
  const to = personaOf(prop.by);
  if (to && to !== "elder") pushAlert(s, { key: `card-advance-${yes ? "yes" : "no"}-${clock(s).toISOString()}`, to: [to], severity: "info", title: "Update from Circle Care", detail: yes ? "Elder approved the emergency card line about advance-care papers." : "Elder said no to the advance-care line. The card didn't change.", link: `/app/${to}/card` });
  return true;
}

export const approveCardLine = (s: State, by: string) => answer(s, by, true);
export const declineCardLine = (s: State, by: string) => answer(s, by, false);

/** Elder turns the line on or off herself. Only Elder; every change is in the audit log. */
export function setCardLine(s: State, by: string, on: boolean) {
  if (by !== ELDER) { audit(s, by, "denied", "change the emergency card"); return false; }
  if (!allowed(s, by, "write", "emergencyCard")) return false;
  if (on && s.advanceCare?.hasPapers !== "yes") return false;
  if (!!s.settings.emergencyCard.advanceCare === on) return false;
  s.settings = { ...s.settings, emergencyCard: { ...s.settings.emergencyCard, advanceCare: on } };
  if (s.advanceCare?.cardProposedAt) s.advanceCare = { ...s.advanceCare, cardProposedBy: undefined, cardProposedAt: undefined };
  audit(s, by, "updated", `the emergency card (advance-care line ${on ? "on" : "off"})`);
  return true;
}

/** Whether the record is over a year old. */
export const needsConfirm = (s: State) => !!s.advanceCare && clock(s).getTime() >= addDays(new Date(s.advanceCare.at), CONFIRM_DAYS).getTime();

/** Scheduler step: a record over 365 days old asks Guardian once whether it's still right. */
export function runAdvanceCare(s: State) {
  const r = s.advanceCare;
  if (!r || r.askedAt || !needsConfirm(s) || !can(s, GUARDIAN, "read", "advanceCare")) return;
  r.askedAt = clock(s).toISOString();
  pushAlert(s, { key: `advance-confirm-${r.at}`, to: ["guardian"], severity: "info", title: "You have a reminder from Circle Care", detail: "Is Elder's advance-care record still right? It was last checked over a year ago.", link: "/app/guardian/advance-care" });
}
