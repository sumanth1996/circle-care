// Sprint 42, CC-333 and CC-337: the guided three-minute demo and the sign-in page.
// Everyone here is a fictional demo profile. These checks read the tour's step model and its rules for when a step
// is done, draw the demo start page and the sign-in parts without a browser, and read the source where a wire-up
// matters (App.tsx mounts, AC3's store action). tests/e2e/sprint42_demo.py walks the whole tour in a real browser.
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed } from "../data/demo";
import { CAREGIVER, GUARDIAN } from "../data/demo";
import { clock, todayOf } from "../data/selectors";
import { hm } from "../lib/time";
import type { State } from "../data/types";
import { RING_COLORS } from "../components/ring";
import {
  IDLE, ROLE_NAMES, TARGETS, awayHint, TOUR_ARCS, TOUR_MED, TOUR_NOTICE, TOUR_STEPS, TOUR_TOTAL, currentStep, doneCount, doneNote, doseFlagged,
  doseMarked, normalizeName, parseProgress, ringLabel, routePersona, showsNotice, stepComplete, type TourProgress,
} from "../components/demoTour/model";
import { DemoStartView } from "../components/demoTour/DemoStartView";
import { JustLookingCard, MISSING, PasswordInput, missingFields } from "../pages/account/loginParts";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** The visible words of every <button> in the markup, in order. */
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1]));

