// Sprint 60 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint60.py presses the buttons in a real browser.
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
import * as vtm from "../data/visitTimes";
import * as hw from "../data/helpWaiting";
import type { Persona, State } from "../data/types";
import { ElderVisitTimes, HomeScreenCard, QuickAdd, VisitTimes, WaitingInfo, WaitingSheet, quickPeople } from "../components/s60Widgets";
import { HomeScreenFooterButton, HomeScreenSheet } from "../components/homeScreenSheet";
import { SiteFooter } from "../components/Site";
import { HelpBoard } from "../components/help";
import { WhileThere } from "../components/s58Widgets";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();

const at = (persona: Persona, time = "12:00", prep?: (s: State) => void) => {
  const s = seed();
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  s.familyVisits = [{ id: "fv-t", by: FAMILY, date: todayOf(s), start: "15:00", end: "17:00", at: clock(s).toISOString() }];
  s.help = [];
  prep?.(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const FV = "fv:fv-t";
const visit = (s: State) => ({ key: FV, date: todayOf(s), label: "Your visit, today" });

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}

describe("Sprint 60 wiring and styles", () => {
  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint60.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(css).not.toMatch(/minmax\(\d/);
    expect(css).not.toContain("pre-wrap");
    expect(read("src/appStyles.ts")).toContain("./components/sprint60.css");
    expect(read("src/dark.css")).toContain(".s60-hs-card");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("(sprint60.py)");
    expect(wf.indexOf("sprint60.py")).toBeGreaterThan(wf.indexOf("sprint59.py"));
  });

  it("puts new cards below each home's own top content", () => {
    const elder = read("src/pages/elder/ElderHome.tsx");
    expect(elder.indexOf("<ElderVisitTimes />")).toBeGreaterThan(elder.indexOf("<HelpBar"));
    expect(elder.indexOf("<ElderVisitTimes />")).toBeGreaterThan(elder.indexOf("<ClosingRing"));
    expect(elder.indexOf("<ElderVisitTimes />")).toBeLessThan(elder.indexOf("<ElderNextVisit />"));
    expect(elder.indexOf("<HomeScreenCard big />")).toBeGreaterThan(elder.indexOf("<ElderQuietDays />"));
    const cg = read("src/pages/caregiver/CaregiverToday.tsx");
    // On shift, only in the side column, after the Now card's column (Sprint 42).
    const side = cg.indexOf('<div className="cg-col', cg.indexOf("cg-main") + 1);
    expect(cg.lastIndexOf("<HomeScreenCard />")).toBeGreaterThan(side);
    expect(cg.indexOf("<HomeScreenCard />")).toBeGreaterThan(cg.indexOf("See your schedule"));
    const g = read("src/pages/guardian/GuardianHome.tsx");
    expect(g.indexOf("<HomeScreenCard />")).toBeGreaterThan(g.indexOf("Latest activity"));
  });
});

/* ---------------- CC-557, CC-561 ---------------- */

describe("CC-557, CC-561: the visitor's own times", () => {
  it("shows Running late, I'm here and How long can you stay as a labelled radio group", () => {
    const s = at("family");
    const html = draw(s, createElement(VisitTimes, { visit: visit(s) }));
    const t = text(html);
    expect(t).toContain("Arriving at 3:00 PM");
    expect(t).toContain("Running late");
    expect(t).toContain("I'm here");
    expect(html).toMatch(/<fieldset class="s60-stay"><legend class="s60-sub">How long can you stay\?<\/legend>/);
    expect((html.match(/type="radio"/g) ?? []).length).toBe(4);
    for (const l of ["30 min", "1 hour", "2 hours", "Not sure"]) expect(t).toContain(l);
    expect(html).toContain('role="status"');
  });

  it("shows the new time with the old one struck through, and when I'll leave", () => {
    const s = at("family", "12:00", (x) => { vtm.setLate(x, FAMILY, FV, 30); vtm.setStay(x, FAMILY, FV, 60); });
    const html = draw(s, createElement(VisitTimes, { visit: visit(s) }));
    expect(html).toMatch(/Arriving at <b>3:30 PM<\/b> <s class="s60-was"><span class="sr-only">was <\/span>3:00 PM<\/s>/);
    expect(text(html)).toContain("You'll leave around 4:30 PM");
    expect(html).toMatch(/<label class="s60-chip on"><input type="radio"[^>]*checked=""[^>]*\/> 1 hour<\/label>/);
  });

  it("says Not sure plainly, and offers I've left once arrived", () => {
    const s = at("family", "15:05", (x) => { vtm.setStay(x, FAMILY, FV, null); vtm.markArrived(x, FAMILY, FV); });
    const t = text(draw(s, createElement(VisitTimes, { visit: visit(s) })));
    expect(t).toContain("Not sure. No leaving time shows.");
    expect(t).toContain("Arrived at 3:05 PM");
    expect(t).toContain("I've left");
    expect(t).not.toContain("Running late");
  });

  it("shows nothing to anyone but the visitor, and sits on each visit in Tasks while visiting", () => {
    expect(draw(at("guardian"), createElement(VisitTimes, { visit: visit(at("guardian")) }))).toBe("");
    const s = at("family");
    expect(text(draw(s, createElement(WhileThere, { empty: true })))).toContain("How long can you stay?");
  });
});

