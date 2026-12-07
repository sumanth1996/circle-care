// Sprint 42, CC-331: Elder's SOS and Call always on screen. The browser checks (the bar fixed at the bottom, sizes,
// no overlap at 320 px with Larger text, stepping through prompts, I'm OK inside the ring) are in
// tests/e2e/sprint42_elder.py; these are the rules underneath, and Elder's home drawn on the server.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, ELDER, GUARDIAN } from "../data/demo";
import { evaluate, logDose } from "../data/store";
import { todayOf } from "../data/selectors";
import type { State } from "../data/types";
import { PROMPTS, dayLabel, elderDay, pickCurrent, promptCount, promptTitle, promptsWaiting, type PromptId } from "../pages/elder/homeStack";
import { GRADE_LIMIT, grade } from "../lib/readingLevel";
import ElderHome, { HelpBar } from "../pages/elder/ElderHome";

// Elder's home reads the store through useStore(). Here it reads a demo state this file sets (vi.mock is hoisted
// above the imports, so ElderHome and every card on it get this store).
const store = vi.hoisted(() => ({ state: null as unknown as State }));
vi.mock("../data/store", async (importOriginal) => {
  const real = await importOriginal<typeof import("../data/store")>();
  return { ...real, useStore: () => ({ state: store.state, actions: new Proxy({}, { get: () => () => undefined }), me: "m-elder" }) };
});

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const at = (h: number, m = 0) => new Date(2026, 9, 21, h, m); // Wednesday Oct 21 2026, the e2e suites' day
const fresh = () => { const s = seed(new Date()); evaluate(s); return s; };
const routed = (el: ReactNode) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ["/app/elder"] }, el));
const home = (s: State) => { store.state = s; return routed(createElement(ElderHome)); };
const count = (html: string, needle: string) => html.split(needle).length - 1;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(at(8, 15)); });
afterEach(() => { vi.useRealTimers(); });

/* ---------------- AC2: one prompt at a time ---------------- */

describe("CC-331 the prompts waiting for Elder, one at a time", () => {
  it("lists every prompt once, most urgent first: Undo, then a due medicine, and family notes last", () => {
    const ids = PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["undo", "pill", "weather", "signs", "planBRun", "covering", "planBAsk", "callSetup", "scam", "callChecks", "decision", "careCheck", "safeWord", "cardLine", "advanceLine", "textInvite", "layout", "notes"]);
  });

  it("names each card the way its region is named, so '2 of 3' says where she is", () => {
    expect(promptTitle("undo")).toBe("Undo your last dose");
    expect(promptTitle("notes")).toBe("Notes from your family");
    expect(promptTitle("careCheck")).toBe("Three questions from Guardian");
    expect(promptTitle("layout")).toBe("A new layout from Guardian");
    // Each title is the aria-label the prompt's own component puts on its region.
    const src = ["components/saferDoses.tsx", "components/planB.tsx", "components/away.tsx", "components/confident.tsx",
      "components/decisions.tsx", "components/careCheck.tsx", "components/homeTiles.tsx", "components/powerOut.tsx", "components/safeWord.tsx", "components/nothingLeftBehind.tsx"].map((f) => read(`src/${f}`)).join("\n");
    // Sprints 33 and 39 prompts joined the card after the merge: the check-in call prompt is named by its heading, and
    // the safe word prompt is a single link that says who suggested it.
    const byHeading = ["pill", "callSetup", "safeWord"];
    for (const p of PROMPTS.filter((x) => !byHeading.includes(x.id))) expect(src, p.id).toContain(`aria-label="${p.title}"`);
    expect(read("src/components/checkinCalls.tsx")).toContain(`<b id="pc-prompt-h">${promptTitle("callSetup")}</b>`);
    expect(read("src/components/safeWord.tsx")).toContain("suggested a family safe word");
  });

  it("counts as '1 of N'", () => {
    expect(promptCount(0, 3)).toBe("1 of 3");
    expect(promptCount(2, 3)).toBe("3 of 3");
  });

  it("at 8:15 AM her due medicine comes first and the family note after it", () => {
    const s = fresh();
    const ids = promptsWaiting(s);
    expect(ids[0]).toBe("pill");
    expect(ids).toContain("notes");
    expect(ids[ids.length - 1]).toBe("notes");
    // The order always follows PROMPTS.
    const rank = (id: PromptId) => PROMPTS.findIndex((p) => p.id === id);
    expect([...ids].sort((a, b) => rank(a) - rank(b))).toEqual(ids);
  });

  it("once she marks the dose, Undo leads and the medicine card is gone", () => {
    const s = fresh();
    logDose(s, ELDER, "med-lisinopril", "08:00", "taken");
    logDose(s, ELDER, "med-metformin", "08:00", "taken");
    const ids = promptsWaiting(s);
    expect(ids[0]).toBe("undo");
    expect(ids).not.toContain("pill");
  });

  it("keeps the card she is on, moves on when it's done, and goes away when nothing is left", () => {
    expect(pickCurrent([], null, ["pill", "notes"])).toBe("pill");
    expect(pickCurrent(["pill", "notes"], "notes", ["pill", "notes"])).toBe("notes");
    // The card's own button finished it: the next one in order shows.
    expect(pickCurrent(["pill", "decision", "notes"], "decision", ["pill", "notes"])).toBe("notes");
    // It was the last one: the one before it shows.
    expect(pickCurrent(["pill", "notes"], "notes", ["pill"])).toBe("pill");
    expect(pickCurrent(["notes"], "notes", [])).toBeNull();
    // Undo lasts 10 minutes, so it takes over the moment it appears; after that Back and Next move freely.
    expect(pickCurrent(["notes"], "notes", ["undo", "notes"])).toBe("undo");
    expect(pickCurrent(["undo", "notes"], "notes", ["undo", "notes"])).toBe("notes");
  });
});

