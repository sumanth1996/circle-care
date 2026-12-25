import type { ComingHome } from "./types";
import { DISCHARGE_MAX, type DischargeInput } from "./medChanges";
import { pad } from "../lib/time";

// Sprint 65: paste the hospital's medicine list into Coming home (CC-609), with every line that wasn't read marked
// (CC-610). Dummy data only.
// The text is read here, on the device: nothing is sent anywhere, and the words are dropped once they are read. It only
// copies what is written into rows for the comparison that is already live (medChanges.ts): a name, a strength, an
// amount, and clock times written as clock times. It never turns "twice a day" or an abbreviation into times, never
// guesses, and gives no advice. A line that doesn't clearly hold one name and one amount, or that says something a row
// can't hold (as needed, every other day, a range, a change), is "Not read, please check", with the line as written.
// Nothing goes to the hospital list until every line is filled in or marked "Not a medicine", and Guardian confirms; and
// nothing on Elder's own list changes until the comparison is confirmed, as before.

export const PASTE_MAX = 4000;
export const NOT_READ = "Not read, please check";
export const NOT_A_MED = "Not a medicine";
export const NO_TIMES = "No clock time is written. Add the times from the papers.";
export const SAMPLE_LABEL = "Sample list, dummy data";
export const SAMPLE_LIST = [
  "Lisinopril 20 mg, 1 tablet at 8:00 AM",
  "Metformin 500 mg, 1 tablet, twice a day with food",
  "Amoxicillin 500 mg, 1 capsule at 8:00 AM and 8:00 PM",
  "Stop Atorvastatin 20 mg",
  "Vitamin D once a day",
  "Follow-up visit in two weeks",
].join("\n");

export type PastedRow = {
  id: string;
  /** The line as written, always shown. */
  line: string;
  /** Read, or why not in plain words. */
  read: boolean;
  why?: string;
  /** The heading it sat under, when that heading could change what the line means. */
  under?: string;
  med: DischargeInput;
  /** Handled as "Not a medicine". */
  skipped?: boolean;
};

