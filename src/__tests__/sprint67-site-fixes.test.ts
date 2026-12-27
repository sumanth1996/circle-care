// Sprint 67: two homepage layouts and two lines. tests/e2e/sprint67.py opens the pages at phone sizes; these checks keep the
// words tied to the code that makes them true.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("CC-689, CC-690: the walkthrough and the two doors on a phone", () => {
  it("draws the open walkthrough outside the hero, whose copy is a layer under the Larger text bar", () => {
    const src = read("src/pages/site/Sprint62Site.tsx");
    expect(src).toContain('onClick={(e) => setHost(e.currentTarget.closest(".home") ?? document.body)}');
    expect(src).toContain("{host && createPortal(");
    expect(read("src/pages/site/sprint62-site.css")).toContain(".home .s62-wt.glass { background: #fff; }");
  });

  it("counts the doors' columns from the space there is", () => {
    expect(read("src/components/sprint50.css")).toMatch(/\.two-doors \{[^}]*minmax\(min\(230px, 100%\), 1fr\)[^}]*width: 100%; max-width: 620px; \}/);
  });
});

describe("CC-691: no page promises an email when sign-in locks", () => {
  // Sprint 70 connects a provider by its key alone, and an unconfirmed address still gets nothing, so the lines stay as they are.
  it("because no email provider is connected", () => {
    expect(read("server/mailer.ts")).toContain("No provider is connected until its key is set");
    const login = read("src/pages/account/Login.tsx");
    expect(login).toContain("After 5 wrong passwords, sign-in is paused for 15 minutes to protect your account.</p>");
    expect(login).not.toMatch(/we email you/i);
    expect(read("src/pages/account/security.tsx")).toContain("After 5 wrong codes, we stop accepting codes for 15 minutes to protect your account.</p>");
    expect(read("src/pages/SignIn.tsx")).toContain("After 5 incorrect codes we lock sign-in and let {me?.short} know in the app.</p>");
    // The demo's lock does tell the person in the app.
    expect(read("src/data/store.tsx")).toMatch(/lockedOut: \(p: Persona\) => update\(\(s\) => \{\s+pushAlert\(s, \{ to: \[p\]/);
  });
});

describe("CC-692: the case study's line on the permission matrix", () => {
  it("says most, and names a step that still goes round it", () => {
    const src = read("src/pages/site/CaseStudy.tsx");
    expect(src).toContain("decides most reads and writes; a few steps, such as accepting an invitation, don't go through it yet.");
    expect(src).not.toContain("every read and write");
    // When accepting an invitation is checked too, this fails, and the line above needs new words.
    const accept = read("src/data/store.tsx").match(/^\s+acceptInvite: .*$/m)![0];
    expect(accept).not.toMatch(/guard\(|can\(/);
  });
});
