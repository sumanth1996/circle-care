// Sprint 49 screens, drawn without a browser on the clearly labelled dummy profiles, plus the one read-aloud helper.
// tests/e2e/sprint49.py presses the buttons in a real browser.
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
import type { Persona, State } from "../data/types";
import { READ_RATE, speak, stopSpeaking } from "../lib/readAloud";
import { BothTimes, ContactsPage, ElderVisitsPage, MyTimeAndUpdates, ReadAloudButton } from "../components/sprint49";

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

function draw(s: State, el: ReactElement, path = "/app", route?: string) {
  const store = { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never;
  const inner = route ? createElement(Routes, null, createElement(Route, { path: route, element: el })) : el;
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] },
      createElement(AccountProvider, null, createElement(ToastProvider, null, createElement(StoreCtx.Provider, { value: store }, inner)))),
  );
}

/** A pretend browser voice: records what was spoken and whether it was cancelled. */
function fakeVoice(voices = 1) {
  const spoken: { text: string; rate: number }[] = [];
  const synth = { cancel: vi.fn(), speak: vi.fn((u: { text: string; rate: number }) => spoken.push({ text: u.text, rate: u.rate })), getVoices: () => Array.from({ length: voices }, () => ({})), addEventListener: vi.fn(), removeEventListener: vi.fn() };
  class Utterance { text: string; rate = 1; onend?: () => void; onerror?: () => void; constructor(t: string) { this.text = t; } }
  vi.stubGlobal("window", { speechSynthesis: synth, addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() });
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  return { synth, spoken };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("CC-447: read aloud at one slow speed", () => {
  it("reads at 0.8, and stops anything already being read first", () => {
    const { synth, spoken } = fakeVoice();
    speak("At 9 AM, take your Lisinopril.");
    expect(READ_RATE).toBe(0.8);
    expect(synth.cancel).toHaveBeenCalledTimes(1);
    expect(spoken).toEqual([{ text: "At 9 AM, take your Lisinopril.", rate: 0.8 }]);
  });

  it("stops reading on a second tap", () => {
    const { synth } = fakeVoice();
    stopSpeaking();
    expect(synth.cancel).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a device with no speech at all", () => {
    expect(() => { speak("hello"); stopSpeaking(); }).not.toThrow();
  });

  it("every place that speaks goes through the one helper, so the speed is the same everywhere", () => {
    for (const f of ["src/components/ui.tsx", "src/components/circleMessages.tsx", "src/components/chat.tsx", "src/components/sprint49.tsx"]) {
      const src = read(f);
      expect(src, f).not.toContain("new SpeechSynthesisUtterance");
      expect(src, f).not.toMatch(/speechSynthesis\.speak/);
    }
  });

  it("shows a labelled 48px button when the device has a voice, and hides it when it has none", () => {
    fakeVoice(1);
    const html = renderToStaticMarkup(createElement(ReadAloudButton, { id: "x", text: "Hi", label: "your 9 AM medicine" }));
    expect(html).toContain('aria-label="Read aloud: your 9 AM medicine"');
    expect(html).toContain('aria-pressed="false"');
    expect(text(html)).toBe("Read aloud");
    vi.unstubAllGlobals();
    fakeVoice(0);
    expect(renderToStaticMarkup(createElement(ReadAloudButton, { id: "x", text: "Hi", label: "y" }))).toBe("");
    const css = read("src/components/sprint49.css");
    expect(css).toMatch(/\.ra-btn\s*\{[^}]*min-width:\s*48px;[^}]*min-height:\s*48px/);
  });

  it("names what it stops reading while it reads", () => {
    expect(read("src/components/sprint49.tsx")).toContain("`Stop reading ${label}`");
  });
});

describe("CC-406: who sees each contact", () => {
  it("Guardian sees the Guardian-only eye clinic; Family doesn't", () => {
    expect(text(draw(noon("guardian"), createElement(ContactsPage)))).toContain("Eye clinic (demo)");
    const fam = text(draw(noon("family"), createElement(ContactsPage)));
    expect(fam).toContain("Fog City Pharmacy (demo)");
    expect(fam).not.toContain("Eye clinic (demo)");
  });

  it("phone numbers are call links", () => {
    expect(draw(noon("guardian"), createElement(ContactsPage))).toContain('href="tel:+14155550161"');
  });
});

describe("CC-109: Elder keeps a clinic's visits to themselves", () => {
  it("offers a switch per clinic on Elder's My visits", () => {
    const html = draw(noon("elder"), createElement(ElderVisitsPage));
    expect(html).toContain("Keep visits at Eye doctor to myself");
    expect(draw(noon("guardian"), createElement(ElderVisitsPage))).toBe("");
  });
});

describe("CC-441 and CC-445: time zone and update cadence", () => {
  it("lists the cadence choices as one radio group", () => {
    const html = draw(noon("guardian"), createElement(MyTimeAndUpdates));
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('type="radio"');
    expect(text(html)).toContain("Urgent alerts, like SOS and missed doses, always come right away.");
  });

  it("CC-442: shows Elder's time and the viewer's own time when their zones differ", () => {
    const s = noon("guardian");
    s.members.find((m) => m.id === GUARDIAN)!.timeZone = "America/New_York";
    const out = text(draw(s, createElement(BothTimes, { date: "2026-12-15", time: "09:00" })));
    expect(out).toContain("9:00 AM");
    expect(out).toContain("12:00 PM");
    const same = text(draw(noon("guardian"), createElement(BothTimes, { date: "2026-12-15", time: "09:00" })));
    expect(same).not.toContain("12:00 PM");
  });

  it("offers Keep it, not Use it, when the device zone differs", () => {
    const src = read("src/components/sprint49.tsx");
    expect(src).toContain(">Keep it<");
    expect(src).not.toContain(">Use it<");
  });
});

describe("Sprint 49 routes", () => {
  it("every new page has a route", () => {
    const app = read("src/App.tsx");
    for (const p of ["contacts", "med-history", "recently-deleted", "search", "my-visits", "my-checkin", "calendar-feed", "my-settings", "report/:apptId"]) {
      expect(app, p).toContain(`"${p}"`);
    }
  });

  it("CC-118: the appointment link reads Prepare report", () => {
    expect(read("src/pages/guardian/Calendar.tsx")).toContain("Prepare report");
  });
});
