// Sprint 61: Care words. One plain list of words people meet in care notes, shared by the glossary page (CC-490) and the
// underlined words in notes (CC-489). Every meaning is a general, dictionary-level one: it says what a word means, never
// what to do, and never anything about a dose. Each meaning ends with ASK_CARE_TEAM, so nobody reads it as advice about
// Elder. Matching is a pure function in the browser: it reads no other data, changes no text and sends nothing.

export type CareWord = {
  /** The word as it's written, like "PRN" or "Respite care". */
  term: string;
  /** For a short form, what the letters stand for in plain words. */
  full?: string;
  /** One line, plain and general. */
  meaning: string;
};

export const ASK_CARE_TEAM = "Ask the care team about Elder's own care.";
export const NO_MATCH = "No care word matches. Try a shorter word.";
export const CARE_WORDS_TITLE = "Care words";

/** About 30 words, A to Z. Plain and general on purpose: a meaning here is never advice. */
export const CARE_WORDS: readonly CareWord[] = [
  { term: "ADL", full: "Activities of daily living", meaning: "Everyday activities, like bathing, dressing and eating." },
  { term: "Assisted living", meaning: "A place where people live in their own rooms, with help close by." },
  { term: "BID", full: "Twice a day", meaning: "Twice a day." },
  { term: "Blood pressure", meaning: "How hard the blood pushes on the blood vessels as the heart pumps." },
  { term: "Care plan", meaning: "A written plan of the care and help a person gets." },
  { term: "Dementia", meaning: "A word for changes in memory and thinking that make daily life harder." },
  { term: "Discharge", meaning: "Leaving a hospital to go home or to another place." },
  { term: "Fall risk", meaning: "A higher chance than usual of falling." },
  { term: "Follow-up", meaning: "A later visit or call to see how things are going." },
  { term: "Geriatrician", meaning: "A doctor who cares for older adults." },
  { term: "Heart rate", meaning: "How many times the heart beats in one minute." },
  { term: "Home health aide", meaning: "A trained helper who gives care in a person's home." },
  { term: "Hospice", meaning: "Care that puts comfort first near the end of life." },
  { term: "HS", full: "At bedtime", meaning: "At bedtime." },
  { term: "Hydration", meaning: "Getting enough to drink." },
  { term: "Incontinence", meaning: "Trouble holding in urine or stool." },
  { term: "Mobility", meaning: "How easily a person moves around." },
  { term: "NPO", full: "Nothing by mouth", meaning: "Nothing to eat or drink." },
  { term: "Occupational therapy", meaning: "Help to do everyday tasks more easily." },
  { term: "OTC", full: "Over the counter", meaning: "Sold in a shop without a prescription." },
  { term: "Palliative care", meaning: "Care that puts comfort and quality of life first." },
  { term: "Physical therapy", meaning: "Exercises and help to move better and get stronger." },
  { term: "PRN", full: "As needed", meaning: "As needed." },
  { term: "Primary care", meaning: "The main doctor or clinic a person sees for everyday health needs." },
  { term: "QID", full: "Four times a day", meaning: "Four times a day." },
  { term: "Respite care", meaning: "Short-term care that gives the usual caregiver a break." },
  { term: "Skilled nursing", meaning: "Care given by trained, licensed nurses." },
  { term: "Sundowning", meaning: "Being more confused or restless late in the day." },
  { term: "Telehealth", meaning: "A visit with a care team by phone or video." },
  { term: "TID", full: "Three times a day", meaning: "Three times a day." },
  { term: "Vitals", meaning: "Basic body measures, like heart rate, temperature and breathing." },
];

const key = (t: string) => t.toLowerCase();
const BY_TERM = new Map(CARE_WORDS.map((w) => [key(w.term), w]));

/** The listed word for some text, matched without case. */
export const careWord = (text: string): CareWord | undefined => BY_TERM.get(key(text.replace(/\s+/g, " ").trim()));

/** The whole line a person reads for one word, always ending with ASK_CARE_TEAM. */
export const meaningLine = (w: CareWord) => `${w.meaning} ${ASK_CARE_TEAM}`;

/* CC-490 AC2: the search box narrows the list as you type. A word or what its letters stand for matches. */
export function searchCareWords(query: string): CareWord[] {
  const q = key(query.replace(/\s+/g, " ").trim());
  const sorted = [...CARE_WORDS].sort((a, b) => a.term.localeCompare(b.term, "en", { sensitivity: "base" }));
  if (!q) return sorted;
  return sorted.filter((w) => key(w.term).includes(q) || (w.full ? key(w.full).includes(q) : false));
}

/** CC-490 AC4: what the polite live region says after each change. */
export function resultsLine(count: number, query: string): string {
  if (!query.trim()) return `${count} care words, A to Z`;
  if (count === 0) return NO_MATCH;
  return count === 1 ? "1 care word matches" : `${count} care words match`;
}

/* CC-489: whole words only, any case, longest first, so "Respite care" wins over a shorter word inside it. A word
   joined to letters, digits, "-" or "_" on either side isn't a match ("PRNs", "pre-BID" and "bid_1" stay plain). */

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MATCHER = new RegExp(
  `(?<![\\p{L}\\p{N}_-])(${[...CARE_WORDS].sort((a, b) => b.term.length - a.term.length).map((w) => escape(w.term).replace(/ /g, "\\s+")).join("|")})(?![\\p{L}\\p{N}_-])`,
  "giu",
);

export type CarePiece = { text: string; word?: CareWord };

/**
 * Splits text into plain pieces and listed words, in order. Joining every piece's text gives back the exact text, so
 * the record reads the same whether or not a word is underlined.
 */
export function splitCareWords(text: string): CarePiece[] {
  const out: CarePiece[] = [];
  let last = 0;
  for (const m of text.matchAll(MATCHER)) {
    const at = m.index ?? 0;
    const word = careWord(m[0]);
    if (!word) continue;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: m[0], word });
    last = at + m[0].length;
  }
  if (last < text.length || !out.length) out.push({ text: text.slice(last) });
  return out;
}

/** Whether some text has any listed word in it. */
export const hasCareWords = (text: string) => splitCareWords(text).some((p) => p.word);
