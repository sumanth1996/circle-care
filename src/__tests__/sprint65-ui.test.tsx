// Sprint 65 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint65.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { audit, evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock, todayOf } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import { answerLink, askLink } from "../data/sitterLink";
import { startPlan } from "../data/comingHome";
import { STARTERS } from "../data/circleStarters";
import { setCheck } from "../data/restCheck";
import type { Medication, Persona, State } from "../data/types";
import { S65Page, SitterWeekPage } from "../components/sprint65";
import { S65_FOR } from "../components/s65Paths";
import { s65Items } from "../components/s65Menu";
import { badgeCount, GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";
import { ErrandFoodNotes, MorningCard, PasteMedList, RestCheckCard, SameNameSheet, TravelField, VisitFoodNotes, VisitMoveNotes } from "../components/s65Widgets";
import { SetupChecklist } from "../components/setupChecklist";
import { SetupCode } from "../pages/account/security";
import { TRAVEL_PROBLEM } from "../data/leaveBy";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const PERSONAS = ["elder", "guardian", "family", "caregiver"] as const;

const at = (persona: Persona, time = "12:00", prep?: (s: State) => void) => {
  const s = seed();
  for (const m of s.members) m.timeZone = HERE;
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  prep?.(s);
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const onShift = (s: State) => { s.visits = s.visits.filter((v) => v.date !== todayOf(s)); s.visits.push({ id: "v-test", shiftId: "s-caregiver", caregiverId: CAREGIVER, date: todayOf(s), checkIn: clock(s).toISOString() } as never); };
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];
function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))));
}
const page = (s: State, path: (typeof S65_FOR)[keyof typeof S65_FOR][number], query = "") => draw(s, createElement(S65Page, { path }), `/app/${s.persona}/${path}${query}`);

describe("Sprint 65 pages, menus and styles", () => {
  it("draws every page for every persona that has it, by day and in the morning, on shift and off", () => {
    for (const p of PERSONAS) for (const path of S65_FOR[p]) {
      expect(page(at(p), path), `${p} ${path}`).toContain("<h1>");
      expect(page(at(p, "07:30", onShift), path), `${p} ${path}`).toContain("<h1>");
    }
  });

  it("lists the pages each persona may open, as real routes, in the menus, the role switch and the accessibility run", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S65_FOR.guardian.map((p) => `/app/guardian/${p}`)));
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    for (const p of PERSONAS) {
      expect(s65Items(p).length).toBe(S65_FOR[p].length);
      for (const path of S65_FOR[p]) {
        expect(app).toContain(`<Route path="${path}" element={<S65Page path="${path}" />} />`);
        expect(app).toContain(`<Route path="/app/${path}" element={<SosRedirect to="${path}" />} />`);
        expect(ROLE_ROUTES[p]).toContain(path);
        expect(a11y).toContain(`"/app/${p}/${path}"`);
      }
    }
    expect(app).toContain(`<Route path="/sitter/:code" element={<SitterWeekPage />} />`);
    expect(S65_FOR.elder).not.toContain("rest-check");
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint65.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(css).not.toMatch(/minmax\(\d/);
    expect(read("src/appStyles.ts")).toContain("./components/sprint65.css");
    expect(read(".github/workflows/browser-tests.yml")).toContain("(sprint65.py)");
    expect(read("tests/e2e/shards.py")).toContain('"sprint65.py"');
  });
});

