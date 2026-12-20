// Sprint 61 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint61.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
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
import { addNote, shareNote } from "../data/privateNotes";
import { CARE_WORDS, ASK_CARE_TEAM } from "../data/careWords";
import type { Persona, State } from "../data/types";
import { S61Page } from "../components/sprint61";
import { S61_FOR, ITEM_ROUTE } from "../components/s61Paths";
import { s61Items } from "../components/s61Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";
import { CareText, CopyItemLink, ItemLinkCards } from "../components/s61Widgets";
import { HelpBoard } from "../components/help";
import Notes from "../pages/shared/Notes";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
/** The words as a person reads them: tags removed without adding spaces. */
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"");

const at = (persona: Persona, prep?: (s: State) => void) => {
  const s = seed();
  prep?.(s);
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}
const item = (s: State, kind: string, id: string) => draw(s,
  createElement(Routes, null, createElement(Route, { path: "/app/:p/item/:kind/:id", element: createElement(S61Page, { path: "item" }) })),
  `/app/${s.persona}/item/${kind}/${id}`);

describe("Sprint 61 pages, menus and styles", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S61_FOR[p]) expect(draw(at(p), createElement(S61Page, { path })), `${p} ${path}`).toContain("<h1>");
      expect(item(at(p), "task", "help-ride"), `${p} item`).toContain("<h1>");
    }
  });

  it("lists the pages each persona may open, as real routes, in the role switch and the accessibility run", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S61_FOR.guardian.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s61Items(p).length).toBe(S61_FOR[p].length);
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S61_FOR[p]) {
        expect(app, `${p} ${path}`).toContain(`<S61Page path="${path}" />`);
        expect(ROLE_ROUTES[p]).toContain(path);
        expect(a11y).toContain(`"/app/${p}/${path}"`);
      }
      expect(ROLE_ROUTES[p]).toContain(ITEM_ROUTE);
      expect(a11y).toContain(`"/app/${p}/item/task/`);
    }
    expect(app).toContain(`<Route path="item/:kind/:id" element={<S61Page path="item" />} />`);
    expect(app.indexOf('path="/app/open/:kind/:id"')).toBeLessThan(app.indexOf('path="/app/*"'));
    expect(read("src/pages/elder/ElderHome.tsx")).toContain('"my-notes": "My private notes"');
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint61.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(css).not.toMatch(/minmax\(\d/);
    expect(css).not.toContain("pre-wrap");
    expect(read("src/appStyles.ts")).toContain("./components/sprint61.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("(sprint61.py)");
    expect(wf.indexOf("sprint61.py")).toBeGreaterThan(wf.indexOf("sprint60.py"));
  });
});

describe("CC-490: the care words page", () => {
  it("opens from the Help menu, for everyone", () => {
    const menu = read("src/components/s53Widgets.tsx");
    expect(menu).toMatch(/role="menuitem"[^\n]*nav\(`\/app\/\$\{persona\}\/care-words`\)/);
    expect(menu).toContain('<span className="grow">Care words</span>');
  });

  it("lists every word A to Z with its plain meaning, a search box and a polite count", () => {
    const html = draw(at("family"), createElement(S61Page, { path: "care-words" }));
    const t = text(html);
    expect(t).toContain("Care words");
    expect((html.match(/<dt class="s61-term">/g) ?? []).length).toBe(CARE_WORDS.length);
    expect(t).toContain("PRN As needed.");
    expect(t).toContain("ADL (Activities of daily living) Everyday activities, like bathing, dressing and eating.");
    expect(html).toMatch(/<input id="s61-cw-q" class="input" type="search"/);
    expect(html).toContain('<label class="field" for="s61-cw-q"><span>Search care words</span>');
    expect(html).toMatch(/<p id="s61-cw-count" class="s61-count" role="status" aria-live="polite">31 care words, A to Z<\/p>/);
  });

  it("ends by sending people to the care team about Elder's own care", () => {
    const t = text(draw(at("guardian"), createElement(S61Page, { path: "care-words" })));
    expect(t.endsWith(ASK_CARE_TEAM)).toBe(true);
  });
});

describe("CC-489: care words in a note", () => {
  it("underlines a listed word as a button, and the note reads exactly as written", () => {
    const words = "Dummy profile note: the PRN list is on the fridge, next to the bid sheet.";
    const html = draw(at("guardian"), createElement("p", null, createElement(CareText, { text: words })));
    expect(html).toContain('<button type="button" class="cw-word" aria-expanded="false">PRN</button>');
    expect(html).toContain('<button type="button" class="cw-word" aria-expanded="false">bid</button>');
    expect(plain(html)).toBe(`${words}`);
    expect(html).toContain('<span class="sr-only" aria-live="polite"></span>');
    expect(html).not.toContain("aria-label");
  });

  it("leaves a note with no listed word as plain text", () => {
    expect(draw(at("guardian"), createElement(CareText, { text: "We walked around the lake." }))).toBe("We walked around the lake.");
  });

  it("is on Notes, Help board notes and visit notes", () => {
    const s = at("guardian", (x) => { x.notes.unshift({ id: "n-prn", by: GUARDIAN, at: clock(x).toISOString(), text: "Dummy profile note: Hospice nurse visit moved.", visibility: "everyone" }); });
    const html = draw(s, createElement(Notes), "/app/guardian/notes");
    expect(html).toMatch(/<p style="margin-top:2px"><span class="cw-text">Dummy profile note: <span class="cw-wrap"><button type="button" class="cw-word" aria-expanded="false">Hospice<\/button>/);
    expect(plain(html)).toContain("Dummy profile note: Hospice nurse visit moved.");
    const h = at("family", (x) => { x.help!.find((r) => r.id === "help-company")!.note = "Respite care so I can rest."; });
    expect(draw(h, createElement(HelpBoard), "/app/family")).toContain('class="cw-word" aria-expanded="false">Respite care</button>');
    expect(read("src/components/visitNotes.tsx")).toContain("<CareText text={view.summary} />");
  });
});

