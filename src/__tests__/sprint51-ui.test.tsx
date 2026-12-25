// Sprint 51 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint51.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock, tasksFor } from "../data/selectors";
import { minutesOfDay, toMin, ymd } from "../lib/time";
import * as rm from "../data/reachMe";
import * as rv from "../data/revisions";
import * as cl from "../data/checklists";
import { editChat } from "../data/circleMessages";
import type { Persona, State } from "../data/types";
import { BulkDonePanel, ChatEditHistory, ChecklistChip, ChecklistsPage, DisplaySection, HistoryButton, ReachLine, ReachMePanel, TaskChecklistSection, TaskChangeSection } from "../components/sprint51";
import { BuildFactsView, factLines, readBuildFacts, readStatus, StatusCard } from "../pages/site/Sprint51Site";
import { fromB64u, passkeyProblem, passkeysUsable, PasskeysPanel, toB64u } from "../pages/account/passkeys";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();

const noon = (persona: Persona) => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  // The demo seeds today's log up to the real time, so the day is reset to how it reads at noon.
  const today = ymd(clock(s));
  s.taskLogs = s.taskLogs.filter((l) => l.date !== today || toMin(s.tasks.find((t) => t.id === l.taskId)?.time ?? "00:00") <= toMin("11:30"));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];

function draw(s: State | null, el: ReactElement, path = "/app") {
  const inner = s
    ? createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el)
    : el;
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}

describe("CC-497: the Display section", () => {
  it("is a radio group of Full, Calm and Off with Full picked by default", () => {
    const html = draw(noon("family"), createElement(DisplaySection));
    expect(html).toContain('role="radiogroup" aria-label="Motion and glow"');
    expect(html).toMatch(/aria-checked="true" class="cm-pick"[^>]*data-testid="motion-full"/);
    expect(text(html)).toMatch(/Display .* Full .* Calm .* Off/);
  });

  it("shows the member's own pick", () => {
    const s = noon("family");
    s.members.find((m) => m.id === FAMILY)!.motion = "off";
    expect(draw(s, createElement(DisplaySection))).toMatch(/aria-checked="true" class="cm-pick"[^>]*data-testid="motion-off"/);
  });

  it("sits in every role's settings and the app shell sets it on the page", () => {
    for (const f of ["src/pages/guardian/GuardianSettings.tsx", "src/pages/elder/ElderSettings.tsx", "src/components/sprint49.tsx"]) expect(read(f)).toContain("<DisplaySection");
    expect(read("src/components/AppShell.tsx")).toContain("<MotionRoot />");
    expect(read("src/appStyles.ts")).toContain('import "./components/calm-motion.css";');
  });
});

describe("CC-499, CC-500: best way to reach me", () => {
  it("asks for a way and hours, never a number", () => {
    const html = draw(noon("caregiver"), createElement(ReachMePanel));
    const t = text(html);
    expect(t).toContain("Best way to reach me");
    for (const w of ["Chat", "Call", "Text"]) expect(t).toContain(w);
    expect(html).not.toMatch(/type="tel"|type="email"/);
  });

  it("shows the line on the card to the circle", () => {
    const s = noon("guardian");
    rm.setReach(s, CAREGIVER, { way: "call", from: "09:00", until: "17:00" });
    expect(text(draw(s, createElement(ReachLine, { memberId: CAREGIVER })))).toMatch(/Best: call, /);
    expect(draw(s, createElement(ReachLine, { memberId: FAMILY }))).toBe("");
    expect(read("src/pages/guardian/Circle.tsx")).toContain("<ReachLine memberId={m.id} />");
  });
});

describe("CC-433: History of changes", () => {
  it("shows History (n) only after a change, and only to someone who can see the item", () => {
    const s = noon("guardian");
    const note = s.notes.find((n) => n.by === GUARDIAN)!;
    expect(draw(s, createElement(HistoryButton, { kind: "note", itemId: note.id, title: note.text }))).toBe("");
    rv.editNote(s, GUARDIAN, note.id, { text: "Eye appointment moved to Friday at 10 AM." });
    expect(text(draw(s, createElement(HistoryButton, { kind: "note", itemId: note.id, title: note.text })))).toBe("History (1)");
    expect(read("src/pages/shared/Notes.tsx")).toMatch(/<EditNoteButton[\s\S]*<HistoryButton/);
  });

  it("offers Change task to Guardian on a task page and nothing to family", () => {
    const s = noon("guardian");
    const task = s.tasks.find((t) => t.id === "t-lunch")!;
    expect(text(draw(s, createElement(TaskChangeSection, { task })))).toContain("Change task");
    s.persona = "family";
    expect(draw(s, createElement(TaskChangeSection, { task }))).toBe("");
  });

  it("keeps chat history for Guardian, inside the message menu, with the words before", () => {
    expect(read("src/components/circleMessages.tsx")).toContain("<ChatEditHistory messageId={m.id} />");
    const s = noon("guardian");
    s.chat.messages.find((m) => m.id === "msg-1")!.at = new Date(clock(s).getTime() - 60_000).toISOString();
    expect(editChat(s, FAMILY, "msg-1", "Found the photos. Adding them tonight.")).toBe(true);
    const t = text(draw(s, createElement(ChatEditHistory, { messageId: "msg-1" })));
    expect(t).toContain("Edit history · who edited, when, and the words before. Only Guardian sees this.");
    expect(t).toContain("Ocean Beach");
    expect(t).toContain("Found the photos. Adding them tonight.");
    s.persona = "family";
    expect(draw(s, createElement(ChatEditHistory, { messageId: "msg-1" }))).toBe("");
  });
});

