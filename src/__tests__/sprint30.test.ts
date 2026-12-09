import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { applySettings, evaluate } from "../data/store";
import { verifyChain } from "../data/audit";
import {
  HOME_TILES, LOCKED_TILES, acceptSuggestion, declineSuggestion, hiddenTiles, isLocked, savedLine, setHomeTile, showsTile, shownCount,
  suggestHomeLayout, suggestionChanges, tileName, withdrawSuggestion,
} from "../data/homeTiles";
import { namesLine } from "../components/homeTiles";
import { STATE_CLASSIFICATION } from "../data/classification";
import { SAY_MS, confirmLine, problemLine } from "../lib/elderSay";
import {
  ALLOWED_TERMS, GRADE_LIMIT, check, elderComponents, extractStrings, grade, hardWords, syllables, withoutAllowed,
} from "../lib/readingLevel";
import { BENCHMARK, PARTICIPANTS, TASKS, byTask, chance, overall, resultsPage, rng, runRound, taps } from "../lib/unassistedTest";
import type { State } from "../data/types";

// Sprint 30: Easier for Elder (CC-272 – CC-278). The browser checks (reflow, tap sizes, focus, speech, the task
// paths) are in tests/e2e/sprint30.py; these are the rules underneath.

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const fresh = () => { const s = seed(); evaluate(s); return s; };
// Held or not by quiet hours, the update is Guardian's.
const updates = (s: State) => s.alerts.filter((a) => a.to.includes("guardian") && /home layout|kept her home/.test(a.detail ?? ""));

/* ---------------- CC-272: My home ---------------- */

