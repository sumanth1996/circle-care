// Sprint 41, Elder slice. CC-135: practice spotting a scam with made-up examples. CC-137: call, or get help, by voice
// on Elder's home, only where speech is recognised on the device. CC-141: a regular weekly call from Guardian or family
// on Elder's home. The browser checks are in tests/e2e/sprint41_elder.py; these are the rules underneath, the content
// checks, a fake speech recogniser for every phrase, and the screens drawn on the server.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Persona, State } from "../data/types";

/* ---------- A store for drawing screens: the demo data, seen by one person ---------- */

const h = vi.hoisted(() => ({ store: null as null | { state: State; me: string; actions: Record<string, () => void> } }));
vi.mock("../data/store", async (importOriginal) => {
  const real = await importOriginal<typeof import("../data/store")>();
  const { can } = await import("../data/policy");
  return {
    ...real,
    useStore: () => h.store,
    useCan: (action: Parameters<typeof can>[2], resource: Parameters<typeof can>[3]) => can(h.store!.state, h.store!.me, action, resource),
  };
});

import { seed, ELDER, GUARDIAN, CAREGIVER, FAMILY } from "../data/demo";
import { evaluate } from "../data/store";
import { meId, todayOf } from "../data/selectors";
import { fmtTime } from "../lib/time";
import { SCAM_TIPS } from "../data/scamTips";
import {
  PRACTICE_EXAMPLES, PRACTICE_KIND_LABEL, PRACTICE_NOTE, practiceOne, practiceSet, practiceVerdict, practicedLine, practicedToday,
  tellGuardianPracticed, toldGuardianToday,
} from "../data/scamPractice";
import { CALL_SCREEN_MAX, DIDNT_CATCH, callList, callNames, telOf } from "../data/elderCalls";
import {
  CALL_COUNTDOWN_S, callCountdown, commandOf, isStop, listenOnce, speakShows, voiceSupport, type Callable,
} from "../lib/voice";
import {
  REMIND_MIN, callFirstLink, callsOn, canSetWeekly, comingWeeks, elderCallLines, liveCalls, myWeeklyCall, nextCallDate, runWeeklyCalls,
  setWeeklyCall, shortTime, skipWeek, stopWeeklyCall, unskipWeek, weeklyProblem, weeklyRule,
} from "../data/weeklyCalls";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { GRADE_LIMIT, check, elderComponents, extractStrings, grade } from "../lib/readingLevel";
import ElderHome from "../pages/elder/ElderHome";
import ElderCall from "../pages/elder/ElderCall";
import Calendar from "../pages/guardian/Calendar";
import { ElderScamPage } from "../components/confident";
import { ElderScamPracticePage } from "../components/scamPractice";
import { WeeklyCallPage } from "../components/weeklyCalls";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
/** Markup as a reader sees it. */
const plain = (html: string) => html.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const count = (html: string, needle: string) => html.split(needle).length - 1;

/** Sunday Oct 25 2026, the e2e suite's day for weekly calls. The demo's weekly call is Sundays at 5 PM. */
const SUN = (hh: number, mm = 0, ss = 0) => new Date(2026, 9, 25, hh, mm, ss);
/** Wednesday Oct 21 2026 at 4:30 PM, the other suites' time. */
const WED = new Date(2026, 9, 21, 16, 30);
/** "5 PM" in the browser's own time format (the browser tests run in en-US). */
const AT5 = shortTime("17:00");

function stateAt(t: Date, persona: Persona = "elder") {
  vi.setSystemTime(t);
  const state = seed(new Date());
  state.persona = persona;
  state.signedIn = { elder: true, caregiver: true, guardian: true, family: true };
  return state;
}
function storeFor(state: State) {
  h.store = { state, me: meId(state.persona), actions: new Proxy({}, { get: () => () => {} }) as Record<string, () => void> };
  return state;
}
const draw = (el: ReactElement, at = "/app/elder") => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, el));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];

beforeEach(() => { h.store = null; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(WED); });
afterEach(() => { vi.useRealTimers(); });

/* ====================================================================================================================
   CC-135: Practice spotting a scam
   ==================================================================================================================== */

/** Real companies, banks, carriers, agencies, shops, apps and payment services. No practice example may name one. */
const REAL_BRANDS = [
  "Amazon", "Apple", "iPhone", "iTunes", "Google", "Gmail", "Microsoft", "Windows", "Outlook", "Facebook", "Meta", "Instagram",
  "WhatsApp", "TikTok", "Twitter", "Netflix", "Hulu", "Disney", "Spotify", "PayPal", "Venmo", "Zelle", "Cash App",
  "Western Union", "MoneyGram", "Bitcoin", "Coinbase", "Visa", "Mastercard", "American Express", "Amex", "Discover",
  "Chase", "Wells Fargo", "Bank of America", "Citi", "Citibank", "Capital One", "US Bank", "TD Bank", "HSBC", "Barclays",
  "Walmart", "Target", "Costco", "Best Buy", "Home Depot", "Lowe's", "eBay", "Craigslist", "Etsy", "Kroger", "Walgreens",
  "CVS", "Rite Aid", "Steam", "Xbox", "PlayStation", "Nintendo", "Google Play", "Geek Squad", "Norton", "McAfee",
  "Comcast", "Xfinity", "Verizon", "AT&T", "T-Mobile", "Sprint", "Spectrum", "USPS", "Postal Service", "UPS", "FedEx",
  "DHL", "IRS", "FBI", "Medicare", "Medicaid", "Social Security", "SSA", "FTC", "AARP", "Publishers Clearing House",
  "Uber", "Lyft", "DoorDash", "Airbnb", "Zillow", "Ring", "Nest", "Alexa", "Siri", "Yahoo", "AOL", "Zoom", "Skype",
];
const wordRe = (w: string) => new RegExp(`(^|[^A-Za-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z])`, "i");
const wordsOfExample = (x: (typeof PRACTICE_EXAMPLES)[number]) => `${x.text} ${x.clue}`;
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);