/* ---------------- CC-558, CC-562 ---------------- */

describe("CC-558, CC-562: Elder's home", () => {
  it("shows the new arrival time with the old one struck through, by role, in a polite live region", () => {
    const s = at("elder", "12:00", (x) => { vtm.setLate(x, FAMILY, FV, 30); });
    const html = draw(s, createElement(ElderVisitTimes));
    expect(text(html)).toContain("Family member is coming at 3:30 PM not 3:00 PM");
    expect(html).toContain('<section class="panel s60-elder" aria-label="Your visitors">');
    expect(html).toContain('<p class="sr-only" role="status" aria-live="polite">');
    expect(html).not.toMatch(/<audio|autoplay/);
  });

  it("shows the leaving-soon note with the minutes left inside the closing ring, hidden from screen readers", () => {
    const s = at("elder", "12:00", (x) => { vtm.setStay(x, FAMILY, FV, 60); x.clockOffsetMin += toMin("15:50") - minutesOfDay(clock(x)); evaluate(x); });
    const html = draw(s, createElement(ElderVisitTimes));
    expect(text(html)).toContain("Family member leaves at 4:00 PM");
    expect(html).toMatch(/<div class="s60-leave-ring" aria-hidden="true"><div class="cr "[^>]*role="img" aria-label="10 minutes left"/);
    expect(read("src/components/sprint60.css")).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.s60-leave-ring/);
  });

  it("draws nothing with nothing to say", () => {
    expect(draw(at("elder"), createElement(ElderVisitTimes))).toBe("");
  });
});

/* ---------------- CC-559, CC-560 ---------------- */

describe("CC-559, CC-560: waiting on someone on the Help board", () => {
  const board = (persona: Persona, prep: (s: State, id: string) => void, time = "12:00") => {
    let id = "";
    const s = at(persona, time, (x) => {
      id = postHelp(x, GUARDIAN, { kind: "groceries", note: "", date: day(x, -1), time: "09:00", audience: [FAMILY] })!.id;
      prep(x, id);
    });
    return { s, id, html: draw(s, createElement(HelpBoard), `/app/${persona}`) };
  };

  it("Guardian sees Overdue and a Waiting on button on an open task", () => {
    const { html } = board("guardian", () => undefined);
    const t = text(html);
    expect(t).toContain("Overdue");
    expect(html).toMatch(/<button class="btn secondary">Waiting on<\/button>/);
    expect(t).not.toContain("Waiting on someone");
  });

  it("a waiting task leaves Open and the overdue list, with who set it and Back to open", () => {
    const { html } = board("guardian", (x, id) => { hw.setWaiting(x, GUARDIAN, id, "Pharmacy"); });
    const t = text(html);
    expect(t).toContain("Waiting on someone");
    expect(t).toContain("Waiting on Pharmacy");
    expect(t).toMatch(/Set by Guardian, \w{3}, \w{3} \d{1,2} at 12:00 PM/);
    expect(t).toContain("Back to open");
    expect(t).not.toContain("Overdue");
    expect(t).toMatch(/0 Open/);
  });

  it("family sees who it's waiting on, without the buttons", () => {
    const { html } = board("family", (x, id) => { hw.setWaiting(x, GUARDIAN, id, "Pharmacy"); });
    const t = text(html);
    expect(t).toContain("Waiting on Pharmacy");
    expect(t).not.toContain("Back to open");
    expect(t).not.toContain("Set by");
  });

  it("on the check-back day the task is back on Guardian's list with Check back today", () => {
    const { s, id } = board("guardian", (x, rid) => { hw.setWaiting(x, GUARDIAN, rid, "Pharmacy", day(x, 1)); });
    s.clockOffsetMin += 1440;
    evaluate(s);
    const t = text(draw(s, createElement(HelpBoard), "/app/guardian"));
    expect(t).toContain("Check back today");
    expect(t).not.toContain("Waiting on someone");
    expect(text(draw(s, createElement(WaitingInfo, { r: s.help.find((r) => r.id === id)! })))).toContain("Check back today");
  });

  it("asks Still waiting? after 7 days with no check-back day", () => {
    const { s, id } = board("guardian", (x, rid) => { hw.setWaiting(x, GUARDIAN, rid, "Pharmacy"); });
    s.clockOffsetMin += 7 * 1440;
    evaluate(s);
    const t = text(draw(s, createElement(WaitingInfo, { r: s.help.find((r) => r.id === id)! })));
    expect(t).toContain("Still waiting?");
    expect(t).toContain("Yes, still waiting");
  });

  it("the Waiting on sheet takes up to 60 characters and an optional check-back day", () => {
    const s = at("guardian");
    const r = postHelp(s, GUARDIAN, { kind: "ride", note: "", date: day(s, 1), time: "09:00", audience: [FAMILY] })!;
    const html = draw(s, createElement(WaitingSheet, { r, onClose: () => undefined }));
    expect(html).toContain('role="dialog"');
    expect(html).toMatch(/<span>Waiting on<\/span><input class="input"[^>]*maxLength="60"/);
    expect(text(html)).toContain("Check back on (optional)");
    expect(html).toContain(`min="${todayOf(s)}"`);
  });
});

