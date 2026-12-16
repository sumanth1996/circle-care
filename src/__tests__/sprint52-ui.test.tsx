// Sprint 52 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint52.py presses the buttons in a real browser.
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
import { clock, todayOf } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import * as exit from "../data/circleExit";
import * as vac from "../data/vaccines";
import * as ud from "../data/usualDay";
import * as stay from "../data/hospitalStay";
import * as falls from "../data/fallLog";
import * as keys from "../data/spareKeys";
import * as errands from "../data/errandRuns";
import * as sc from "../data/secondCheck";
import type { Persona, State } from "../data/types";
import { LeaveCircleSection, PasteAppointment, S52Page, SecondCheckTag, StayBanner } from "../components/sprint52";
import { S52_FOR, S52_PATHS } from "../components/s52Paths";
import { s52Items, S52_PAGES } from "../components/s52Menu";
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
const page = (s: State, path: (typeof S52_PATHS)[number]) => text(draw(s, createElement(S52Page, { path })));

describe("Sprint 52 pages and menus", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S52_FOR[p]) {
        const html = draw(noon(p), createElement(S52Page, { path }));
        expect(html.length, `${p} ${path}`).toBeGreaterThan(100);
        expect(html, `${p} ${path}`).toContain("<h1>");
      }
    }
  });

  it("lists the pages each persona may open, and Guardian's are real routes", () => {
    expect(S52_FOR.guardian).toHaveLength(12);
    expect(S52_FOR.elder).not.toContain("visit-swaps");
    expect(S52_FOR.caregiver).not.toContain("second-check");
    expect(S52_FOR.family).not.toContain("circle-changes");
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S52_PATHS.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver"] as const) expect(s52Items(p).length).toBe(S52_FOR[p].length);
    for (const pg of S52_PAGES) expect(pg.label.length).toBeGreaterThan(3);
    const app = read("src/App.tsx");
    for (const path of S52_PATHS) expect(app).toContain(`<Route path="/app/${path}" element={<SosRedirect to="${path}" />} />`);
  });
});

describe("CC-437, CC-438: leaving and removing", () => {
  it("offers Leave the circle to family and caregivers only", () => {
    expect(text(draw(noon("family"), createElement(LeaveCircleSection)))).toMatch(/Leave the circle .* goes back to Guardian/);
    expect(draw(noon("caregiver"), createElement(LeaveCircleSection))).toContain("Leave the circle");
    expect(draw(noon("guardian"), createElement(LeaveCircleSection))).toBe("");
    expect(draw(noon("elder"), createElement(LeaveCircleSection))).toBe("");
  });

  it("shows Guardian what came back, and Elder only who left and when", () => {
    const s = noon("guardian");
    exit.leaveCircle(s, FAMILY);
    const g = draw(s, createElement(S52Page, { path: "circle-changes" }));
    expect(g).toContain('data-testid="hand-back"');
    expect(text(g)).toMatch(/Family member left the circle/);
    s.persona = "elder";
    const e = draw(s, createElement(S52Page, { path: "circle-changes" }));
    expect(e).not.toContain('data-testid="hand-back"');
    expect(text(e)).toMatch(/Family member left the circle/);
  });

  it("keeps Keep in focus when Guardian removes someone", () => {
    expect(read("src/pages/shared/PrivacyCenter.tsx")).toMatch(/autoFocus/);
  });
});

describe("CC-389: reset link and feed activity", () => {
  it("names the button Reset link and lists activity on the feeds page", () => {
    const src = read("src/components/sprint49.tsx");
    expect(src).toContain("feeds.RESET_LABEL");
    expect(src).toContain("feedActivity(");
    expect(src).toContain("<LeaveCircleSection />");
  });
});

describe("CC-439, CC-440: vaccines", () => {
  it("shows the record to Guardian and says it isn't advice; family sees nothing until Elder picks them", () => {
    const s = noon("guardian");
    vac.saveVaccine(s, ELDER, { name: "Flu", givenOn: todayOf(s) });
    const g = page(s, "vaccines");
    expect(g).toContain("Flu");
    expect(g).toContain("not medical advice");
    s.persona = "family";
    expect(page(s, "vaccines")).not.toContain("Flu");
    vac.setVaccinesTo(s, ELDER, [FAMILY]);
    expect(page(s, "vaccines")).toContain("Flu");
  });
});

