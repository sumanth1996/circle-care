import type { State, WellbeingCheckin } from "./types";
import { audit, allowed } from "./store";
import { can } from "./policy";
import { addDays, uid, ymd } from "../lib/time";
import { wallIn } from "../lib/timeZones";
import { clock } from "./selectors";

// Sprint 49, CC-148: a weekly check-in for the people who look after Elder.
// From Friday evening (5 PM Pacific) to the end of Sunday, Guardian, family members and paid caregivers see a short
// card: how well they slept, how stressed they felt, time for themselves and how supported they felt, each 1 to 5.
// Only the person who answers ever sees their answers and their 8-week trend: no other role, Elder included, and not
// the activity log (it notes only that someone checked in). After three low weeks in a row the card offers a calm
// note with links to caregiver support organisations. No alert, no push, no one else told. Wellbeing wording only.

export const ZONE = "America/Los_Angeles";
export const QUESTIONS: { key: "sleep" | "stress" | "time" | "support"; label: string; low: string; high: string }[] = [
  { key: "sleep", label: "How well did you sleep this week?", low: "Badly", high: "Well" },
  { key: "stress", label: "How stressed did you feel?", low: "Not at all", high: "Very" },
  { key: "time", label: "How much time did you have for yourself?", low: "None", high: "Plenty" },
  { key: "support", label: "How supported did you feel?", low: "Not at all", high: "Very" },
];

/** Static links to caregiver support organisations, shown after three low weeks. */
export const SUPPORT_LINKS = [
  { name: "Family Caregiver Alliance", url: "https://www.caregiver.org/" },
  { name: "ARCH National Respite Network", url: "https://archrespite.org/" },
  { name: "Eldercare Locator", url: "https://eldercare.acl.gov/" },
];

/** The Friday that this moment's check-in belongs to (Pacific time), and whether the card is showing. */
export function weekOf(s: State) {
  const w = wallIn(ZONE, clock(s));
  const d = new Date(`${w.date}T12:00:00Z`);
  const dow = d.getUTCDay(); // 0 Sun .. 6 Sat
  const back = (dow + 2) % 7; // days since Friday
  const friday = new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
  const open = (dow === 5 && w.minutes >= 17 * 60) || dow === 6 || dow === 0;
  return { friday, open };
}

/** Who is asked: Guardian, family members and paid caregivers (not Elder). */
export const isAsked = (s: State, who: string) => can(s, who, "write", "wellbeingCheckin");

/** A week's overall wellbeing, 1 (low) to 5. Stress counts the other way round. */
export const scoreOf = (c: Pick<WellbeingCheckin, "sleep" | "stress" | "time" | "support">) => (c.sleep + (6 - c.stress) + c.time + c.support) / 4;
export const LOW = 2.5;

/** This person's own answers, newest first. Nobody else's, ever. */
export function myCheckins(s: State, me: string) {
  if (!can(s, me, "read", "wellbeingCheckin")) return [];
  return (s.wellbeingCheckins ?? []).filter((c) => c.by === me).sort((a, b) => b.week.localeCompare(a.week));
}

/** The card shows this week until the person answers. */
export function cardShows(s: State, me: string) {
  const { friday, open } = weekOf(s);
  return open && isAsked(s, me) && !myCheckins(s, me).some((c) => c.week === friday);
}

/** The last 8 weeks for the trend, oldest first. Weeks with no answer are gaps. */
export function trend(s: State, me: string) {
  const { friday } = weekOf(s);
  const mine = myCheckins(s, me);
  const out: { week: string; score?: number }[] = [];
  for (let i = 7; i >= 0; i--) {
    const wk = ymd(addDays(new Date(`${friday}T12:00:00`), -7 * i));
    const c = mine.find((x) => x.week === wk);
    out.push({ week: wk, score: c ? Math.round(scoreOf(c) * 10) / 10 : undefined });
  }
  return out;
}

/** After three low weeks in a row (the latest three answered weeks, back to back), offer the respite note. */
export function respiteShows(s: State, me: string) {
  const mine = myCheckins(s, me).slice(0, 3);
  if (mine.length < 3) return false;
  const consecutive = mine.every((c, i) => i === 0 || Date.parse(mine[i - 1].week) - Date.parse(c.week) === 7 * 86_400_000);
  return consecutive && mine.every((c) => scoreOf(c) <= LOW);
}

export type Answers = Pick<WellbeingCheckin, "sleep" | "stress" | "time" | "support">;

/** Save this week's answers. The log notes only that a check-in happened: never the answers. */
export function saveCheckin(s: State, me: string, a: Answers) {
  if (!allowed(s, me, "write", "wellbeingCheckin")) return false;
  if (!QUESTIONS.every((q) => Number.isInteger(a[q.key]) && a[q.key] >= 1 && a[q.key] <= 5)) { audit(s, me, "denied", "a weekly check-in (not valid)"); return false; }
  const { friday } = weekOf(s);
  const list = (s.wellbeingCheckins ??= []);
  const prev = list.find((c) => c.by === me && c.week === friday);
  if (prev) Object.assign(prev, a, { at: clock(s).toISOString() });
  else list.push({ id: uid("wc"), by: me, week: friday, ...a, at: clock(s).toISOString() });
  audit(s, me, "created", "my weekly check-in");
  return true;
}
