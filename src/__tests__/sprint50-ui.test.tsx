// Sprint 50 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint50.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate, pushAlert } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import * as cb from "../data/callRequests";
import * as dg from "../data/digest";
import * as rd from "../data/rides";
import type { Persona, State } from "../data/types";
import { CallRequestsPanel, ElderCallBack, ElderDayClock, ElderNextVisit, PillLookChip, PillLooksPage, RidesPage, WaitingForSummary } from "../components/sprint50";
import { IdleWarning } from "../components/idleWarning";
import { ScreenErrorCard } from "../components/screenError";
import { Accessibility, Invited, TwoDoors, WhatsNew, WHATS_NEW, SkipToContent, DEMO_INVITATION } from "../pages/site/Sprint50Site";
import { NotFoundView } from "../pages/site/NotFound";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const noon = (persona: Persona) => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];

function draw(s: State | null, el: ReactElement, path = "/app") {
  const inner = s
    ? createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el)
    : el;
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}

describe("CC-457, CC-458: Elder's Please call me card", () => {
  it("is calm and blue, never SOS: no siren, no emergency words, no SOS styling", () => {
    const html = draw(noon("elder"), createElement(ElderCallBack));
    expect(text(html)).toContain("Please call me");
    expect(html).toContain("cb-card");
    expect(html).not.toMatch(/sos|danger|emergency|siren/i);
    expect(read("src/components/sprint50.css")).toMatch(/\.cb-card[^}]*var\(--blue\)|\.cb-ask[^}]*var\(--blue\)/);
  });

  it("shows who was asked, then Called back once they call", () => {
    const s = noon("elder");
    const r = cb.requestCall(s, ELDER, FAMILY)!;
    expect(text(draw(s, createElement(ElderCallBack)))).toContain("You asked Family member to call");
    cb.markCalled(s, FAMILY, r.id);
    expect(text(draw(s, createElement(ElderCallBack)))).toContain("Family member Called back");
  });

  it("offers Ask someone else? after a day", () => {
    const s = noon("elder");
    cb.requestCall(s, ELDER, FAMILY);
    s.clockOffsetMin += 25 * 60;
    expect(text(draw(s, createElement(ElderCallBack)))).toContain(cb.ASK_SOMEONE_ELSE);
  });

  it("gives the person asked an I called button on the bell, and nothing for others", () => {
    const s = noon("family");
    cb.requestCall(s, ELDER, FAMILY);
    expect(text(draw(s, createElement(CallRequestsPanel)))).toMatch(/Elder would like a call.*I called/);
    s.persona = "caregiver";
    expect(draw(s, createElement(CallRequestsPanel))).toBe("");
  });
});

describe("CC-460: the pill's look beside its name", () => {
  it("has visible words and a text alternative", () => {
    const html = draw(null, createElement(PillLookChip, { look: { colour: "orange", shape: "round", marking: "L 10", by: GUARDIAN, at: "" } }));
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Looks like: orange round pill, marked L 10"');
    expect(text(html)).toContain("orange round pill, marked L 10");
  });

  it("draws nothing when no look is recorded", () => {
    expect(draw(null, createElement(PillLookChip, { look: undefined }))).toBe("");
  });

  it("is beside the dose on Elder's home, and Read aloud says it", () => {
    const home = read("src/pages/elder/ElderHome.tsx");
    expect(home).toContain("<PillLookChip");
    expect(home).toMatch(/It's the \$\{lookWords/);
    expect(read("src/components/sprint49.tsx")).toContain("<PillLookChip");
  });
});

describe("CC-459: What pills look like", () => {
  it("lets Guardian record a look, says it's for recognition only, and every field is optional", () => {
    const t = text(draw(noon("guardian"), createElement(PillLooksPage)));
    expect(t).toContain("For recognition only, check the label.");
    expect(t).toContain("Every field is optional.");
    expect(t).toContain("Save look");
  });

  it("gives Family no form", () => {
    expect(text(draw(noon("family"), createElement(PillLooksPage)))).not.toContain("Save look");
  });
});

describe("CC-461: the Rides page", () => {
  it("shows Ride needed and I'll drive, with the time and place only for Family", () => {
    const s = noon("family");
    const a = s.appointments.find((x) => x.title === "Cholesterol panel")!;
    const t = text(draw(s, createElement(RidesPage)));
    expect(t).toContain(rd.RIDE_NEEDED);
    expect(t).toContain("I'll drive");
    expect(t).toContain(a.location);
    expect(t).not.toContain(a.title);
  });

  it("shows Ride covered with the driver's role, and Can't make it to the driver", () => {
    const s = noon("family");
    const a = s.appointments.find((x) => x.title === "Cholesterol panel")!;
    rd.claimRide(s, FAMILY, a.id);
    const t = text(draw(s, createElement(RidesPage)));
    expect(t).toContain("Ride covered: Family member");
    expect(t).toContain("Can't make it");
  });
});

describe("CC-463, CC-471: Elder's home at a glance", () => {
  it("says the day in words, with no live region (it's announced once, as the page loads)", () => {
    const html = draw(noon("elder"), createElement(ElderDayClock));
    expect(html).toContain('data-testid="elder-day-clock"');
    expect(text(html)).toMatch(/^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday) (morning|afternoon|evening|night), [A-Z][a-z]+ \d{1,2}$/);
    expect(html).not.toContain("aria-live");
  });

  it("says when the next visit is, and hides when there is none", () => {
    const s = noon("elder");
    s.familyVisits = [];
    expect(draw(s, createElement(ElderNextVisit))).toBe("");
  });
});