// A Wednesday at 4:30 PM, the same moment the browser tests pin.
const NOW = new Date(2026, 9, 21, 16, 30);
beforeAll(() => { vi.useFakeTimers({ now: NOW, toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });

const iso = (minutesFromNow: number, s: State) => new Date(clock(s).getTime() + minutesFromNow * 60000).toISOString();
const running = (step: number, extra: Partial<TourProgress> = {}): TourProgress => ({ active: true, step, ...extra });

/** What the store's simulate("missed-dose") does: Lisinopril was due 70 minutes ago and nobody marked it. */
function missDose(s: State) {
  const lis = s.meds.find((m) => m.id === TOUR_MED)!;
  lis.times = [hm(new Date(clock(s).getTime() - 70 * 60000))];
  s.doses = s.doses.filter((d) => !(d.medId === lis.id && d.date === todayOf(s)));
}

describe("CC-333 AC1 the five steps", () => {
  it("are the README's three-minute demo, in order, each on the right person's screen", () => {
    expect(TOUR_TOTAL).toBe(5);
    expect(TOUR_STEPS.map((s) => s.title)).toEqual([
      "Elder presses SOS",
      "Guardian answers I'm on my way",
      "A dose is missed",
      "Caregiver marks it given",
      "The shift ends with a hand-off",
    ]);
    expect(TOUR_STEPS.map((s) => s.persona)).toEqual(["elder", "guardian", "guardian", "caregiver", "caregiver"]);
    for (const s of TOUR_STEPS) expect(s.route.startsWith(`/app/${s.persona}`), s.id).toBe(true);
  });

  it("colour the ring with the shared ring colours, one segment a step", () => {
    expect(TOUR_ARCS).toHaveLength(5);
    for (const c of TOUR_ARCS) expect(RING_COLORS).toContain(c);
  });

  it("use role names only", () => {
    expect(Object.values(ROLE_NAMES)).toEqual(["Elder", "Caregiver", "Guardian", "Family member"]);
  });
});

describe("CC-333 tour progress (sessionStorage)", () => {
  it("counts the steps closed on the ring", () => {
    expect(doneCount(IDLE)).toBe(0);
    expect(doneCount(running(0))).toBe(0);
    expect(doneCount(running(3))).toBe(3);
    expect(doneCount({ active: false, step: 5, finished: true })).toBe(5);
    expect(doneCount({ active: false, step: 3 })).toBe(0); // an ended tour closes nothing
  });

  it("says the ring as one sentence", () => {
    expect(ringLabel(0)).toBe("Five steps, about three minutes. None done yet.");
    expect(ringLabel(2)).toBe("2 of 5 steps done.");
    expect(ringLabel(5)).toBe("All 5 steps done.");
  });

  it("reads saved progress, and anything broken or odd as not started", () => {
    expect(parseProgress(null)).toEqual(IDLE);
    expect(parseProgress("not json")).toEqual(IDLE);
    expect(parseProgress(JSON.stringify({ active: "yes", step: 1 }))).toEqual(IDLE);
    expect(parseProgress(JSON.stringify({ active: true, step: 1.5 }))).toEqual(IDLE);
    const t = NOW.toISOString();
    expect(parseProgress(JSON.stringify({ active: true, step: 2, tourSince: t, since: "never", setupDone: true, extra: 1 }))).toEqual({ active: true, step: 2, tourSince: t, setupDone: true });
    expect(parseProgress(JSON.stringify({ active: true, step: 9 }))).toEqual({ active: true, step: 5, finished: true });
  });

  it("knows the current step, and none once the tour is over", () => {
    expect(currentStep(IDLE)).toBeNull();
    expect(currentStep(running(1))?.id).toBe("on-my-way");
    expect(currentStep({ active: true, step: 5, finished: true })).toBeNull();
  });
});

describe("CC-333 AC2 and AC3: when each step is done", () => {
  const since = (s: State, minutes = -1) => iso(minutes, s);

  it("step 1: an SOS sent after the tour began, not an older one", () => {
    const s = seed();
    const p = running(0, { tourSince: since(s) });
    expect(stepComplete("sos", s, p)).toBe(false);
    s.sos.push({ id: "sos-old", startedAt: iso(-30, s), status: "resolved", step: 0, via: "app" });
    expect(stepComplete("sos", s, p)).toBe(false);
    s.sos.push({ id: "sos-new", startedAt: iso(0, s), status: "active", step: 0, via: "app" });
    expect(stepComplete("sos", s, p)).toBe(true);
    expect(doneNote("sos", s)).toBe("SOS sent. Guardian and Caregiver are alerted.");
  });

  it("step 2: someone answered that SOS with I'm on my way", () => {
    const s = seed();
    const p = running(1, { tourSince: since(s) });
    s.sos.push({ id: "sos-new", startedAt: iso(0, s), status: "active", step: 0, via: "app" });
    expect(stepComplete("on-my-way", s, p)).toBe(false);
    Object.assign(s.sos[s.sos.length - 1], { status: "acknowledged", responderId: GUARDIAN, acknowledgedAt: iso(1, s) });
    expect(stepComplete("on-my-way", s, p)).toBe(true);
  });

  it("step 3: the tour makes the dose late itself, and moves on once the visitor has seen it", () => {
    const s = seed();
    expect(doseFlagged(s)).toBe(false); // at 4:30 PM the 8 AM Lisinopril was given by the seed's caregiver
    missDose(s);
    expect(doseFlagged(s)).toBe(true);
    expect(stepComplete("missed-dose", s, running(2, { setupDone: true }))).toBe(false);
    expect(stepComplete("missed-dose", s, running(2, { setupDone: true, acked: true }))).toBe(true);
    expect(stepComplete("missed-dose", s, running(2, { acked: true }))).toBe(false);
  });

  it("step 3 uses the store's own missed-dose simulation, with no presenter button", () => {
    const tour = read("src/components/demoTour/DemoTour.tsx");
    expect(tour).toContain('actions.simulate("missed-dose")');
    expect(read("src/data/store.tsx")).toMatch(/if \(what === "missed-dose"\) \{\s*const lis = s\.meds\.find\(\(m\) => m\.id === "med-lisinopril"\)!;\s*lis\.times = \[hm\(new Date\(clock\(s\)\.getTime\(\) - 70 \* 60000\)\)\];/);
  });

  it("step 4: Caregiver marked the late dose, given or not", () => {
    const s = seed();
    missDose(s);
    const p = running(3, { setupDone: true });
    expect(doseMarked(s)).toBe(false);
    expect(stepComplete("given", s, p)).toBe(false);
    const lis = s.meds.find((m) => m.id === TOUR_MED)!;
    s.doses.push({ id: "dose-x", medId: TOUR_MED, date: todayOf(s), time: lis.times[0], status: "taken", by: CAREGIVER, at: iso(0, s), verified: true });
    expect(stepComplete("given", s, p)).toBe(true);
    expect(doseFlagged(s)).toBe(false);
    expect(doneNote("given", s)).toBe("Marked given. The dose alert is closed.");
  });

  it("step 5: Caregiver sent a hand-off after the step began; last week's don't count", () => {
    const s = seed();
    const p = running(4, { setupDone: true, since: since(s) });
    expect(s.handoffs.length).toBeGreaterThan(0);
    expect(stepComplete("handoff", s, p)).toBe(false);
    s.handoffs.push({ id: "ho-x", visitId: "visit-today", by: CAREGIVER, at: iso(0, s), mood: "Calm", meals: "Lunch", concerns: "None", notes: "", summary: "Drafted" });
    expect(stepComplete("handoff", s, p)).toBe(true);
    expect(stepComplete("handoff", s, running(4))).toBe(false); // no start time, no credit
  });
});

describe("CC-333 AC2: the one control to press", () => {
  const spec = (id: keyof typeof TARGETS, path: string) => TARGETS[id].filter((t) => t.route.test(path));

  it("every step has a control on its own screen", () => {
    for (const s of TOUR_STEPS) expect(spec(s.id, s.route).length, s.id).toBeGreaterThan(0);
  });

  it("finds controls by the words the screens already use", () => {
    const sos = spec("sos", "/app/elder/sos");
    expect(sos[0].text!.test("Send now")).toBe(true);
    expect(sos[1].selector).toContain("hold");
    expect(spec("sos", "/app/elder")[0].selector).toBe("a[href$='/app/elder/sos']");
    const way = spec("on-my-way", "/app/guardian/sos")[0].text!;
    expect(way.test(normalizeName("I’m on my  way"))).toBe(true);
    const given = TARGETS.given[0];
    expect(given.text!.test("Given")).toBe(true);
    expect(given.text!.test("Not given")).toBe(false);
    expect(given.near!.test("Lisinopril 10 mg")).toBe(true);
    expect(TARGETS.handoff[0].text!.test("Send hand-off and check out")).toBe(true);
    expect(spec("handoff", "/app/caregiver")[0].text!.test("End shift")).toBe(true);
    expect(TARGETS["missed-dose"].every((t) => t.look)).toBe(true);
    expect(TARGETS["missed-dose"][0].text!.test("Lisinopril not confirmed")).toBe(true);
  });

  it("says where the step happens when the visitor is somewhere else", () => {
    const [, way, missed] = TOUR_STEPS;
    expect(awayHint(way, "elder")).toBe("This step happens on Guardian's screen. Go there to carry on.");
    expect(awayHint(missed, "guardian")).toBe("This step happens on Guardian's home.");
  });

  it("knows whose app a screen belongs to", () => {
    expect(routePersona("/app/elder")).toBe("elder");
    expect(routePersona("/app/guardian/sos")).toBe("guardian");
    expect(routePersona("/app/family")).toBe("family");
    expect(routePersona("/app")).toBeNull();
    expect(routePersona("/app/login")).toBeNull();
    expect(routePersona("/app/elderly")).toBeNull();
  });
});

describe("CC-333 AC5: the fictional-demo notice", () => {
  it("is the brief's sentence, and not the homepage's, which its own test counts once", () => {
    expect(TOUR_NOTICE).toBe("Everyone here is a fictional demo profile. Nothing leaves the demo.");
    expect(TOUR_NOTICE).not.toContain("Everyone shown is a fictional demo profile.");
    expect(read("src/pages/Landing.tsx")).not.toContain(TOUR_NOTICE);
  });

  it("shows on every demo app screen and its sign-in, not on the website, the start page or real accounts", () => {
    for (const p of ["/app/elder", "/app/elder/sos", "/app/caregiver/handoff", "/app/guardian", "/app/family/doses", "/app/sign-in/guardian", "/app/invite/m-family", "/app/review", "/app/pilot"]) expect(showsNotice(p), p).toBe(true);
    for (const p of ["/", "/how-it-works", "/app", "/app/login", "/app/join", "/app/account"]) expect(showsNotice(p), p).toBe(false);
  });

  it("is mounted once at the top of the app, with the coach, outside every screen", () => {
    const app = read("src/App.tsx");
    // Sprint 46, CC-375: around every /app screen, inside the store, which the website no longer downloads.
    expect(app).toMatch(/<StoreProvider>\s*\{\/\*[^}]*\*\/\}\s*<DemoNotice \/>\s*<Outlet \/>\s*<DemoTourCoach \/>\s*<\/StoreProvider>/);
    expect(app.match(/<DemoNotice \/>/g)).toHaveLength(1);
    expect(app.match(/<DemoTourCoach \/>/g)).toHaveLength(1);
    const coach = read("src/components/demoTour/DemoTour.tsx");
    expect(coach).toContain('role="dialog" aria-modal="false" aria-label="Guided demo"');
    expect(coach).toContain("{TOUR_NOTICE}");
    expect(coach).toMatch(/e\.key !== "Escape"/);
    expect(coach).toContain("Explore on your own");
    expect(coach).toContain("Restart");
    expect(coach).toContain("Exit tour");
  });
});

describe("CC-333 AC1, AC4, AC5: the demo start page", () => {
  const draw = (progress: TourProgress) => renderToStaticMarkup(createElement(DemoStartView, { progress, onStart: () => {}, onContinue: () => {}, onPick: () => {} }));

  it("shows a five-step closing ring, the five steps and the notice", () => {
    const html = draw(IDLE);
    expect(html).toContain('data-ring="0/5"');
    expect(html).toContain('role="img" aria-label="Five steps, about three minutes. None done yet."');
    expect(html).toContain("See a full day of care in three minutes");
    const steps = [...html.matchAll(/<li[^>]*class="ds-step[^"]*"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => text(m[1]));
    expect(steps).toHaveLength(5);
    TOUR_STEPS.forEach((s, i) => expect(steps[i]).toContain(s.title));
    expect(text(html)).toContain(TOUR_NOTICE);
  });

  it("has Start the guided demo and the four role buttons, named exactly", () => {
    const names = buttons(draw(IDLE));
    expect(names).toEqual(["Start the guided demo", "Elder", "Caregiver", "Guardian", "Family member"]);
    // e2e.py presses the button named Guardian here: no other button may carry the word.
    expect(names.filter((n) => /guardian/i.test(n))).toEqual(["Guardian"]);
  });

  it("fills the ring as the tour goes, and offers to carry on or start over", () => {
    const html = draw(running(2));
    expect(html).toContain('data-ring="2/5"');
    expect(html).toContain('aria-label="2 of 5 steps done."');
    expect(buttons(html).slice(0, 2)).toEqual(["Continue the guided demo", "Start over"]);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    const done = draw({ active: false, step: 5, finished: true });
    expect(done).toContain('data-ring="5/5"');
    expect(buttons(done)[0]).toBe("Start the guided demo");
  });

  it("is the /app page, which keeps its demo note and the sign-up sheet", () => {
    const page = read("src/pages/Welcome.tsx");
    expect(page).toContain("<DemoStartView");
    expect(page).toContain('className="welcome"');
    expect(page).toContain("Start a new care circle");
    expect(page).toContain("Go to my account");
  });
});

describe("CC-337 sign in on a phone", () => {
  it("AC1: the password field has a Show button named by its own words, so only the field is labelled Password", () => {
    const html = renderToStaticMarkup(createElement(PasswordInput, { id: "li-password", name: "password", value: "", onChange: () => {} }));
    expect(html).toMatch(/<input id="li-password"[^>]*type="password"/);
    const btn = html.match(/<button[^>]*>/)![0];
    expect(btn).toContain('type="button"');
    expect(btn).toContain('aria-controls="li-password"');
    expect(btn).not.toContain("aria-label");
    expect(buttons(html)).toEqual(["Show password"]);
    expect(html).not.toContain("<label");
    expect(html).toContain('role="status"');
    const src = read("src/pages/account/loginParts.tsx");
    expect(src).toContain('{shown ? "Hide" : "Show"}');
    expect(src).toContain('"Your password is shown."');
  });

  it("AC3: each empty field says what is missing, and the message is tied to its field", () => {
    expect(missingFields({ email: "", password: "" })).toEqual({ email: MISSING.email, password: MISSING.password });
    expect(missingFields({ email: "   ", password: "x" })).toEqual({ email: MISSING.email, password: undefined });
    expect(missingFields({ email: "a@example.com", password: "pw" })).toEqual({ email: undefined, password: undefined });
    const html = renderToStaticMarkup(createElement(PasswordInput, { id: "li-password", name: "password", value: "", onChange: () => {}, error: MISSING.password }));
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="li-password-err"');
    const login = read("src/pages/account/Login.tsx");
    expect(login).toContain("missingFields(f)");
    expect(login).toContain('aria-describedby={describedBy("li-email", errors.email)}');
    expect(login).toContain("<FormError message={message} />");
  });

  it("AC2: a Just looking? card under the form opens the demo with a full-size button", () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(JustLookingCard)));
    expect(html).toContain("Just looking?");
    expect(html).toMatch(/<a class="btn lg block li-demo-go" href="\/app"[^>]*>Try the demo<\/a>/);
    const login = read("src/pages/account/Login.tsx");
    expect(login.indexOf("<JustLookingCard />")).toBeGreaterThan(login.indexOf("</form>"));
    expect(login).toContain("{!challenge && <JustLookingCard />}");
  });
});
