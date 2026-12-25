import type { State, ViewArea, ViewAsk } from "./types";
import { allowed, audit, pushAlert } from "./store";
import { can, roleOf, type Resource } from "./policy";
import { clock, member, todayOf } from "./selectors";
import { stoppedFor } from "./apptPrivacy";
import { ROLE_NAME } from "./onCall";
import { fmtDay, uid, ymd, addDays } from "../lib/time";

// Sprint 65: Who looked this week (CC-606) and asking Guardian about a line in one tap (CC-607). Dummy data only.
// It reads the access log, which already records each time someone opens a page, and adds nothing to it. The last 7 days
// become one line per person, day and part: medicines, notes or contacts, by role, in plain words, with no times and no
// names of medicines. Only Elder sees it. "Ask about this" sends Guardian one calm note with who and which day; the
// person in the line isn't told. From a line Elder can also stop or start sharing that part with that person, through
// the same choice as See what they see. Guardian's own access is set by law, so that one can't be changed here.

export const LOOKED_TITLE = "Who looked this week";
export const NOBODY = "Nobody opened your medicines, notes or contacts in the last 7 days.";
export const ASK = "Ask about this";
export const ASKED = "Asked";
export const DAYS_BACK = 7;

export const AREA_WORD: Record<ViewArea, string> = { medicines: "your medicines", notes: "your notes", contacts: "your contacts" };
const AREA_RESOURCE: Record<ViewArea, Resource> = { medicines: "meds", notes: "notes", contacts: "contacts" };

// The page names logView writes. A page that isn't here isn't about her medicines, notes or contacts.
const AREA_OF: Record<string, ViewArea> = {
  medications: "medicines", "today's doses": "medicines", "today's care plan": "medicines", "today's schedule": "medicines", "medicine history": "medicines",
  "care notes": "notes", "after-visit notes": "notes", "change notes about her": "notes", "What matters to me": "notes",
  contacts: "contacts", "the emergency card": "contacts",
};
export const areaOf = (resource: string): ViewArea | undefined => AREA_OF[resource];

export type LookLine = { key: string; memberId: string; role: string; day: string; dayWord: string; area: ViewArea; text: string; asked: boolean; canChange: boolean; stopped: boolean };

const askOf = (s: State, l: Pick<LookLine, "memberId" | "day" | "area">): ViewAsk | undefined =>
  (s.viewAsks ?? []).find((a) => a.memberId === l.memberId && a.day === l.day && a.area === l.area);

/** CC-606: one line for each person, day and part, newest day first. Elder only. */
export function whoLooked(s: State, viewer: string): LookLine[] {
  if (!can(s, viewer, "read", "viewAsks")) return [];
  const today = todayOf(s);
  const oldest = ymd(addDays(new Date(`${today}T12:00:00`), -(DAYS_BACK - 1)));
  const seen = new Map<string, LookLine>();
  for (const e of s.audit) {
    if (e.action !== "viewed") continue;
    const area = areaOf(e.resource);
    const m = area && member(s, e.actorId);
    if (!area || !m || m.id === s.elderId) continue;
    const day = ymd(new Date(e.at));
    if (day < oldest || day > today) continue;
    const key = `${m.id}|${day}|${area}`;
    if (seen.has(key)) continue;
    const role = ROLE_NAME[m.role];
    const dayWord = day === today ? "today" : `on ${fmtDay(day).split(",")[0]}`;
    seen.set(key, {
      key, memberId: m.id, role, day, dayWord, area, text: `${role} opened ${AREA_WORD[area]} ${dayWord}`,
      asked: !!askOf(s, { memberId: m.id, day, area }), canChange: m.role !== "guardian" && m.status === "active",
      stopped: stoppedFor(s, m.id).includes(AREA_RESOURCE[area]),
    });
  }
  const areas: ViewArea[] = ["medicines", "notes", "contacts"];
  return [...seen.values()].sort((a, b) => b.day.localeCompare(a.day) || a.role.localeCompare(b.role) || areas.indexOf(a.area) - areas.indexOf(b.area));
}

export const resourceFor = (area: ViewArea) => AREA_RESOURCE[area];

/** CC-606 AC3: what Read aloud says. */
export const readAloudText = (lines: LookLine[]) => (lines.length ? `${LOOKED_TITLE}. ${lines.map((l) => `${l.text}.`).join(" ")}` : NOBODY);

/** CC-607 AC1, AC2: one calm note to Guardian for a line, once. The person in the line isn't told. */
export function askAboutView(s: State, by: string, memberId: string, day: string, area: ViewArea): boolean {
  if (!allowed(s, by, "write", "viewAsks")) return false;
  const line = whoLooked(s, by).find((l) => l.memberId === memberId && l.day === day && l.area === area);
  if (!line || line.asked) return false;
  s.viewAsks = [...(s.viewAsks ?? []), { id: uid("va"), memberId, day, area, at: clock(s).toISOString() }].slice(-60);
  audit(s, by, "created", "a question for Guardian about who looked");
  pushAlert(s, {
    key: `view-ask-${memberId}-${day}-${area}`, to: ["guardian"], severity: "info", title: "Elder has a question for you",
    detail: `Elder would like to talk about ${roleOf(s, memberId) === "guardian" ? "you opening" : `${line.role} opening`} ${AREA_WORD[area].replace("your", "her")} ${line.dayWord === "today" ? `today, ${fmtDay(day)}` : `on ${fmtDay(day)}`}. There may be nothing wrong. A chat is enough.`,
    link: "/app/guardian/privacy",
  });
  return true;
}