describe("My home: Elder picks her tiles (CC-272)", () => {
  it("Given a new circle, Then every tile shows and medicines and SOS are the two that always stay, each with why", () => {
    const s = fresh();
    expect(hiddenTiles(s)).toEqual([]);
    expect(shownCount(s)).toBe(HOME_TILES.length);
    expect(LOCKED_TILES).toEqual(["next", "sos"]);
    for (const id of LOCKED_TILES) expect(HOME_TILES.find((t) => t.id === id)?.why).toMatch(/always stay/);
    expect(HOME_TILES.filter((t) => !isLocked(t.id)).every((t) => !t.why)).toBe(true);
    expect(tileName("call")).toBe("Call my person");
  });

  it("Given Elder hides a tile, Then her home stops showing it, the count drops and the change is audited", () => {
    const s = fresh();
    expect(setHomeTile(s, ELDER, "call", false)).toBe(HOME_TILES.length - 1);
    expect(showsTile(s, "call")).toBe(false);
    expect(s.settings.elderHiddenTiles).toEqual(["call"]);
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "updated", resource: "her home screen (hid Call my person)" });
    expect(setHomeTile(s, ELDER, "call", true)).toBe(HOME_TILES.length);
    expect(lastAudit(s).resource).toBe("her home screen (showed Call my person)");
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("Given Elder hides six tiles, Then she's told her home now shows five", () => {
    const s = fresh();
    let n: number | null = null;
    for (const id of ["call", "hand", "scam", "coming", "chat", "day"] as const) n = setHomeTile(s, ELDER, id, false);
    expect(n).toBe(5);
    expect(savedLine(n!)).toBe("Saved. Your home now shows 5 tiles.");
    expect(savedLine(1)).toBe("Saved. Your home now shows 1 tile.");
  });

  it("Given Elder tries to hide her medicines or SOS, Then nothing changes", () => {
    const s = fresh();
    const before = s.audit.length;
    expect(setHomeTile(s, ELDER, "next", false)).toBeNull();
    expect(setHomeTile(s, ELDER, "sos", false)).toBeNull();
    expect(showsTile(s, "next") && showsTile(s, "sos")).toBe(true);
    expect(s.audit.length).toBe(before);
    // A saved list can't hide them either, even if it names them.
    s.settings.elderHiddenTiles = ["next", "sos", "tips"] as never;
    expect(hiddenTiles(s)).toEqual(["tips"]);
  });

  it("Given the family chat tile, Then it stays in step with the chat setting from CC-165", () => {
    const s = fresh();
    setHomeTile(s, ELDER, "chat", false);
    expect(s.settings.elderChatOnHome).toBe(false);
    expect(s.settings.elderHiddenTiles).toEqual([]);
    expect(hiddenTiles(s)).toEqual(["chat"]);
    applySettings(s, ELDER, { elderChatOnHome: true });
    expect(showsTile(s, "chat")).toBe(true);
  });

  it("Given anyone but Elder, Then they can't change her home, and the try is audited", () => {
    for (const who of [GUARDIAN, CAREGIVER, FAMILY]) {
      const s = fresh();
      expect(setHomeTile(s, who, "call", false)).toBeNull();
      expect(showsTile(s, "call")).toBe(true);
      expect(lastAudit(s)).toMatchObject({ actorId: who, action: "denied", resource: "change Elder's home screen" });
      applySettings(s, who, { elderHiddenTiles: ["call"] });
      expect(showsTile(s, "call")).toBe(true);
      expect(lastAudit(s)).toMatchObject({ actorId: who, action: "denied" });
    }
    // Elder can through settings too.
    const s = fresh();
    applySettings(s, ELDER, { elderHiddenTiles: ["call"] });
    expect(showsTile(s, "call")).toBe(false);
  });

  it("Given Guardian suggests a layout, Then Elder's home doesn't change until she accepts it, and Guardian is told", () => {
    const s = fresh();
    expect(suggestHomeLayout(s, GUARDIAN, ["call", "tips", "sos", "nope"])).toBe(true);
    expect(s.settings.elderTileSuggestion?.hidden).toEqual(["call", "tips"]);
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "created", resource: "a suggested home layout for Elder" });
    expect(showsTile(s, "call")).toBe(true);
    expect(suggestionChanges(s)).toMatchObject({ by: GUARDIAN, hides: ["call", "tips"], shows: [], count: HOME_TILES.length - 2 });
    // Only Elder can accept it.
    expect(acceptSuggestion(s, GUARDIAN)).toBeNull();
    expect(showsTile(s, "call")).toBe(true);
    expect(acceptSuggestion(s, ELDER)).toBe(HOME_TILES.length - 2);
    expect(showsTile(s, "call") || showsTile(s, "tips")).toBe(false);
    expect(s.settings.elderTileSuggestion).toBeUndefined();
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "approved" });
    expect(updates(s).map((a) => a.detail)).toEqual([`Elder accepted your home layout. Her home now shows ${HOME_TILES.length - 2} tiles.`]);
    expect(verifyChain(s.audit).ok).toBe(true);
  });

  it("Given a suggestion that brings a tile back, Then Elder is shown what it hides and what it shows again", () => {
    const s = fresh();
    setHomeTile(s, ELDER, "day", false);
    suggestHomeLayout(s, GUARDIAN, ["call"]);
    expect(suggestionChanges(s)).toMatchObject({ hides: ["call"], shows: ["day"] });
    expect(namesLine(["call", "day", "chat"])).toBe("Call my person, My day and Family chat");
  });

  it("Given Elder keeps her home, Then nothing changes and Guardian is told", () => {
    const s = fresh();
    suggestHomeLayout(s, GUARDIAN, ["call"]);
    expect(declineSuggestion(s, ELDER)).toBe(true);
    expect(showsTile(s, "call")).toBe(true);
    expect(s.settings.elderTileSuggestion).toBeUndefined();
    expect(lastAudit(s)).toMatchObject({ actorId: ELDER, action: "declined" });
    expect(updates(s).map((a) => a.detail)).toEqual(["Elder kept her home as it is. Your suggested layout wasn't used."]);
  });

  it("Given Guardian takes a suggestion back, Then Elder no longer sees it", () => {
    const s = fresh();
    suggestHomeLayout(s, GUARDIAN, ["call"]);
    expect(withdrawSuggestion(s, GUARDIAN)).toBe(true);
    expect(suggestionChanges(s)).toBeNull();
  });

  it("Given Elder, family or a caregiver, Then they can't suggest a layout, and settings can't carry one", () => {
    for (const who of [ELDER, FAMILY, CAREGIVER]) {
      const s = fresh();
      expect(suggestHomeLayout(s, who, ["call"])).toBe(false);
      expect(s.settings.elderTileSuggestion).toBeUndefined();
    }
    const s = fresh();
    applySettings(s, GUARDIAN, { elderTileSuggestion: { hidden: ["call"], by: GUARDIAN, at: new Date().toISOString() } });
    expect(s.settings.elderTileSuggestion).toBeUndefined();
    expect(lastAudit(s)).toMatchObject({ actorId: GUARDIAN, action: "denied", resource: "suggest a home layout for Elder" });
  });

  it("Given the new settings, Then each is classified and listed in the data inventory", () => {
    const fields = STATE_CLASSIFICATION.Settings.fields as Record<string, string>;
    const inv = read("docs/compliance/09-data-inventory.md");
    for (const f of ["elderHiddenTiles", "elderTileSuggestion.hidden", "elderTileSuggestion.by", "elderTileSuggestion.at"]) {
      expect(fields[f], f).toBeDefined();
      expect(inv).toContain(f);
    }
  });

  it("Given Elder's home, Then each tile she can hide is gated on her choice, and My home is linked", () => {
    const home = read("src/pages/elder/ElderHome.tsx");
    for (const id of ["coming", "call", "scam", "hand", "tips", "steps", "day", "quiet"]) expect(home, id).toContain(`show("${id}")`);
    expect(home).toContain('to="/app/elder/my-home"');
    expect(read("src/App.tsx")).toContain('path="my-home"');
  });
});

