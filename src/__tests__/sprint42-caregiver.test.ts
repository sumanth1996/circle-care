// Sprint 42, CC-332: Caregiver Today shows Now, Next and Later. The order is a pure helper, tested here on its own
// (overdue first, the earliest, ties, nothing due, nothing at all). Then the real page is drawn from the demo at a
// fixed time, the way the server would draw it, to check the shift bar, the Now card, the 3 under Next, the folded
// Later, and the Done today and Pills on hand summaries, with every row still in the page behind Show all.
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { State } from "../data/types";
import {
  planToday, compareOpen, isDueAt, DUE_EARLY_MIN, NEXT_COUNT, shiftRingLabel, shiftLeftLine, lateWords, listWords, doneSummary, pillsSummary,
  type PlanItem,
} from "../pages/caregiver/todayPlan";

// The page reads the store through useStore and useCan. Here both read a demo state the test sets up.
const store = vi.hoisted(() => ({ current: null as null | { state: State; me: string } }));
vi.mock("../data/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/store")>();
  const { can } = await import("../data/policy");
  const actions = new Proxy({}, { get: () => () => undefined });
  return {
    ...actual,
    useStore: () => ({ state: store.current!.state, me: store.current!.me, actions }),
    useCan: (action: Parameters<typeof can>[2], resource: Parameters<typeof can>[3]) => can(store.current!.state, store.current!.me, action, resource),
  };
});

const { seed, CAREGIVER } = await import("../data/demo");
const { default: CaregiverToday } = await import("../pages/caregiver/CaregiverToday");

const ROOT = resolve(__dirname, "../..");
afterEach(() => { vi.useRealTimers(); store.current = null; });

/** A plan item with sensible defaults. */
const item = (id: string, dueMin: number, extra: Partial<PlanItem<string>> = {}): PlanItem<string> =>
  ({ id, kind: "task", title: id, dueMin, done: false, overdue: false, ref: id, ...extra });
const ids = (xs: PlanItem<string>[]) => xs.map((x) => x.id);
const h = (hh: number, mm = 0) => hh * 60 + mm;

describe("CC-332 the order of Caregiver's day", () => {
  it("with nothing on the plan, there's nothing now, next, later or done", () => {
    expect(planToday([], h(9))).toEqual({ now: null, next: [], later: [], done: [] });
  });

  it("puts the earliest due item alone under Now, the next 3 under Next and the rest under Later", () => {
    const items = [item("lunch", h(12, 30)), item("walk", h(10, 30)), item("breakfast", h(8, 30)), item("shower", h(9, 30)), item("dinner", h(18)), item("tea", h(15))];
    const plan = planToday(items, h(8, 40));
    expect(plan.now?.id).toBe("breakfast");
    expect(ids(plan.next)).toEqual(["shower", "walk", "lunch"]);
    expect(plan.next).toHaveLength(NEXT_COUNT);
    expect(ids(plan.later)).toEqual(["tea", "dinner"]);
  });

  it("puts an overdue item first, even before an earlier one that isn't late yet", () => {
    // The 9:00 task isn't overdue yet; the 9:10 high-priority dose already is (it escalates twice as fast).
    const items = [item("task", h(9)), item("dose", h(9, 10), { kind: "dose", overdue: true, due: true, critical: true })];
    expect(planToday(items, h(9, 40)).now?.id).toBe("dose");
    expect([...items].sort(compareOpen).map((x) => x.id)).toEqual(["dose", "task"]);
  });

  it("among overdue items, the earliest comes first", () => {
    const items = [item("b", h(9), { overdue: true }), item("a", h(8), { overdue: true })];
    expect(planToday(items, h(11)).now?.id).toBe("a");
  });

  it("breaks a tie at the same minute: a dose before a task, high priority first, then by name", () => {
    const items = [
      item("Lunch", h(12, 30)),
      item("Vitamin D3", h(12, 30), { kind: "dose" }),
      item("Atenolol", h(12, 30), { kind: "dose" }),
      item("Warfarin", h(12, 30), { kind: "dose", critical: true }),
    ];
    const plan = planToday(items, h(12, 30));
    expect(plan.now?.id).toBe("Warfarin");
    expect(ids(plan.next)).toEqual(["Atenolol", "Vitamin D3", "Lunch"]);
    // The same input in any order gives the same plan.
    expect(planToday([...items].reverse(), h(12, 30))).toEqual(plan);
  });

  it("brings last night's open dose to Now before anything from today", () => {
    const items = [item("breakfast", h(8, 30)), item("last-night", -30, { kind: "dose", due: true, overdue: true })];
    expect(planToday(items, h(8, 30)).now?.id).toBe("last-night");
  });

  it("counts a task as due 15 minutes before its time, like a dose", () => {
    const walk = item("walk", h(10, 30));
    expect(isDueAt(walk, h(10, 30) - DUE_EARLY_MIN - 1)).toBe(false);
    expect(isDueAt(walk, h(10, 30) - DUE_EARLY_MIN)).toBe(true);
    expect(planToday([walk], h(10, 14)).now).toBeNull();
    expect(planToday([walk], h(10, 15)).now?.id).toBe("walk");
  });

  it("goes by a dose's own state when it's given: an upcoming dose isn't Now", () => {
    const upcoming = item("evening dose", h(18), { kind: "dose", due: false });
    expect(planToday([upcoming], h(17, 50)).now).toBeNull();
  });

  it("with nothing due yet, Now stays empty and Next starts with what comes first", () => {
    const plan = planToday([item("dinner", h(18)), item("lunch", h(12, 30)), item("tea", h(15)), item("bed", h(21))], h(10));
    expect(plan.now).toBeNull();
    expect(ids(plan.next)).toEqual(["lunch", "tea", "dinner"]);
    expect(ids(plan.later)).toEqual(["bed"]);
  });

  it("keeps finished items out of Now, Next and Later and lists them in the order they were due", () => {
    const plan = planToday([item("lunch", h(12, 30), { done: true }), item("breakfast", h(8, 30), { done: true, overdue: true }), item("walk", h(10, 30))], h(13));
    expect(plan.now?.id).toBe("walk");
    expect(ids(plan.done)).toEqual(["breakfast", "lunch"]);
  });
});

