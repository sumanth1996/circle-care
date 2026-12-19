// Sprint 58 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint58.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock, todayOf } from "../data/selectors";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import { loadNewAccountDemo } from "../data/setup";
import { postHelp } from "../data/help";
import type { Persona, State } from "../data/types";
import { S58Page } from "../components/sprint58";
import { S58_FOR, S58_PATHS } from "../components/s58Paths";
import { s58Items } from "../components/s58Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";
import { OfflineBanner, OnCallTonight, SaveError, SavedNote, TurnPicker } from "../components/s58Widgets";
import { SetupChecklist } from "../components/setupChecklist";
import GuardianSettings from "../pages/guardian/GuardianSettings";
import { VisitsPage } from "../components/visits";
import { HelpBoard } from "../components/help";
import Invite from "../pages/Invite";
import Notes from "../pages/shared/Notes";
import { NOT_EMERGENCY } from "../data/onCall";
import { EXPIRED } from "../data/holidayInvite";
import { OFFLINE_TEXT } from "../lib/calmSave";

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

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}
const page = (s: State, path: (typeof S58_PATHS)[number], url = "/app") => text(draw(s, createElement(S58Page, { path }), url));

describe("Sprint 58 pages, menus and styles", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S58_FOR[p]) expect(draw(at(p), createElement(S58Page, { path })), `${p} ${path}`).toContain("<h1>");
    }
  });

  it("lists the pages each persona may open, as real routes, in the role switch and the accessibility run", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S58_PATHS.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s58Items(p).length).toBe(S58_FOR[p].length);
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S58_FOR[p]) {
        expect(app, `${p} ${path}`).toContain(`<S58Page path="${path}" />`);
        expect(ROLE_ROUTES[p]).toContain(path);
        expect(a11y).toContain(`"/app/${p}/${path}"`);
      }
    }
    for (const p of ["elder", "family", "caregiver"] as const) expect(S58_FOR[p]).not.toContain("month-recap");
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint58.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    // The long-text check: no em-based grid minimum without a cap, and no pre-wrap.
    expect(css).not.toMatch(/minmax\(\d/);
    expect(css).not.toContain("pre-wrap");
    expect(read("src/appStyles.ts")).toContain("./components/sprint58.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("(sprint58.py)");
    expect(wf.indexOf("sprint58.py")).toBeGreaterThan(wf.indexOf("sprint57.py"));
  });
});

describe("CC-551, CC-552: calm saves on screen", () => {
  it("the offline banner is in the app shell and says saving is paused", () => {
    expect(read("src/components/AppShell.tsx")).toContain("<OfflineBanner />");
    expect(text(draw(at("guardian"), createElement(OfflineBanner)))).toBe("");
    expect(OFFLINE_TEXT).toBe("You're offline and saving is paused.");
  });
  it("a failed save says what didn't save and offers Try again; the second failure shows the reference code", () => {
    const once = text(draw(at("guardian"), createElement(SaveError, { what: "note", fail: { why: "offline", count: 1 }, onRetry: () => undefined })));
    expect(once).toContain("Your note didn't save.");
    expect(once).toContain("Try again");
    expect(once).not.toContain("Reference code");
    const twice = text(draw(at("guardian"), createElement(SaveError, { what: "note", fail: { why: "failed", count: 2, ref: "E-7K3QF2" }, onRetry: () => undefined })));
    expect(twice).toContain("Reference code: E-7K3QF2");
    expect(text(draw(at("guardian"), createElement(SavedNote, { show: true })))).toBe("Saved");
  });
  it("the notes form uses the calm save", () => {
    const html = draw(at("guardian"), createElement(Notes));
    expect(html).toContain('class="s58-saved"');
    expect(read("src/pages/shared/Notes.tsx")).toContain("calm.save(");
  });
});

describe("CC-537, CC-538: on call on screen", () => {
  it("Elder's home card shows the role on call tonight and the emergency line", () => {
    const t = text(draw(at("elder"), createElement(OnCallTonight, { big: true })));
    expect(t).toContain("On call tonight");
    expect(t).toContain("Family member");
    expect(t).toContain(NOT_EMERGENCY);
    expect(t).not.toContain("See the on-call rota");
    expect(read("src/pages/elder/ElderHome.tsx")).toContain("<OnCallTonight big />");
    expect(read("src/pages/guardian/GuardianHome.tsx")).toContain("<OnCallTonight />");
    expect(read("src/pages/caregiver/CaregiverToday.tsx")).toContain("<OnCallTonight />");
  });
  it("the rota lets Guardian pick, shows the line, and after 5 PM with no one says Nobody yet", () => {
    const g = page(at("guardian", "18:00", (s) => { s.onCall = (s.onCall ?? []).filter((n) => n.date !== ymd(new Date())); }), "on-call");
    expect(g).toContain(NOT_EMERGENCY);
    expect(g).toContain("Who is on call");
    expect(g).toContain("Nobody yet");
  });
  it("the person on call sees Offer this night; someone else sees Take this night once offered", () => {
    expect(page(at("family", "10:00"), "on-call")).toContain("Offer this night");
    const s = at("caregiver", "10:00", (x) => { const n = x.onCall!.find((o) => o.memberId === FAMILY)!; n.offer = { by: FAMILY, at: new Date().toISOString() }; });
    expect(page(s, "on-call")).toContain("Take this night");
  });
});

