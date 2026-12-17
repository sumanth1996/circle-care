import type { HelpKind, HelpRequest, HelpSkill, State } from "./types";
import { profileOf, DAYS } from "./helpProfile";

// Sprint 54, CC-392: who is a good fit for a help request. Members whose help profile has the matching skill and who
// are usually free that day are listed first as "Good fit". It's only a hint: anyone can still claim the request.

const SKILL_FOR: Partial<Record<HelpKind, HelpSkill>> = { ride: "driving", groceries: "errands", company: "company", visit: "company", phone: "tech" };

/** "sat" for a Saturday date, in the circle's calendar date. */
export const dayKey = (date: string) => DAYS[(new Date(`${date}T12:00:00`).getDay() + 6) % 7].key;

export function isGoodFit(s: State, memberId: string, r: Pick<HelpRequest, "kind" | "date">) {
  const p = profileOf(s, memberId);
  if (!p) return false;
  const skill = SKILL_FOR[r.kind];
  if (skill && !p.skills.includes(skill)) return false;
  const day = dayKey(r.date);
  return p.free.some((slot) => slot.startsWith(`${day}-`));
}

/** The people a request is shown to, good fits first, each marked. Elder and the asker aren't listed. */
export function fitList(s: State, r: HelpRequest) {
  const people = s.members.filter((m) => m.status === "active" && r.audience.includes(m.id) && m.id !== r.by);
  return people.map((m) => ({ id: m.id, fit: isGoodFit(s, m.id, r) })).sort((a, b) => Number(b.fit) - Number(a.fit));
}
