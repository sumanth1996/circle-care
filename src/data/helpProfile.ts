import type { DayPart, HelpProfile, HelpSkill, State } from "./types";
import { audit, allowed } from "./store";
import { clock } from "./selectors";

// Sprint 47, CC-391: what each member can help with, and when they're usually free. Picked from fixed lists, never
// free text. The circle sees it; "Not set" when empty. Saving or clearing notifies nobody.

export const SKILLS: { key: HelpSkill; label: string }[] = [
  { key: "driving", label: "Driving" },
  { key: "errands", label: "Errands" },
  { key: "meals", label: "Meals" },
  { key: "tech", label: "Tech help" },
  { key: "company", label: "Company" },
];
export const DAYS: { key: string; label: string; short: string }[] = [
  { key: "mon", label: "Monday", short: "Mon" },
  { key: "tue", label: "Tuesday", short: "Tue" },
  { key: "wed", label: "Wednesday", short: "Wed" },
  { key: "thu", label: "Thursday", short: "Thu" },
  { key: "fri", label: "Friday", short: "Fri" },
  { key: "sat", label: "Saturday", short: "Sat" },
  { key: "sun", label: "Sunday", short: "Sun" },
];
export const PARTS: { key: DayPart; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
];
export const NOT_SET = "Not set";

const SKILL_KEYS = new Set(SKILLS.map((x) => x.key));
const SLOT_KEYS = new Set(DAYS.flatMap((d) => PARTS.map((p) => `${d.key}-${p.key}`)));

export const profileOf = (s: State, memberId: string) => (s.helpProfiles ?? []).find((p) => p.member === memberId);

/** CC-391: save your own help profile. Only fixed values are kept. Notifies nobody. */
export function saveHelpProfile(s: State, by: string, skills: HelpSkill[], free: string[]): boolean {
  if (!allowed(s, by, "write", "helpProfile")) return false;
  const clean: HelpProfile = {
    member: by,
    skills: SKILLS.map((x) => x.key).filter((k) => skills.includes(k) && SKILL_KEYS.has(k)),
    free: [...SLOT_KEYS].filter((k) => free.includes(k)),
    at: clock(s).toISOString(),
  };
  const list = (s.helpProfiles ??= []);
  const i = list.findIndex((p) => p.member === by);
  if (!clean.skills.length && !clean.free.length) {
    if (i >= 0) list.splice(i, 1);
    audit(s, by, "removed", "their help profile");
    return true;
  }
  if (i >= 0) list[i] = clean; else list.push(clean);
  audit(s, by, "updated", "their help profile");
  return true;
}

/** Clear your own help profile. */
export const clearHelpProfile = (s: State, by: string) => saveHelpProfile(s, by, [], []);

/** "Driving, Meals" or "Not set". */
export function skillsLabel(p?: HelpProfile) {
  if (!p?.skills.length) return NOT_SET;
  return p.skills.map((k) => SKILLS.find((x) => x.key === k)!.label).join(", ");
}

/** "Mon morning, Sat afternoon and evening" or "Not set". */
export function freeLabel(p?: HelpProfile) {
  if (!p?.free.length) return NOT_SET;
  return DAYS.flatMap((d) => {
    const parts = PARTS.filter((x) => p.free.includes(`${d.key}-${x.key}`)).map((x) => x.label.toLowerCase());
    if (!parts.length) return [];
    const list = parts.length === 3 ? "all day" : parts.length === 2 ? `${parts[0]} and ${parts[1]}` : parts[0];
    return [`${d.short} ${list}`];
  }).join(", ");
}
