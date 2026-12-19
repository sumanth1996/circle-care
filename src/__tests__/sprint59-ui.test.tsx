// Sprint 59 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint59.py presses the buttons in a real browser.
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
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import { postHelp } from "../data/help";
import { sendHello } from "../data/quietMembers";
import { askCorrection, acceptCorrection } from "../data/corrections";
import type { Persona, State } from "../data/types";
import { S59Page } from "../components/sprint59";
import { S59_FOR, S59_PATHS } from "../components/s59Paths";
import { s59Items } from "../components/s59Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";
import { CorrectionMarks, NextShiftCard, PreviewSwitch, QuietMark } from "../components/s59Widgets";
import { VisitsPage } from "../components/visits";
import { HelpBoard } from "../components/help";
import Circle from "../pages/guardian/Circle";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();

const at = (persona: Persona, time = "12:00", prep?: (s: State) => void) => {
  const s = seed();
  prep?.(s);
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const everyDay = (s: State) => { s.shifts = [{ id: "s-caregiver", caregiverId: CAREGIVER, days: [0, 1, 2, 3, 4, 5, 6], start: "08:00", end: "14:00", accepted: true }]; };
const quiet = (s: State) => { s.clockOffsetMin += 22 * 1440; };

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}
const page = (s: State, path: (typeof S59_PATHS)[number], url = "/app") => text(draw(s, createElement(S59Page, { path }), url));

describe("Sprint 59 pages, menus and styles", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S59_FOR[p]) expect(draw(at(p), createElement(S59Page, { path })), `${p} ${path}`).toContain("<h1>");
    }
  });

  it("lists the pages each persona may open, as real routes, in the role switch and the accessibility run", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S59_FOR.guardian.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s59Items(p).length).toBe(S59_FOR[p].length);
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S59_FOR[p]) {
        expect(app, `${p} ${path}`).toContain(`<S59Page path="${path}" />`);
        expect(ROLE_ROUTES[p]).toContain(path);
        expect(a11y).toContain(`"/app/${p}/${path}"`);
      }
    }
    expect(S59_FOR.elder).not.toContain("week-ahead");
    for (const p of ["elder", "guardian", "family"] as const) expect(S59_FOR[p]).not.toContain("next-shift");
    expect(read("src/pages/elder/ElderHome.tsx")).toContain('corrections: "Ask for a correction"');
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint59.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(css).not.toMatch(/minmax\(\d/);
    expect(css).not.toContain("pre-wrap");
    expect(read("src/appStyles.ts")).toContain("./components/sprint59.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("(sprint59.py)");
    expect(wf.indexOf("sprint59.py")).toBeGreaterThan(wf.indexOf("sprint58.py"));
  });
});