describe("CC-135 the made-up examples", () => {
  it("has 10 examples: 6 scams from the weekly tips and 4 that are safe, each with its own id", () => {
    expect(PRACTICE_EXAMPLES).toHaveLength(10);
    expect(PRACTICE_EXAMPLES.filter((x) => x.scam)).toHaveLength(6);
    expect(PRACTICE_EXAMPLES.filter((x) => !x.scam)).toHaveLength(4);
    expect(new Set(PRACTICE_EXAMPLES.map((x) => x.id)).size).toBe(10);
    const tips = new Set(SCAM_TIPS.map((t) => t.id));
    for (const x of PRACTICE_EXAMPLES.filter((e) => e.scam)) expect(tips.has(x.tipId!), x.id).toBe(true);
    expect(new Set(PRACTICE_EXAMPLES.filter((x) => x.scam).map((x) => x.tipId)).size).toBe(6);
    for (const x of PRACTICE_EXAMPLES.filter((e) => !e.scam)) expect(x.tipId, x.id).toBeUndefined();
  });

  it("covers a text, a call, an email and someone at the door, both safe and scam", () => {
    for (const kind of ["text", "call", "email", "door"] as const) {
      expect(PRACTICE_EXAMPLES.some((x) => x.kind === kind && x.scam), kind).toBe(true);
      expect(PRACTICE_EXAMPLES.some((x) => x.kind === kind && !x.scam), kind).toBe(true);
    }
    expect(Object.values(PRACTICE_KIND_LABEL)).toEqual(["A text message", "A phone call", "An email", "Someone at the door"]);
  });

  it("names no real brand, company, bank, carrier or agency", () => {
    const found = PRACTICE_EXAMPLES.flatMap((x) => REAL_BRANDS.filter((b) => wordRe(b).test(wordsOfExample(x))).map((b) => `${x.id}: ${b}`));
    expect(found).toEqual([]);
    // The check itself finds a brand when there is one.
    expect(wordRe("PayPal").test("Your PayPal account is locked")).toBe(true);
    expect(wordRe("UPS").test("It ups the stakes")).toBe(true);
    expect(wordRe("Ring").test("Bring a coat")).toBe(false);
  });

  it("has no phone number, web address, email address or real-looking amount", () => {
    for (const x of PRACTICE_EXAMPLES) {
      const t = wordsOfExample(x);
      expect(t, x.id).not.toMatch(/\d{3}[\s.)-]*\d{3}[\s.-]*\d{4}|\b\d{3}-\d{4}\b/);
      expect(t, x.id).not.toMatch(/https?:|www\.|\.(com|org|net|gov|co|io)\b/i);
      expect(t, x.id).not.toMatch(/@/);
      expect(t, x.id).not.toMatch(/[$€£]\s?\d|\d\s?(dollars|cents)\b/i);
    }
  });

  it("mentions money only in the scams, as the clue; a safe example never asks for anything", () => {
    const money = /\b(money|pay|paid|fee|fine|cash|gift cards?|bank|card|charge|price|cost|dollars?|bail)\b/i;
    for (const x of PRACTICE_EXAMPLES.filter((e) => !e.scam)) expect(wordsOfExample(x), x.id).not.toMatch(money);
    expect(PRACTICE_EXAMPLES.filter((e) => e.scam && money.test(e.text)).length).toBeGreaterThan(0);
  });

  it("follows each example with a kind clue of exactly two sentences, and never says wrong or failed", () => {
    for (const x of PRACTICE_EXAMPLES) {
      expect(sentences(x.clue), x.id).toHaveLength(2);
      for (const said of [true, false]) expect(practiceVerdict(x, said), x.id).not.toMatch(/\b(wrong|fail|failed|incorrect|mistake|bad)\b/i);
      expect(x.clue, x.id).not.toMatch(/\b(wrong|fail|failed|incorrect|mistake)\b/i);
    }
    const scam = PRACTICE_EXAMPLES.find((x) => x.scam)!;
    const safe = PRACTICE_EXAMPLES.find((x) => !x.scam)!;
    expect(practiceVerdict(scam, true)).toBe("Well spotted. This one is a scam.");
    expect(practiceVerdict(scam, false)).toBe("Good to look closely. This one is a scam.");
    expect(practiceVerdict(safe, false)).toBe("Well spotted. This one is safe.");
    expect(practiceVerdict(safe, true)).toBe("Being careful is always fine. This one is safe.");
  });

  it("reads at grade 6 or below", () => {
    for (const x of PRACTICE_EXAMPLES) {
      expect(grade(x.text), x.text).toBeLessThanOrEqual(GRADE_LIMIT);
      expect(grade(x.clue), x.clue).toBeLessThanOrEqual(GRADE_LIMIT);
    }
  });

  it("comes in a new order each time, with every example once", () => {
    const seq = [0.9, 0.1, 0.5, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6];
    let i = 0;
    const a = practiceSet(() => seq[i++ % seq.length]);
    const b = practiceSet(() => 0);
    expect([...a].map((x) => x.id).sort()).toEqual(PRACTICE_EXAMPLES.map((x) => x.id).sort());
    expect([...b].map((x) => x.id).sort()).toEqual(PRACTICE_EXAMPLES.map((x) => x.id).sort());
    expect(a.map((x) => x.id)).not.toEqual(b.map((x) => x.id));
    expect(b.map((x) => x.id)).not.toEqual(PRACTICE_EXAMPLES.map((x) => x.id));
    // The list itself is never reordered.
    expect(PRACTICE_EXAMPLES[0].id).toBe("px-code");
  });
});

