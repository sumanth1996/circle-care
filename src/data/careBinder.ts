import type { BinderKey, BinderSection, State } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can } from "./policy";
import { clock } from "./selectors";
import { ELDER, GUARDIAN } from "./demo";
import { fmtDatePT } from "./keyReview";

// Sprint 54: a printable care binder for stand-in helpers.
// CC-393: Guardian prints a binder with the contacts, the daily routine and, only if Elder approved it, the medicine
// list, with a "Prepared on" date in Pacific time. A section Elder hasn't approved is simply left out: no gap, no
// placeholder. CC-394: Guardian asks once; Elder taps Approve or Leave out for each section, and can change her mind.
// The binder follows her latest choice.

export const SECTIONS: { key: BinderKey; title: string; ask: string }[] = [
  { key: "contacts", title: "Contacts", ask: "The people to call: names, roles and phone numbers." },
  { key: "routines", title: "Daily routine", ask: "How your day usually goes, in your own words." },
  { key: "medicines", title: "Medicines", ask: "Your medicine list with doses and times." },
];

const sectionOf = (s: State, key: BinderKey): BinderSection | undefined => (s.binder ?? []).find((x) => x.key === key);

export const canSeeBinder = (s: State, viewer: string) => (viewer === ELDER || viewer === GUARDIAN) && can(s, viewer, "read", "binder");
export const canAskBinder = (s: State, viewer: string) => viewer === GUARDIAN && can(s, viewer, "write", "binder");
export const canAnswerBinder = (s: State, viewer: string) => viewer === ELDER && can(s, viewer, "respond", "binder");

/** CC-394: where each section stands, for both screens. */
export function binderStatus(s: State) {
  return SECTIONS.map((meta) => {
    const sec = sectionOf(s, meta.key);
    return { ...meta, asked: !!sec?.askedAt, choice: sec?.choice, choiceAt: sec?.choiceAt };
  });
}

/** CC-394: Guardian asks Elder about the sections she hasn't answered yet. One calm note to Elder. */
export function askBinder(s: State, by: string) {
  if (!allowed(s, by, "write", "binder") || by !== GUARDIAN) return false;
  const now = clock(s).toISOString();
  const list = s.binder ? [...s.binder] : [];
  let asked = 0;
  for (const meta of SECTIONS) {
    const cur = list.find((x) => x.key === meta.key);
    if (cur?.choice) continue;
    if (cur) Object.assign(cur, { askedBy: by, askedAt: now });
    else list.push({ key: meta.key, askedBy: by, askedAt: now });
    asked++;
  }
  if (!asked) return false;
  s.binder = list;
  pushAlert(s, { to: ["elder"], severity: "info", title: "Guardian asked about a care binder", detail: "Choose which parts a stand-in helper may see on paper. Nothing is printed until you choose.", link: "/app/elder/binder", key: `binder-${now}` });
  audit(s, by, "created", "a care binder request");
  return true;
}

/** CC-394: Elder approves or leaves out one section. Her latest choice wins. */
export function answerBinder(s: State, by: string, key: BinderKey, choice: "approved" | "left-out") {
  if (by !== ELDER || !allowed(s, by, "respond", "binder")) return false;
  if (!SECTIONS.some((x) => x.key === key)) return false;
  const list = s.binder ? [...s.binder] : [];
  const cur = list.find((x) => x.key === key);
  const now = clock(s).toISOString();
  if (cur) Object.assign(cur, { choice, choiceAt: now });
  else list.push({ key, choice, choiceAt: now });
  s.binder = list;
  audit(s, by, choice === "approved" ? "approved" : "declined", `the ${key} section of the care binder`);
  return true;
}

/** CC-393: the sections that print, in order. Only those Elder approved. */
export const printableSections = (s: State) => SECTIONS.filter((m) => sectionOf(s, m.key)?.choice === "approved").map((m) => m.key);

/** CC-393: what the printed binder holds. Unapproved sections aren't there at all. */
export function binderView(s: State, viewer: string) {
  if (!canSeeBinder(s, viewer)) return null;
  const keys = printableSections(s);
  const contacts = keys.includes("contacts") ? (s.contacts ?? []).filter((c) => c.visibility === "everyone").map((c) => ({ id: c.id, name: c.name, role: c.role, phone: c.phone })) : undefined;
  const routine = keys.includes("routines") ? s.aboutMe.sections.find((x) => x.key === "day")?.text : undefined;
  const medicines = keys.includes("medicines") ? s.meds.filter((m) => !m.stopped && !m.paused).map((m) => ({ id: m.id, name: m.name, strength: m.strength, dose: m.dose, times: m.times })) : undefined;
  return { keys, contacts, routine, medicines, preparedOn: fmtDatePT(clock(s)) };
}

/** Guardian prints it: logged, nothing sent anywhere. */
export function printBinder(s: State, by: string) {
  if (!canSeeBinder(s, by) || by !== GUARDIAN) { audit(s, by, "denied", "print the care binder"); return false; }
  audit(s, by, "exported", `the care binder (${printableSections(s).join(", ") || "nothing approved"})`);
  return true;
}
