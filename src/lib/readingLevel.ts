// Sprint 30: Easier for Elder. CC-278: the words Elder reads are scored for reading level. Anything above grade 6 is
// listed with a plainer suggestion, and the build warns (it never fails on this). Names of medicines, people and the
// app are on an allowed list and skipped, because there's no plainer word for "Metformin".
//
// The score is the Flesch-Kincaid grade level, with a simple syllable count. It's a guide, not a judge: a short
// string has too few words for a fair grade, so a string under MIN_WORDS words is only checked for long words.

/** Elder's strings should read at grade 6 or below. */
export const GRADE_LIMIT = 6;
/** Fewer words than this and the grade isn't fair, so only long words are flagged. */
export const MIN_WORDS = 5;
/** A word of this many syllables or more is a "long word" in a short string. */
export const LONG_WORD = 4;
/** More words than this in one sentence and the suggestion says to split it. */
export const LONG_SENTENCE = 14;

/**
 * Words and names that are skipped: medicines, roles in the demo circle, the app and its parts, and a few words
 * Elder needs whatever their length. Matched whole, ignoring case.
 */
export const ALLOWED_TERMS: string[] = [
  "Circle Care", "Elder", "Guardian", "Caregiver", "Respite caregiver", "Family member", "SOS", "Face ID", "911",
  "Lisinopril", "Metformin", "Atorvastatin", "Vitamin D3", "Vitamin", "Amlodipine", "Acetaminophen", "Ibuprofen",
  "medicine", "medicines", "emergency", "pharmacy", "pharmacist", "appointment", "appointments", "everything",
  "anything", "everyone", "anyone", "somebody", "privacy", "already", "family", "caregivers", "tomorrow", "yesterday",
];

/** Plainer words for long ones that turn up in app text. */
export const PLAIN_WORDS: Record<string, string> = {
  additional: "more", alternatively: "or", approximately: "about", assistance: "help", authorize: "allow",
  automatically: "by itself", available: "ready", communicate: "talk", communication: "message", confirmation: "a yes",
  conversation: "chat", currently: "now", difficulty: "trouble", frequently: "often", immediately: "right away",
  independently: "on your own", indicate: "show", individual: "person", information: "details", medication: "medicine",
  medications: "medicines", necessary: "needed", notification: "message", notifications: "messages", particular: "this",
  permanently: "for good", previously: "before", purchase: "buy", receive: "get", regarding: "about", require: "need",
  requested: "asked for", subsequently: "then", sufficient: "enough", temporarily: "for now", unfortunately: "sorry",
  utilize: "use", verification: "check", activity: "what you did", generally: "mostly", especially: "most of all",
  administrative: "admin", insurance: "cover", physician: "doctor", definitely: "for sure", absolutely: "yes",
  accessibility: "ease of use", preferences: "choices", suggestion: "idea", conditions: "health problems", directives: "wishes",
};

/** A rough English syllable count: good enough to rank strings, not to teach spelling. */
export function syllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, (m) => m.slice(0, 1)).replace(/^y/, "");
  const groups = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ALLOWED_RE = new RegExp(`\\b(?:${[...ALLOWED_TERMS].sort((a, b) => b.length - a.length).map(escape).join("|")})\\b`, "gi");

/** The text with allowed terms swapped for a one-syllable stand-in, so a medicine's name doesn't raise the grade. */
export const withoutAllowed = (text: string) => text.replace(ALLOWED_RE, "it");

/** Words in a text: runs of letters, with apostrophes kept ("you're"). Numbers aren't words here. */
export const wordsOf = (text: string) => text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) ?? [];

/** Sentences: split on . ! ? and line breaks. A string with none is one sentence. */
export const sentencesOf = (text: string) => text.split(/[.!?]+(?:\s|$)|\n+/).map((x) => x.trim()).filter((x) => wordsOf(x).length > 0);

/** Flesch-Kincaid grade level of a text, after allowed terms are set aside. */
export function grade(text: string): number {
  const plain = withoutAllowed(text);
  const words = wordsOf(plain);
  if (!words.length) return 0;
  const sentences = Math.max(1, sentencesOf(plain).length);
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return Math.round((0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59) * 10) / 10;
}

export interface HardWord { word: string; swap?: string }

/** Long words (3+ syllables) that aren't allowed, with a plainer word where there's a known one. */
export function hardWords(text: string): HardWord[] {
  const seen = new Set<string>();
  const out: HardWord[] = [];
  for (const w of wordsOf(withoutAllowed(text))) {
    const key = w.toLowerCase();
    if (seen.has(key) || (syllables(w) < 3 && !PLAIN_WORDS[key])) continue;
    seen.add(key);
    out.push(PLAIN_WORDS[key] ? { word: w, swap: PLAIN_WORDS[key] } : { word: w });
  }
  return out;
}