describe("CC-541, CC-542: the week ahead on screen", () => {
  it("shows 7 days with what's planned and Needs someone with I can help", () => {
    const s = at("guardian");
    const html = draw(s, createElement(S59Page, { path: "week-ahead" }));
    const t = text(html);
    expect(t).toContain("Week ahead");
    expect(t).toMatch(/Today, /);
    expect((html.match(/class="panel s59-day/g) ?? []).length).toBe(7);
    expect(t).toContain("Needs someone");
    expect(html).toMatch(/href="\/app\/guardian\/visits\?day=\d{4}-\d{2}-\d{2}"[^>]*>I can help</);
  });

  it("a caregiver sees a ride they could take, linked to its claim on the Help board", () => {
    const s = at("caregiver", "12:00", (x) => { postHelp(x, GUARDIAN, { kind: "ride", note: "", date: day(x, 1), time: "09:30", audience: [FAMILY, CAREGIVER] }); });
    const html = draw(s, createElement(S59Page, { path: "week-ahead" }));
    expect(html).toMatch(/href="\/app\/caregiver\/help\?show=help-[a-z0-9]+"[^>]*>I can help</);
    expect(text(html)).toContain("A ride at 9:30 AM isn't taken yet");
    expect(text(html)).not.toContain("No visit planned yet");
  });

  it("the visit plan opens Plan a visit for the day from I can help; the board marks the ride", () => {
    const s = at("family");
    const d = day(s, 3);
    expect(draw(s, createElement(VisitsPage), `/app/family/visits?day=${d}`)).toContain(`value="${d}"`);
    expect(text(draw(s, createElement(VisitsPage), `/app/family/visits?day=${d}`))).toContain("Plan a visit Day");
    expect(text(draw(s, createElement(VisitsPage), "/app/family/visits?day=not-a-day"))).not.toContain("Save visit");
    let id = "";
    const r = at("family", "12:00", (x) => { id = postHelp(x, GUARDIAN, { kind: "ride", note: "", date: day(x, 1), time: "09:30", audience: [FAMILY] })!.id; });
    expect(text(draw(r, createElement(HelpBoard), `/app/family?show=${id}`))).toContain("From your week ahead");
  });
});

describe("CC-545, CC-546: quiet members on the care circle", () => {
  it("Guardian sees Gone quiet with Send a friendly hello; no detail of activity", () => {
    const s = at("guardian", "12:00", quiet);
    const t = text(draw(s, createElement(Circle)));
    expect(t).toContain("Gone quiet");
    expect(t).toContain("Send a friendly hello");
    expect(t).not.toMatch(/\d+ days/);
    expect(text(draw(at("guardian"), createElement(Circle)))).not.toContain("Gone quiet");
  });

  it("nobody else sees the mark", () => {
    for (const p of ["family", "caregiver", "elder"] as const) expect(text(draw(at(p, "12:00", quiet), createElement(QuietMark, { memberId: FAMILY })))).toBe("");
  });

  it("after a hello the button rests and says when it's back", () => {
    const s = at("guardian", "12:00", quiet);
    sendHello(s, GUARDIAN, FAMILY);
    const html = draw(s, createElement(QuietMark, { memberId: FAMILY }));
    expect(html).toMatch(/<button type="button" class="btn sm secondary" disabled=""/);
    expect(text(html)).toMatch(/You can send another on \w{3}, \w{3} \d{1,2}\./);
  });
});

describe("CC-237: the next-shift preview on screen", () => {
  it("from 5 PM the evening before, the page lists tomorrow's tasks, and Today has a card", () => {
    const s = at("caregiver", "17:30", everyDay);
    const t = page(s, "next-shift");
    expect(t).toContain("Tomorrow's shift");
    expect(t).toContain("8:30 AM Breakfast");
    expect(t).toContain("Read only");
    expect(text(draw(s, createElement(NextShiftCard)))).toMatch(/Tomorrow's shift 8:00 AM to 2:00 PM · \d+ tasks See tomorrow's tasks/);
    expect(read("src/pages/caregiver/CaregiverToday.tsx").match(/<NextShiftCard \/>/g)).toHaveLength(2);
  });

  it("says calmly when it isn't open yet, or is off", () => {
    expect(page(at("caregiver", "12:00", everyDay), "next-shift")).toContain("opens at 5:00 PM the evening before");
    expect(page(at("caregiver", "18:00", (s) => { everyDay(s); s.settings.shiftPreviewOff = [CAREGIVER]; }), "next-shift")).toContain("Previews of the next shift are off for you.");
    expect(text(draw(at("caregiver", "12:00", everyDay), createElement(NextShiftCard)))).toBe("");
  });

  it("Guardian finds the switch in the caregiver's access settings on the care circle", () => {
    const t = text(draw(at("guardian"), createElement(PreviewSwitch, { memberId: CAREGIVER })));
    expect(t).toContain("Next-shift preview");
    expect(text(draw(at("guardian"), createElement(PreviewSwitch, { memberId: FAMILY })))).toBe("");
    expect(text(draw(at("family"), createElement(PreviewSwitch, { memberId: CAREGIVER })))).toBe("");
    expect(read("src/pages/guardian/Circle.tsx")).toContain("<PreviewSwitch memberId={m.id} />");
  });
});

describe("CC-351: corrections on screen", () => {
  it("Elder's page shows her overdue request and the records she can ask about", () => {
    const t = page(at("elder"), "corrections");
    expect(t).toContain("Corrections");
    expect(t).toContain("Overdue");
    expect(t).toContain("No answer yet after 30 days.");
    expect(t).toContain("Ask about a record");
    expect(t).toContain("Note from Caregiver");
  });

  it("Guardian answers the medicine request: Correct it, or Leave it as it is", () => {
    const t = page(at("guardian"), "corrections");
    expect(t).toContain("Asked of you");
    expect(t).toContain("Correct it");
    expect(t).toContain("Leave it as it is");
  });

  it("opening from a record asks with the sheet; Guardian must say Elder is with her", () => {
    const s = at("guardian");
    const n = s.notes.find((x) => x.by === CAREGIVER)!;
    const t = page(s, "corrections", `/app/guardian/corrections?ask=note:${n.id}`);
    expect(t).toContain("What's wrong?");
    expect(t).toContain("Elder is with me and asked for this");
  });

  it("a corrected record keeps the original visible with who and when", () => {
    const s = at("family", "12:00", (x) => {
      x.visits = [{ id: "v-now", shiftId: "s-caregiver", caregiverId: CAREGIVER, date: todayOf(x), checkIn: clock(x).toISOString() }];
      const n = x.notes.find((y) => y.by === CAREGIVER)!;
      const r = askCorrection(x, ELDER, { kind: "note", itemId: n.id, field: "text", what: "Rose garden." })!;
      acceptCorrection(x, CAREGIVER, r.id, "We walked to the rose garden.");
    });
    const n = s.notes.find((y) => y.by === CAREGIVER)!;
    const t = text(draw(s, createElement(CorrectionMarks, { kind: "note", itemId: n.id, ask: true })));
    expect(t).toMatch(/^Corrected by Caregiver on \w{3}, \w{3} \d{1,2} Original: We tried the new walking route/);
    expect(t).not.toContain("Ask for a correction");
    for (const f of ["src/pages/shared/Notes.tsx", "src/pages/guardian/Medications.tsx", "src/components/visitNotes.tsx", "src/components/sprint47.tsx"]) expect(read(f)).toContain("<CorrectionMarks kind=");
  });
});