/* ---------------- CC-274: confirmations Elder can hear and see ---------------- */

describe("Confirmations Elder can hear and see (CC-274)", () => {
  it("Given a confirmation, Then it stays 4 seconds and reads as a sentence", () => {
    expect(SAY_MS).toBe(4000);
    expect(confirmLine("Saved")).toBe("Saved.");
    expect(confirmLine("Sent to Guardian.")).toBe("Sent to Guardian.");
  });

  it("Given a problem, Then it says what went wrong, then what to do", () => {
    expect(problemLine({ what: "Nothing was sent", todo: "Type your idea in the box, then tap Send suggestion" }))
      .toBe("Nothing was sent. Type your idea in the box, then tap Send suggestion.");
  });

  it("Given Elder's screens, Then every toast goes through the large confirmation, which speaks with Read aloud on", () => {
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toMatch(/persona === "elder"[\s\S]*ElderSayProvider readAloud=\{state\.settings\.readAloud\}/);
    const say = read("src/components/elderSay.tsx");
    expect(say).toContain("ToastCtx.Provider value={ok}");
    expect(say).toMatch(/if \(readAloud && supported\) speak\(text\)/);
    // Elder's settings say "Saved" after each change.
    expect(read("src/pages/elder/ElderSettings.tsx")).toMatch(/const save = [^\n]*toast\("Saved"\)/);
  });
});

/* ---------------- CC-276: the accessibility sweep covers every screen ---------------- */

/** Every path in App.tsx, nested ones joined to their parent, leaving out redirects. */
function appRoutes(src: string) {
  const out: string[] = [];
  let parent: string | null = null;
  for (const line of src.split("\n")) {
    const m = line.match(/<Route (?:index |path="([^"]*)" )?element=\{<(\w+)/);
    if (m) {
      const [, path, el] = m;
      if (el === "Navigate" || el === "SosRedirect" || (path ?? "").includes("*")) continue; // redirects and catch-alls
      if (path === undefined) { if (parent) out.push(parent); continue; }
      if (path.startsWith("/")) {
        if (/>\s*$/.test(line) && !/\/>\s*$/.test(line)) parent = path;
        if (el !== "AppShell") out.push(path);
      } else if (parent) out.push(`${parent}/${path}`);
    } else if (/<\/Route>/.test(line)) parent = null;
  }
  return [...new Set(out)];
}

