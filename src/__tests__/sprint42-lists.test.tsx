// Sprint 42, lists slice. CC-336: an empty list shows one shared EmptyState with an icon, one sentence and one action,
// or, for someone who can't add, no button and who can. CC-338: one icon family (Lucide line icons at the default
// stroke on a light tint, never a solid blob), initials avatars in role colours, never a photo, and a name on every
// icon-only button. The demo data always has items, so each page's empty branch is drawn here with a store whose
// lists are emptied; tests/e2e/sprint42_lists.py checks the empty states that a person can reach in the browser.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative } from "node:path";
import { Pill, Heart, Coffee } from "lucide-react";
import type { State, Persona } from "../data/types";

/* ---------- A store with nothing in it, for drawing each page's empty branch ---------- */

const h = vi.hoisted(() => ({ store: null as null | { state: State; me: string; actions: Record<string, () => void> } }));
vi.mock("../data/store", async (importOriginal) => {
  const real = await importOriginal<typeof import("../data/store")>();
  const { can } = await import("../data/policy");
  return {
    ...real,
    useStore: () => h.store,
    useCan: (action: Parameters<typeof can>[2], resource: Parameters<typeof can>[3]) => can(h.store!.state, h.store!.me, action, resource),
  };
});

import { Avatar, IconTile, EmptyState } from "../components/ui";
import { EMPTY, emptyCopy, type EmptyList } from "../components/emptyCopy";
import { AVATAR_TINT, ROLE_TONE, TILE_TINT, TOKEN_HEX, contrast, mix, rgbOf, tileInk, initialsOf } from "../components/tones";
import { seed, ELDER, GUARDIAN, CAREGIVER, FAMILY } from "../data/demo";
import { meId } from "../data/selectors";
import Medications from "../pages/guardian/Medications";
import Calendar from "../pages/guardian/Calendar";
import Approvals from "../pages/guardian/Approvals";
import Notes from "../pages/shared/Notes";
import FamilyDoses from "../pages/shared/FamilyDoses";
import { ChatView } from "../components/chat";
import { MyShifts } from "../components/rota";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const files = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? (n === "__tests__" ? [] : files(p, ext)) : ext.test(p) ? [p] : []; });
const SOURCES = files(resolve(ROOT, "src"), /\.tsx$/).map((p) => ({ file: relative(ROOT, p), src: readFileSync(p, "utf8") }));

const draw = (el: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, el));
/** Every EmptyState in some markup: its inside, sentence, buttons and links. */
const empties = (html: string) => [...html.matchAll(/<div class="empty-state[^"]*" role="status">([\s\S]*?)<\/div>/g)].map(([, inner]) => ({
  inner,
  text: inner.match(/<p class="empty-state-text">([^<]*)<\/p>/)?.[1].replace(/&#x27;/g, "'"),
  who: inner.match(/<p class="empty-state-who">([^<]*)<\/p>/)?.[1].replace(/&#x27;/g, "'"),
  buttons: [...inner.matchAll(/<(button|a)\b[^>]*>([^<]*)<\/\1>/g)].map((m) => m[2]),
  icon: /<svg[^>]*class="lucide/.test(inner),
}));
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean).length;

/** A Wednesday at 4:30 PM, the time the browser tests use, so "today" is the same day the demo data was made for. */
const T0 = new Date(2026, 9, 21, 16, 30);

function storeFor(persona: Persona, empty: (s: State) => void) {
  const state = seed(new Date());
  state.persona = persona;
  state.signedIn = { elder: true, caregiver: true, guardian: true, family: true };
  empty(state);
  h.store = { state, me: meId(persona), actions: new Proxy({}, { get: () => () => {} }) as Record<string, () => void> };
  return state;
}

beforeEach(() => { h.store = null; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T0); });
afterEach(() => { vi.useRealTimers(); });

/* ---------- CC-336 ---------- */

