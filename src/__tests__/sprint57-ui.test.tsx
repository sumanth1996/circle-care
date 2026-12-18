// Sprint 57 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint57.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ListChecks } from "lucide-react";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { EmptyState, ToastProvider } from "../components/ui";
import { clock, todayOf } from "../data/selectors";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import type { Persona, State } from "../data/types";
import { S57Page } from "../components/sprint57";
import { S57_FOR, S57_PATHS } from "../components/s57Paths";
import { s57Items } from "../components/s57Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";
import { ForMe, WeekStories } from "../pages/site/Sprint57Site";
import { EXAMPLES } from "../data/examples";
import * as papers from "../data/papers";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();

const noon = (persona: Persona) => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));

function draw(s: State | null, el: ReactElement, path = "/app") {
  const st = s ?? noon("guardian");
  const inner = createElement(StoreCtx.Provider, { value: { state: st, me: idOf(st.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}
const page = (s: State, path: (typeof S57_PATHS)[number], url = "/app") => text(draw(s, createElement(S57Page, { path }), url));

describe("Sprint 57 pages, menus and styles", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S57_FOR[p]) expect(draw(noon(p), createElement(S57Page, { path })), `${p} ${path}`).toContain("<h1>");
    }
  });

  it("lists the pages each persona may open, as real routes, in the role switch and the accessibility run", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S57_PATHS.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s57Items(p).length).toBe(S57_FOR[p].length);
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S57_FOR[p]) {
        expect(app, `${p} ${path}`).toContain(`<S57Page path="${path}" />`);
        expect(ROLE_ROUTES[p]).toContain(path);
        expect(a11y).toContain(`"/app/${p}/${path}"`);
      }
    }
    for (const p of ["elder", "family", "caregiver"] as const) expect(S57_FOR[p]).not.toContain("recaps");
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    for (const f of ["src/components/sprint57.css", "src/pages/site/sprint57-site.css"]) expect(read(f), f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(read("src/appStyles.ts")).toContain("./components/sprint57.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("Know Where Things Are (sprint57.py)");
    expect(wf.indexOf("sprint57.py")).toBeGreaterThan(wf.indexOf("sprint56.py"));
  });
});

describe("CC-505, CC-506: the everyday aids page", () => {
  it("lists aids with where they're kept, and Elder gets Hide from circle", () => {
    const t = page(noon("elder"), "aids");
    expect(t).toContain("Reading glasses");
    expect(t).toContain("Kept: Bedside table, top drawer");
    expect(t).toContain("Hide from circle");
    expect(t).toContain("Show to circle");
  });
  it("Family doesn't see the aid Elder hid, and can't hide one", () => {
    const t = page(noon("family"), "aids");
    expect(t).toContain("Reading glasses");
    expect(t).not.toContain("Walking cane");
    expect(t).not.toContain("Hide from circle");
  });
  it("shows a reminder's rhythm and who gets it, and Done on its day", () => {
    const s = noon("guardian");
    expect(page(s, "aids")).toContain("Every 7 days, to");
    s.dailyAids!.find((a) => a.id === "aid-demo-2")!.nextOn = todayOf(s);
    expect(page(s, "aids")).toContain("Done");
  });
});

describe("CC-505: a caregiver off shift", () => {
  it("sees a note instead of the list, and no add form", () => {
    const s = noon("caregiver");
    s.shifts = []; s.visits = [];
    const t = page(s, "aids");
    expect(t).toContain("while you're on shift");
    expect(t).not.toContain("Add aid");
  });
});

describe("CC-528, CC-529: where papers are kept", () => {
  it("has a short type list and a place field, and no upload", () => {
    const html = draw(noon("guardian"), createElement(S57Page, { path: "papers" }));
    for (const k of papers.PAPER_KINDS) expect(html).toContain(k.label);
    expect(html).not.toMatch(/type="file"/);
    expect(text(html)).toContain("Only Guardian");
    expect(text(html)).toContain("Whole circle");
  });
  it("Family sees only what's shared with the circle", () => {
    const t = page(noon("family"), "papers");
    expect(t).toContain("Insurance cards");
    expect(t).not.toContain("Will");
  });
  it("Guardian can't change what Elder chose", () => {
    const html = draw(noon("guardian"), createElement(S57Page, { path: "papers" }));
    expect(text(html)).toContain("Elder chose this, so it stays as she set it.");
    expect(html).toMatch(/role="radio"[^>]*disabled=""/);
  });
});

describe("CC-526, CC-527: past recaps", () => {
  it("opens yesterday's recap with Add to visit prep", () => {
    const t = page(noon("guardian"), "recaps");
    expect(t).toContain("Past recaps");
    expect(t).toContain("Doses");
    expect(t).toContain("Add to visit prep");
  });
  it("a day with nothing kept says No recap for this day", () => {
    const s = noon("guardian");
    expect(page(s, "recaps", `/app/guardian/recaps?date=${day(s, -4)}`)).toContain("No recap for this day");
  });
  it("with no appointment, the button is off and says No appointment yet", () => {
    const s = noon("guardian");
    s.appointments = [];
    const html = draw(s, createElement(S57Page, { path: "recaps" }));
    expect(text(html)).toContain("No appointment yet");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Add to visit prep/);
  });
});

describe("CC-536: examples on empty screens", () => {
  it("shows the purpose line and See an example, and no example until asked", () => {
    const html = draw(null, createElement(EmptyState, { icon: ListChecks, text: "No care tasks yet.", action: "Add a care task", onAction: () => undefined, examples: EXAMPLES.tasks }));
    const t = text(html);
    expect(t).toContain(EXAMPLES.tasks.purpose);
    expect(t).toContain("See an example");
    expect(t).toContain("Add a care task");
    expect(t).not.toContain(EXAMPLES.tasks.items[0].title);
  });
  it("is wired on Guardian's tasks, notes, calendar and contacts, and Add my own opens the routine form", () => {
    expect(read("src/components/training.tsx")).toContain("examples={EXAMPLES.tasks}");
    expect(read("src/pages/shared/Notes.tsx")).toContain("EXAMPLES.notes");
    expect(read("src/pages/guardian/Calendar.tsx")).toContain("EXAMPLES.calendar");
    expect(read("src/components/sprint49.tsx")).toContain("examples={EXAMPLES.contacts}");
    expect(read("src/pages/guardian/Medications.tsx")).toContain('params.get("add") === "routine"');
  });
});

describe("CC-534, CC-535: the homepage", () => {
  it("offers Is this for me? with a skip to the demo", () => {
    const t = text(draw(null, createElement(ForMe)));
    expect(t).toContain("Is this for me?");
    expect(t).toContain("Skip to the demo");
    expect(t).toContain("Nothing you pick is saved");
  });
  it("shows three dummy-profile stories, each with See it in the demo", () => {
    const html = draw(null, createElement(WeekStories));
    expect(html.match(/Dummy profile demo/g)).toHaveLength(3);
    expect(html.match(/>See it in the demo</g)).toHaveLength(3);
    expect(html).toContain('href="/app?role=guardian"');
  });
  it("sits on the homepage after the build facts", () => {
    const landing = read("src/pages/Landing.tsx");
    expect(landing.indexOf("<ForMe />")).toBeGreaterThan(landing.indexOf("<BuildFactsStrip />"));
  });
});
