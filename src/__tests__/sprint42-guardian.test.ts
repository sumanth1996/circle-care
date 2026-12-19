// Sprint 42, CC-329 and CC-335: Guardian's home opens on Elder's day as one ring and one plain sentence, then one
// list of what needs Guardian, each with one action. A new account sees a "Set up Elder's circle" checklist there
// instead of a blocking welcome tour. The helpers are checked on the demo at fixed times, then the real page is
// drawn the way the server would draw it.
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { State } from "../data/types";

const store = vi.hoisted(() => ({ current: null as null | { state: State; me: string } }));
vi.mock("../data/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/store")>();
  const { can } = await import("../data/policy");
  const actions = new Proxy({}, { get: () => () => undefined });
  return {
    ...actual,
    useStore: () => ({ state: store.current!.state, me: store.current!.me, actions }),
    useCan: (action: Parameters<typeof can>[2], resource: Parameters<typeof can>[3]) => can(store.current!.state, store.current!.me, action, resource),
  };
});

const { seed, GUARDIAN, ELDER } = await import("../data/demo");
const { guardianDay, guardianAsks, asksTitle, momentsLabel } = await import("../pages/guardian/homeRing");
const { setupSteps, setupShows, hideSetup, loadNewAccountDemo, setupLabel } = await import("../data/setup");
const { TOURS } = await import("../components/Extras");
const { default: GuardianHome } = await import("../pages/guardian/GuardianHome");

const ROOT = resolve(__dirname, "../..");
const SRC = (p: string) => readFileSync(resolve(ROOT, "src", p), "utf8");
afterEach(() => { vi.useRealTimers(); store.current = null; });

/** The demo on Wednesday, October 21, 2026 at a given local time. */
function at(hh: number, mm: number, change?: (s: State) => void) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 21, hh, mm));
  const state = seed();
  state.persona = "guardian";
  change?.(state);
  return state;
}
const home = (state: State) => {
  store.current = { state, me: GUARDIAN };
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(GuardianHome))).replace(/ /g, " ");
};