describe("CC-549, CC-550: the month recap on screen", () => {
  it("shows last month's counts by role, marked as a dummy profile, with Print or save", () => {
    const t = page(at("guardian"), "month-recap");
    expect(t).toContain("Month recap");
    expect(t).toMatch(/Role Visits Tasks finished Help board posts/);
    expect(t).toContain("Family member");
    expect(t).toContain("Dummy profile");
    expect(t).toContain("Print or save");
    expect(read("src/components/sprint58.css")).toMatch(/@media print[\s\S]*\.s58-print-only \{ display: block; \}/);
  });
  it("Recaps opens Month recap", () => {
    expect(read("src/components/sprint57.tsx")).toContain('to="/app/guardian/month-recap"');
  });
});

describe("CC-555, CC-556: holiday invite on screen", () => {
  it("Guardian's plan has Make an invite card; Family member's doesn't", () => {
    expect(text(draw(at("guardian"), createElement(VisitsPage)))).toContain("Make an invite card");
    expect(text(draw(at("family"), createElement(VisitsPage)))).not.toContain("Make an invite card");
  });
  it("opened from the link, the plan starts with the open holiday days marked", () => {
    const t = text(draw(at("family"), createElement(VisitsPage), "/app/family/visits?plan=holiday"));
    expect(t).toContain("Holiday visit plan");
    expect(t).toContain("Family holiday Open");
  });
  it("an expired or reset invite asks calmly for a new link", () => {
    const s = at("family");
    const routes = createElement(Routes, null, createElement(Route, { path: "/app/invite/:memberId", element: createElement(Invite) }));
    expect(text(draw(s, routes, "/app/invite/no-such-member?to=holiday"))).toContain(EXPIRED);
    expect(text(draw(s, routes, "/app/invite/no-such-member"))).toContain("This invitation link isn't valid.");
  });
});

describe("CC-553, CC-539, CC-540: alerts on screen", () => {
  it("the setup checklist asks how loud alerts should be, with one plain line each and Skip", () => {
    const t = text(draw(at("guardian", "12:00", loadNewAccountDemo), createElement(SetupChecklist)));
    expect(t).toContain("How loud should alerts be?");
    for (const w of ["Calm", "Balanced", "Every update", "Updates once a day, with quiet hours on.", "Skip for now"]) expect(t).toContain(w);
  });
  it("Settings has the same levels, Send me a test, and Include me in suggestions", () => {
    const t = text(draw(at("guardian"), createElement(GuardianSettings)));
    for (const w of ["How loud alerts are", "Updates a few times a day, with quiet hours on.", "Send me a test", "Only this device gets it.", "Include me in suggestions"]) expect(t).toContain(w);
  });
});

describe("CC-547, CC-548, CC-543: Help board pieces", () => {
  it("whose turn shows the suggestion picked, and no counts", () => {
    const s = at("guardian");
    const html = draw(s, createElement(TurnPicker, { audience: [FAMILY, CAREGIVER], pick: undefined, onPick: () => undefined }));
    const t = text(html);
    expect(t).toContain("Whose turn?");
    expect(t).toContain("Suggested: has finished the fewest circle tasks lately.");
    expect(html).toMatch(/<label class="s58-chip on"><input type="radio" name="s58-turn" checked=""\/> Caregiver<\/label>/);
    expect(t).not.toMatch(/\b\d+ (tasks|finished)\b/);
  });
  it("Family member's home shows On call tonight and, with tasks on a visit day, While you're there", () => {
    const s = at("family", "12:00");
    postHelp(s, GUARDIAN, { kind: "groceries", note: "", date: day(s, 2), time: "11:00", audience: [FAMILY] });
    const t = text(draw(s, createElement(HelpBoard)));
    expect(t).toContain("On call tonight");
    expect(t).toContain("While you're there");
    expect(t).toContain("Add to my visit");
  });
  it("the visit tasks page says calmly when there are no visits", () => {
    expect(page(at("caregiver"), "visit-tasks")).toContain("No visits coming up.");
  });
});

describe("CC-554: the homepage line", () => {
  it("sits in the alerts part of the homepage, linked to the demo's alert settings", () => {
    const src = read("src/pages/Landing.tsx");
    const sos = src.indexOf("home-sos-tag");
    const line = src.indexOf("Routine updates are held during quiet hours");
    expect(line).toBeGreaterThan(sos);
    expect(line - sos).toBeLessThan(600);
  });
});