const UNIT = "(?:mg|mcg|µg|g|ml|iu|units?|meq|%)";
const STRENGTH = new RegExp(`\\b\\d[\\d,]*(?:\\.\\d+)?\\s?${UNIT}(?:\\s?/\\s?\\d*\\s?(?:ml|mg|tablet|dose))?(?![a-z])`, "gi");
const FORM = "(?:tablets?|tabs?|capsules?|caps?|pills?|softgels?|puffs?|drops?|patch(?:es)?|sprays?|teaspoons?|tablespoons?)";
const AMOUNT = new RegExp(`(?:\\b(?:\\d+(?:\\.\\d+)?|one|two|three|four|half(?: a)?)|½|1/2)\\s?${FORM}\\b`, "gi");
const RANGE = new RegExp(`\\b\\d+\\s?(?:-|–|to|or)\\s?\\d+\\s?(?:${FORM}|${UNIT})`, "i");
const CLOCK = /\b(1[0-2]|0?\d)(?::([0-5]\d))?\s?(a\.?m\.?|p\.?m\.?)(?![a-z])|\b([01]\d|2[0-3]):([0-5]\d)\b/gi;
const STOPS = /^(?:please\s+)?(?:stop(?:\s+taking)?|discontinue)\s*:?\s+/i;
/** Words that a row of name, amount and daily times can't hold. The line is shown as written instead. */
const CANT_HOLD: [RegExp, string][] = [
  [/\b(?:as needed|if needed|when needed|prn)\b/i, "It says as needed. Add it by hand to Elder's as-needed medicines."],
  [/\b(?:every other|alternate|weekly|once a week|times a week|per week|every \d+ (?:days?|weeks?)|mon(?:day)?s?|tue(?:sday)?s?|wed(?:nesday)?s?|thu(?:rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?)\b/i, "It isn't every day."],
  [/\b(?:for \d+ (?:more )?(?:days?|weeks?)|until|taper|reduce|increase|decrease|then|change[ds]?|instead|hold|restart|resume|continue)\b/i, "It says more than one thing."],
  [/\b(?:not|don't|never|unless|except)\b/i, "It says when not to take it."],
];
const HEADING = /^[^\d]{2,60}:$/;
const HEADING_MATTERS = /\b(?:stop|discontinue|hold|change|do not|don't|no longer|as needed)\b/i;

const blank = (): DischargeInput => ({ name: "", strength: "", dose: "", times: [], status: "take" });

/** Clock times written as clock times. A bare "8" or "morning" isn't one. */
export function readTimes(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(CLOCK)) {
    if (m[4]) { out.add(`${m[4]}:${m[5]}`); continue; }
    const h = Number(m[1]);
    if (h < 1) continue;
    out.add(`${pad((h % 12) + (/^p/i.test(m[3]) ? 12 : 0))}:${m[2] ?? "00"}`);
  }
  return [...out].sort();
}

function readLine(line: string, under: string | undefined): Omit<PastedRow, "id" | "line"> {
  const med = blank();
  const no = (why: string): Omit<PastedRow, "id" | "line"> => ({ read: false, why, med, ...(under ? { under } : {}) });
  let text = line;
  const stop = STOPS.exec(text);
  if (stop) { med.status = "stop"; text = text.slice(stop[0].length); }
  const strengths = [...text.matchAll(STRENGTH)].map((m) => m[0]);
  const amounts = [...text.matchAll(AMOUNT)].map((m) => m[0]);
  // The name is the words before the first number, comma or dash.
  const lead = /^\s*([A-Za-z][A-Za-z'’\- ]*?(?:\s?[A-Z]\d{1,2})?)(?=\s*(?:[,;:(–]|\s-\s|\d|½|$))/.exec(text)?.[1].trim() ?? "";
  // "Take 1 tablet of …" puts the name after the amount, so the first words aren't it.
  const name = /^(?:take|give|use|apply|inhale|start|new|one|two|half|the|a|your|follow)\b/i.test(lead) || lead.split(/\s+/).length > 4 ? "" : lead;
  med.name = name.slice(0, 60);
  if (strengths.length === 1) med.strength = strengths[0].trim().slice(0, 30);
  if (amounts.length === 1) med.dose = amounts[0].trim().slice(0, 30);
  med.times = med.status === "take" ? readTimes(text).slice(0, 4) : [];
  if (under) return no(`It's under the heading “${under}”. Choose Take or Stop.`);
  if (RANGE.test(text)) return no("It gives a range, not one amount.");
  if (strengths.length > 1) return no("There's more than one strength on this line.");
  if (amounts.length > 1) return no("There's more than one amount on this line.");
  for (const [re, why] of CANT_HOLD) if (re.test(text)) return no(why);
  if (!name) return no("No medicine name was read.");
  if (med.status === "stop") return { read: true, med };
  if (!med.dose) return no("The amount to take isn't written, such as 1 tablet.");
  if (!med.strength) return no("The strength isn't written, such as 10 mg.");
  return { read: true, med };
}

/** AC1: one row for each line that has words. Pure: the same text always gives the same rows. */
export function parseMedList(text: string): PastedRow[] {
  const rows: PastedRow[] = [];
  let under: string | undefined;
  for (const raw of text.slice(0, PASTE_MAX).split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•·▪]|\d{1,2}[.)])\s+/, "").replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (HEADING.test(line)) {
      under = HEADING_MATTERS.test(line) ? line.slice(0, -1) : undefined;
      rows.push({ id: `p${rows.length}`, line, read: false, why: "It looks like a heading.", med: blank() });
      continue;
    }
    rows.push({ id: `p${rows.length}`, line, ...readLine(line, under) });
  }
  return rows;
}

/** What still stops a row from being used: words for the screen, or null when it's ready. */
export function rowProblem(r: PastedRow): string | null {
  if (r.skipped) return null;
  if (!r.read) return NOT_READ;
  if (!r.med.name.trim()) return "Add the medicine's name.";
  if (r.med.status === "take" && !r.med.dose.trim()) return "Add the amount, such as 1 tablet.";
  if (r.med.status === "take" && !r.med.times.some(Boolean)) return NO_TIMES;
  return null;
}

export const unreadCount = (rows: PastedRow[]) => rows.filter((r) => !r.skipped && !r.read).length;
export const leftCount = (rows: PastedRow[]) => rows.filter((r) => rowProblem(r)).length;
export const medsOf = (rows: PastedRow[]) => rows.filter((r) => !r.skipped && !rowProblem(r)).map((r) => ({ ...r.med, times: r.med.times.filter(Boolean) }));

/** AC2: whether everything is handled, and there's something to add that fits. */
export function canContinue(rows: PastedRow[], room: number) {
  const n = medsOf(rows).length;
  return rows.length > 0 && leftCount(rows) === 0 && n > 0 && n <= room;
}

export function leftLine(rows: PastedRow[]) {
  const unread = unreadCount(rows);
  const left = leftCount(rows);
  if (unread) return `${unread} ${unread === 1 ? "line wasn't" : "lines weren't"} read. Please check ${unread === 1 ? "it" : "them"}.`;
  if (left) return `${left} ${left === 1 ? "medicine needs" : "medicines need"} something from the papers.`;
  return "Every line is handled.";
}

export const roomOn = (plan: ComingHome) => DISCHARGE_MAX - (plan.discharge?.meds.length ?? 0);
/** A name already typed on the hospital list, so the same medicine isn't added twice. */
export const onHospitalList = (plan: ComingHome, name: string) => !!plan.discharge?.meds.some((m) => m.name.trim().toLowerCase() === name.trim().toLowerCase());