describe("CC-329: the day ring and one plain sentence", () => {
  it("counts the day's moments in time order and reads them as one sentence", () => {
    const s = at(16, 30);
    const day = guardianDay(s);
    expect(day.total).toBeGreaterThan(3);
    expect(day.done).toBe(day.moments.filter((m) => m.done).length);
    expect(day.label).toBe(`${day.done} of ${day.total} moments closed today`);
    const kinds = new Set(day.moments.map((m) => m.kind));
    for (const k of ["checkin", "dose", "task"]) expect(kinds.has(k as never)).toBe(true);
    // One plain sentence: a capital, one full stop at the end, no dashes.
    expect(day.sentence).toMatch(/^[A-Z][^.]*\.$/);
    expect(day.sentence).not.toMatch(/[—–]/);
  });

  it("says what is next, and what's left when nothing is planned", () => {
    expect(guardianDay(at(8, 15, (s) => { s.checkins = s.checkins.filter((c) => c.date !== "2026-10-21"); })).sentence).toMatch(/^Elder hasn't checked in yet/);
    const quiet = at(10, 0, (s) => { s.meds = []; s.tasks = []; s.shifts = []; s.checkins = []; s.quietDays = [{ id: "q", from: "2026-10-21", until: "2026-10-21", by: ELDER, kind: "resting" } as never]; });
    expect(guardianDay(quiet).total).toBe(0);
    expect(guardianDay(quiet).sentence).toBe("Nothing is planned for Elder today.");
    expect(momentsLabel(0, 0)).toBe("Nothing planned for Elder today");
  });
});

describe("CC-329: what needs Guardian, each with one action", () => {
  it("names the list by its count, and says so when nothing needs Guardian", () => {
    expect(asksTitle(0)).toBe("Nothing needs you right now");
    expect(asksTitle(1)).toBe("1 thing needs you");
    expect(asksTitle(3)).toBe("3 things need you");
  });

  it("puts an SOS first with Respond, and gives a missed check-in Check in", () => {
    const s = at(12, 0, (s) => {
      s.checkins = s.checkins.filter((c) => c.date !== "2026-10-21");
      s.sos.push({ id: "sos-now", startedAt: new Date(2026, 9, 21, 11, 58).toISOString(), status: "active", step: 0, via: "app" } as never);
    });
    const asks = guardianAsks(s);
    expect(asks[0]).toMatchObject({ key: "sos", action: "Respond", to: "/app/guardian/sos" });
    expect(asks.find((a) => a.key === "ci")).toMatchObject({ title: "Elder hasn't checked in", action: "Check in" });
    for (const a of asks) expect(a.action.split(" ").length).toBeLessThanOrEqual(2);
  });

  it("keeps the words the demo tour looks for on a late dose", () => {
    expect(SRC("pages/guardian/homeRing.ts")).toContain("`${d.med.name} not confirmed`");
  });

  it("offers Reply for unread family chat and Review for approvals", () => {
    const s = at(16, 30, (s) => {
      s.chat.readAt[GUARDIAN] = "2000-01-01T00:00:00.000Z";
    });
    const asks = guardianAsks(s);
    const chat = asks.find((a) => a.key === "chat");
    if (chat) expect(chat).toMatchObject({ action: "Reply", to: "/app/guardian/chat" });
    const ap = asks.find((a) => a.key === "ap");
    if (ap) expect(ap.action).toBe("Review");
  });
});

describe("CC-329: the page", () => {
  it("shows the ring, the sentence and the list before anything else, and no North Star", () => {
    const html = home(at(16, 30));
    const ring = html.indexOf('class="cr g-day-ring"');
    const asks = html.indexOf('id="g-asks-h"');
    expect(ring).toBeGreaterThan(-1);
    expect(asks).toBeGreaterThan(ring);
    expect(html).toMatch(/role="img" aria-label="\d+ of \d+ moments closed today"/);
    expect(html).toMatch(/<h1 id="g-day-h" class="g-hero-title">\d+ of \d+ moments closed<\/h1>/);
    // The first card below the list comes after it, so the list's first row is on the first screen.
    for (const later of ['class="tiles"', "Latest activity"]) expect(html.indexOf(later)).toBeGreaterThan(asks);
    expect(html).not.toContain("North Star");
    expect(SRC("pages/guardian/Digest.tsx")).not.toContain("North Star");
  });

  it("gives each ask one action button named for it", () => {
    const html = home(at(12, 0, (s) => { s.checkins = s.checkins.filter((c) => c.date !== "2026-10-21"); }));
    expect(html).toContain('aria-label="Check in: Elder hasn&#x27;t checked in"');
    expect(html).toMatch(/<h2 id="g-asks-h" class="section-title">\d+ things? needs? you<\/h2>/);
  });
});

describe("CC-335: a new account sets up Elder's circle with no tour in the way", () => {
  it("has no Guardian tour, and keeps the others", () => {
    expect(TOURS.guardian).toBeUndefined();
    expect(TOURS.elder?.length).toBeGreaterThan(0);
    expect(SRC("components/setupChecklist.tsx")).toContain("I'd like a free setup call");
  });

  // Sprint 58, CC-553: a sixth step, "How loud should alerts be?", is answered on the list itself, so it has no link.
  it("shows on a new account only, with six steps and the account already ticked", () => {
    const s = at(10, 0);
    expect(setupShows(s)).toBe(false);
    loadNewAccountDemo(s);
    expect(setupShows(s)).toBe(true);
    const steps = setupSteps(s);
    expect(steps.map((x) => x.title)).toEqual(["Create your account", "Add Elder's profile", "Invite a Caregiver", "Add medicines", "Elder chooses who sees what", "How loud should alerts be?"]);
    expect(steps.filter((x) => x.done).map((x) => x.id)).toEqual(["account"]);
    for (const x of steps.filter((x) => !x.done && x.id !== "alerts")) expect(x.action && x.to).toBeTruthy();
    expect(setupLabel(1, 6)).toBe("1 of 6 setup steps done");
  });

  it("ticks steps from what is really there, and goes once all are done or it is hidden", () => {
    const s = at(10, 0);
    const meds = s.meds;
    loadNewAccountDemo(s);
    s.meds = meds.slice(0, 1);
    expect(setupSteps(s).find((x) => x.id === "meds")!.done).toBe(true);
    s.members.push({ id: "m-new", name: "Dummy Caregiver (demo)", short: "Dummy", role: "pro", relation: "Home care aide", phone: "", color: "#30B0C7", status: "pending", demo: true });
    s.aboutMe.sections.push({ key: "likes", text: "Morning walks", by: GUARDIAN, at: "2026-10-21T14:00:00.000Z", sharedWith: [] } as never);
    expect(setupShows(s)).toBe(true);
    s.settings.consent = { version: "1.0", at: "2026-10-21T14:00:00.000Z", by: ELDER };
    expect(setupShows(s)).toBe(true);
    s.settings.alertLevel = "calm"; // Sprint 58, CC-553
    expect(setupSteps(s).every((x) => x.done)).toBe(true);
    expect(setupShows(s)).toBe(false);
    const t = at(10, 0);
    loadNewAccountDemo(t);
    hideSetup(t);
    expect(setupShows(t)).toBe(false);
  });

  it("draws the checklist with its ring on Home", () => {
    const html = home(at(10, 0, loadNewAccountDemo));
    expect(html).toContain("Set up Elder&#x27;s circle");
    expect(html).toContain('aria-label="1 of 6 setup steps done"');
    expect(html).toContain('aria-label="Add medicines: Add medicines"');
    expect(html).toContain("Hide this list");
  });
});
