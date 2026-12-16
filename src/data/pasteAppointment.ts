// Sprint 52: paste an appointment (CC-509) and fill in what it couldn't read (CC-510).
// CC-509: someone pastes the text of a confirmation (an email or a text from the clinic). Circle Care reads the date,
// the time, who it's with and where, right here on the device. The pasted text is never stored or sent anywhere.
// Each field says how sure it is.
// CC-510: anything it couldn't read stays empty and says "Please check". If it read nothing at all, a calm note says
// so and the form stays as it was.

export type Confidence = "sure" | "check";
export type Parsed = {
  date?: { value: string; confidence: Confidence };
  time?: { value: string; confidence: Confidence };
  provider?: { value: string; confidence: Confidence };
  location?: { value: string; confidence: Confidence };
};

export const PASTE_HINT = "Paste the confirmation text. It's read on this device and isn't saved.";
export const PLEASE_CHECK = "Please check";
export const NOTHING_READ = "We couldn't find appointment details in that text. You can fill in the form yourself.";
export const PASTE_MAX = 4000;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function yearFor(month: number, day: number, today: string) {
  const y = Number(today.slice(0, 4));
  const candidate = `${y}-${pad(month)}-${pad(day)}`;
  return candidate < today ? y + 1 : y;
}

function validDate(y: number, m: number, d: number) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function readDate(t: string, today: string): Parsed["date"] {
  let m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m && validDate(+m[1], +m[2], +m[3])) return { value: `${m[1]}-${m[2]}-${m[3]}`, confidence: "sure" };
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/i);
  if (m) {
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const day = +m[2];
    const year = m[3] ? +m[3] : yearFor(month, day, today);
    if (validDate(year, month, day)) return { value: `${year}-${pad(month)}-${pad(day)}`, confidence: m[3] ? "sure" : "check" };
  }
  m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) {
    const month = +m[1], day = +m[2];
    const year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : yearFor(month, day, today);
    // Day/month order can't be told apart for sure, so this always asks to be checked.
    if (validDate(year, month, day)) return { value: `${year}-${pad(month)}-${pad(day)}`, confidence: "check" };
  }
  return undefined;
}

function readTime(t: string): Parsed["time"] {
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)/i);
  if (m) {
    let h = +m[1] % 12;
    if (/p/i.test(m[3])) h += 12;
    const min = m[2] ? +m[2] : 0;
    if (h < 24 && min < 60) return { value: `${pad(h)}:${pad(min)}`, confidence: "sure" };
  }
  m = t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m) return { value: `${pad(+m[1])}:${m[2]}`, confidence: "check" };
  return undefined;
}

const clean = (v: string) => v.replace(/\s+/g, " ").replace(/[.,;:]+$/, "").trim().slice(0, 80);

function readProvider(t: string): Parsed["provider"] {
  const m = t.match(/\b(?:with|see|seeing)\s+((?:Dr\.?|Doctor|Nurse)\s+[A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/);
  if (m) return { value: clean(m[1]), confidence: "sure" };
  const m2 = t.match(/\b(Dr\.?\s+[A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/);
  if (m2) return { value: clean(m2[1]), confidence: "check" };
  return undefined;
}

function readLocation(t: string): Parsed["location"] {
  const m = t.match(/\b(?:at|location:|where:)\s+((?:the\s+)?[A-Z][\w'&-]*(?:\s+[A-Z][\w'&-]*){0,5}\s+(?:Clinic|Hospital|Center|Centre|Surgery|Practice|Pharmacy|Medical Group|Health))/i);
  if (m) return { value: clean(m[1]), confidence: "sure" };
  const m2 = t.match(/\b([A-Z][\w'&-]*(?:\s+[A-Z][\w'&-]*){0,4}\s+(?:Clinic|Hospital|Center|Centre|Surgery|Practice))\b/);
  if (m2) return { value: clean(m2[1]), confidence: "check" };
  return undefined;
}

/** CC-509: read what can be read. Nothing here keeps or sends the text. */
export function parseAppointment(text: string, today: string): Parsed {
  const t = text.slice(0, PASTE_MAX);
  const out: Parsed = {};
  const date = readDate(t, today); if (date) out.date = date;
  const time = readTime(t); if (time) out.time = time;
  const provider = readProvider(t); if (provider) out.provider = provider;
  const location = readLocation(t); if (location) out.location = location;
  return out;
}

export const readNothing = (p: Parsed) => !p.date && !p.time && !p.provider && !p.location;