describe("CC-451: Today: mark several done", () => {
  it("lists today's tasks with a box each and says why a box is off", () => {
    const s = noon("guardian");
    const html = draw(s, createElement(BulkDonePanel));
    expect(text(html)).toContain("Today: mark several done");
    expect(html.match(/type="checkbox"/g)?.length).toBe(tasksFor(s).length);
    if (tasksFor(s).some((t) => t.done)) expect(text(html)).toContain("Already done today");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Mark done<\/button>/);
  });

  it("isn't shown to someone who can't change tasks", () => {
    // Family member can change tasks (policy.ts), so this is someone whose sharing Elder paused.
    const s = noon("family");
    s.settings.sharingPaused = true;
    expect(draw(s, createElement(BulkDonePanel))).toBe("");
  });
});

describe("CC-493, CC-494: checklists", () => {
  it("lists shared checklists and lets Guardian start one", () => {
    const s = noon("guardian");
    cl.saveChecklist(s, GUARDIAN, { name: "Shower", items: ["Warm the room", "Towel ready", "Non-slip mat"] });
    const t = text(draw(s, createElement(ChecklistsPage)));
    expect(t).toContain("Shared with the circle");
    expect(t).toContain("New checklist");
    expect(t).toMatch(/Shower .*3 steps/);
  });

  it("shows progress on a task as a ring and in words", () => {
    const s = noon("guardian");
    const { id } = cl.saveChecklist(s, GUARDIAN, { name: "Lunch", items: ["Wash hands", "Set the table"] })!;
    cl.addChecklistToTask(s, GUARDIAN, "t-lunch", id);
    const task = s.tasks.find((t) => t.id === "t-lunch")!;
    cl.tickItem(s, GUARDIAN, "t-lunch", task.checklist!.items[0].id, true);
    const html = draw(s, createElement(TaskChecklistSection, { task }));
    expect(html).toContain('data-testid="checklist-progress">1 of 2 done');
    expect(text(draw(s, createElement(ChecklistChip, { task })))).toBe("1 of 2 done");
  });

  it("offers Mark done once every step is ticked", () => {
    const s = noon("guardian");
    const { id } = cl.saveChecklist(s, GUARDIAN, { name: "Water", items: ["Fill the glass"] })!;
    const open = tasksFor(s).find((t) => !t.done)!.task;
    cl.addChecklistToTask(s, GUARDIAN, open.id, id);
    const task = s.tasks.find((t) => t.id === open.id)!;
    cl.tickItem(s, GUARDIAN, task.id, task.checklist!.items[0].id, true);
    expect(text(draw(s, createElement(TaskChecklistSection, { task })))).toContain("Every step is done. Mark the task done?");
  });

  it("has its own screen for Guardian and caregivers", () => {
    const app = read("src/App.tsx");
    expect(app.match(/<Route path="checklists" element=\{<ChecklistsPage \/>\} \/>/g)).toHaveLength(2);
  });
});