export interface Finding {
  text: string;
  /** The Flesch-Kincaid grade, or null for a short string that was only checked for long words. */
  grade: number | null;
  /** What to try instead, in plain words. */
  suggestion: string;
}

/** Score one string. Returns a finding when it reads above grade 6, or null when it's fine. */
export function check(text: string): Finding | null {
  const plain = withoutAllowed(text);
  const words = wordsOf(plain);
  if (words.length === 0) return null;
  const hard = hardWords(text);
  const swaps = hard.filter((h) => h.swap).map((h) => `"${h.swap}" for "${h.word}"`);
  if (words.length < MIN_WORDS) {
    const long = hard.filter((h) => syllables(h.word) >= LONG_WORD);
    if (!long.length) return null;
    const known = long.filter((h) => h.swap).map((h) => `"${h.swap}" for "${h.word}"`);
    return { text, grade: null, suggestion: known.length ? `Try ${known.join(", ")}.` : `Try a shorter word for ${long.map((h) => `"${h.word}"`).join(", ")}.` };
  }
  const g = grade(text);
  if (g <= GRADE_LIMIT) return null;
  const tips: string[] = [];
  if (swaps.length) tips.push(`Try ${swaps.join(", ")}.`);
  const longest = Math.max(...sentencesOf(plain).map((x) => wordsOf(x).length));
  if (longest > LONG_SENTENCE) tips.push("Split it into two shorter sentences.");
  const unknown = hard.filter((h) => !h.swap).map((h) => `"${h.word}"`);
  if (unknown.length && !swaps.length) tips.push(`Try shorter words for ${unknown.slice(0, 3).join(", ")}.`);
  if (!tips.length) tips.push("Use shorter words and sentences.");
  return { text, grade: g, suggestion: tips.join(" ") };
}

/* ---------- Finding Elder's strings in the source ---------- */

export interface SourceString { text: string; line: number }

/** Strings that read as words to a person: two or more words, or one capitalised word with an end stop. */
function readable(t: string) {
  const x = t.trim();
  if (!/[A-Za-z]/.test(x)) return false;
  if (/[{}<>=;]|=>|\/app\/|var\(|^#|\.(tsx?|css|png|svg)$|^[a-z]+(?:-[a-z]+)+$|^[a-z][\w.]*$/.test(x)) return false;
  const words = wordsOf(x);
  if (words.length >= 2) return /^[A-Z"“'‘(0-9]/.test(x);
  return /^[A-Z][a-z]+[.!?]$/.test(x);
}

const lineAt = (src: string, i: number) => src.slice(0, i).split("\n").length;

/**
 * The words in a piece of TSX that a person reads: JSX text between tags, and string and template literals that
 * look like sentences (template placeholders count as one short word). Class names, paths and keys are left out.
 */
export function extractStrings(src: string, offsetLine = 0): SourceString[] {
  const out: SourceString[] = [];
  const push = (raw: string, at: number) => {
    const text = raw.replace(/\$\{[^}]*\}/g, "it").replace(/\s+/g, " ").trim();
    if (readable(text)) out.push({ text, line: lineAt(src, at) + offsetLine });
  };
  // String and template literals. Comments are skipped first, so their words aren't scored.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, p1: string) => p1 + " ".repeat(m.length - p1.length));
  for (const m of code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
    const before = code.slice(Math.max(0, m.index! - 14), m.index!);
    if (/(?:className|import|from|to|key|id|htmlFor|role|type|href|src|path|style|kind|icon|variant|tone|data-[\w-]+)\s*=?\s*\{?\s*$/.test(before)) continue;
    push(m[1] ?? m[2] ?? m[3] ?? "", m.index!);
  }
  // JSX text: what sits between a tag's ">" and the next "<" or "{", outside any braces.
  for (const m of code.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)(?=[<{])/g)) {
    const t = m[1];
    if (/^\s*\)?\s*$/.test(t) || /[;=]|\)\s*$/.test(t)) continue;
    push(t, m.index! + 1);
  }
  return out;
}

/** The source of each `export function Elder…` in a file, with the line it starts on. */
export function elderComponents(src: string): { name: string; body: string; line: number }[] {
  const out: { name: string; body: string; line: number }[] = [];
  for (const m of src.matchAll(/export (?:default )?function (Elder\w*)\s*\(/g)) {
    let i = m.index! + m[0].length;
    let depth = 1;
    while (i < src.length && depth > 0) { if (src[i] === "(") depth++; else if (src[i] === ")") depth--; i++; }
    const open = src.indexOf("{", i);
    if (open < 0) continue;
    let j = open + 1;
    depth = 1;
    while (j < src.length && depth > 0) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; j++; }
    out.push({ name: m[1], body: src.slice(m.index!, j), line: lineAt(src, m.index!) });
  }
  return out;
}
