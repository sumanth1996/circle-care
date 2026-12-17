// Sprint 53 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint53.py presses the buttons in a real browser.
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
import * as notices from "../data/announcements";
import * as goals from "../data/weeklyGoal";
import type { Persona, State } from "../data/types";
import { BulkMovePanel, S53Page } from "../components/sprint53";
import { S53Settings, shortcutsFor, typingIn, SHORTCUTS } from "../components/s53Widgets";
import { S53_FOR, S53_PATHS } from "../components/s53Paths";
import { s53Items, S53_PAGES } from "../components/s53Menu";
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
const page = (s: State, path: (typeof S53_PATHS)[number]) => text(draw(s, createElement(S53Page, { path })));

describe("Sprint 53 pages and menus", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S53_FOR[p]) {
        const html = draw(noon(p), createElement(S53Page, { path }));
        expect(html.length, `${p} ${path}`).toBeGreaterThan(100);
        expect(html, `${p} ${path}`).toContain("<h1>");
      }
    }
  });

  it("lists the pages each persona may open, and Guardian's are real routes", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S53_PATHS.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s53Items(p).length).toBe(S53_FOR[p].length);
    for (const pg of S53_PAGES) expect(pg.label.length).toBeGreaterThan(3);
    const app = read("src/App.tsx");
    for (const path of S53_PATHS) expect(app).toContain(`<Route path="/app/${path}" element={<SosRedirect to="${path}" />} />`);
    const styles = read("src/appStyles.ts");
    expect(styles.indexOf("sprint53.css")).toBeGreaterThan(styles.indexOf("sprint52.css"));
    expect(styles.indexOf("sprint53.css")).toBeLessThan(styles.lastIndexOf("logo-motion.css"));
  });
});

describe("CC-530, CC-531: announcements board", () => {
  it("offers the form to Guardian only, and shows a notice to everyone", () => {
    const s = noon("guardian");
    expect(page(s, "notices")).toContain("Post a notice");
    expect(page(s, "notices")).toContain(notices.EMPTY);
    notices.postNotice(s, GUARDIAN, "Holiday visiting", "Visits end at 7 PM.");
    const g = draw(s, createElement(S53Page, { path: "notices" }));
    expect(text(g)).toContain("Holiday visiting");
    expect(g).toContain('aria-label="Pin Holiday visiting"');
    s.persona = "family";
    const f = draw(s, createElement(S53Page, { path: "notices" }));
    expect(text(f)).toContain("Holiday visiting");
    expect(text(f)).not.toContain("Post a notice");
    expect(f).not.toContain('aria-label="Pin Holiday visiting"');
  });
});

describe("CC-519, CC-520: weekly goal", () => {
  it("lets Elder set it and the circle cheer, and hides it when she asks", () => {
    const s = noon("elder");
    expect(page(s, "weekly-goal")).toContain("Save goal");
    goals.setGoal(s, ELDER, "Water the plants");
    s.persona = "family";
    const f = page(s, "weekly-goal");
    expect(f).toContain("Water the plants");
    expect(f).toContain("Cheer her on");
    goals.hideGoal(s, ELDER, true);
    expect(page(s, "weekly-goal")).toContain("hasn't shared a goal this week");
    s.persona = "elder";
    expect(page(s, "weekly-goal")).toContain("Only you can see it.");
  });
});

describe("CC-452: move several tasks", () => {
  it("draws the panel with a day picker and a hand-over list", () => {
    const html = draw(noon("guardian"), createElement(BulkMovePanel));
    expect(html).toContain('id="bm-day"');
    expect(html).toContain('id="bm-to"');
    expect(read("src/components/training.tsx")).toContain("<BulkMovePanel />");
  });
});

describe("CC-511, CC-435, CC-464: settings", () => {
  it("shows the name field to everyone and the day clock to Elder only", () => {
    expect(text(draw(noon("family"), createElement(S53Settings)))).toMatch(/name/i);
    expect(text(draw(noon("elder"), createElement(S53Settings, { large: true })))).toMatch(/day and time on my home/);
    expect(text(draw(noon("guardian"), createElement(S53Settings)))).not.toMatch(/day and time on my home/);
    for (const f of ["src/pages/elder/ElderSettings.tsx", "src/pages/guardian/GuardianSettings.tsx", "src/components/sprint49.tsx"]) expect(read(f)).toContain("<S53Settings");
  });

  it("gives Elder no shortcuts and Family no N", () => {
    expect(shortcutsFor("elder")).toEqual([]);
    expect(shortcutsFor("family").map((s) => s.id)).not.toContain("new");
    expect(shortcutsFor("guardian")).toHaveLength(SHORTCUTS.length);
    expect(typingIn(null)).toBe(false);
  });
});

describe("CC-456: share preview card", () => {
  it("has Open Graph and Twitter tags with an absolute image", () => {
    const html = read("index.html");
    expect(html).toContain('property="og:image" content="https://circlecare.sumanthbalijepalli.com/og-image.png"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(read("overrides/main.html")).toContain("og:image");
  });
});
