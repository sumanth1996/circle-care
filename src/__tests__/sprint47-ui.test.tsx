// Sprint 47 screens, drawn without a browser on the clearly labelled dummy profiles. These checks read what each
// screen shows for the state it's given; tests/e2e/sprint47.py presses the buttons in a real browser.
import { describe, it, expect, vi, afterEach } from "vitest";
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
import { clock } from "../data/selectors";
import { minutesOfDay, toMin } from "../lib/time";
import { sendThanks, THANKED, MY_THANKS_EMPTY } from "../data/thanks";
import { LOG_EMPTY, recordDisclosure } from "../data/disclosures";
import { PREVIEW_ONLY } from "../lib/previewFlag";
import type { Persona, State } from "../data/types";
import { MyThanksPage, PharmacyLine, PreviewPage, PrivacySprint47, SayThanks } from "../components/sprint47";
import { BREAK_KEY, ERROR_TEXT, ERROR_TITLE, ScreenErrorBoundary, ScreenErrorCard } from "../components/screenError";
import { RoleSwitcher } from "../components/demoTour/RoleTour";
import { ROLE_ROUTES, matchingPath, showsSwitcher, DUMMY_PROFILE, SWITCH_LABEL } from "../components/demoTour/roleSwitch";
import { ROLE_TOUR, ROLE_TOUR_BUTTON } from "../components/demoTour/roleTour";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

const noon = (persona: Persona) => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];

/** Draws `el` with the given state, at `path`, as `route` would match it. Actions do nothing here. */
function draw(s: State, el: ReactElement, path = "/app", route?: string) {
  const store = { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never;
  const inner = route ? createElement(Routes, null, createElement(Route, { path: route, element: el })) : el;
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] },
      createElement(AccountProvider, null, createElement(ToastProvider, null, createElement(StoreCtx.Provider, { value: store }, inner)))),
  );
}

afterEach(() => vi.restoreAllMocks());

describe("CC-386: the Say thanks button", () => {
  it("offers Say thanks to Guardian on a finished help request, and reads Thanked once she has sent a note", () => {
    const s = noon("guardian");
    expect(text(draw(s, createElement(SayThanks, { kind: "help", refId: "help-groceries" })))).toBe("Say thanks");
    sendThanks(s, GUARDIAN, "help", "help-groceries", "Thank you so much for your help.");
    const after = draw(s, createElement(SayThanks, { kind: "help", refId: "help-groceries" }));
    expect(text(after)).toBe(THANKED);
    expect(after).toContain("disabled");
    expect(after).not.toContain("Thank you so much");
  });

  it("shows the helper a small Thanked mark on the request, never the note itself", () => {
    const s = noon("family");
    sendThanks(s, GUARDIAN, "help", "help-groceries", "Thank you so much for your help.");
    const out = draw(s, createElement(SayThanks, { kind: "help", refId: "help-groceries" }));
    expect(text(out)).toBe(THANKED);
    expect(out).not.toContain("Thank you so much");
  });
});

describe("CC-387: My thanks", () => {
  it("shows only the notes sent to whoever is signed in, and an empty shelf otherwise", () => {
    const s = noon("caregiver");
    expect(text(draw(s, createElement(MyThanksPage)))).toContain(MY_THANKS_EMPTY);
    const f = noon("family");
    sendThanks(f, GUARDIAN, "help", "help-groceries", "Thank you so much for your help.");
    expect(text(draw(f, createElement(MyThanksPage)))).toContain("Thank you so much for your help.");
  });
});

describe("CC-383, CC-385: previewing what a member sees", () => {
  it("shows the banner, a read-only note, what's shared and what isn't", () => {
    const s = noon("elder");
    const out = text(draw(s, createElement(PreviewPage), `/app/elder/preview/${FAMILY}`, "/app/elder/preview/:memberId"));
    expect(out).toMatch(/Previewing as Family member \([^)]+\)/);
    expect(out).toContain("Exit preview");
    expect(out).toContain("nothing you tap here is saved or sent");
    expect(out).toMatch(/Not shared with [^:]+: .*health readings/);
    expect(PREVIEW_ONLY).toBe("Preview only. Nothing was saved");
  });

  it("only Elder previews: anyone else is sent back to the Privacy Center", () => {
    const s = noon("guardian");
    expect(text(draw(s, createElement(PreviewPage), `/app/elder/preview/${FAMILY}`, "/app/elder/preview/:memberId"))).toBe("");
  });
});

describe("CC-352: the disclosure log in the Privacy Center", () => {
  it("is Elder's only, empty with a calm line until something leaves, then lists who received what", () => {
    const e = noon("elder");
    expect(text(draw(e, createElement(PrivacySprint47)))).toContain(LOG_EMPTY);
    recordDisclosure(e, GUARDIAN, "card-print", "self");
    const out = text(draw(e, createElement(PrivacySprint47)));
    expect(out).toContain("Who received my information");
    expect(out).not.toContain(LOG_EMPTY);
    expect(text(draw(noon("guardian"), createElement(PrivacySprint47)))).not.toContain("Who received my information");
  });
});

describe("CC-107: a medicine's pharmacy line", () => {
  it("says no pharmacy is linked and offers Link a pharmacy to someone who may edit", () => {
    const s = noon("guardian");
    const med = s.meds[0];
    const out = draw(s, createElement(PharmacyLine, { med: { ...med, pharmacyLink: undefined }, canEdit: true }));
    expect(text(out)).toContain("No pharmacy linked");
    expect(text(out)).toContain("Link a pharmacy");
    expect(text(draw(s, createElement(PharmacyLine, { med: { ...med, pharmacyLink: undefined }, canEdit: false })))).not.toContain("Link a pharmacy");
  });
});