describe("CC-135 what practice keeps and sends", () => {
  it("counts today's examples for Elder, and starts again on a new day", () => {
    const s = stateAt(WED);
    expect(practicedToday(s)).toBe(0);
    for (let i = 0; i < 7; i++) expect(practiceOne(s, ELDER)).toBe(true);
    expect(practicedToday(s)).toBe(7);
    expect(practicedLine(practicedToday(s))).toBe("You practiced 7 today");
    // Only the count and the day are kept: no example, no answer.
    expect(Object.keys(s.scamPractice!).sort()).toEqual(["count", "date"]);
    vi.setSystemTime(new Date(2026, 9, 22, 9, 0));
    expect(practicedToday(s)).toBe(0);
    practiceOne(s, ELDER);
    expect(s.scamPractice).toEqual({ date: todayOf(s), count: 1 });
  });

  it("writes nothing to the access log and raises no alert", () => {
    const s = stateAt(WED);
    const audits = s.audit.length;
    const alerts = s.alerts.length;
    for (let i = 0; i < 10; i++) practiceOne(s, ELDER);
    expect(s.audit.length).toBe(audits);
    expect(s.alerts.length).toBe(alerts);
  });

  it("is Elder's alone: anyone else changes nothing, and nothing is logged for them either", () => {
    const s = stateAt(WED);
    const audits = s.audit.length;
    for (const who of [GUARDIAN, CAREGIVER, FAMILY]) {
      expect(practiceOne(s, who), who).toBe(false);
      expect(tellGuardianPracticed(s, who), who).toBe(false);
    }
    expect(s.scamPractice).toBeUndefined();
    expect(s.audit.length).toBe(audits);
  });

  it("'Tell Guardian I practiced' sends Guardian only 'Elder practiced spotting scams today', once a day", () => {
    const s = stateAt(WED);
    expect(tellGuardianPracticed(s, ELDER)).toBe(false); // nothing practiced yet
    for (let i = 0; i < 7; i++) practiceOne(s, ELDER);
    const before = s.alerts.length;
    expect(tellGuardianPracticed(s, ELDER)).toBe(true);
    expect(s.alerts.length).toBe(before + 1);
    const a = s.alerts[s.alerts.length - 1];
    expect(a).toMatchObject({ to: ["guardian"], severity: "info", detail: PRACTICE_NOTE });
    expect(PRACTICE_NOTE).toBe("Elder practiced spotting scams today");
    // No count, no examples, no answers.
    expect(`${a.title} ${a.detail}`).not.toMatch(/\d/);
    expect(toldGuardianToday(s)).toBe(true);
    expect(tellGuardianPracticed(s, ELDER)).toBe(false);
    expect(s.alerts.length).toBe(before + 1);
    // Her count stays hers.
    expect(practicedToday(s)).toBe(7);
  });

  it("waits for Guardian's quiet hours like her other updates", () => {
    const s = stateAt(new Date(2026, 9, 21, 22, 30));
    practiceOne(s, ELDER);
    tellGuardianPracticed(s, ELDER);
    expect(s.alerts[s.alerts.length - 1]).toMatchObject({ detail: PRACTICE_NOTE, held: ["guardian"] });
  });
});

describe("CC-135 the practice screen", () => {
  it("is reached from 'Is this a scam?'", () => {
    storeFor(stateAt(WED));
    const html = draw(createElement(ElderScamPage), "/app/elder/scam");
    expect(html).toContain('href="/app/elder/scam-practice"');
    expect(html).toContain("Practice spotting a scam");
    expect(read("src/App.tsx")).toContain('<Route path="scam-practice" element={<ElderScamPracticePage />} />');
  });

  it("shows one example at a time with Looks safe and Looks like a scam, and no count before she starts", () => {
    storeFor(stateAt(WED));
    const html = plain(draw(createElement(ElderScamPracticePage), "/app/elder/scam-practice"));
    expect(html).toContain("Practice spotting a scam");
    expect(html).toContain("Example 1 of 10");
    expect(count(html, 'class="sp-card ')).toBe(1);
    expect(html).toContain("</svg> Looks safe</button>");
    expect(html).toContain("</svg> Looks like a scam</button>");
    expect(html).toContain('role="group" aria-label="What do you think?"');
    expect(html).not.toContain("You practiced");
    expect(html).not.toContain("Tell Guardian I practiced");
    const shown = PRACTICE_EXAMPLES.filter((x) => html.includes(x.text));
    expect(shown).toHaveLength(1);
  });

  it("shows Elder 'You practiced 7 today' and the optional Tell Guardian button", () => {
    const s = stateAt(WED);
    for (let i = 0; i < 7; i++) practiceOne(s, ELDER);
    storeFor(s);
    const html = plain(draw(createElement(ElderScamPracticePage), "/app/elder/scam-practice"));
    expect(html).toContain("You practiced 7 today");
    expect(html).toContain(">Tell Guardian I practiced</button>");
    tellGuardianPracticed(s, ELDER);
    const after = plain(draw(createElement(ElderScamPracticePage), "/app/elder/scam-practice"));
    expect(after).not.toContain(">Tell Guardian I practiced</button>");
    expect(after).toContain("Guardian will see you practiced today.");
  });

  it("shows the count to Elder only: nothing else in the app reads it", () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? (n === "__tests__" ? [] : walk(p)) : /\.tsx?$/.test(p) ? [p] : [];
    });
    const readers = walk(resolve(ROOT, "src")).filter((p) => /practicedToday|practicedLine|\.scamPractice\b/.test(readFileSync(p, "utf8")))
      .map((p) => relative(ROOT, p).split("\\").join("/")).sort();
    expect(readers).toEqual(["src/components/scamPractice.tsx", "src/data/scamPractice.ts"]);
    // The practice screen is one of Elder's routes, and nobody else's.
    const app = read("src/App.tsx");
    expect(app.match(/path="scam-practice"/g)).toHaveLength(1);
    const elderRoutes = app.slice(app.indexOf('<Route path="/app/elder"'), app.indexOf("</Route>", app.indexOf('<Route path="/app/elder"')));
    expect(elderRoutes).toContain('path="scam-practice"');
  });

  it("answers by tapping large buttons: every control on the screen is at least 44px tall", () => {
    const css = read("src/components/sprint41.css");
    for (const sel of [".sp-btn", ".sp-next", ".sp-tell", ".vc-speak", ".vc-quiet", ".vc-stop"]) {
      const body = css.match(new RegExp(`\\${sel} \\{([^}]*)\\}`))?.[1] ?? "";
      const min = Number(body.match(/min-height: (\d+)px/)?.[1]);
      expect(min, sel).toBeGreaterThanOrEqual(44);
    }
    expect(css).toMatch(/\.sp-read \{[^}]*width: 48px; height: 48px;/);
    expect(read("src/components/scamPractice.tsx")).toContain('aria-label="Read this to me"');
  });
});

