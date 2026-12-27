// Sprint 68: the forgotten-password page (CC-693) and the lost-phone step (CC-694) promise no email while none goes out.
// tests/e2e/sprint68.py opens both in a browser; server/__tests__/sprint68.test.ts checks the server's own replies.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "../components/ui";
import { AccountProvider } from "../data/account";
import { ForgotPassword, ResetPassword } from "../pages/account/PasswordReset";
import { CodeStep } from "../pages/account/security";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** Drawn before the server has answered /api/config, which must already be the honest page. */
const draw = (el: ReactElement, at: string) => renderToStaticMarkup(
  createElement(MemoryRouter, { initialEntries: [at] }, createElement(AccountProvider, null, createElement(ToastProvider, null, el))));

describe("CC-693: the forgotten-password page", () => {
  const html = draw(createElement(ForgotPassword), "/app/forgot-password");

  it("says no link can be sent, and has no form to wait on", () => {
    expect(words(html)).toContain("Circle Care doesn't send email yet, so we can't send you a link to choose a new password.");
    expect(html).not.toMatch(/<form|<input/);
    expect(words(html)).not.toMatch(/send reset link|check your spam|we'll send/i);
  });

  it("lists what works today and links to it", () => {
    expect(words(html)).toContain("Look for a saved password");
    expect(words(html)).toContain("Sign in with a passkey, if you added one. It doesn't need your password.");
    expect(words(html)).toContain("there's no way back into that account yet");
    for (const to of ["/app/login", "/app/join", "/app"]) expect(html).toContain(`href="${to}"`);
  });

  it("is also what an old or missing reset link opens", () => {
    const dead = draw(createElement(ResetPassword), "/app/reset-password");
    expect(dead).toContain('data-testid="no-reset-email"');
    expect(words(dead)).not.toContain("Ask for a new link");
  });
});

describe("CC-694: the lost-phone step", () => {
  const src = read("src/pages/account/security.tsx");

  it("is honest unless the server says email is delivered", () => {
    expect(src).toContain('if (!config?.emailDelivery || unconfirmed) return (\n    <div className="stack" data-testid="no-recovery-email">');
    // It stands before the emailed-link steps, and after a reset that is already waiting.
    expect(src.indexOf("no-recovery-email")).toBeGreaterThan(src.indexOf("Your reset is waiting"));
    expect(src.indexOf("no-recovery-email")).toBeLessThan(src.indexOf("We email you a link."));
  });

  it("keeps the code step as it was", () => {
    const html = draw(createElement(CodeStep, { challenge: "c", onSignedIn: () => undefined, onRestart: () => undefined, onReset: () => undefined }), "/app/login");
    expect(words(html)).toContain("Lost your phone and your recovery codes?");
  });
});