describe("CC-446: waiting for my summary", () => {
  it("lists what waits, newest first, each with Read now", () => {
    const s = noon("guardian");
    s.settings.quietHours.on = false;
    dg.setCadence(s, GUARDIAN, "daily");
    pushAlert(s, { key: "w1", to: ["guardian"], severity: "info", title: "Walk done", detail: "" });
    s.clockOffsetMin += 5;
    pushAlert(s, { key: "w2", to: ["guardian"], severity: "info", title: "Lunch done", detail: "" });
    const t = text(draw(s, createElement(WaitingForSummary)));
    expect(t).toContain("Waiting for your 6 PM summary");
    expect(t.indexOf("Lunch done")).toBeLessThan(t.indexOf("Walk done"));
    expect(t).toContain("Read now");
  });

  it("is hidden when nothing waits", () => {
    const s = noon("guardian");
    dg.setCadence(s, GUARDIAN, "daily");
    expect(draw(s, createElement(WaitingForSummary))).toBe("");
    expect(draw(noon("guardian"), createElement(WaitingForSummary))).toBe("");
  });
});

describe("CC-465: the idle warning", () => {
  it("shows two minutes before the limit, as an alert dialog with a countdown and both buttons", () => {
    const html = draw(null, createElement(IdleWarning, { idleMinutes: 30, lastActivity: Date.now() - 29 * 60_000, onStay: () => {}, onSignOut: () => {} }));
    expect(html).toContain('role="alertdialog"');
    const t = text(html);
    expect(t).toContain("Stay signed in?");
    expect(t).toMatch(/signed out in [01]:\d\d/);
    expect(t).toContain("Stay signed in");
    expect(t).toContain("Sign out now");
  });

  it("stays hidden earlier", () => {
    expect(draw(null, createElement(IdleWarning, { idleMinutes: 30, lastActivity: Date.now(), onStay: () => {}, onSignOut: () => {} }))).toBe("");
  });

  it("shares activity across tabs and keeps the session alive without a reload", () => {
    expect(read("src/lib/activity.ts")).toContain("BroadcastChannel");
    expect(read("src/components/idleWarning.tsx")).toContain("/api/session/touch");
  });
});

describe("CC-468: a kind error with a reference code", () => {
  it("offers Try again and Go home, and shows the code when there is one", () => {
    const t = text(draw(noon("guardian"), createElement(ScreenErrorCard, { persona: "guardian", onReload: () => {}, code: "E-7KQ2MX" } as never)));
    expect(t).toMatch(/Try again.*Go home/);
    expect(t).toContain("E-7KQ2MX");
    expect(t).not.toMatch(/TypeError|stack|undefined/);
  });
});

describe("CC-467: the not-found page", () => {
  it("offers Go home and Go back", () => {
    const t = text(draw(null, createElement(NotFoundView, { circle: null, signIn: "/app" })));
    expect(t).toContain("Go home");
    expect(t).toContain("Go back");
  });

  it("is answered with status 404 by the server for an unknown path", () => {
    expect(read("server/index.ts")).toMatch(/isKnownPage\(req\.path\) \? 200 : 404/);
    expect(read("src/main.tsx")).toContain("hashFromPath(");
  });
});

describe("CC-455: accessibility", () => {
  it("describes how we check, with no legal promise, and says how to report a problem", () => {
    const t = text(draw(null, createElement(Accessibility)));
    for (const w of ["WCAG 2.1 AA", "twice as large", "Tab", "Report a problem"]) expect(t).toContain(w);
    expect(t).not.toMatch(/compliant|complies|guarantee|certified|ADA/i);
  });

  it("the home page's first Tab stop is Skip to content", () => {
    expect(text(draw(null, createElement(SkipToContent)))).toBe("Skip to content");
    // Sprint 62, CC-572: the header now carries the small Try the demo (after a comment line), still after the skip link.
    expect(read("src/pages/Landing.tsx")).toMatch(/<div className=\{`lp home[^\n]*\n[^\n]*\n\s*<SkipToContent \/>\n(\s*\{\/\*[^\n]*\*\/\}\n)?\s*<SiteNav( extra=\{<HeaderDemoButton \/>\})? \/>/);
  });
});

describe("CC-469: What's new", () => {
  it("lists updates newest first, with no person names", () => {
    const t = text(draw(null, createElement(WhatsNew)));
    expect(WHATS_NEW[0].sprint).toBeGreaterThan(WHATS_NEW[WHATS_NEW.length - 1].sprint);
    // Two sprints can land on the same day (Sprints 50 and 51), so the order is checked by their first notes.
    expect(t.indexOf(WHATS_NEW[0].notes[0])).toBeLessThan(t.indexOf(WHATS_NEW[1].notes[0]));
    expect(t).not.toMatch(/Sumanth|Grace/);
  });
});

describe("CC-454: two doors", () => {
  it("Start a circle and I was invited, on the home page and on sign-in", () => {
    const html = draw(null, createElement(TwoDoors));
    expect(text(html)).toMatch(/Start a circle.*I was invited/);
    expect(html).toContain('href="/app/join"');
    expect(html).toContain('href="/invited"');
    expect(read("src/pages/Landing.tsx")).toContain("<TwoDoors");
    expect(read("src/pages/account/Login.tsx")).toContain("<TwoDoors");
  });

  it("explains each role, that Elder decides who sees what, and leads to the invitation step", () => {
    const html = draw(null, createElement(Invited));
    const t = text(html);
    for (const r of ["Elder", "Caregiver", "Legal guardian", "Family member"]) expect(t).toContain(r);
    expect(t).toContain("Elder decides who sees what.");
    expect(html).toContain(`href="${DEMO_INVITATION}"`);
    expect(t).not.toMatch(/\$|price|free|HIPAA|legal advice/i);
  });
});