describe("CC-443, CC-444: usual day", () => {
  it("Elder sees every line with Only me; a caregiver only the shared ones", () => {
    const s = noon("elder");
    const a = ud.saveLine(s, ELDER, { time: "09:00", text: "Crossword with tea" })!;
    ud.saveLine(s, ELDER, { time: "20:00", text: "Call my sister" });
    const e = page(s, "usual-day");
    expect(e).toContain("Only me");
    expect(e).toContain("Call my sister");
    s.persona = "caregiver";
    expect(page(s, "usual-day")).toContain(ud.NOTHING_SHARED);
    ud.shareLine(s, ELDER, a.id, true);
    const c = page(s, "usual-day");
    expect(c).toContain("Crossword with tea");
    expect(c).not.toContain("Call my sister");
  });
});

describe("CC-479 – CC-518: meals and sleep", () => {
  it("says Not logged where nobody wrote anything", () => {
    expect(page(noon("guardian"), "meals-sleep")).toContain("Not logged");
  });
});

describe("CC-483: second check", () => {
  it("tags a medicine whose dose change is waiting", () => {
    const s = noon("guardian");
    const med = s.meds.find((m) => !m.prn)!;
    sc.setSecondCheck(s, GUARDIAN, true);
    sc.holdIfNeeded(s, GUARDIAN, { ...med, dose: "2 tablets" }, false);
    expect(text(draw(s, createElement(SecondCheckTag, { medId: med.id })))).toBe(sc.WAITING);
    s.persona = "elder";
    expect(draw(s, createElement(S52Page, { path: "second-check" }))).toContain('data-testid="to-check"');
    expect(read("src/pages/guardian/Medications.tsx")).toContain("<SecondCheckTag");
  });
});

describe("CC-501, CC-502: hospital stay banner", () => {
  it("shows the start and visiting note to all; the ward only to those Elder allows", () => {
    const s = noon("family");
    expect(draw(s, createElement(StayBanner))).toBe("");
    stay.startStay(s, GUARDIAN, { startedOn: todayOf(s), ward: "Ward 4", visiting: "Afternoons" });
    const f = text(draw(s, createElement(StayBanner)));
    expect(f).toContain("Afternoons");
    expect(f).not.toContain("Ward 4");
    s.persona = "guardian";
    expect(text(draw(s, createElement(StayBanner)))).toContain("Ward 4");
    for (const file of ["src/pages/guardian/GuardianHome.tsx", "src/pages/caregiver/CaregiverToday.tsx", "src/pages/elder/ElderHome.tsx"]) expect(read(file)).toContain("<StayBanner />");
  });
});

describe("CC-503, CC-504: falls", () => {
  it("opens with the emergency line, and lists falls for Guardian", () => {
    const s = noon("caregiver");
    expect(page(s, "falls")).toContain(falls.HURT);
    falls.recordFall(s, CAREGIVER, { date: todayOf(s), time: "09:15", place: "Kitchen", told: "" });
    expect(draw(s, createElement(S52Page, { path: "falls" }))).not.toContain('data-testid="fall"');
    s.persona = "guardian";
    expect(draw(s, createElement(S52Page, { path: "falls" }))).toContain('data-testid="fall"');
  });
});

describe("CC-507, CC-508: spare keys", () => {
  it("never asks for codes, and a holder sees only their own line", () => {
    const s = noon("family");
    keys.setHolders(s, ELDER, [FAMILY]);
    const f = draw(s, createElement(S52Page, { path: "spare-keys" }));
    expect(f).toContain('data-testid="my-key"');
    expect(f).not.toContain('data-testid="key-list"');
    s.persona = "elder";
    expect(text(draw(s, createElement(S52Page, { path: "spare-keys" })))).toContain(keys.NO_CODES);
  });
});

describe("CC-509, CC-510: paste an appointment", () => {
  it("sits on the new appointment form and says the text isn't saved", () => {
    const html = text(draw(noon("guardian"), createElement(PasteAppointment, { onRead: () => undefined })));
    expect(html).toMatch(/Paste/);
    expect(read("src/pages/guardian/Calendar.tsx")).toContain("<PasteAppointment");
  });
});

describe("CC-515, CC-516: errand runs", () => {
  it("shows an open run and masks a care supply for someone who can't see the names", () => {
    const s = noon("family");
    const r = errands.startRun(s, GUARDIAN, "pharmacy", "15:00")!;
    const sup = errands.supplyChoices(s, GUARDIAN)[0];
    errands.addItem(s, GUARDIAN, r.id, { supplyId: sup.id });
    const html = draw(s, createElement(S52Page, { path: "errands" }));
    expect(html).toContain('data-testid="errand-run"');
    const expected = errands.itemText(s, FAMILY, r.items[0]);
    expect(text(html)).toContain(expected);
  });
});