describe("CC-481: the status page", () => {
  it("keeps only the fields it shows", () => {
    const s = readStatus({ up: true, checkedAt: "2026-12-16T00:05:00.000Z", deployedAt: "2026-12-15T23:00:00.000Z", deployedAtLabel: "Dec 15, 2026, 3:00 PM PT", sprint: "Sprint 51", host: "db.internal" })!;
    expect(s).toEqual({ up: true, label: "Up", checkedAt: "2026-12-16T00:05:00.000Z", deployedAt: "2026-12-15T23:00:00.000Z", deployedAtLabel: "Dec 15, 2026, 3:00 PM PT", sprint: "Sprint 51" });
    expect(readStatus({ up: "yes" })).toBeNull();
    expect(readStatus({ up: true, checkedAt: "2026-12-16T00:05:00Z", sprint: "<b>51</b>" })!.sprint).toBeNull();
  });

  it("says Up with the time in Pacific, or that it couldn't reach Circle Care", () => {
    const up = text(renderToStaticMarkup(createElement(StatusCard, { load: { kind: "ok", status: readStatus({ up: true, checkedAt: "2026-12-16T00:05:00.000Z", deployedAtLabel: "Dec 15, 2026, 3:00 PM PT", sprint: "Sprint 51" })! } })));
    expect(up).toBe("Up Checked 4:05 PM PT Last update Dec 15, 2026, 3:00 PM PT Running Sprint 51");
    const down = text(renderToStaticMarkup(createElement(StatusCard, { load: { kind: "ok", status: readStatus({ up: false, checkedAt: "2026-12-16T00:05:00.000Z" })! } })));
    expect(down).toMatch(/^Having trouble Checked 4:05 PM PT/);
    const lost = text(renderToStaticMarkup(createElement(StatusCard, { load: { kind: "unreachable", at: "2026-12-16T00:05:00.000Z" } })));
    expect(lost).toBe("We couldn't reach Circle Care Tried at 4:05 PM PT. This page tries again every minute.");
  });

  it("is a website page with a footer link", () => {
    expect(read("src/App.tsx")).toContain('<Route path="/status" element={<Status />} />');
    expect(read("src/components/Site.tsx")).toContain('{ to: "/status", label: "Status" }');
  });
});

describe("CC-453: release facts on the homepage", () => {
  it("reads only numbers and a date, and hides itself without them", () => {
    expect(readBuildFacts({ checks: 2003, screens: 208, sprint: 51, released: "2026-12-15" })).toEqual({ checks: 2003, screens: 208, sprint: 51, released: "2026-12-15" });
    expect(readBuildFacts(null)).toBeNull();
    expect(readBuildFacts({ checks: "all", screens: 3, sprint: 51, released: "2026-12-15" })).toBeNull();
    // Sprint 64, CC-658: no release date or no sprint, no strip.
    expect(readBuildFacts({ checks: 3, screens: 3, sprint: 51, released: "x" })).toBeNull();
    expect(readBuildFacts({ checks: 3, screens: 3, sprint: null, released: null, builtAt: "2026-12-16T00:00:00.000Z" })).toBeNull();
  });

  it("says what was counted, with no promise about laws or standards", () => {
    const f = { checks: 2003, screens: 208, sprint: 51, released: "2026-12-15" };
    const t = text(renderToStaticMarkup(createElement(BuildFactsView, { facts: f })));
    expect(t).toBe("2,003 automated checks run before each release 208 screens checked for accessibility on every release Last release Dec 15, 2026, Sprint 51");
    for (const l of factLines(f)) expect(l.text).not.toMatch(/hipaa|wcag|ada\b|complian|certif|guarantee|secure/i);
    expect(read("src/pages/Landing.tsx")).toMatch(/<TrustFacts \/>\n\s*<BuildFactsStrip \/>/);
  });
});

describe("CC-382: passkeys", () => {
  it("turns bytes to base64url and back", () => {
    const bytes = new Uint8Array([0, 1, 250, 255, 62, 63, 64]);
    const s = toB64u(bytes);
    expect(s).not.toMatch(/[+/=]/);
    expect([...fromB64u(s)]).toEqual([...bytes]);
  });

  it("is offered only on the address passkeys belong to, in a browser that has them", () => {
    const config = { passkeys: { rpId: "circle-care-production.up.railway.app" } } as never;
    expect(passkeysUsable(config, "circle-care-production.up.railway.app", true)).toBe(true);
    expect(passkeysUsable(config, "circlecare.example.com", true)).toBe(false);
    expect(passkeysUsable(config, "circle-care-production.up.railway.app", false)).toBe(false);
    expect(passkeysUsable(null, "circle-care-production.up.railway.app", true)).toBe(false);
  });

  it("says kindly when the prompt was closed", () => {
    expect(passkeyProblem(new DOMException("x", "NotAllowedError"))).toMatch(/wasn't used/);
    expect(passkeyProblem(new DOMException("x", "InvalidStateError"))).toMatch(/already has a passkey/);
  });

  it("lists passkeys in My account and is on the sign-in page", () => {
    const html = draw(null, createElement(PasskeysPanel, { config: null }));
    expect(text(html)).toMatch(/Passkeys .* Face ID, a fingerprint or your phone's screen lock/);
    expect(html).toContain('data-testid="passkey-unavailable"');
    expect(read("src/pages/account/security.tsx")).toContain("<PasskeysPanel config={config} />");
    expect(read("src/pages/account/Login.tsx")).toContain("<PasskeySignIn config={config}");
  });
});