describe("CC-332 words on the shift bar and the summaries", () => {
  it("reads the ring out as one sentence", () => {
    expect(shiftRingLabel(4, 7)).toBe("4 of 7 shift tasks done");
    expect(shiftRingLabel(1, 1)).toBe("1 of 1 shift task done");
    expect(shiftRingLabel(0, 0)).toBe("No shift tasks today");
  });

  it("says what's left before the hand-off, and when the shift has ended", () => {
    expect(shiftLeftLine(4, 7, "2:00 PM", false)).toBe("3 tasks left before the 2:00 PM hand-off");
    expect(shiftLeftLine(6, 7, "2:00 PM", false)).toBe("1 task left before the 2:00 PM hand-off");
    expect(shiftLeftLine(7, 7, "2:00 PM", false)).toBe("All shift tasks done");
    expect(shiftLeftLine(6, 7, "2:00 PM", true)).toBe("Your shift ended at 2:00 PM. 1 task left.");
    expect(shiftLeftLine(7, 7, "2:00 PM", true)).toBe("All shift tasks done. Your shift ended at 2:00 PM.");
    expect(shiftLeftLine(0, 0, "2:00 PM", false)).toBe("Hand-off at 2:00 PM");
  });

  it("says how late in plain words", () => {
    expect(lateWords(1)).toBe("1 minute late");
    expect(lateWords(25)).toBe("25 minutes late");
    expect(lateWords(60)).toBe("1 hour late");
    expect(lateWords(70)).toBe("1 hour 10 minutes late");
    expect(lateWords(121)).toBe("2 hours 1 minute late");
  });

  it("lists a few names and counts the rest", () => {
    expect(listWords([])).toBe("");
    expect(listWords(["Breakfast"])).toBe("Breakfast");
    expect(listWords(["Breakfast", "Lunch"])).toBe("Breakfast and Lunch");
    expect(listWords(["A", "B", "C"])).toBe("A, B and C");
    expect(listWords(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
  });

  it("sums up Done today and Pills on hand in one line", () => {
    expect(doneSummary(0, 0)).toBe("Nothing done yet today");
    expect(doneSummary(4, 0)).toBe("4 done today");
    expect(doneSummary(4, 1)).toBe("4 done today, 1 not given");
    expect(pillsSummary([], 4)).toBe("None running low");
    expect(pillsSummary(["Atorvastatin", "Metformin"], 4)).toBe("2 running low: Atorvastatin and Metformin");
    expect(pillsSummary([], 0)).toBe("No medicines to count");
  });
});

/** Caregiver's Today, drawn from the demo on Wednesday, October 21, 2026 at a given local time. */
function today(hh: number, mm: number, change?: (s: State) => void) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 21, hh, mm));
  const state = seed();
  state.persona = "caregiver";
  change?.(state);
  store.current = { state, me: CAREGIVER };
  // Some ICU versions put a narrow space before AM and PM; read it as a plain space.
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(CaregiverToday))).replace(/\u202f/g, " ");
}
/** The markup of the element that opens with `start`, up to where `end` begins (or the end). */
const between = (html: string, start: string, end?: string) => {
  const i = html.indexOf(start);
  expect(i, `${start} is on the page`).toBeGreaterThanOrEqual(0);
  const j = end ? html.indexOf(end, i + start.length) : -1;
  return html.slice(i, j < 0 ? undefined : j);
};
const count = (html: string, needle: string | RegExp) => (typeof needle === "string" ? html.split(needle).length - 1 : (html.match(needle) ?? []).length);