/* ====================================================================================================================
   CC-137: Call or confirm by voice
   ==================================================================================================================== */

const g = globalThis as unknown as { window?: unknown };

type FakeRec = { lang: string; processLocally?: boolean; aborted: boolean };
/**
 * A fake speech recogniser. Each time listening starts it "hears" the next phrase of the script after `after` ms (or
 * nothing, then an error, when the script has run out). `available` is what the browser says about on-device speech.
 */
function fakeRecogniser(script: string[], o: { available?: string | null; after?: number } = {}) {
  const made: FakeRec[] = [];
  class Rec {
    lang = "";
    interimResults = true;
    maxAlternatives = 5;
    processLocally?: boolean;
    aborted = false;
    onresult: ((e: { results: { transcript: string }[][] }) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    private timer?: ReturnType<typeof setTimeout>;
    start() {
      made.push(this);
      const said = script.shift();
      this.timer = setTimeout(() => {
        if (this.aborted) return;
        if (said === undefined) this.onerror?.({ error: "no-speech" });
        else this.onresult?.({ results: [[{ transcript: said }]] });
        this.onend?.();
      }, o.after ?? 500);
    }
    abort() { this.aborted = true; clearTimeout(this.timer); this.onend?.(); }
  }
  if (o.available !== null) Object.assign(Rec, { available: async () => o.available ?? "available" });
  g.window = { SpeechRecognition: Rec };
  return made;
}

/** Elder's call screen in the demo: Guardian, Caregiver, Family member. */
const screenPeople = (): Callable[] => callList(stateAt(WED)).map(callNames);

describe("CC-137 AC5: the Speak button shows only where speech stays on the device", () => {
  afterEach(() => { delete g.window; });

  it("asks the browser for on-device recognition, and shows Speak only when it's available", async () => {
    vi.useRealTimers();
    fakeRecogniser([], { available: "available" });
    expect(speakShows(await voiceSupport())).toBe(true);
    for (const answer of ["downloadable", "downloading", "unavailable"]) {
      fakeRecogniser([], { available: answer });
      expect(speakShows(await voiceSupport()), answer).toBe(false);
    }
    // A browser that can't say, so recognition would go to the internet: no button.
    fakeRecogniser([], { available: null });
    expect(await voiceSupport()).toBe("cloud-only");
    expect(speakShows("cloud-only")).toBe(false);
    g.window = {};
    expect(speakShows(await voiceSupport())).toBe(false);
  });

  it("draws nothing until the browser has said yes, so a server-drawn home has no Speak button", () => {
    storeFor(stateAt(WED));
    const html = draw(createElement(ElderHome));
    expect(html).not.toContain("vc-speak");
    const src = read("src/components/elderVoice.tsx");
    expect(src).toMatch(/if \(voiceMaybe\(\)\) void voiceSupport\(\)\.then\(\(v\) => \{ if \(live\) setReady\(speakShows\(v\)\); \}\)/);
    expect(src).toMatch(/\{ready && !listening && \(/);
    expect(read("src/pages/elder/ElderHome.tsx")).toContain("<ElderSpeak />");
  });

  it("listens on the device every time, and keeps no audio or transcript", () => {
    const voice = read("src/lib/voice.ts");
    const once = voice.slice(voice.indexOf("export function listenOnce"), voice.indexOf("/* ---------------- Sprint 41"));
    expect(once).toMatch(/r\.processLocally = true;[\s\S]*r\.start\(\)/);
    const src = read("src/components/elderVoice.tsx");
    // What she says never reaches the store, storage or the log.
    expect(src).not.toMatch(/actions\.|localStorage|sessionStorage|indexedDB|audit|logView/);
    expect(voice.slice(voice.indexOf("/* ---------------- Sprint 41"))).not.toMatch(/localStorage|sessionStorage|indexedDB|fetch\(/);
  });
});

describe("CC-137 what Elder says on her home", () => {
  it("'Call' and a name on her call screen calls that person", () => {
    const people = screenPeople();
    expect(people.map((p) => p.id)).toEqual([GUARDIAN, CAREGIVER, FAMILY]);
    const cases: [string, string][] = [
      ["Call Family member", FAMILY],
      ["call family member.", FAMILY],
      ["Call family", FAMILY],
      ["Call my grandson", FAMILY],
      ["Call Guardian", GUARDIAN],
      ["Call Legal guardian", GUARDIAN],
      ["call my daughter please", GUARDIAN],
      ["Phone the caregiver", CAREGIVER],
      ["Ring Caregiver now", CAREGIVER],
    ];
    for (const [said, id] of cases) expect(commandOf(said, people), said).toEqual({ kind: "call", id });
  });

  it("'Help' or 'Emergency' means help, even inside a call", () => {
    const people = screenPeople();
    for (const said of ["Help", "help me", "Emergency", "It's an emergency", "SOS", "Call for help", "call guardian help"]) {
      expect(commandOf(said, people), said).toEqual({ kind: "help" });
    }
  });

  it("'Stop' or 'Cancel' stops", () => {
    const people = screenPeople();
    for (const said of ["Stop", "stop!", "Cancel", "please stop"]) expect(commandOf(said, people), said).toEqual({ kind: "stop" });
    expect(isStop("Stop")).toBe(true);
    expect(isStop("Don't stop")).toBe(true); // any "stop" counts: stopping a call is always safe
    expect(isStop("Stopwatch")).toBe(false);
    expect(isStop("Call Family member")).toBe(false);
  });

  it("an unknown name, no name, or anything else is unknown, so her call screen opens", () => {
    const people = screenPeople();
    for (const said of ["Call the plumber", "Call Respite caregiver", "call", "Call my", "", "Good morning", "What time is it?"]) {
      expect(commandOf(said, people), said).toEqual({ kind: "unknown" });
    }
  });

  it("a name two people share is unknown too, so she picks", () => {
    const people: Callable[] = [{ id: "a", names: ["First person", "Son"] }, { id: "b", names: ["Second person", "Son"] }];
    expect(commandOf("Call my son", people)).toEqual({ kind: "unknown" });
    expect(commandOf("Call First person", people)).toEqual({ kind: "call", id: "a" });
  });

  it("on unknown, says and shows 'I didn't catch that. Tap who you'd like to call.' and opens her call screen", () => {
    expect(DIDNT_CATCH).toBe("I didn't catch that. Tap who you'd like to call.");
    const src = read("src/components/elderVoice.tsx");
    expect(src).toMatch(/speak\(DIDNT_CATCH\);\s*nav\("\/app\/elder\/call\?heard=unknown"\);/);
    storeFor(stateAt(WED));
    const html = plain(draw(createElement(ElderCall), "/app/elder/call?heard=unknown"));
    expect(html).toContain(`role="status">${DIDNT_CATCH}</p>`);
    expect(plain(draw(createElement(ElderCall), "/app/elder/call"))).not.toContain(DIDNT_CATCH);
  });

  it("on help, opens the SOS screen, where nothing is sent until she confirms", () => {
    const src = read("src/components/elderVoice.tsx");
    expect(src).toMatch(/if \(cmd\.kind === "help"\) \{ nav\("\/app\/elder\/sos"\); return; \}/);
    expect(src).not.toMatch(/triggerSos|sendSos|actions\.sos/);
  });

  it("on a call, shows and says 'Calling Family member' with a large Stop button", () => {
    const src = read("src/components/elderVoice.tsx");
    expect(src).toContain("speak(`Calling ${m.short}`);");
    expect(src).toMatch(/<h2 id="vc-calling-h" className="vc-calling-h">Calling \{m\.short\}<\/h2>/);
    expect(src).toMatch(/className="vc-stop" onClick=\{\(\) => stopRef\.current\(\)\}>Stop<\/button>/);
    expect(src).toMatch(/role="alertdialog" aria-modal="true"/);
    expect(src).toContain("onCall: () => { openTel(telOf(m));");
  });
});

describe("CC-137 AC2: the 3-second countdown", () => {
  beforeEach(() => { vi.useRealTimers(); vi.useFakeTimers(); vi.setSystemTime(WED); });
  afterEach(() => { delete g.window; vi.useRealTimers(); });

  function countdown(listen: boolean) {
    const ticks: number[] = [];
    const out = { called: 0, stopped: 0, ticks };
    const c = callCountdown({ listen, onTick: (n) => ticks.push(n), onCall: () => { out.called += 1; }, onStop: () => { out.stopped += 1; } });
    return { ...c, out };
  }

  it("counts 3, 2, 1 and opens the call after 3 seconds, not before", async () => {
    expect(CALL_COUNTDOWN_S).toBe(3);
    const c = countdown(false);
    expect(c.out.ticks).toEqual([3]);
    await vi.advanceTimersByTimeAsync(2999);
    expect(c.out.ticks).toEqual([3, 2, 1]);
    expect(c.out.called).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(c.out.called).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(c.out.called).toBe(1);
    expect(c.out.stopped).toBe(0);
  });

  it("tapping Stop before then stops it, and the call never opens", async () => {
    const c = countdown(false);
    await vi.advanceTimersByTimeAsync(1500);
    c.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(c.out).toMatchObject({ called: 0, stopped: 1 });
    c.stop(); // a second tap changes nothing
    expect(c.out.stopped).toBe(1);
  });

  it("saying 'Stop' stops it, and the recogniser listened on the device", async () => {
    const made = fakeRecogniser(["Stop"], { after: 1200 });
    const c = countdown(true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(c.out).toMatchObject({ called: 0, stopped: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(c.out.called).toBe(0);
    expect(made).toHaveLength(1);
    expect(made[0].processLocally).toBe(true);
  });

  it("other words aren't Stop: it listens again, and 'Cancel' stops it", async () => {
    const made = fakeRecogniser(["hello", "Cancel"], { after: 800 });
    const c = countdown(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(c.out.stopped).toBe(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(c.out).toMatchObject({ called: 0, stopped: 1 });
    expect(made).toHaveLength(2);
  });

  it("hearing nothing, or a name, doesn't stop it: the call opens at 3 seconds", async () => {
    const made = fakeRecogniser(["Call Family member", "", "yes"], { after: 700 });
    const c = countdown(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(c.out).toMatchObject({ called: 1, stopped: 0 });
    // It stopped listening when the call opened.
    expect(made.at(-1)!.aborted).toBe(true);
  });

  it("closing the screen ends it quietly: no call, no 'Call stopped'", async () => {
    const made = fakeRecogniser(["Stop"], { after: 2000 });
    const c = countdown(true);
    await vi.advanceTimersByTimeAsync(500);
    c.cancel();
    await vi.advanceTimersByTimeAsync(5000);
    expect(c.out).toMatchObject({ called: 0, stopped: 0 });
    expect(made[0].aborted).toBe(true);
  });

  it("listenOnce gives what was heard, once", async () => {
    fakeRecogniser(["Call Guardian"], { after: 300 });
    const l = listenOnce();
    await vi.advanceTimersByTimeAsync(300);
    await expect(l.result).resolves.toBe("Call Guardian");
  });
});

describe("CC-137 AC1: her call screen", () => {
  it("lists up to three people, never Elder or someone not yet active, each with a phone link", () => {
    const s = stateAt(WED);
    const list = callList(s);
    expect(list.length).toBeLessThanOrEqual(CALL_SCREEN_MAX);
    expect(list.map((m) => m.id)).not.toContain(ELDER);
    expect(list.every((m) => m.status === "active")).toBe(true);
    expect(telOf({ phone: "+1 (415) 555-0119" })).toBe("tel:+14155550119");
    expect(callNames(list.find((m) => m.id === FAMILY)!).names).toEqual(["Family member", "Family member", "Grandson"]);
  });
});

/* ====================================================================================================================
   CC-141: Family schedules a regular call
   ==================================================================================================================== */

const KEY = (date: string) => `weekly-call-wc-family-${date}`;

describe("CC-141 AC1: setting up a weekly call", () => {
  it("the demo has one: Family member calls every Sunday at 5 PM", () => {
    const s = stateAt(WED);
    expect(liveCalls(s)).toHaveLength(1);
    const c = myWeeklyCall(s, FAMILY)!;
    expect(c).toMatchObject({ id: "wc-family", by: FAMILY, day: 0, time: "17:00", demo: true });
    expect(weeklyRule(c)).toBe(`Sundays at ${AT5}`);
    if (new Intl.DateTimeFormat().resolvedOptions().locale === "en-US") {
      expect(AT5).toBe("5 PM");
      expect(shortTime("17:30")).toBe("5:30 PM");
    }
    expect(AT5).not.toMatch(/\u202f|:00/);
  });

  it("Guardian or Family member sets their own day and time; it's audited with who and when only", () => {
    const s = stateAt(WED);
    expect(setWeeklyCall(s, GUARDIAN, { day: 3, time: "19:00" })).toBe(true);
    const mine = myWeeklyCall(s, GUARDIAN)!;
    expect(mine).toMatchObject({ by: GUARDIAN, day: 3, time: "19:00", skipped: [] });
    const a = lastAudit(s);
    expect(a).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "a weekly call with Elder" });
    expect(a.resource).not.toMatch(/\d|Wednesday|PM/);
    // Changing it updates the one call; it doesn't add another.
    expect(setWeeklyCall(s, GUARDIAN, { day: 4, time: "19:30" })).toBe(true);
    expect(liveCalls(s).filter((c) => c.by === GUARDIAN)).toHaveLength(1);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "updated", resource: "a weekly call with Elder" });
    expect(setWeeklyCall(s, FAMILY, { day: 6, time: "10:00" })).toBe(true);
    expect(myWeeklyCall(s, FAMILY)).toMatchObject({ id: "wc-family", day: 6, time: "10:00" });
  });

  it("Caregiver and Elder can't set one, and the refusal is audited", () => {
    const s = stateAt(WED);
    for (const who of [CAREGIVER, ELDER]) {
      expect(canSetWeekly(s, who), who).toBe(false);
      expect(setWeeklyCall(s, who, { day: 1, time: "09:00" }), who).toBe(false);
      expect(lastAudit(s)).toMatchObject({ actorId: who, action: "denied", resource: "write weeklyCalls" });
    }
    expect(liveCalls(s)).toHaveLength(1);
  });

  it("needs a day and a time", () => {
    expect(weeklyProblem({ day: 7, time: "17:00" })).toBe("Pick a day.");
    expect(weeklyProblem({ day: 0, time: "" })).toBe("Pick a time.");
    expect(weeklyProblem({ day: 0, time: "25:00" })).toBe("Pick a time.");
    expect(weeklyProblem({ day: 0, time: "17:00" })).toBeNull();
  });

  it("while Elder pauses sharing, Family member can't see or change it; Guardian still can", () => {
    const s = stateAt(WED);
    s.settings.sharingPaused = true;
    expect(canSetWeekly(s, FAMILY)).toBe(false);
    expect(setWeeklyCall(s, FAMILY, { day: 1, time: "09:00" })).toBe(false);
    expect(callsOn(s, FAMILY, "2026-10-25")).toEqual([]);
    expect(canSetWeekly(s, GUARDIAN)).toBe(true);
    expect(callsOn(s, GUARDIAN, "2026-10-25")).toHaveLength(1);
  });

  it("shows on Guardian's calendar: on the Sundays from when it was set up, never on other days", () => {
    const s = stateAt(WED);
    expect(callsOn(s, GUARDIAN, "2026-10-25")).toEqual([{ call: myWeeklyCall(s, FAMILY), skipped: false }]);
    expect(callsOn(s, GUARDIAN, "2026-11-01")).toHaveLength(1);
    expect(callsOn(s, GUARDIAN, "2026-10-26")).toEqual([]);
    expect(callsOn(s, GUARDIAN, "2026-08-02")).toEqual([]); // a Sunday before it was set up
    expect(callsOn(s, CAREGIVER, "2026-10-25")).toEqual([]);
  });

  it("draws on Guardian's calendar: a 'Weekly call' chip on the day, and the call in the day's list", () => {
    storeFor(stateAt(SUN(16, 30), "guardian"));
    const html = plain(draw(createElement(Calendar), "/app/guardian/calendar"));
    expect(html).toContain(`, weekly call ${fmtTime("17:00")}"`);
    expect(count(html, 'class="cal-chip chip-call"')).toBe(1);
    expect(html).toContain('href="/app/guardian/weekly-call"');
    expect(html).toContain(`<b>Weekly call</b>, ${AT5}`);
    expect(html).toContain("Family member calls Elder");
  });

  it("lists the coming weeks on the caller's own page, with 'Can't make it this week' on the next one", () => {
    const s = stateAt(WED, "family");
    expect(comingWeeks(s, myWeeklyCall(s, FAMILY)!).map((w) => w.date)).toEqual(["2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15"]);
    storeFor(s);
    const html = plain(draw(createElement(WeeklyCallPage), "/app/family/weekly-call"));
    expect(html).toContain("Your weekly call with Elder");
    expect(html).toContain(`Sundays at ${AT5}`);
    expect(html).toContain(`Call with Family member at ${AT5}`);
    expect(count(html, ">Can't make it this week</button>")).toBe(1);
    expect(html).toContain(">Stop weekly call</button>");
  });

  it("Guardian, with no call of her own, gets the form and sees who else calls", () => {
    storeFor(stateAt(WED, "guardian"));
    const html = plain(draw(createElement(WeeklyCallPage), "/app/guardian/weekly-call"));
    expect(html).toContain(">Save weekly call</button>");
    expect(html).toContain("Also calling Elder");
    expect(html).toContain(`Sundays at ${AT5}`);
  });

  it("is in Guardian's menu and Family member's, and routed for both", () => {
    expect(GUARDIAN_TOOLS["/app/guardian/weekly-call"]).toMatchObject({ group: "plan" });
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain('{ to: "/app/guardian/weekly-call", label: "Weekly call", icon: PhoneCall }');
    expect(shell).toContain('canSetWeekly(state, meId("family")) ? [{ to: "/app/family/weekly-call", label: "Weekly call", icon: PhoneCall }] : []');
    expect(read("src/App.tsx").match(/<Route path="weekly-call" element=\{<WeeklyCallPage \/>\} \/>/g)).toHaveLength(2);
    const a11y = read("tests/e2e/a11y.py");
    for (const p of ["/app/elder/scam-practice", "/app/guardian/weekly-call", "/app/family/weekly-call"]) expect(a11y).toContain(`"${p}"`);
  });
});

describe("CC-141 AC2 – AC3: on Elder's home, on the day", () => {
  it("from the morning: 'Call with Family member at 5 PM', with their picture", () => {
    const s = stateAt(SUN(9, 0));
    const lines = elderCallLines(s);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ tone: "today", text: `Call with Family member at ${AT5}` });
    expect(lines[0].who.id).toBe(FAMILY);
  });

  it("10 minutes before: 'Family member calls you in 10 minutes', counting down", () => {
    expect(REMIND_MIN).toBe(10);
    expect(elderCallLines(stateAt(SUN(16, 50)))[0]).toMatchObject({ tone: "soon", text: "Family member calls you in 10 minutes" });
    expect(elderCallLines(stateAt(SUN(16, 55)))[0].text).toBe("Family member calls you in 5 minutes");
    expect(elderCallLines(stateAt(SUN(16, 59, 30)))[0].text).toBe("Family member calls you in 1 minute");
    expect(elderCallLines(stateAt(SUN(16, 49)))[0].tone).toBe("today");
  });

  it("stays a while after the time, then goes; nothing on other days", () => {
    expect(elderCallLines(stateAt(SUN(17, 30)))[0]).toMatchObject({ tone: "today", text: `Call with Family member at ${AT5}` });
    expect(elderCallLines(stateAt(SUN(18, 1)))).toEqual([]);
    expect(elderCallLines(stateAt(new Date(2026, 9, 26, 16, 50)))).toEqual([]);
    expect(elderCallLines(stateAt(WED))).toEqual([]);
  });

  it("draws on her home with the caller's picture, at her text size, linking to her call screen with them first", () => {
    storeFor(stateAt(SUN(16, 50)));
    const html = plain(draw(createElement(ElderHome)));
    expect(html).toContain('aria-label="Calls today"');
    expect(html).toContain('class="elder-tile wc-line soon"');
    expect(html).toContain('<span class="v" style="display:block">Family member calls you in 10 minutes</span>');
    expect(html).toContain(`href="${callFirstLink(FAMILY)}"`);
    expect(callFirstLink(FAMILY)).toBe("/app/elder/call?first=m-family");
    // The SOS and Call bar is still there.
    expect(html).toContain('href="/app/elder/sos"');
  });

  it("the caller gets one in-app reminder 10 minutes before", () => {
    const s = stateAt(SUN(16, 49));
    evaluate(s);
    expect(s.alerts.some((a) => a.key === KEY("2026-10-25"))).toBe(false);
    vi.setSystemTime(SUN(16, 50));
    evaluate(s);
    const a = s.alerts.find((x) => x.key === KEY("2026-10-25"))!;
    expect(a).toMatchObject({ to: ["family"], severity: "info", detail: `Your weekly call with Elder is at ${AT5}.`, link: "/app/family/weekly-call" });
    expect(a.held).toBeUndefined();
    vi.setSystemTime(SUN(16, 55));
    evaluate(s);
    expect(s.alerts.filter((x) => x.key === KEY("2026-10-25"))).toHaveLength(1);
  });

  it("no reminder once the time has passed", () => {
    const s = stateAt(SUN(17, 0));
    runWeeklyCalls(s);
    expect(s.alerts.some((a) => a.key === KEY("2026-10-25"))).toBe(false);
  });

  it("Guardian's reminder waits for her quiet hours", () => {
    const s = stateAt(SUN(20, 0));
    setWeeklyCall(s, GUARDIAN, { day: 0, time: "22:30" });
    vi.setSystemTime(SUN(22, 25));
    runWeeklyCalls(s);
    const a = s.alerts.find((x) => x.key?.startsWith(`weekly-call-${myWeeklyCall(s, GUARDIAN)!.id}`))!;
    expect(a).toMatchObject({ to: ["guardian"], held: ["guardian"], link: "/app/guardian/weekly-call" });
    expect(elderCallLines(s).map((l) => l.text)).toContain("Guardian calls you in 5 minutes");
  });

  it("no reminder for Family member while Elder pauses sharing", () => {
    const s = stateAt(SUN(16, 52));
    s.settings.sharingPaused = true;
    runWeeklyCalls(s);
    expect(s.alerts.some((a) => a.key === KEY("2026-10-25"))).toBe(false);
  });
});

describe("CC-141 AC4: Can't make it this week", () => {
  it("skips only the next call; Elder is told when they'll call next", () => {
    const s = stateAt(WED);
    expect(skipWeek(s, FAMILY, "wc-family")).toBe(true);
    expect(myWeeklyCall(s, FAMILY)!.skipped).toEqual(["2026-10-25"]);
    expect(lastAudit(s)).toMatchObject({ actorId: FAMILY, action: "updated", resource: "a weekly call with Elder" });
    expect(comingWeeks(s, myWeeklyCall(s, FAMILY)!).map((w) => w.skipped)).toEqual([true, false, false, false]);
    vi.setSystemTime(SUN(9, 0));
    expect(elderCallLines(s)).toEqual([expect.objectContaining({ tone: "skipped", text: "Family member can't call today and will call next Sunday." })]);
    // No reminder for the skipped week.
    vi.setSystemTime(SUN(16, 52));
    runWeeklyCalls(s);
    expect(s.alerts.some((a) => a.key === KEY("2026-10-25"))).toBe(false);
    // The week after is back to normal.
    vi.setSystemTime(new Date(2026, 10, 1, 16, 52));
    expect(elderCallLines(s)[0]).toMatchObject({ tone: "soon", text: "Family member calls you in 8 minutes" });
    runWeeklyCalls(s);
    expect(s.alerts.some((a) => a.key === KEY("2026-11-01"))).toBe(true);
  });

  it("names the call's own day", () => {
    const s = stateAt(new Date(2026, 9, 19, 9, 0)); // Monday
    setWeeklyCall(s, FAMILY, { day: 2, time: "18:00" });
    skipWeek(s, FAMILY, "wc-family");
    vi.setSystemTime(new Date(2026, 9, 20, 9, 0)); // Tuesday
    expect(elderCallLines(s)[0].text).toBe("Family member can't call today and will call next Tuesday.");
  });

  it("'I can call after all' puts the week back", () => {
    const s = stateAt(WED);
    skipWeek(s, FAMILY, "wc-family");
    expect(unskipWeek(s, FAMILY, "wc-family")).toBe(true);
    expect(myWeeklyCall(s, FAMILY)!.skipped).toEqual([]);
    expect(nextCallDate(s, myWeeklyCall(s, FAMILY)!)).toBe("2026-10-25");
  });

  it("only the caller can skip or stop it: Guardian can't change Family member's call", () => {
    const s = stateAt(WED);
    expect(skipWeek(s, GUARDIAN, "wc-family")).toBe(false);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "change someone else's weekly call with Elder" });
    expect(stopWeeklyCall(s, GUARDIAN, "wc-family")).toBe(false);
    expect(myWeeklyCall(s, FAMILY)!.skipped).toEqual([]);
    expect(liveCalls(s)).toHaveLength(1);
    expect(skipWeek(s, CAREGIVER, "wc-family")).toBe(false);
  });
});

describe("CC-141 AC5: tapping the line", () => {
  it("opens her call screen with that person first", () => {
    storeFor(stateAt(WED));
    const first = draw(createElement(ElderCall), callFirstLink(FAMILY));
    const plainList = draw(createElement(ElderCall), "/app/elder/call");
    const order = (html: string) => [...html.matchAll(/aria-label="Call ([^"]+)"/g)].map((m) => m[1]);
    expect(order(first)[0]).toBe("Family member");
    expect(order(plainList)[0]).toBe("Guardian");
    expect(order(first)).toHaveLength(order(plainList).length);
    expect(first).toContain('href="tel:+14155550119"');
  });

  it("puts someone not in her favorites on the screen when the line names them", () => {
    const s = stateAt(WED);
    s.members = s.members.map((m) => (m.id === FAMILY ? { ...m, favorite: false } : m));
    expect(callList(s).map((m) => m.id)).not.toContain(FAMILY);
    expect(callList(s, FAMILY)[0].id).toBe(FAMILY);
    expect(callList(s, ELDER).map((m) => m.id)).not.toContain(ELDER);
  });
});

describe("CC-141 AC6: stopping a weekly call", () => {
  it("leaves Elder's home and doesn't come back next week; the log keeps who and when only", () => {
    const s = stateAt(WED);
    expect(stopWeeklyCall(s, FAMILY, "wc-family")).toBe(true);
    const c = s.weeklyCalls!.find((x) => x.id === "wc-family")!;
    expect(c.stoppedBy).toBe(FAMILY);
    expect(c.stoppedAt).toBe(new Date().toISOString());
    const a = lastAudit(s);
    expect(a).toMatchObject({ actorId: FAMILY, action: "removed", resource: "a weekly call with Elder" });
    expect(a.resource).not.toMatch(/\d|Sunday|PM/);
    expect(JSON.stringify(s.audit.slice(-1))).not.toContain("17:00");
    for (const t of [SUN(16, 50), new Date(2026, 10, 1, 16, 50), new Date(2026, 10, 8, 9, 0)]) {
      vi.setSystemTime(t);
      expect(elderCallLines(s)).toEqual([]);
      runWeeklyCalls(s);
    }
    expect(s.alerts.some((x) => x.key?.startsWith("weekly-call-wc-family"))).toBe(false);
    expect(callsOn(s, GUARDIAN, "2026-11-01")).toEqual([]);
    expect(myWeeklyCall(s, FAMILY)).toBeUndefined();
    // They can set a new one later.
    expect(setWeeklyCall(s, FAMILY, { day: 0, time: "17:00" })).toBe(true);
    expect(liveCalls(s)).toHaveLength(1);
  });

  it("a call from someone who has left the circle no longer shows", () => {
    const s = stateAt(SUN(16, 50));
    s.members = s.members.map((m) => (m.id === FAMILY ? { ...m, status: "removed" as typeof m.status } : m));
    expect(elderCallLines(s)).toEqual([]);
  });
});

/* ====================================================================================================================
   All three: Elder's words, data and docs
   ==================================================================================================================== */

describe("Sprint 41 Elder's words read at grade 6 or below", () => {
  it("on the practice screen, the Speak button and the weekly call line", () => {
    const strings = ["src/components/scamPractice.tsx", "src/components/elderVoice.tsx", "src/components/weeklyCalls.tsx"]
      .flatMap((f) => elderComponents(read(f)))
      .flatMap((c) => extractStrings(c.body));
    expect(strings.length).toBeGreaterThan(15);
    expect(strings.map((x) => x.text).filter((t) => check(t))).toEqual([]);
    for (const t of [DIDNT_CATCH, "Family member can't call today and will call next Sunday.", "Family member calls you in 10 minutes"]) expect(check(t), t).toBeNull();
  });
});

describe("Sprint 41 data, roles and docs", () => {
  it("classifies the new records and lists them in the data inventory", () => {
    const inv = read("docs/compliance/09-data-inventory.md");
    expect(inv).toContain("| `ScamPractice` |");
    expect(inv).toContain("| `WeeklyCall` |");
    expect(read("docs/security/permission-matrix.md")).toContain("| `weeklyCalls` |");
  });

  it("runs the browser checks in the Browser tests workflow, after the Sprint 42 Guardian checks", () => {
    const wf = read(".github/workflows/browser-tests.yml");
    const step = wf.indexOf("python tests/e2e/retry.py tests/e2e/sprint41_elder.py");
    expect(step).toBeGreaterThan(wf.indexOf("python tests/e2e/retry.py tests/e2e/sprint42_guardian.py"));
    expect(wf.slice(wf.lastIndexOf("- name:", step), step)).toContain("if: ${{ !cancelled() && steps.serve.outcome == 'success' }}");
    const readme = read("README.md");
    expect(readme).toContain("sprint41-elder.test.tsx");
    expect(readme).toContain("sprint41_elder.py");
  });
});