/* ---------------- CC-565, CC-566 ---------------- */

describe("CC-565, CC-566: quick add", () => {
  it("is a labelled combobox with its listbox and a hint with example words", () => {
    const s = at("guardian");
    const people = quickPeople(s, [GUARDIAN, FAMILY, CAREGIVER]);
    expect(people.map((p) => p.name)).toEqual(["Guardian", "Family member", "Caregiver"]);
    const html = draw(s, createElement(QuickAdd, { people, today: todayOf(s), onFill: () => undefined }));
    expect(html).toContain('<label for="s60-qa-input" class="s60-qa-label">');
    expect(html).toMatch(/role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="s60-qa-list"[^>]*aria-describedby="s60-qa-hint"/);
    expect(html).toContain('<ul id="s60-qa-list" role="listbox" aria-label="People in this circle" class="s60-qa-list" hidden="">');
    for (const w of ["tomorrow", "9am", "Mon", "@name"]) expect(text(html)).toContain(w);
  });

  it("suggests only current members of this circle", () => {
    const s = at("guardian", "12:00", (x) => { x.members = x.members.map((m) => (m.id === CAREGIVER ? { ...m, status: "revoked" } : m)); });
    expect(quickPeople(s, [GUARDIAN, FAMILY, CAREGIVER, "m-nobody"]).map((p) => p.id)).toEqual([GUARDIAN, FAMILY]);
  });

  it("sits at the top of Guardian's new request form, which gains a title", () => {
    const src = read("src/components/help.tsx");
    const form = src.slice(src.indexOf("function NewHelp"));
    expect(form.indexOf("<QuickAdd")).toBeLessThan(form.indexOf('className="help-kinds"'));
    expect(form).toContain("Title (optional)");
    expect(form).toContain("phiHint(state, `${title} ${note}`)");
  });
});

/* ---------------- CC-569, CC-570 ---------------- */

describe("CC-569: the add-to-home-screen sheet", () => {
  it("shows the steps for the visitor's phone as an ordered list, with the other a tab away", () => {
    const html = draw(at("guardian"), createElement(HomeScreenSheet, { onClose: () => undefined, kind: "android", standalone: false }));
    expect(html).toContain('aria-label="Add to home screen"');
    expect(html).toContain('role="tablist" aria-label="Your phone"');
    expect(html).toMatch(/role="tab" id="s60-tab-android" aria-controls="s60-panel-android" aria-selected="true" tabindex="0"/);
    expect(html).toMatch(/role="tab" id="s60-tab-ios" aria-controls="s60-panel-ios" aria-selected="false" tabindex="-1"/);
    expect(html).toMatch(/<div role="tabpanel" id="s60-panel-ios" aria-labelledby="s60-tab-ios" hidden=""/);
    expect((html.match(/<ol class="s60-steps"/g) ?? []).length).toBe(2);
    expect(text(html)).toContain("Tap the menu button. It's three dots, at the top right.");
  });

  it("says it's already added when opened from the home screen", () => {
    const t = text(draw(at("guardian"), createElement(HomeScreenSheet, { onClose: () => undefined, standalone: true })));
    expect(t).toContain("Circle Care is already on your home screen.");
    expect(t).not.toContain("Tap the Share button");
  });

  it("opens from the website footer and from the app's Help menu", () => {
    expect(text(renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SiteFooter))))).toContain("Add to home screen");
    expect(renderToStaticMarkup(createElement(HomeScreenFooterButton))).toMatch(/<div class="foot-home-screen"><button type="button" class="foot-hs-btn">/);
    const menu = read("src/components/s53Widgets.tsx");
    expect(menu).toMatch(/role="menuitem"[^\n]*setSheet\(true\)/);
    expect(menu).toContain("<HomeScreenSheet");
  });
});

describe("CC-570: the gentle prompt after the first sign-in", () => {
  const signedIn = (persona: Persona, times: number) => at(persona, "12:00", (x) => {
    for (let i = 0; i < times; i += 1) x.audit.push({ id: `si-${i}`, at: clock(x).toISOString(), actorId: idOf(persona), action: "signed in", resource: "Circle Care" });
  });
  it("shows one small card with Show me how and Not now on a phone after the first sign-in", () => {
    const t = text(draw(signedIn("guardian", 1), createElement(HomeScreenCard, { phone: true })));
    expect(t).toContain("Add Circle Care to your home screen");
    expect(t).toContain("Show me how");
    expect(t).toContain("Not now");
  });
  it("is larger on Elder's home, and absent on a wide screen or after a second sign-in", () => {
    expect(draw(signedIn("elder", 1), createElement(HomeScreenCard, { phone: true, big: true }))).toContain('class="panel s60-hs-card big"');
    expect(draw(signedIn("guardian", 1), createElement(HomeScreenCard, { phone: false }))).toBe("");
    expect(draw(signedIn("guardian", 2), createElement(HomeScreenCard, { phone: true }))).toBe("");
  });
});