describe("The accessibility sweep (CC-276)", () => {
  const a11y = read("tests/e2e/a11y.py");
  const routes = appRoutes(read("src/App.tsx"));

  it("Given App.tsx, Then the route list is found, nested screens included", () => {
    expect(routes).toContain("/app/elder");
    expect(routes).toContain("/app/elder/my-home");
    expect(routes).toContain("/app/guardian/scams/:id");
    expect(routes).not.toContain("/app/sos");
    expect(routes.length).toBeGreaterThan(100);
  });

  it("Given every screen in the app, Then a11y.py audits it", () => {
    const missing = routes.filter((r) => {
      const re = new RegExp(`["']${r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:\w+/g, "(?::\\w+|[\\w-]+)")}["' ]`);
      return !re.test(a11y);
    });
    expect(missing).toEqual([]);
  });
});

/* ---------------- CC-277: the unassisted task test (synthetic) ---------------- */

describe("The unassisted task test, synthetic round (CC-277)", () => {
  it("Given the plan, Then it has the six tasks, each with its tap path from Elder's home", () => {
    expect(TASKS.map((t) => t.name)).toEqual(["Take a dose", "Ask for help", "Read a message", "See who's coming", "Change a tile", "Undo"]);
    expect(Object.fromEntries(TASKS.map((t) => [t.id, taps(t)]))).toEqual({ dose: 2, help: 3, message: 1, coming: 0, tile: 2, undo: 1 });
  });

  it("Given the participants, Then every one is a synthetic dummy elder, never a real person", () => {
    expect(PARTICIPANTS).toHaveLength(8);
    for (const p of PARTICIPANTS) { expect(p.synthetic).toBe(true); expect(p.id).toMatch(/^SYN-E0\d$/); }
  });

  it("Given the seed, Then the round is the same every time, with success, errors and time for every attempt", () => {
    const a = runRound();
    expect(runRound()).toEqual(a);
    expect(a).toHaveLength(PARTICIPANTS.length * TASKS.length);
    for (const x of a) {
      expect(typeof x.success).toBe("boolean");
      expect(x.errors).toBeGreaterThanOrEqual(x.success ? 0 : 1);
      expect(x.seconds).toBeGreaterThan(0);
    }
    expect(runRound(31)).not.toEqual(a);
    const r = rng(1);
    expect(r()).toBeGreaterThanOrEqual(0);
  });

  it("Given the model, Then more taps or a harder start lowers the chance, within 5% and 99%", () => {
    const p = PARTICIPANTS[0];
    const by = (id: string) => TASKS.find((t) => t.id === id)!;
    expect(chance(p, by("message"))).toBeGreaterThan(chance(p, by("help")));
    expect(chance(PARTICIPANTS[5], by("tile"))).toBeLessThan(chance(p, by("tile")));
    for (const q of PARTICIPANTS) for (const t of TASKS) { expect(chance(q, t)).toBeGreaterThanOrEqual(0.05); expect(chance(q, t)).toBeLessThanOrEqual(0.99); }
  });

  it("Given the round, Then the results page matches what's checked in, is labelled synthetic and names the benchmark", () => {
    const page = resultsPage();
    expect(read("docs/research/14-unassisted-task-test.md")).toBe(page);
    expect(page).toContain("SYNTHETIC ROUND. No real person took part");
    expect(page.match(/SYNTHETIC dummy elder/g)).toHaveLength(PARTICIPANTS.length);
    expect(page).toContain(`${Math.round(BENCHMARK * 100)}% benchmark`);
    expect(page).toContain(`${Math.round(overall(runRound()) * 100)}% of 48 attempts`);
    for (const r of byTask(runRound())) expect(page).toContain(`| ${r.task.name} | ${Math.round(r.success * 100)}% |`);
  });
});