/* ---------------- AC4: her day ring ---------------- */

describe("CC-331 Elder's day ring", () => {
  it("before she checks in: her I'm OK, each time she takes medicines and her own tasks, none done yet", () => {
    const day = elderDay(fresh());
    expect(day.parts.map((p) => `${p.kind} ${p.time}`)).toEqual([
      "checkin 08:00", "dose 08:00", "dose 12:30", "task 15:00", "dose 18:00", "task 19:00", "dose 21:00",
    ]);
    expect(day.done).toBe(0);
    expect(day.label).toBe("0 of 7 parts of your day done");
  });

  it("at 4:30 PM: checked in, morning and lunch medicines taken, water done", () => {
    vi.setSystemTime(at(16, 30));
    const day = elderDay(fresh());
    expect(day.total).toBe(7);
    expect(day.done).toBe(4);
    expect(day.parts.filter((p) => p.done).map((p) => p.kind)).toEqual(["checkin", "dose", "dose", "task"]);
  });

  it("a medicine time closes only when every medicine at that time is answered", () => {
    const s = fresh();
    logDose(s, ELDER, "med-lisinopril", "08:00", "taken");
    expect(elderDay(s).parts.find((p) => p.kind === "dose" && p.time === "08:00")?.done).toBe(false);
    logDose(s, ELDER, "med-metformin", "08:00", "skipped", "Not hungry");
    expect(elderDay(s).parts.find((p) => p.kind === "dose" && p.time === "08:00")?.done).toBe(true);
  });

  it("leaves out the I'm OK on a day she said she's resting, unless she checked in anyway", () => {
    const s = fresh();
    const today = todayOf(s);
    s.quietDays = [{ id: "q1", kind: "resting", from: today, until: today, by: ELDER, at: new Date().toISOString() } as NonNullable<State["quietDays"]>[number]];
    expect(elderDay(s).parts.some((p) => p.kind === "checkin")).toBe(false);
    s.checkins.push({ date: today, at: new Date().toISOString(), mood: "ok" } as State["checkins"][number]);
    expect(elderDay(s).parts.some((p) => p.kind === "checkin")).toBe(true);
  });

  it("says nothing is planned when there is nothing to close", () => {
    expect(dayLabel(0, 0)).toBe("Nothing planned for today");
    expect(dayLabel(3, 5)).toBe("3 of 5 parts of your day done");
  });
});

/* ---------------- AC1, AC3: the bar ---------------- */

