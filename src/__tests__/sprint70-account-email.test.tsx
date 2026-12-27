// Sprint 70: while no email goes out, nothing on the screens speaks of confirming an address (CC-705), and the page the
// link opens is calm for someone who opened it by mistake. server/__tests__/sprint70.test.ts checks the rules.
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "../components/ui";
import { AccountProvider } from "../data/account";
import { AskForEmail, ConfirmEmail, EmailAddress } from "../pages/account/emailAddress";

const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const draw = (el: ReactElement, at = "/app/account") => renderToStaticMarkup(
  createElement(MemoryRouter, { initialEntries: [at] }, createElement(AccountProvider, null, createElement(ToastProvider, null, el))));
const state = { address: "elder@example.com", confirmedAt: null, ask: true, canSend: true };
const setState = () => undefined;

describe("CC-705: the address on My account", () => {
  it("shows nothing until the server says email works", () => {
    expect(draw(createElement(EmailAddress, { state: null, setState }))).not.toContain("email-address");
    expect(draw(createElement(AskForEmail, { state: null, setState }))).not.toContain("ask-email");
  });

  it("asks once, with a way to skip", () => {
    const html = words(draw(createElement(AskForEmail, { state, setState })));
    expect(html).toContain("Is elder@example.com your email?");
    expect(html).toContain("Skip");
    expect(draw(createElement(AskForEmail, { state: { ...state, ask: false }, setState }))).not.toContain("ask-email");
  });

  it("says what a confirmed address is for, and offers the link only before that", () => {
    expect(words(draw(createElement(EmailAddress, { state, setState })))).toContain("Email me a link");
    const done = words(draw(createElement(EmailAddress, { state: { ...state, confirmedAt: "2027-01-03T04:15:00.000Z" }, setState })));
    expect(done).toContain("confirmed January 2, 2027");
    expect(done).not.toContain("Email me a link");
  });
});

it("CC-705: without a link, the page says where to ask for one", () => {
  expect(words(draw(createElement(ConfirmEmail), "/app/confirm-email"))).toContain("This page opens from the link we email you.");
});