describe("CC-563, CC-564: links to a task or appointment", () => {
  it("shows Copy link on a task and an appointment the person can see, and nothing on one they can't", () => {
    expect(text(draw(at("guardian"), createElement(CopyItemLink, { kind: "task", id: "help-company" })))).toBe("Copy link");
    expect(draw(at("caregiver"), createElement(CopyItemLink, { kind: "task", id: "help-company" }))).toBe("");
    const s = at("guardian");
    expect(text(draw(s, createElement(CopyItemLink, { kind: "appt", id: s.appointments[0].id })))).toBe("Copy link");
    expect(read("src/pages/guardian/Calendar.tsx")).toContain('<CopyItemLink kind="appt" id={a.id} />');
    expect(text(draw(at("guardian"), createElement(HelpBoard), "/app/guardian/help"))).toContain("Copy link");
    expect(text(draw(at("elder"), createElement(HelpBoard), "/app/elder/help"))).not.toContain("Copy link");
  });

  it("shows a pasted link in the chat as a small card with the title, only for someone who can see the item", () => {
    const msg = "Can someone take this? /app/open/task/help-company";
    const g = draw(at("guardian"), createElement(ItemLinkCards, { text: msg }));
    expect(g).toContain('href="/app/guardian/item/task/help-company"');
    expect(text(g)).toBe("Help board task Company");
    expect(draw(at("caregiver"), createElement(ItemLinkCards, { text: msg }))).toBe("");
    expect(draw(at("guardian"), createElement(ItemLinkCards, { text: "No link here." }))).toBe("");
    expect(read("src/components/chat.tsx")).toContain("{!m.removedAt && <ItemLinkCards text={m.text} />}");
  });

  it("opens the item for someone who can see it, with a way to its place", () => {
    const html = item(at("guardian"), "task", "help-company");
    expect(html).toContain("<h1>Company</h1>");
    expect(html).toContain('href="/app/guardian/help?link=help-company"');
    expect(item(at("family"), "task", "help-company")).toContain('href="/app/family?link=help-company"');
  });

  it("says no access, with no title or detail, to anyone else, and for a link that isn't ours", () => {
    for (const html of [item(at("caregiver"), "task", "help-company"), item(at("guardian"), "task", "no-such-task"), item(at("guardian"), "note", "x")]) {
      expect(html).toContain("<h1>You don&#x27;t have access to this</h1>");
      expect(text(html)).not.toMatch(/Company|Sit with Mom|Saturday/);
    }
  });

  it("sends a signed-out person to sign in first, then on to the item", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("rememberOpen(path);");
    expect(app).toContain("<Navigate to={p ? `/app/sign-in/${p}` : \"/app\"} replace />");
    const signIn = read("src/pages/SignIn.tsx");
    expect(signIn).toContain("nav(takeOpen(p) ?? `/app/${p}`);");
    expect(signIn).toContain('nav(takeOpen("elder") ?? "/app/elder")');
  });
});

describe("CC-567, CC-568: My notes on screen", () => {
  it("starts empty with a calm line, and the add box shows the lock and Only you can see this", () => {
    const html = draw(at("guardian"), createElement(S61Page, { path: "my-notes" }));
    const t = text(html);
    expect(t).toContain("Jot something down. Only you will see it.");
    expect(html).toContain('<form class="panel s61-add" aria-label="New private note">');
    expect(t).toContain("New private note");
    expect(t).toContain("Only you can see this");
  });

  it("lists my notes with the lock, Share with circle, Edit and Delete, and Shared on once shared", () => {
    const s = at("family", (x) => {
      const n = addNote(x, FAMILY, "Dummy profile note: bring the photo album.")!;
      shareNote(x, FAMILY, n.id);
      addNote(x, GUARDIAN, "Dummy profile note: Guardian's own.");
    });
    const t = text(draw(s, createElement(S61Page, { path: "my-notes" })));
    expect(t).toContain("Dummy profile note: bring the photo album.");
    expect(t).not.toContain("Guardian's own");
    expect(t).toMatch(/Shared on [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}/);
    for (const w of ["Only you can see this", "Share with circle", "Edit", "Delete"]) expect(t).toContain(w);
    expect(t).not.toContain("Jot something down");
  });

  it("never shows another person's notes, Elder's view included", () => {
    const s = at("elder", (x) => { addNote(x, GUARDIAN, "Dummy profile note: secret plan."); });
    const t = text(draw(s, createElement(S61Page, { path: "my-notes" })));
    expect(t).not.toContain("secret plan");
    expect(t).toContain("Jot something down. Only you will see it.");
  });

  it("shares only after a confirm, with the chat's health-word check first; Cancel posts nothing", () => {
    const src = read("src/components/sprint61.tsx");
    expect(src).toContain("const hits = phiHint(state, note.text);");
    expect(src).toContain("const reason = pn.cantShare(state, me, note);");
    expect(src).toMatch(/<button type="button" className="btn plain" onClick=\{onClose\}>Cancel<\/button>/);
    expect(src).toContain("<Sheet title={pn.SHARE_TITLE}");
  });

  it("deletes private notes on the existing remove-member path", () => {
    expect(read("src/data/circleExit.ts")).toContain("dropNotesOf(s, id);");
  });
});