describe("CC-381: the calm error screen", () => {
  it("says the page didn't load, with Try again and Go home, and SOS and Call for Elder", () => {
    const g = text(renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ScreenErrorCard, { persona: "guardian", onReload: () => {} }))));
    expect(g).toContain(ERROR_TITLE);
    expect(g).toContain(ERROR_TEXT);
    expect(g).toMatch(/Try again.*Go home/); // Sprint 50, CC-468: Reload became Try again.
    expect(g).not.toContain("SOS");
    const e = text(renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ScreenErrorCard, { persona: "elder", onReload: () => {} }))));
    expect(e).toMatch(/SOS.*Call/);
  });

  it("keeps only the route pattern, the time and the error's kind, and starts fresh on another page", () => {
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn((_url: string, init: { body: string }) => { sent.push(init.body); return Promise.resolve(new Response(null, { status: 204 })); }));
    const b = new ScreenErrorBoundary({ persona: "guardian", pathname: "/app/guardian/meds/med-lisinopril", children: null });
    b.setState = (() => {}) as never;
    b.componentDidCatch(new TypeError("Cannot read Lisinopril of undefined"));
    expect(sent).toHaveLength(1);
    const rec = JSON.parse(sent[0]);
    expect(Object.keys(rec).sort()).toEqual(["at", "name", "route"]);
    expect(rec).toMatchObject({ route: "/app/guardian/meds/:id", name: "TypeError" });
    expect(sent[0]).not.toContain("Lisinopril");
    expect(ScreenErrorBoundary.getDerivedStateFromError(new Error("x"))).toMatchObject({ error: expect.any(Error) });
    // On another path the card goes away and the new screen draws.
    expect(ScreenErrorBoundary.getDerivedStateFromProps({ persona: "guardian", pathname: "/app/guardian/health", children: null }, { error: new Error("x"), path: "/app/guardian/meds", round: 0 })).toEqual({ error: null, path: null, code: null });
    expect(BREAK_KEY).toBe("cc-break-screen");
    vi.unstubAllGlobals();
  });

  it("wraps each screen in AppShell, and the whole app in App.tsx", () => {
    expect(read("src/components/AppShell.tsx")).toMatch(/<ScreenArea persona=\{persona\}>/);
    expect(read("src/App.tsx")).toMatch(/<AppErrorBoundary>\s*<AccountProvider>/);
  });
});

describe("CC-405: the demo's role switcher", () => {
  it("names who you are, says it's a dummy profile, and marks the current person as pressed", () => {
    const s = noon("guardian");
    const out = draw(s, createElement(RoleSwitcher), "/app/guardian/meds");
    expect(text(out)).toContain("You're Guardian");
    expect(text(out)).toContain(DUMMY_PROFILE);
    expect(out).toContain(`role="group" aria-label="${SWITCH_LABEL}"`);
    expect(out).toMatch(/aria-pressed="true"[^>]*>Guardian</);
    expect((out.match(/aria-pressed="false"/g) ?? []).length).toBe(3);
  });

  it("keeps the page when the other person has it, and goes home when it's one person's own", () => {
    expect(matchingPath("/app/guardian/visits", "family")).toBe("/app/family/visits");
    expect(matchingPath("/app/guardian/meds", "family")).toBe("/app/family");
    expect(matchingPath("/app/elder/preview/m-family", "guardian")).toBe("/app/guardian");
    expect(matchingPath("/app/guardian/call-check/abc", "family")).toBe("/app/family");
    expect(matchingPath("/", "elder")).toBe("/app/elder");
  });

  it("never shows for a real account outside the demo", () => {
    expect(showsSwitcher("/app/guardian", true, false)).toBe(false);
    expect(showsSwitcher("/app/guardian", true, true)).toBe(true);
    expect(showsSwitcher("/app/guardian", false, undefined)).toBe(true);
    expect(showsSwitcher("/features", false, undefined)).toBe(false);
  });

  it("lists each person's pages exactly as App.tsx routes them", () => {
    const app = read("src/App.tsx");
    for (const [p, routes] of Object.entries(ROLE_ROUTES)) {
      const block = app.slice(app.indexOf(`path="/app/${p}"`));
      const end = block.indexOf("</Route>");
      const declared = [...block.slice(0, end).matchAll(/<Route (?:index|path="([^"]+)")/g)].map((m) => m[1] ?? "");
      expect(new Set(routes), p).toEqual(new Set(declared));
    }
  });
});

describe("CC-404: the role tour", () => {
  it("has four steps, one per person, two lines each, and a button on the demo start page", () => {
    expect(ROLE_TOUR.map((r) => r.p)).toEqual(["elder", "guardian", "caregiver", "family"]);
    for (const r of ROLE_TOUR) expect(r.lines).toHaveLength(2);
    expect(read("src/components/demoTour/DemoStartView.tsx")).toContain("ROLE_TOUR_BUTTON");
    expect(ROLE_TOUR_BUTTON).toBe("Take the role tour");
  });

  it("is a modal dialog that closes on Escape, keeps focus inside, and gives focus back", () => {
    const src = read("src/components/demoTour/RoleTour.tsx");
    expect(src).toContain('aria-modal="true"');
    expect(src).toMatch(/e\.key === "Escape"/);
    expect(src).toMatch(/e\.key !== "Tab"/);
    expect(src).toMatch(/back\.current\?\.focus/);
  });
});
