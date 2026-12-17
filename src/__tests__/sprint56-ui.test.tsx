// Sprint 56 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint56.py presses the buttons in a real browser.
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
import * as sc from "../data/secondCheck";
import * as coord from "../data/coordinationTime";
import type { Persona, State } from "../data/types";
import { LoadBoardPage } from "../components/sprint56";
import { SecondCheckPage } from "../components/sprint52";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";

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

describe("Sprint 56 routes, menus and styles", () => {
  it("lists the new pages as real routes, in the role switch, the Guardian menu and the accessibility run", () => {
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    expect(app).toContain('path="load-board"');
    expect(app).toContain('<Route path="second-check" element={<S52Page path="second-check" />} />');
    expect(ROLE_ROUTES.guardian).toContain("load-board");
    expect(ROLE_ROUTES.family).toContain("second-check");
    expect(Object.keys(GUARDIAN_TOOLS)).toContain("/app/guardian/load-board");
    expect(a11y).toContain('"/app/guardian/load-board"');
    expect(a11y).toContain('"/app/family/second-check"');
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint56.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(css).toContain("prefers-reduced-motion");
    expect(read("src/appStyles.ts")).toContain("./components/sprint56.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("sprint56.py");
    expect(wf.indexOf("sprint56.py")).toBeGreaterThan(wf.indexOf("sprint55.py"));
  });

  it("never uses the safe word or emoji in Sprint 56 copy", () => {
    for (const f of ["src/components/sprint56.tsx", "src/data/loadBoard.ts", "src/data/secondCheck.ts"]) {
      const src = read(f);
      expect(src.toLowerCase(), f).not.toContain("kettle");
      expect(src, f).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe("CC-368: the load board on screen", () => {
  it("shows an empty state before anyone notes time", () => {
    const s = noon("guardian");
    s.coordTime = [];
    const html = draw(s, createElement(LoadBoardPage));
    expect(html).toContain('data-testid="load-empty"');
    expect(text(html)).toContain("Who's carrying what");
  });

  it("draws a bar per member and suggests a standing job when one person carries most of it", () => {
    const s = noon("guardian");
    s.coordTime = [];
    const task = s.tasks.find((t) => t.recurrence !== "once")!;
    coord.logTime(s, GUARDIAN, 90, "scheduling", { kind: "task", id: task.id });
    coord.logTime(s, FAMILY, 30, "calls", { kind: "task", id: task.id });
    const html = draw(s, createElement(LoadBoardPage));
    const t = text(html);
    expect(html.match(/data-testid="load-row"/g)).toHaveLength(2);
    expect(html).toContain('data-testid="load-tip"');
    expect(t).toMatch(/carrying 75% this week/);
    expect(t).toContain("Make it a standing job");
    expect(t).toContain("Nobody's single entries show.");
  });

  it("is Guardian's alone", () => {
    const html = draw(noon("family"), createElement(LoadBoardPage));
    expect(html).not.toContain('data-testid="load-row"');
  });

  it("My week now says the weekly total shows on the load board", () => {
    expect(read("src/components/sprint47.tsx")).toContain("Your weekly total shows on your load board.");
  });
});

describe("CC-484: picking who can confirm, on screen", () => {
  it("Guardian sees the picker once the second check is on, with every adult in the circle", () => {
    const s = noon("guardian");
    sc.setSecondCheck(s, GUARDIAN, true);
    const html = draw(s, createElement(SecondCheckPage));
    expect(html).toContain('data-testid="confirmers"');
    const t = text(html);
    expect(t).toContain("Who can confirm");
    expect(t).toContain("Nobody is ticked, so any other Elder or Guardian can confirm.");
    for (const m of sc.candidates(s)) expect(t).toContain(m.name);
  });

  it("a picked family member opens the page and sees the change to check, with no picker", () => {
    const s = noon("family");
    sc.setSecondCheck(s, GUARDIAN, true);
    sc.setConfirmers(s, GUARDIAN, [FAMILY, ELDER]);
    const med = s.meds.find((m) => !m.prn)!;
    sc.holdIfNeeded(s, GUARDIAN, { ...med, dose: "2 tablets" }, false);
    const html = draw(s, createElement(SecondCheckPage));
    expect(html).toContain('data-testid="to-check"');
    expect(html).not.toContain('data-testid="confirmers"');
    expect(text(html)).toContain(sc.CONFIRM);
  });

  it("a family member who wasn't picked is told who checks", () => {
    const s = noon("family");
    sc.setSecondCheck(s, GUARDIAN, true);
    expect(text(draw(s, createElement(SecondCheckPage)))).toContain("Only Elder, Guardian and the people they pick check dose changes.");
  });
});