describe("CC-331 the help bar", () => {
  it("has SOS and Call my person, each a link to its page", () => {
    const html = routed(createElement(HelpBar, { call: { who: "Guardian" } }));
    expect(html).toMatch(/^<nav class="eh-bar" aria-label="Help now">/);
    expect(html).toContain('<a class="eh-sos" aria-label="SOS. Get help now" href="/app/elder/sos"');
    expect(html).toContain('<a class="eh-call" href="/app/elder/call"');
    expect(html).toContain(">Call my person<");
    expect(html).toContain(">Guardian<");
    // Icons are decoration; the words carry the meaning.
    expect(count(html, 'aria-hidden="true"')).toBe(2);
  });

  it("shows SOS alone, full width, when she hid Call my person on My home", () => {
    const html = routed(createElement(HelpBar, { call: null }));
    expect(html).toContain('class="eh-bar solo"');
    expect(html).toContain("/app/elder/sos");
    expect(html).not.toContain("Call my person");
  });

  it("is fixed to the bottom, glass, with each button at least 64 px and the page padded to clear it", () => {
    const css = read("src/pages/elder/sprint42-elder.css");
    const bar = css.slice(css.indexOf(".eh-bar {"), css.indexOf("}", css.indexOf(".eh-bar {")));
    expect(bar).toContain("position: fixed");
    expect(bar).toMatch(/bottom: calc\(12px \+ env\(safe-area-inset-bottom\)\)/);
    expect(bar).toContain("backdrop-filter: blur(24px) saturate(1.6)");
    expect(bar).toContain("rgba(255, 255, 255, 0.68)");
    expect(bar).toMatch(/grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1\.3fr\)/); // two columns can't overlap
    const minH = Number(/\.eh-sos, \.eh-call \{[^}]*min-height: (\d+)px/.exec(css)?.[1]);
    expect(minH).toBeGreaterThanOrEqual(64);
    expect(css).toMatch(/\.eh-sos \{[^}]*background: var\(--red\)/);
    expect(css).toMatch(/\.app-elder \.eh-page \{ padding-bottom: calc\(var\(--eh-bar-h/);
    expect(css).toMatch(/\.app-elder \.elder-say-wrap \{ bottom: calc\(24px \+ var\(--eh-bar-h, 0px\)/);
    expect(css).toMatch(/html:has\(\.eh-bar\) \.app-elder \.elder-say-wrap \{ bottom: calc\(40px \+ var\(--eh-bar-h, 0px\)/);
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});

/* ---------------- Elder's home, drawn ---------------- */

describe("CC-331 Elder's home", () => {
  it("at 8:15 AM: one SOS, in the bar with Call my person; I'm OK inside the ring; one card says 1 of N", () => {
    const s = fresh();
    const html = home(s);
    expect(count(html, 'href="/app/elder/sos"')).toBe(1);
    expect(count(html, "Call my person")).toBe(1);
    const bar = html.slice(html.indexOf('<nav class="eh-bar"'), html.indexOf("</nav>", html.indexOf('<nav class="eh-bar"')));
    expect(bar).toContain('aria-label="SOS. Get help now"');
    expect(bar).toContain("Call my person");
    // The ring is a group named for her day, and the button is inside it.
    const ring = /<div class="cr eh-ring"[^>]*role="group" aria-label="0 of 7 parts of your day done"[^>]*>([\s\S]*?)<\/button>/.exec(html);
    expect(ring, "ring with I'm OK").not.toBeNull();
    expect(ring![1]).toContain('class="eh-ok"');
    expect(ring![1]).toContain(">I&#x27;m OK<");
    expect(count(html, 'class="eh-ok"')).toBe(1);
    // The prompts: one card, "1 of N", the medicine first.
    const n = promptsWaiting(s).length;
    expect(n).toBeGreaterThan(1);
    expect(html).toContain(`<section class="eh-stack many" aria-label="For you">`);
    expect(html).toContain(`>1 of ${n}<span class="sr-only">: Time for your medicine</span>`);
    expect(html).toMatch(/aria-disabled="true"[^>]*>.*?Back/);
    expect(count(html, 'class="eh-card"')).toBe(1);
    expect(count(html, 'class="elder-tile next late"')).toBe(1); // in the card, not also in the tiles
    expect(html).not.toContain('aria-label="Notes from your family"'); // waiting its turn
  });

  it("at 4:30 PM: checked in, so the ring shows her day and when she checked in", () => {
    vi.setSystemTime(at(16, 30));
    const html = home(fresh());
    expect(html).not.toContain('class="eh-ok"');
    expect(html).toMatch(/<div class="cr eh-ring"[^>]*role="img" aria-label="4 of 7 parts of your day done"/);
    expect(html).toContain("You checked in at 8:40");
    // One prompt (the family note): no counter, and her medicines tile leads the tiles.
    expect(promptsWaiting(fresh())).toEqual(["notes"]);
    expect(html).toContain('<section class="eh-stack" aria-label="For you">');
    expect(html).not.toContain('class="eh-pager"');
    expect(count(html, 'href="/app/elder/next"')).toBe(1);
  });

  it("with Call my person hidden on My home, the bar has SOS alone and there is still exactly one SOS", () => {
    const s = fresh();
    s.settings.elderHiddenTiles = ["call"];
    const html = home(s);
    expect(html).toContain('class="eh-bar solo"');
    expect(html).not.toContain("Call my person");
    expect(count(html, 'href="/app/elder/sos"')).toBe(1);
  });

  it("with nothing waiting, the card goes away", () => {
    vi.setSystemTime(at(16, 30));
    const s = fresh();
    s.memoryAids = [];
    expect(promptsWaiting(s)).toEqual([]);
    expect(home(s)).not.toContain("eh-stack");
  });

  it("keeps the SOS words: never a stand-in for 911", () => {
    const src = read("src/pages/elder/ElderHome.tsx");
    expect(src).not.toMatch(/instead of 911|no need to call 911|replaces? 911/i);
  });

  it("new words read at or below the reading level Elder's screens keep to", () => {
    for (const line of ["Tap to tell Guardian", "How are you this morning?", "Nothing planned for today", "4 of 7 parts of your day done", "done today", "Call my person", "Help now", "For you"]) {
      expect(grade(line), line).toBeLessThanOrEqual(GRADE_LIMIT);
    }
  });
});

// Guardian is the default first person to call in the demo.
it("the demo's first person to call is Guardian", () => {
  const s = fresh();
  expect(s.members.find((m) => m.favorite && m.status === "active")?.id).toBe(GUARDIAN);
});
