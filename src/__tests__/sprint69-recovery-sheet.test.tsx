// Sprint 69: the words and times on the recovery sheet (CC-695, CC-696), and its locked-out pages before the server answers
// (CC-697, CC-700, CC-703). server/__tests__/sprint69.test.ts checks the rules; tests/e2e/sprint69.py uses the screens.
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui";
import { AccountProvider } from "../data/account";
import { DEFAULT_WAIT, KEEP_IT, OFFER_AGAIN_MS, offerPutOff, pacificDay, pacificWhen, putOffOffer, SHEET_WARNING, sheetSteps, sheetText, timeLeft, WAITS } from "../lib/recoverySheet";
import { ForgotPassword } from "../pages/account/PasswordReset";
import { RecoverWithSheet, UndoRecovery } from "../pages/account/RecoverWithSheet";

const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const draw = (el: ReactElement, at: string) => renderToStaticMarkup(
  createElement(MemoryRouter, { initialEntries: [at] }, createElement(AccountProvider, null, createElement(ToastProvider, null, el))));

describe("the wait", () => {
  it("is 7 days unless 3 is picked", () => {
    expect(DEFAULT_WAIT).toBe(7);
    expect(WAITS.map((w) => w.days)).toEqual([7, 3]);
  });

  it("is told in Pacific time wherever the reader is", () => {
    const at = "2027-01-03T04:15:00.000Z"; // still Saturday evening in California
    expect(pacificDay(at)).toBe("January 2, 2027");
    expect(pacificWhen(at)).toBe("Saturday, January 2, 8:15 PM Pacific time");
    expect(pacificWhen("2027-07-03T04:15:00.000Z")).toBe("Friday, July 2, 9:15 PM Pacific time"); // summer time too
  });

  it("counts down in days and hours", () => {
    const now = Date.parse("2026-12-26T00:00:00Z");
    const later = (h: number) => new Date(now + h * 3600_000).toISOString();
    expect(timeLeft(later(24 * 6 + 4.5), now)).toBe("6 days and 4 hours");
    expect(timeLeft(later(25), now)).toBe("1 day and 1 hour");
    expect(timeLeft(later(48), now)).toBe("2 days");
    expect(timeLeft(later(3.9), now)).toBe("3 hours");
    expect(timeLeft(later(0.5), now)).toBe("less than an hour");
  });
});

describe("the sheet", () => {
  const key = "ABCD-EFGH-IJKL-MNOP-QRST-UVWX-YZ23";
  const text = sheetText(key, 3, "2026-12-27T04:00:00.000Z", "circlecare.sumanthbalijepalli.com");

  it("holds the key, the wait it was made with, the date and where to use it", () => {
    for (const part of [key, "a 3-day wait starts", "Made December 26, 2026", "circlecare.sumanthbalijepalli.com", KEEP_IT, SHEET_WARNING]) expect(text).toContain(part);
    expect(sheetSteps(7, "x").join(" ")).toContain("a 7-day wait starts");
  });

  it("names nobody and says nothing about care", () => {
    expect(text).not.toMatch(/@|\b(elder|guardian|caregiver|medicine|health|password is)\b/i);
  });
});

describe("Not now on Elder's card (CC-696 AC2)", () => {
  const kept = new Map<string, string>();
  beforeEach(() => { kept.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("puts it off for a week, and keeps only the time", () => {
    expect(offerPutOff(1000)).toBe(false);
    putOffOffer(1000);
    expect([...kept.values()]).toEqual(["1000"]);
    expect(offerPutOff(1000 + OFFER_AGAIN_MS - 1)).toBe(true);
    expect(offerPutOff(1000 + OFFER_AGAIN_MS)).toBe(false);
  });

  it("just shows the card when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(() => putOffOffer()).not.toThrow();
    expect(offerPutOff()).toBe(false);
  });
});

describe("the locked-out pages", () => {
  it("the forgotten-password page offers the sheet and the undo (CC-703)", () => {
    const html = draw(createElement(ForgotPassword), "/app/forgot-password");
    expect(html).toContain('href="/app/recover-with-sheet"');
    expect(html).toContain('href="/app/undo-recovery"');
  });

  it("the sheet page asks which of the two someone has", () => {
    const html = words(draw(createElement(RecoverWithSheet), "/app/recover-with-sheet"));
    expect(html).toContain("Use my recovery sheet");
    expect(html).toContain("The sheet and my authenticator app");
    expect(html).toContain("Only the sheet");
  });

  it("the undo page asks for the sign-in from before", () => {
    expect(words(draw(createElement(UndoRecovery), "/app/undo-recovery"))).toContain("The password you used before");
  });
});