describe("CC-336 the shared empty state", () => {
  it("shows an icon, one sentence and one action", () => {
    const html = draw(createElement(EmptyState, { icon: Pill, text: "Elder's medicines and when to take them go here.", action: "Add a medicine", onAction: () => {} }));
    const [e] = empties(html);
    expect(e.icon).toBe(true);
    expect(e.text).toBe("Elder's medicines and when to take them go here.");
    expect(e.buttons).toEqual(["Add a medicine"]);
    expect(e.who).toBeUndefined();
    expect(html).toMatch(/<button type="button" class="btn">Add a medicine<\/button>/);
  });

  it("can link to where the first item is added instead of running an action", () => {
    const html = draw(createElement(EmptyState, { icon: Pill, text: "Medicines go here.", action: "Add a medicine", to: "/app/guardian/meds" }));
    expect(html).toMatch(/<a class="btn" href="\/app\/guardian\/meds"[^>]*>Add a medicine<\/a>/);
    expect(html).not.toContain("<button");
  });

  it("criterion 2: for someone who can't add, has no button and says who can", () => {
    const html = draw(createElement(EmptyState, { icon: Pill, ...emptyCopy("meds", false) }));
    const [e] = empties(html);
    expect(e.buttons).toEqual([]);
    expect(html).not.toContain("<button");
    expect(e.who).toBe("Guardian adds medicines.");
  });

  it("draws its icon at Lucide's default stroke on a light tint", () => {
    const html = draw(createElement(EmptyState, { icon: Pill, text: "Medicines go here." }));
    expect(html).toMatch(/<svg[^>]*stroke-width="2"/);
    expect(html).toMatch(/empty-state-icon" data-motion="tip" style="color:var\(--blue\);background:color-mix\(in srgb, var\(--blue\) 10%, var\(--paper\)\);--ic:var\(--blue\)"/);
  });

  it("each list's words are one sentence, with the action for someone who can add and who adds for someone who can't", () => {
    for (const list of Object.keys(EMPTY) as EmptyList[]) {
      const w = EMPTY[list];
      expect(sentences(w.text), list).toBe(1);
      expect(w.text, list).toMatch(/^[A-Z].*\.$/);
      expect(sentences(w.whoCanAdd), list).toBe(1);
      expect(w.whoCanAdd, list).toMatch(/\b(Elder|Guardian|Caregiver|Family member)\b/);
      const yes = emptyCopy(list, true);
      const no = emptyCopy(list, false);
      expect(no.action, list).toBeUndefined();
      expect(no.whoCanAdd, list).toBe(w.whoCanAdd);
      if (w.action) {
        expect(yes, list).toEqual({ text: w.text, action: w.action });
        expect(w.action, list).toMatch(/^(Add|Write|Upload|Send) /); // a button says what it does
      } else {
        expect(yes.whoCanAdd, list).toBe(w.whoCanAdd);
      }
    }
    expect(EMPTY.approvals.action).toBeUndefined(); // approvals arrive from others
    expect(EMPTY.approvals.text).toBe("Nothing to approve right now.");
  });
});

describe("CC-336 every list's empty branch", () => {
  it("Medicines: Guardian sees what goes there and Add a medicine, and the same for routines", () => {
    storeFor("guardian", (s) => { s.meds = []; s.tasks = []; });
    const html = draw(createElement(Medications));
    const all = empties(html);
    expect(all.map((e) => e.text)).toEqual([EMPTY.meds.text, EMPTY.routines.text]);
    expect(all.map((e) => e.buttons)).toEqual([["Add a medicine"], ["Add a routine"]]);
    expect(all.every((e) => e.icon)).toBe(true);
    expect(html).not.toContain("Today&#x27;s doses"); // no second, empty list of today's doses
    expect(html).toContain("Add medicine"); // the page's own button is still there
  });

  it("Medicines: with only stopped medicines, the list is empty and the Stopped list stays", () => {
    storeFor("guardian", (s) => { for (const m of s.meds) { m.stopped = { at: "2026-10-20T10:00:00.000Z", by: GUARDIAN }; m.paused = true; } });
    const html = draw(createElement(Medications));
    expect(empties(html)[0].text).toBe(EMPTY.meds.text);
    expect(html).toContain('aria-label="Stopped medicines"');
  });

  it("Medicines: Family member can't add, so no button and Guardian adds medicines", () => {
    storeFor("family", (s) => { s.meds = []; });
    const html = draw(createElement(FamilyDoses));
    const [e] = empties(html);
    expect(e.text).toBe(EMPTY.meds.text);
    expect(e.buttons).toEqual([]);
    expect(e.who).toBe("Guardian adds medicines.");
  });

  it("Calendar: with nothing on it, says what goes there and offers Add an appointment", () => {
    storeFor("guardian", (s) => { s.appointments = []; });
    const all = empties(draw(createElement(Calendar)));
    expect(all).toHaveLength(1);
    expect(all[0].text).toBe(EMPTY.appointments.text);
    // Sprint 57, CC-536: Guardian's empty calendar also offers examples.
    expect(all[0].buttons).toEqual(["Add an appointment", "See an example"]);
  });

  it("Calendar: a day with no appointments says so, with the same action", () => {
    storeFor("guardian", (s) => { s.appointments = s.appointments.filter((a) => a.date !== "2026-10-21"); });
    const all = empties(draw(createElement(Calendar)));
    expect(all).toHaveLength(1);
    expect(all[0].text).toBe("No appointments on this day.");
    expect(all[0].buttons).toEqual(["Add an appointment"]);
  });

  it("Calendar: a person who can't change appointments gets no button and who adds them", () => {
    storeFor("family", (s) => { s.appointments = []; });
    const [e] = empties(draw(createElement(Calendar)));
    expect(e.buttons).toEqual([]);
    expect(e.who).toBe("Guardian adds appointments.");
  });

  it("Notes and documents: Guardian gets Write the first note and Upload a document", () => {
    storeFor("guardian", (s) => { s.notes = []; s.docs = []; });
    const all = empties(draw(createElement(Notes)));
    expect(all.map((e) => e.text)).toEqual([EMPTY.notes.text, EMPTY.docs.text]);
    // Sprint 57, CC-536: Guardian's empty notes also offer examples.
    expect(all.map((e) => e.buttons)).toEqual([["Write the first note", "See an example"], ["Upload a document"]]);
  });

  it("Notes and documents: someone who can't write notes or upload sees who does instead", () => {
    // Caregiver off shift can't write notes (CC-19); Family member can't upload here.
    storeFor("caregiver", (s) => { s.notes = []; s.docs = []; s.shifts = []; s.visits = []; });
    const cg = empties(draw(createElement(Notes)));
    expect(cg[0].buttons).toEqual([]);
    expect(cg[0].who).toBe(EMPTY.notes.whoCanAdd);
    expect(cg[1].buttons).toEqual(["Upload a document"]);
    storeFor("family", (s) => { s.notes = []; s.docs = []; });
    const fam = empties(draw(createElement(Notes)));
    expect(fam[0].buttons).toEqual(["Write the first note"]);
    expect(fam[1].buttons).toEqual([]);
    expect(fam[1].who).toBe("Guardian and Caregiver upload documents.");
  });

  it("Chat: before the first message, Write the first message; Elder's large chat says Send a message", () => {
    storeFor("guardian", (s) => { s.chat.messages = []; });
    const [g] = empties(draw(createElement(ChatView)));
    expect(g.text).toBe("Messages with Elder's family go here.");
    expect(g.buttons).toEqual(["Write the first message"]);
    storeFor("elder", (s) => { s.chat.messages = []; });
    const [e] = empties(draw(createElement(ChatView, { large: true })));
    expect(e.text).toBe("Messages with your family go here.");
    expect(e.buttons).toEqual(["Send a message"]);
  });

  it("Approvals: Nothing to approve right now, no button, and who sends requests", () => {
    storeFor("guardian", (s) => { s.approvals = []; });
    const html = draw(createElement(Approvals));
    const all = empties(html);
    expect(all).toHaveLength(1);
    expect(all[0].text).toBe("Nothing to approve right now.");
    expect(all[0].buttons).toEqual([]);
    expect(all[0].who).toBe(EMPTY.approvals.whoCanAdd);
    expect(html).not.toContain(">Decided<"); // no empty Decided box either
  });

  it("My shifts: Guardian plans the rota, so the empty list has no button", () => {
    storeFor("family", (s) => { if (s.rota) s.rota.patterns = []; });
    const html = draw(createElement(MyShifts, { empty: true }));
    const [e] = empties(html);
    expect(e.text).toBe(EMPTY.shifts.text);
    expect(e.buttons).toEqual([]);
    expect(e.who).toBe("Guardian plans the rota.");
  });

  it("each list's page draws its empty state with the shared component and the shared words", () => {
    for (const p of ["src/pages/guardian/Medications.tsx", "src/pages/guardian/Calendar.tsx", "src/pages/guardian/Approvals.tsx", "src/pages/shared/Notes.tsx", "src/pages/shared/FamilyDoses.tsx", "src/components/chat.tsx", "src/components/rota.tsx"]) {
      const src = read(p);
      expect(src, p).toMatch(/<EmptyState\b/);
      expect(src, p).toMatch(/emptyCopy\(/);
    }
    expect(read("src/components/chat.tsx")).not.toContain("Say hello to your family");
    expect(read("src/pages/guardian/Calendar.tsx")).not.toContain("cal-empty");
  });
});

/* ---------- CC-338 ---------- */

describe("CC-338 colours stay in step with the stylesheet", () => {
  it("TOKEN_HEX matches the tokens in src/styles.css", () => {
    const css = read("src/styles.css");
    for (const [name, hex] of Object.entries(TOKEN_HEX)) {
      expect(css.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1].toLowerCase(), name).toBe(hex);
    }
  });
});

describe("CC-338 initials avatars in role colours", () => {
  const roles = { [ELDER]: "elder", [GUARDIAN]: "guardian", [CAREGIVER]: "pro", [FAMILY]: "family" } as const;

  it("draws initials, never a photo, even for people who have one in the demo data", () => {
    const s = seed(T0);
    const withPhoto = s.members.filter((m) => m.photo);
    expect(withPhoto.length).toBeGreaterThan(0);
    for (const m of s.members) {
      const html = renderToStaticMarkup(createElement(Avatar, { m, size: 40 }));
      expect(html, m.name).not.toMatch(/<img|role="img"/);
      expect(html, m.name).toContain(`>${initialsOf(m.name)}</div>`);
      expect(html, m.name).toContain('aria-hidden="true"');
    }
    expect(initialsOf("Legal guardian")).toBe("LG");
    expect(initialsOf("Elder")).toBe("E");
    expect(initialsOf("  family   member ")).toBe("FM");
  });

  it("colours each role: Elder orange, Caregiver teal, Guardian purple, Family member blue", () => {
    expect(ROLE_TONE).toEqual({ elder: "var(--elder)", pro: "var(--care)", guardian: "var(--guard)", family: "var(--blue)" });
    const s = seed(T0);
    for (const [id, role] of Object.entries(roles)) {
      const m = s.members.find((x) => x.id === id)!;
      const html = renderToStaticMarkup(createElement(Avatar, { m, size: 48 }));
      const tone = ROLE_TONE[role];
      expect(html).toContain(`data-role="${role}"`);
      expect(html).toContain(`color:${tone};background:color-mix(in srgb, ${tone} ${AVATAR_TINT}%, var(--paper))`);
      expect(html).not.toContain(m.color); // the old per-person colour is gone
    }
  });

  it("keeps the same size API", () => {
    const s = seed(T0);
    const html = renderToStaticMarkup(createElement(Avatar, { m: s.members[0], size: 64 }));
    expect(html).toContain("width:64px;height:64px;font-size:26px");
    expect(renderToStaticMarkup(createElement(Avatar, {}))).toContain('class="avatar"');
  });

  it("initials keep 4.5:1 on their tint for every role", () => {
    for (const tone of Object.values(ROLE_TONE)) {
      const c = rgbOf(tone)!;
      expect(contrast(c, mix(c, AVATAR_TINT)), tone).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the stylesheet has no photo rule for avatars any more", () => {
    expect(read("src/styles.css")).not.toMatch(/\.avatar img/);
    expect(read("src/components/ui.tsx")).not.toMatch(/function Avatar[\s\S]*?<Photo[\s\S]*?\n}/);
  });
});

describe("CC-338 icon tiles are line icons on a light tint", () => {
  it("has no solid fill and draws the icon in its colour at the default stroke", () => {
    const html = renderToStaticMarkup(createElement(IconTile, { icon: Heart, color: "var(--care)" }));
    expect(html).toContain(`color:var(--care);background:color-mix(in srgb, var(--care) ${TILE_TINT}%, var(--paper))`);
    expect(html).not.toMatch(/color:#fff|background:var\(--care\)/);
    expect(html).toMatch(/<svg[^>]*stroke-width="2"/);
    expect(html).not.toMatch(/stroke-width="(?!2")/);
    expect(html).toContain('aria-hidden="true"');
  });

  it("keeps the icon at 3:1 or better on its tint, darkening only colours that need it", () => {
    for (const t of ["--elder", "--care", "--guard", "--blue", "--green", "--red", "--muted"]) {
      const c = `var(${t})`;
      expect(tileInk(c), t).toBe(c);
      const rgb = rgbOf(c)!;
      expect(contrast(rgb, mix(rgb, TILE_TINT)), t).toBeGreaterThanOrEqual(3);
    }
    // Light colours used on screens (a low-supply orange, calendar kinds) get a darker ink of the same hue.
    for (const hex of ["#eb6834", "#1baf7a", "#eda100", "#2a78d6"]) {
      const ink = rgbOf(tileInk(hex))!;
      expect(contrast(ink, mix(rgbOf(hex)!, TILE_TINT)), hex).toBeGreaterThanOrEqual(3);
    }
    expect(tileInk("#eb6834")).not.toBe("#eb6834");
  });

  it("no screen draws a solid coloured tile with a white icon any more", () => {
    // An inline background on a tile may only be a light tint: mist, a -soft token or a color-mix with white.
    const offenders = SOURCES.flatMap(({ file, src }) =>
      [...src.matchAll(/className="icon-tile[^"]*"[^>]*?style=\{\{([^}]*)\}\}/g)]
        .map((m) => m[1].match(/background:\s*([^,]+)/)?.[1].trim())
        .filter((bg) => bg && !/^("var\(--mist\)"|"var\(--[\w-]+-soft\)"|`color-mix\(in srgb, \$\{\w+\} \$\{TILE_TINT\}%, var\(--paper\)\)`)$/.test(bg))
        .map((bg) => `${file}: ${bg}`));
    expect(offenders).toEqual([]);
    expect(read("src/styles.css")).toMatch(/\.icon-tile \{[^}]*color: var\(--ink-2\); background: var\(--mist\);/);
    expect(read("src/pages/guardian/calendar.css")).not.toContain("cal-next-icon");
  });
});

describe("CC-338 one stroke weight and no glyph icons", () => {
  // Drawings that aren't icons: rings, charts, the logo and the feeling faces keep their own strokes.
  const NOT_ICONS = new Set(["src/components/ring.tsx", "src/components/charts.tsx", "src/components/Logo.tsx", "src/components/everyday.tsx", "src/pages/guardian/Health.tsx"]);

  it("no Lucide icon sets its own strokeWidth", () => {
    const found = SOURCES.filter(({ file }) => !NOT_ICONS.has(file)).flatMap(({ file, src }) =>
      [...src.matchAll(/<([A-Z]\w*)\b[^<>]*\bstrokeWidth=/g)].map((m) => `${file}: <${m[1]}>`));
    expect(found).toEqual([]);
  });

  it("no emoji or symbol characters stand in for icons in the app's screens", () => {
    const glyph = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}]/u;
    const found = SOURCES.filter(({ file }) => !file.startsWith("src/pages/site/") && file !== "src/pages/Landing.tsx")
      .flatMap(({ file, src }) => src.split("\n").map((l, i) => [l, i] as const).filter(([l]) => glyph.test(l)).map(([, i]) => `${file}:${i + 1}`));
    expect(found).toEqual([]);
    expect(read("src/pages/guardian/Medications.tsx")).not.toMatch(/>×</);
  });

  it("the routine icon picker reads each icon by name and shows the choice without a solid fill", () => {
    const src = read("src/pages/guardian/Medications.tsx");
    expect(src).toMatch(/aria-label=\{iconNames\[k\] \?\? k\}/);
    expect(src).not.toMatch(/background: t\.icon === k \? "var\(--care\)"/);
    expect(read("src/components/sprint42-lists.css")).toMatch(/\.icon-pick\[aria-pressed="true"\] \{[^}]*box-shadow: inset 0 0 0 2px var\(--care\)/);
    void Coffee;
  });
});