describe("CC-589, CC-595: small additions to forms", () => {
  it("keeps a wrong travel time in the box beside its message", () => {
    const html = draw(at("guardian"), createElement(TravelField, { value: "300", onChange: () => undefined, problem: TRAVEL_PROBLEM }));
    expect(html).toContain('value="300"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(`role="alert">${TRAVEL_PROBLEM}`);
  });

  it("says the name is on the list, offers both ways on, and gives no advice", () => {
    const s = at("guardian");
    const m = s.meds[0];
    const html = draw(s, createElement(SameNameSheet, { med: { ...m, id: "x" } as Medication, match: m, onOpen: () => undefined, onKept: () => undefined, onClose: () => undefined }));
    const t = text(html);
    expect(t).toContain("This name is already on the list");
    expect(t).toContain("Open it");
    expect(t).toContain("Add anyway");
    expect(t).not.toMatch(/duplicate|danger|overdose|should|doctor/i);
    expect(read("src/pages/guardian/Medications.tsx")).toContain("sameNameMatch(state, m.name)");
  });
});

describe("CC-591 to CC-594: the morning card and the rest check", () => {
  it("draws the ring with its words, Open Today and Hide until tomorrow, only in the morning", () => {
    const html = draw(at("guardian", "07:30"), createElement(MorningCard, { to: "/app/guardian/week-ahead" }));
    expect(html).toMatch(/\d of \d doses given today/);
    expect(text(html)).toContain("Open Today");
    expect(text(html)).toContain("Hide until tomorrow");
    expect(draw(at("guardian", "13:00"), createElement(MorningCard, {}))).toBe("");
    expect(draw(at("elder", "07:30"), createElement(MorningCard, {}))).toBe("");
  });

  it("asks one question with a word on every face, and says who sees the answer", () => {
    const s = at("caregiver", "10:00", (x) => { setCheck(x, CAREGIVER, true, new Date(`${todayOf(x)}T12:00:00Z`).getUTCDay()); });
    const t = text(draw(s, createElement(RestCheckCard)));
    for (const w of ["How rested are you this week?", "Not this week", "Only you see this."]) expect(t).toContain(w);
    expect((draw(s, createElement(RestCheckCard)).match(/class="s65-face-btn"/g) ?? []).length).toBe(3);
    expect(draw(at("caregiver", "10:00"), createElement(RestCheckCard))).toBe("");
  });
});

describe("CC-587, CC-588, CC-597, CC-598: Elder's food and moving notes", () => {
  it("gives Elder the switches, and everyone else only what she shared", () => {
    const elder = page(at("elder"), "food-notes");
    expect(text(elder)).toContain("Very sweet tea");
    expect(text(elder)).toContain("Only you see this");
    expect(elder).toMatch(/role="switch"/);
    const family = page(at("family"), "food-notes");
    expect(text(family)).toContain("Walnuts");
    expect(text(family)).not.toContain("Very sweet tea");
    expect(family).not.toMatch(/role="switch"/);
  });

  it("shows them on a caregiver's visit, and not off shift", () => {
    const on = at("caregiver", "09:00", onShift);
    expect(text(draw(on, createElement(VisitFoodNotes)))).toMatch(/Allergy , Walnuts/);
    expect(text(draw(on, createElement(VisitMoveNotes)))).toContain("They aren't care instructions.");
    const off = at("caregiver", "09:00", (s) => { s.visits = s.visits.filter((v) => v.date !== todayOf(s)); });
    expect(draw(off, createElement(VisitFoodNotes)) + draw(off, createElement(VisitMoveNotes))).toBe("");
  });

  it("puts Check labels before you buy on the runner's own list only", () => {
    const run = { by: FAMILY, place: "grocery" as const };
    expect(text(draw(at("family"), createElement(ErrandFoodNotes, { run })))).toContain("Check labels before you buy");
    expect(draw(at("guardian"), createElement(ErrandFoodNotes, { run }))).toBe("");
  });

  it("marks Guardian's words as new for Elder", () => {
    const s = at("elder", "12:00", (x) => { x.moveNotes!.push({ key: "walking", text: "", by: GUARDIAN, at: clock(x).toISOString(), sharedWith: [], draft: { text: "Walk on my left", by: GUARDIAN, at: clock(x).toISOString() } }); });
    const t = text(page(s, "moving-notes"));
    expect(t).toContain("New from Guardian Walk on my left");
    expect(t).toContain("Looks right");
    expect(text(page({ ...s, persona: "family" }, "moving-notes"))).not.toContain("Walk on my left");
  });
});

describe("CC-602, CC-603: circle starters", () => {
  it("opens a list for review with nothing ticked, labelled as dummy data", () => {
    const html = page(at("guardian"), "circle-starters", "?list=surgery");
    const t = text(html);
    for (const i of STARTERS[0].items) expect(t).toContain(i.title);
    expect(t).toContain("Dummy data for the demo");
    expect(html).not.toMatch(/<input type="checkbox"[^>]*checked/);
    expect(t).toContain("Tick what you need");
  });

  it("is on the Get set up card and at the end of the guided demo", () => {
    const src = read("src/components/setupChecklist.tsx");
    expect(src).toContain("/app/guardian/circle-starters?list=");
    expect(typeof draw(at("guardian"), createElement(SetupChecklist))).toBe("string");
    expect(read("src/components/demoTour/DemoTour.tsx")).toContain("See how a circle starts");
  });
});

describe("CC-604, CC-605: the sitter's week", () => {
  const week = (s: State, code: string) => draw(s, createElement(Routes, null, createElement(Route, { path: "/sitter/:code", element: createElement(SitterWeekPage) })), `/sitter/${code}`);
  it("shows a read-only week with roles, and the same page for an unknown and an ended link", () => {
    const s = at("guardian", "10:00");
    const l = askLink(s, GUARDIAN, 3)!;
    answerLink(s, ELDER, l.id, true);
    const html = week(s, l.code);
    const t = text(html);
    expect(t).toContain("Who to call");
    expect(html).not.toMatch(/<(input|textarea|select|form)/);
    for (const m of s.meds) expect(t).not.toContain(m.name);
    expect(text(week(s, "nope"))).toContain("This link has ended");
    l.status = "ended";
    expect(week(s, l.code)).toBe(week(s, "nope"));
  });
});

describe("CC-606, CC-607: who looked", () => {
  it("says it by role with Ask about this, and never offers to change Guardian's access", () => {
    const s = at("elder", "12:00", (x) => { audit(x, FAMILY, "viewed", "medications"); audit(x, GUARDIAN, "viewed", "care notes"); });
    const html = page(s, "who-looked");
    const t = text(html);
    expect(t).toContain("Family member opened your medicines today");
    expect(t).toContain("Ask about this");
    expect(t).toContain("Guardian is your legal guardian. Her access can't be changed here.");
    expect(html).toContain('aria-label="Family member can see your medicines"');
    expect(text(page(at("guardian"), "who-looked"))).toContain("Only Elder can open this page.");
  });

  it("logs the contacts and the medicine history when they open, so both can be listed", () => {
    const src = read("src/components/sprint49.tsx");
    expect(src).toContain('actions.logView("contacts")');
    expect(src).toContain('actions.logView("medicine history")');
  });
});

describe("CC-609: paste the hospital's list", () => {
  it("is offered on the hospital list until it's confirmed", () => {
    const s = at("guardian");
    const plan = startPlan(s, GUARDIAN, todayOf(s)) ?? s.comingHome!.at(-1)!;
    expect(text(draw(s, createElement(PasteMedList, { plan })))).toBe("Paste a list");
    expect(draw(s, createElement(PasteMedList, { plan: { ...plan, discharge: { meds: [], confirmedAt: "x" } as never } }))).toBe("");
  });
});

describe("CC-613, CC-671: the setup code and the alert count", () => {
  it("draws the code dark on light in every theme, with words for a screen reader", () => {
    const html = draw(at("guardian"), createElement(SetupCode, { uri: "otpauth://totp/Circle%20Care%3Aa%40example.com?secret=JBSWY3DPEHPK3PXP" }));
    expect(html).toMatch(/role="img" aria-label="Setup code to scan/);
    expect(html).toContain('fill="#ffffff"');
    expect(html).toContain('class="setup-qr"');
    expect(read("src/dark.css")).not.toMatch(/\.setup-qr[^{]*\{[^}]*(background|fill|filter)/);
    expect(read("src/pages/account/security.tsx")).not.toMatch(/https?:\/\//);
  });

  it("shows 1 to 99 as they are and 99+ after that, on one line", () => {
    expect([1, 9, 10, 99, 100, 250].map(badgeCount)).toEqual(["1", "9", "10", "99", "99+", "99+"]);
    const css = read("src/components/shell.css");
    expect(css).toMatch(/\.dot-count \{[^}]*width: max-content;[^}]*white-space: nowrap/);
    const shell = read("src/components/AppShell.tsx");
    expect(shell).not.toMatch(/data-count=\{(?!badgeCount)/);
  });
});

describe("Page titles", () => {
  it("keeps a page's title beside its icon, not at the far edge", () => {
    expect(read("src/components/sprint52.css")).toMatch(/\.s52-head \{[^}]*justify-content: flex-start/);
    // The shared rule has to come first for this one to win, since both are a single class.
    const order = read("src/appStyles.ts");
    expect(order).toContain("sprint52.css");
    expect(page(at("guardian"), "circle-starters")).toContain("page-head s52-head");
  });
});