/* ---------------- CC-278: reading level ---------------- */

describe("Reading level of Elder's words (CC-278)", () => {
  it("Given words, Then syllables are counted roughly right", () => {
    expect(syllables("dose")).toBe(1);
    expect(syllables("medicine")).toBe(3);
    expect(syllables("immediately")).toBeGreaterThanOrEqual(4);
    expect(syllables("123")).toBe(0);
  });

  it("Given plain words, Then the grade is low; long words and sentences raise it", () => {
    expect(grade("Your home shows five tiles. Tap one to hide it.")).toBeLessThanOrEqual(GRADE_LIMIT);
    expect(grade("Your authorization is necessary to subsequently communicate this information to additional individuals.")).toBeGreaterThan(GRADE_LIMIT);
  });

  it("Given names of medicines, people and the app, Then they don't raise the grade", () => {
    expect(ALLOWED_TERMS).toEqual(expect.arrayContaining(["Metformin", "Atorvastatin", "Guardian", "Circle Care"]));
    expect(withoutAllowed("Take your Atorvastatin now.")).toBe("Take your it now.");
    expect(check("Take your Atorvastatin with Guardian at nine.")).toBeNull();
    expect(hardWords("Atorvastatin")).toEqual([]);
  });

  it("Given a hard string, Then it's flagged with a plainer suggestion", () => {
    const f = check("Your authorization is necessary to subsequently communicate this information.")!;
    expect(f.grade).toBeGreaterThan(GRADE_LIMIT);
    expect(f.suggestion).toContain('"needed" for "necessary"');
    expect(f.suggestion).toContain('"then" for "subsequently"');
    // A short string is only checked for long words.
    expect(check("Notifications")).toMatchObject({ grade: null, suggestion: 'Try "messages" for "Notifications".' });
    expect(check("Saved.")).toBeNull();
  });

  it("Given TSX, Then the words a person reads are found, and class names, paths and comments aren't", () => {
    const src = [
      "// A comment Elder never reads.",
      'export function ElderThing() {',
      '  const t = "Each change saves right away.";',
      '  return <div className="panel stack"><Link to="/app/elder/my-home">My home</Link><p>Pick what you see on your home.</p></div>;',
      "}",
      "function Other() { return <p>Not for Elder at all here.</p>; }",
    ].join("\n");
    const texts = extractStrings(src).map((x) => x.text);
    expect(texts).toEqual(expect.arrayContaining(["Each change saves right away.", "My home", "Pick what you see on your home."]));
    expect(texts.join("|")).not.toMatch(/panel stack|\/app\/elder|comment/);
    const [c] = elderComponents(src);
    expect(c.name).toBe("ElderThing");
    expect(c.line).toBe(2);
    expect(c.body).not.toContain("Not for Elder");
  });

  it("Given Sprint 30's own Elder screens, Then every string reads at grade 6 or below", () => {
    const files = ["src/pages/elder/ElderMyHome.tsx"];
    const strings = files.flatMap((f) => extractStrings(read(f)));
    for (const c of elderComponents(read("src/components/homeTiles.tsx"))) strings.push(...extractStrings(c.body));
    expect(strings.length).toBeGreaterThan(8);
    expect(strings.map((x) => x.text).filter((t) => check(t))).toEqual([]);
    for (const t of HOME_TILES) expect(check(t.why ?? t.name), t.name).toBeNull();
  });

  it("Given the build, Then the reading-level check runs as a warning, never a failure", () => {
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("run: npm run reading-level");
    expect(read("server/cli/reading-level.ts")).not.toMatch(/process\.exit\(\s*[1-9]/);
    expect(JSON.parse(read("package.json")).scripts["reading-level"]).toBeDefined();
    expect(readdirSync(join(ROOT, "src/pages/elder")).some((f) => f.endsWith(".tsx"))).toBe(true);
  });
});