describe("CC-338 criterion 3: every icon-only button has a name", () => {
  /** Buttons and links whose only content is one or two Lucide icons (or a choice between them). */
  function iconOnly(src: string) {
    const out: { tag: string; attrs: string; line: number }[] = [];
    const open = /<(button|Link|a)(?=[\s>])/g;
    for (let m = open.exec(src); m; m = open.exec(src)) {
      let i = m.index, depth = 0;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === "{") depth++;
        else if (c === "}") depth--;
        else if (c === ">" && depth === 0) break;
      }
      const attrs = src.slice(m.index, i + 1);
      if (attrs.endsWith("/>")) continue;
      const close = src.indexOf(`</${m[1]}>`, i);
      if (close < 0) continue;
      const inner = src.slice(i + 1, close);
      if (new RegExp(`<${m[1]}[\\s>]`).test(inner)) continue;
      // Drop the icons, then any condition that only chooses between icons ({open ? <X /> : <Menu />}, {done && <Check />}).
      // What is left is the button's text: words, or an expression such as {q.text} that holds some.
      const left = inner.replace(/<[A-Z]\w*\b[^<>]*\/>/g, "").replace(/\{[^{}"'`<]*(\?|&&)[^{}"'`<]*\}/g, "");
      if (!/[A-Za-z0-9{]/.test(left) && /<[A-Z]/.test(inner)) out.push({ tag: m[1], attrs, line: src.slice(0, m.index).split("\n").length });
    }
    return out;
  }

  it("finds the icon-only buttons it should (self-check)", () => {
    expect(iconOnly('<button className="x" onClick={() => go(1)}><ChevronRight size={18} /></button>')).toHaveLength(1);
    expect(iconOnly("<button>{open ? <X size={22} /> : <Menu size={22} />}</button>")).toHaveLength(1);
    expect(iconOnly("<button><Plus size={18} /> Add medicine</button>")).toHaveLength(0);
  });

  it("each one in the app has an aria-label", () => {
    const missing = SOURCES.flatMap(({ file, src }) =>
      iconOnly(src).filter((b) => !/aria-label(ledby)?=/.test(b.attrs)).map((b) => `${file}:${b.line}`));
    expect(missing).toEqual([]);
    const all = SOURCES.reduce((n, { src }) => n + iconOnly(src).length, 0);
    expect(all).toBeGreaterThan(30); // the scan really looked
  });
});
