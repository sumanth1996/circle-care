// Sprint 66, CC-673: the case study opens on Circle Care's own site. These checks draw the real page and fail if a section goes
// missing, or if a link to the wiki or to a hosting address comes back. tests/e2e/sprint66.py opens it in a browser.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import CaseStudy, { CASE_STUDY_PATH, SOURCE_CODE } from "../pages/site/CaseStudy";
import { WHY_NOTE } from "../pages/site/Sprint62Site";
import { AccountProvider } from "../data/account";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const HTML = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [CASE_STUDY_PATH] }, createElement(AccountProvider, null, createElement(CaseStudy))));
const MAIN = HTML.slice(HTML.indexOf("<main>"), HTML.indexOf("</main>"));

describe("Sprint 66: the case study page", () => {
  it("has one title and every section, in the order the wiki's front page had them", () => {
    expect(MAIN.match(/<h1/g)).toHaveLength(1);
    expect([...MAIN.matchAll(/<h2 id="[^"]+" class="t-lg">([^<]+)<\/h2>/g)].map((m) => m[1])).toEqual([
      "Circle Care in 30 seconds", "The problem", "Who it serves and what each person gets", "The care circle",
      "Product principles", "Current status", "Quick links",
    ]);
    expect(MAIN).toContain("Every person, phone number, address, medicine and health reading in the prototype and on this page is <b>fictional</b>.");
  });

  it("ends with the website's full footer, which says once that everyone shown is a fictional demo profile", () => {
    expect(HTML.split('<footer class="lp-footer">')).toHaveLength(2);
    expect(HTML.split("Everyone shown is a fictional demo profile.")).toHaveLength(2);
    expect(HTML.trimEnd().endsWith("</footer></div>")).toBe(true);
  });

  it("is where the homepage's link goes, and the app has the route", () => {
    expect(WHY_NOTE.link.to).toBe(CASE_STUDY_PATH);
    expect(read("src/App.tsx")).toContain(`<Route path="${CASE_STUDY_PATH}" element={<CaseStudy />} />`);
  });

  it("links only to this site and the source code", () => {
    const hrefs = [...MAIN.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/whats-new", "/app", SOURCE_CODE]);
    expect(MAIN).not.toMatch(/github\.io|railway|replit/i);
    expect(read("src/pages/site/Sprint62Site.tsx")).not.toContain("github.io");
  });

  // CC-675: the section was carried over from October and said there were no accounts and no server, which stopped being true.
  it("says what works today: accounts on a server, care data in the browser, and nothing for real patients", () => {
    const status = MAIN.slice(MAIN.indexOf('id="case-status"'), MAIN.indexOf('id="case-links"'));
    expect(MAIN).not.toMatch(/v0\.4|October 19|No real accounts|No server or database/);
    expect(status).toContain("As of December 25, 2026, after Sprint 66.");
    expect(status).toContain("it isn&#x27;t for real patients or real care");
    expect(status.match(/<h3/g)).toHaveLength(7);
    // Each claim that could go out of date, beside the code that makes it true.
    expect(status).toContain("passkeys");
    expect(read("server/app.ts")).toContain('"/api/auth/passkeys"');
    expect(status).toContain("append-only audit log");
    expect(read("server/migrations/001_init.sql")).toContain("audit_events is append-only");
    expect(status).toContain("No push, text or email is delivered");
    expect(read("server/mailer.ts")).toContain("No provider is connected until its key is set"); // when it is, this line and CC-691's can say so
    expect(status).toContain("an account isn&#x27;t linked to a circle");
    expect(read("src/pages/account/MyAccount.tsx")).toContain("Linking your account to a real care circle is the next step on the roadmap.");
  });

  it("shows its picture from this site, with words for people who can't see it", () => {
    const [, src, alt] = MAIN.match(/<img src="([^"]+)"[^>]*alt="([^"]+)"/)!;
    expect(existsSync(resolve(ROOT, "public", src.slice(1)))).toBe(true);
    expect(alt).toContain("Care that comes full circle.");
  });
});

describe("Sprint 66: the wiki's old front address", () => {
  const MOVED = read("overrides/moved.html");
  const NEW = "https://circlecare.sumanthbalijepalli.com/case-study";

  it("sends visitors to the case study, with a plain link for a browser that doesn't follow", () => {
    expect(MOVED).toContain(`<meta http-equiv="refresh" content="0; url=${NEW}">`);
    expect(MOVED).toContain(`<link rel="canonical" href="${NEW}">`);
    expect(MOVED).toContain(`<a href="${NEW}">`);
    // Published as it is, so nothing in it may wait for the wiki's builder to fill in.
    expect(MOVED).not.toMatch(/\{[{%#]/);
  });

  it("is what the wiki builds from its front page, and the README links to a page that still opens", () => {
    const front = read("docs/index.md");
    expect(front.slice(0, front.indexOf("\n---\n", 4))).toMatch(/^template: moved\.html$/m);
    expect(read("README.md")).not.toMatch(/github\.io\/circle-care\/(\s|\))/);
  });
});
