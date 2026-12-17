// Sprint 54 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint54.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import * as welcome from "../data/welcomeGuide";
import type { Persona, State } from "../data/types";
import { S54Page } from "../components/sprint54";
import { WelcomeGuideSheet, KeyReviewCard, CheckedOn } from "../components/s54Widgets";
import { S54_FOR, S54_PATHS } from "../components/s54Paths";
import { s54Items } from "../components/s54Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";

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

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}
const page = (s: State, path: (typeof S54_PATHS)[number]) => text(draw(s, createElement(S54Page, { path })));

describe("Sprint 54 pages and menus", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S54_FOR[p]) {
        const html = draw(noon(p), createElement(S54Page, { path }));
        expect(html, `${p} ${path}`).toContain("<h1>");
      }
    }
  });

  it("lists the pages each persona may open, and Guardian's are real routes", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S54_PATHS.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s54Items(p).length).toBe(S54_FOR[p].length);
    const app = read("src/App.tsx");
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) for (const path of S54_FOR[p]) expect(app, `${p} ${path}`).toContain(`"${path}"`);
  });
});

describe("CC-413, CC-414: house notes on screen", () => {
  it("shows the Family-only note to Guardian and Family, never to Caregiver", () => {
    expect(page(noon("guardian"), "house-notes")).toContain("thermostat");
    expect(page(noon("family"), "house-notes")).toContain("thermostat");
    const c = page(noon("caregiver"), "house-notes");
    expect(c).not.toContain("thermostat");
    expect(c).toContain("toaster");
  });
});

describe("CC-415, CC-416: the welcome guide on screen", () => {
  for (const p of ["caregiver", "family"] as const) {
    it(`walks ${p} through the circle with Guardian's note first`, () => {
      const s = noon(p);
      s.welcomeNote = { text: "So glad you're here.", by: GUARDIAN, at: clock(s).toISOString() };
      const html = text(draw(s, createElement(WelcomeGuideSheet, { memberId: idOf(p), onDone: () => undefined })));
      expect(html).toContain("Welcome to the circle");
      expect(html).toContain(welcome.STEPS[0]);
      expect(html).toContain("So glad you're here.");
    });
  }

  it("lets Guardian write the note and preview it", () => {
    const t = page(noon("guardian"), "welcome-note");
    expect(t.toLowerCase()).toContain("welcome");
  });
});

describe("CC-371: life story on screen", () => {
  it("shows Family's waiting section to Elder and the writer, not to Guardian", () => {
    expect(page(noon("elder"), "life-story")).toContain("Sunday pancakes");
    expect(page(noon("family"), "life-story")).toContain("Sunday pancakes");
    expect(page(noon("guardian"), "life-story")).not.toContain("Sunday pancakes");
    expect(page(noon("guardian"), "life-story")).toContain("Growing up by the sea");
  });
});

describe("CC-393, CC-394: care binder on screen", () => {
  it("asks Elder before anything prints", () => {
    expect(page(noon("guardian"), "binder")).toContain("Ask Elder");
    expect(page(noon("elder"), "binder")).toContain("Approve");
  });
});

describe("CC-409, CC-410: key info review on screen", () => {
  it("shows Guardian what's worth a quick look, and nobody else", () => {
    expect(text(draw(noon("guardian"), createElement(KeyReviewCard)))).toContain("Worth a quick look");
    expect(draw(noon("family"), createElement(KeyReviewCard))).toBe("");
  });

  it("shows the Checked on date once Guardian has checked", () => {
    const s = noon("guardian");
    s.keyReviews = [{ key: "contacts", checkedAt: clock(s).toISOString(), checkedBy: GUARDIAN }];
    expect(text(draw(s, createElement(CheckedOn, { k: "contacts" })))).toContain("Checked on");
  });
});