describe("CC-332 Caregiver Today on shift", () => {
  it("AC1: a shift bar with the shift's ring, Call Guardian and End shift and hand off", () => {
    const html = today(10, 20);
    const bar = between(html, 'aria-label="Your shift"', 'aria-labelledby="cg-now-h"');
    // 3 doses in the shift (two at 8:00, one at 12:30) and 4 care tasks; both 8:00 doses, breakfast and the shower are done.
    expect(bar).toContain('role="img" aria-label="4 of 7 shift tasks done"');
    expect(bar).toContain('data-ring="4/7"');
    expect(bar).toContain('class="dr-glow"');
    expect(bar).toContain("On shift since");
    expect(bar).toContain("3 tasks left before the 2:00 PM hand-off");
    // Call Guardian dials the demo Guardian's made-up number (555-01xx), the way the emergency card does.
    expect(bar).toMatch(/<a class="btn cg-bar-call" href="tel:\+1415555017\d">.*Call Guardian<\/a>/);
    expect(bar).toMatch(/<button type="button" class="btn cg-bar-main">.*End shift and hand off<\/button>/);
    // Sticky, under the app bar.
    const css = readFileSync(resolve(ROOT, "src/pages/caregiver/sprint42-caregiver.css"), "utf8");
    expect(css).toMatch(/\.cg-bar \{[^}]*position: sticky;[^}]*top: 66px;/);
    expect(css).toMatch(/\.cg-bar \{[^}]*backdrop-filter: blur\(24px\) saturate\(1\.6\)/);
  });

  it("AC2: a dose that's due shows alone as Now with Mark given and Not given, add a reason", () => {
    const html = today(8, 10);
    const now = between(html, 'aria-labelledby="cg-now-h"', "</section>");
    // Both 8:00 doses are due; the high-priority one comes first.
    expect(now).toContain("Lisinopril 10 mg");
    expect(now).toContain("High priority");
    expect(now).toContain("Due at 8:00");
    expect(now).toMatch(/<button[^>]*>.*Mark given<\/button>/);
    expect(now).toMatch(/<button[^>]*>Not given, add a reason<\/button>/);
    expect(now).toContain('aria-label="Request a change to Lisinopril"');
    expect(count(now, "Metformin")).toBe(0);
    // Lisinopril isn't listed again as a row below (its bottle still shows under Pills on hand).
    expect(count(html, '<span class="list-title">Lisinopril')).toBe(0);
    expect(count(html, '<span class="list-title">Metformin')).toBe(2);
  });

  it("AC2: a care task that's due shows as Now with Mark done, a note and its steps", () => {
    const html = today(10, 20);
    const now = between(html, 'aria-labelledby="cg-now-h"', "</section>");
    expect(now).toContain("Morning walk, 15 minutes");
    expect(now).toMatch(/<button[^>]*>.*Mark done<\/button>/);
    expect(now).toContain('aria-label="Add a note to Morning walk, 15 minutes"');
    expect(now).toContain('href="/app/caregiver/tasks/t-walk"');
  });

  it("AC2: a late dose says how late it is", () => {
    const html = today(9, 0, (s) => { s.doses = s.doses.filter((d) => !(d.date === "2026-10-21" && d.time === "08:00")); });
    const now = between(html, 'class="cg-now late" aria-labelledby="cg-now-h"', "</section>");
    expect(now).toContain("Lisinopril 10 mg");
    expect(now).toContain("Due at 8:00 AM · 1 hour late");
  });

  it("AC3: the next 3 under Next, the rest folded under Later", () => {
    const html = today(8, 10);
    const next = between(html, 'aria-labelledby="cg-next-h"', "</section>");
    // Metformin 8:00, Breakfast 8:30, Help with shower 9:30.
    expect(count(next, /class="list-row /g)).toBe(3);
    expect(next.indexOf("Metformin")).toBeLessThan(next.indexOf("Breakfast"));
    expect(next.indexOf("Breakfast")).toBeLessThan(next.indexOf("Help with shower"));
    const later = between(html, ">Later</h2>", "</section>");
    expect(later).toContain("5 more today, until 9:00 PM");
    expect(later).toMatch(/aria-expanded="false"[^>]*>Show all 5<span class="sr-only">, later today<\/span>/);
    expect(later).toMatch(/class="cg-card-body" hidden="">/);
    // Folded, but every row is still on the page.
    for (const t of ["Morning walk, 15 minutes", "Vitamin D3", "Lunch", "Atorvastatin"]) expect(later).toContain(t);
  });

  it("AC4: Done today and Pills on hand are one-line summaries that open with Show all", () => {
    const html = today(10, 20);
    const done = between(html, ">Done today</h2>", "</section>");
    expect(done).toContain("4 done today");
    expect(done).toMatch(/>Show all 4<span class="sr-only">, done today<\/span>/);
    expect(done).toMatch(/class="cg-card-body" hidden="">/);
    // The full list is still there behind Show all: who gave each dose, and each task's steps and note.
    expect(done).toContain("Verified on shift");
    expect(done).toContain('aria-label="How to do Help with shower"');
    expect(done).toContain('aria-label="Add a note to Breakfast"');
    const pills = between(html, ">Pills on hand</h2>", "</section>");
    expect(pills).toContain("1 running low: Atorvastatin");
    expect(pills).toMatch(/>Show all 4<span class="sr-only">, pills on hand<\/span>/);
    expect(pills).toMatch(/class="cg-card-body" hidden="">/);
    expect(count(pills, /class="supply /g)).toBe(4);
  });

  it("AC5: the Now card comes straight after the shift bar, before the hand-off note and the lists", () => {
    const html = today(8, 10);
    const order = ['aria-label="Your shift"', 'aria-labelledby="cg-now-h"', "Mark given", "Last hand-off from", 'aria-labelledby="cg-next-h"', ">Later</h2>", ">Done today</h2>", ">Pills on hand</h2>"]
      .map((s) => html.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("keeps everything Today showed before: the hand-off note, what matters to Elder and the medicine history", () => {
    const html = today(8, 10);
    expect(html).toContain("I&#x27;ve read this");
    expect(html).toMatch(/Elder (checked in at|hasn&#x27;t checked in yet)/);
    expect(html).toContain('aria-label="Medicine history"');
  });

  it("with nothing due, Now says so and names what's next", () => {
    const html = today(10, 0);
    const now = between(html, 'aria-labelledby="cg-now-h"', "</section>");
    expect(now).toContain("Nothing due right now");
    expect(now).toContain("Next at 10:30");
    expect(now).toContain("Morning walk, 15 minutes");
    expect(now).not.toContain("Mark given");
  });

  it("right after a dose is marked, it stays in sight with its Undo", () => {
    const html = today(8, 10, (s) => {
      s.doses.push({ id: "dose-t", medId: "med-lisinopril", date: "2026-10-21", time: "08:00", status: "taken", by: CAREGIVER, at: new Date().toISOString(), verified: true });
    });
    const just = between(html, 'aria-label="Just marked"', "</section>");
    expect(just).toContain("Lisinopril at 8:00");
    expect(just).toContain("marked as given");
    expect(just).toContain("Undo");
    // Metformin is Now; Lisinopril has moved to Done today.
    expect(between(html, 'aria-labelledby="cg-now-h"', "</section>")).toContain("Metformin");
    expect(between(html, ">Done today</h2>", "</section>")).toContain("Lisinopril");
  });
});

describe("CC-332 Caregiver Today off shift", () => {
  it("before the shift: the bar offers Check in and the care plan stays locked", () => {
    const html = today(7, 45);
    const bar = between(html, 'aria-label="Your shift"', "</section>");
    expect(bar).toContain("Your shift · 8:00");
    expect(bar).toContain("Not checked in");
    expect(bar).toMatch(/<button[^>]*>.*Check in<\/button>/);
    expect(bar).not.toContain("Call Guardian");
    expect(bar).not.toContain('role="img"');
    expect(html).toContain("Check in to see today&#x27;s care plan");
    expect(html).not.toContain('aria-labelledby="cg-now-h"');
  });
});

describe("CC-332 design rules", () => {
  it("uses no red on Caregiver Today: late and overdue are orange", () => {
    const src = readFileSync(resolve(ROOT, "src/pages/caregiver/CaregiverToday.tsx"), "utf8");
    expect(src).not.toMatch(/badge red|var\(--red\)/);
  });

  it("turns the fold arrow without motion when the phone asks for reduced motion", () => {
    const css = readFileSync(resolve(ROOT, "src/pages/caregiver/sprint42-caregiver.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"))).toMatch(/\.cg-fold-btn svg \{\s*transition: none;/);
  });
});
