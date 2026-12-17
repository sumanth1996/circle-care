// Sprint 42, CC-330: Guardian's menu in five groups instead of one long list. These checks read Guardian's menu items
// straight from AppShell, so an item added later (Sprint 39 and 40 add some on their own branches) is checked too:
// every tool must still be listed exactly once, and one the grouping map doesn't know lands in "Plan ahead and more tools".
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Circle } from "lucide-react";
import {
  GROUPS, GUARDIAN_TOOLS, TOOLS_LABEL, TOOLS_ROUTE, badgeName, badgeText, groupOf, guardianMenu, isAt, matches, moreTab,
  normalize, searchTools, toolSections, type NavItem,
} from "../components/guardianMenu";
import { GuardianMoreMenu, GuardianSideNav } from "../components/guardianNav";
import { ToolsDirectory } from "../pages/guardian/Tools";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

/** Guardian's menu items as AppShell lists them (route, label, on the tab bar or not), read from the source. */
function guardianItemsInShell(): { to: string; label: string; tab: boolean }[] {
  const src = read("src/components/AppShell.tsx");
  const block = src.slice(src.indexOf('persona === "guardian"\n'), src.indexOf(': persona === "caregiver"'));
  return [...block.matchAll(/\{ to: "(\/app\/guardian[^"]*)", label: "([^"]+)"([^\n]*?)\}/g)].map(([, to, label, rest]) => ({ to, label, tab: /tab: true/.test(rest) }));
}

/** The 27 tools in Guardian's menu before CC-330, so none can get lost. */
const OLD_MENU: [string, string][] = [
  ["/app/guardian", "Home"], ["/app/guardian/health", "Health"], ["/app/guardian/calendar", "Calendar"],
  ["/app/guardian/chat", "Chat"], ["/app/guardian/approvals", "Approvals"], ["/app/guardian/meds", "Medications"],
  ["/app/guardian/schedule", "Shift schedule"], ["/app/guardian/rota", "Rota & coverage"], ["/app/guardian/circle", "Care circle"],
  ["/app/guardian/feed", "Activity"], ["/app/guardian/digest", "Weekly digest"], ["/app/guardian/help", "Help board"],
  ["/app/guardian/coming-home", "Coming home"], ["/app/guardian/questions", "Visit questions"], ["/app/guardian/calls", "Call log"],
  ["/app/guardian/about-me", "What matters to Elder"], ["/app/guardian/memory-aids", "Memory aids"], ["/app/guardian/away", "Away mode"],
  ["/app/guardian/breaks", "Weekly break"], ["/app/guardian/plan-b", "Plan B"], ["/app/guardian/family-decisions", "Family decisions"],
  ["/app/guardian/care-check", "3-month check"], ["/app/guardian/tasks", "Care tasks"], ["/app/guardian/notes", "Notes & documents"],
  ["/app/guardian/card", "Emergency card"], ["/app/guardian/privacy", "Privacy Center"], ["/app/guardian/settings", "Settings"],
];

const shellItems = guardianItemsInShell();
const asItems = (list: { to: string; label: string; tab?: boolean }[], badges: Record<string, number> = {}): NavItem[] =>
  list.map((i) => ({ to: i.to, label: i.label, icon: Circle, tab: i.tab, badge: badges[i.to] }));
const items = asItems(shellItems, { "/app/guardian/approvals": 2, "/app/guardian/chat": 1 });
const routes = (list: NavItem[]) => list.map((i) => i.to);
const labels = (list: NavItem[]) => list.map((i) => i.label);
const html = (el: ReturnType<typeof createElement>, at = "/app/guardian") => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, el));
/** Text as a reader sees it, from markup. */
const readable = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');

describe("CC-330 Guardian's menu items, read from AppShell", () => {
  it("finds Guardian's items in AppShell, each route once", () => {
    expect(shellItems.length).toBeGreaterThanOrEqual(OLD_MENU.length);
    expect(new Set(shellItems.map((i) => i.to)).size).toBe(shellItems.length);
  });

  it("keeps every tool from the old menu, with the same name", () => {
    for (const [to, label] of OLD_MENU) expect(shellItems.find((i) => i.to === to)?.label, to).toBe(label);
  });

  it("names only real Guardian screens in the grouping map", () => {
    const app = read("src/App.tsx");
    const guardian = app.slice(app.indexOf('<Route path="/app/guardian"'), app.indexOf('<Route path="/app/sos"'));
    const paths = new Set(["/app/guardian", ...[...guardian.matchAll(/<Route path="([^"]+)"/g)].slice(1).map(([, p]) => `/app/guardian/${p}`)]);
    for (const to of Object.keys(GUARDIAN_TOOLS)) expect(paths.has(to), `${to} isn't a Guardian route in App.tsx`).toBe(true);
    expect(paths.has(TOOLS_ROUTE)).toBe(true);
    for (const i of shellItems) expect(paths.has(i.to), `${i.to} isn't a Guardian route in App.tsx`).toBe(true);
  });
});

describe("CC-330 AC1: the side menu in groups", () => {
  const menu = guardianMenu(items);

  it("shows Home, Approvals and Chat first, then Care, Circle and Records, then the tools link, then Privacy Center and Settings", () => {
    expect(labels(menu.top)).toEqual(["Home", "Approvals", "Chat"]);
    expect(menu.groups.map((g) => g.title)).toEqual(["Care", "Circle", "Records"]);
    expect(labels(menu.bottom)).toEqual(["Privacy Center", "Settings"]);
  });

  it("puts each tool where it's used", () => {
    const of = (id: string) => labels(menu.groups.find((g) => g.id === id)!.items);
    expect(of("care")).toEqual(["Health", "Medications", "Calendar", "Care tasks", "Checklists"]);
    expect(of("circle")).toEqual(["Care circle", "Shift schedule", "Rota & coverage", "Family by text", "Visits", "Help board"]);
    expect(of("records")).toEqual(["Notes & documents", "Emergency card", "Activity", "Weekly digest"]);
    expect(labels(menu.tools).slice(0, 6)).toEqual(["Coming home", "Advance-care papers", "Away mode", "Weekly break", "Plan B", "Family decisions"]);
  });

  it("keeps the titled groups short, 3 to 6 tools each", () => {
    for (const g of menu.groups) {
      expect(g.items.length, g.title).toBeGreaterThanOrEqual(3);
      expect(g.items.length, g.title).toBeLessThanOrEqual(6);
    }
  });

  it("places every item once: in the menu itself or behind the tools link", () => {
    const placed = [...menu.top, ...menu.groups.flatMap((g) => g.items), ...menu.tools, ...menu.bottom];
    expect(routes(placed).sort()).toEqual(routes(items).sort());
  });

  it("draws the groups in order, each list named by its title, with the tools link before Privacy Center", () => {
    const out = html(createElement(GuardianSideNav, { menu, path: "/app/guardian" }));
    const order = [...out.matchAll(/side-group-title" id="[^"]+">([^<]+)<|<a [^>]*class="side-link[^"]*"[^>]*>[\s\S]*?<span class="grow">([^<]+)<\/span>/g)]
      .map(([, title, label]) => readable(title ?? label));
    const entries = order.filter((x) => !menu.groups.some((g) => g.items.some((i) => i.label === x)));
    expect(entries).toEqual(["Home", "Approvals", "Chat", "Care", "Circle", "Records", TOOLS_LABEL, "Privacy Center", "Settings"]);
    for (const g of menu.groups) expect(out).toContain(`<ul class="side-list" aria-labelledby="side-group-${g.id}">`);
    expect(out).toContain(`href="${TOOLS_ROUTE}"`);
  });

  it("reads counts out with the name, and hides the visual badge from screen readers", () => {
    const out = html(createElement(GuardianSideNav, { menu, path: "/app/guardian" }));
    expect(out).toContain('aria-label="Approvals. Decisions waiting for you, 2 waiting"');
    expect(out).toContain('aria-label="Chat, 1 unread"');
    expect(out).toContain('<span class="side-badge" aria-hidden="true">2</span>');
  });

  it("marks the tools link while a tool from behind it is open", () => {
    expect(html(createElement(GuardianSideNav, { menu, path: "/app/guardian/away" }), "/app/guardian/away")).toMatch(/class="side-link side-tools within"/);
    expect(html(createElement(GuardianSideNav, { menu, path: TOOLS_ROUTE }), TOOLS_ROUTE)).toMatch(/class="side-link side-tools active"[^>]*aria-current="page"|aria-current="page"[^>]*class="side-link side-tools active"/);
    expect(html(createElement(GuardianSideNav, { menu, path: "/app/guardian/meds" }), "/app/guardian/meds")).not.toContain("side-tools within");
  });
});

describe("CC-330 AC2: every tool on the tools page, searchable", () => {
  const sections = toolSections(items);

  it("lists every Guardian item exactly once, with what isn't in the menu first", () => {
    const listed = routes(sections.flatMap((s) => s.items));
    expect(listed.length).toBe(items.length);
    expect(new Set(listed).size).toBe(listed.length);
    for (const [to] of OLD_MENU) expect(listed).toContain(to);
    expect(sections.map((s) => s.title)).toEqual(["Plan ahead", "More tools", "Everyday", "Care", "Circle", "Records", "Privacy and settings"]);
  });

  it("puts a tool the map doesn't know behind Plan ahead and more tools, after the known ones", () => {
    expect(groupOf("/app/guardian/something-new")).toBe("more");
    const added = [...items, { to: "/app/guardian/something-new", label: "Something new", icon: Circle }];
    expect(guardianMenu(added).tools.at(-1)?.label).toBe("Something new");
    const more = toolSections(added).find((s) => s.id === "more")!;
    expect(more.items.at(-1)?.label).toBe("Something new");
    expect(guardianMenu(added).groups.flatMap((g) => g.items).some((i) => i.label === "Something new")).toBe(false);
  });

  it("never lists the same route twice", () => {
    const twice = [...items, { ...items[1] }];
    expect(routes(toolSections(twice).flatMap((s) => s.items)).length).toBe(items.length);
  });

  it("matches what's typed against the name, the line under it, extra words and the group, from the start of a word", () => {
    const find = (q: string) => labels(searchTools(sections, q).flatMap((s) => s.items));
    expect(find("")).toHaveLength(items.length);
    expect(find("away")).toContain("Away mode");
    expect(find("away")).not.toContain("Medications");
    expect(find("MEDICINE")).toContain("Medications");
    // Sprint 50, CC-459: What pills look like sits next to Medications.
    expect(find("pills")).toEqual(["What pills look like", "Medications"]);
    expect(find("notes & documents")).toContain("Notes & documents");
    expect(find("notes and documents")).toContain("Notes & documents");
    expect(find("shifts")).toEqual(expect.arrayContaining(["Shift schedule", "Rota & coverage"]));
    expect(find("plan")).toEqual(expect.arrayContaining(["Plan B", "Coming home", "3-month check"]));
    expect(find("dication")).toEqual([]);
    expect(find("zzzz")).toEqual([]);
    expect(normalize("  Who’s  in Élder's circle? ")).toBe("whos in elders circle");
    expect(matches({ to: "/app/guardian/unknown", label: "Unknown tool", icon: Circle }, "unknown")).toBe(true);
  });

  it("draws the page with a labelled search box, each tool named by its title with its line as the description", () => {
    const out = html(createElement(ToolsDirectory, { items }), TOOLS_ROUTE);
    expect(out).toContain("<h1>Plan ahead and more tools</h1>");
    expect(out).toContain('<label for="tools-q" class="tools-search-label">Search tools</label>');
    expect(out).toMatch(/<input id="tools-q"[^>]*type="search"/);
    expect(out).toContain('role="search"');
    expect(out).toContain('role="status"');
    expect((out.match(/class="menu-row tools-row"/g) ?? []).length).toBe(items.length);
    expect(out).toContain('aria-label="Away mode. Your away dates and who covers"');
    expect(out).toContain('id="tool-hint-app-guardian-away">Your away dates and who covers</span>');
    expect(out).toContain('aria-label="Approvals, 2 waiting"');
    expect(out.indexOf(">Plan ahead</h2>")).toBeLessThan(out.indexOf(">Care</h2>"));
  });

  it("filters from the address, and says what to do when nothing matches", () => {
    const away = html(createElement(ToolsDirectory, { items }), `${TOOLS_ROUTE}?q=away`);
    expect(away).toContain('value="away"');
    expect(away).toContain('aria-label="Away mode. ');
    expect(away).not.toContain('aria-label="Medications');
    const none = html(createElement(ToolsDirectory, { items }), `${TOOLS_ROUTE}?q=zzzz`);
    expect(none).toContain("No tools match “zzzz”. Check the spelling, or try one word such as medicines.");
    expect(none).toMatch(/<button type="button" class="btn">Clear search<\/button>/);
    expect(none).not.toContain("tools-row");
  });
});

describe("CC-330 AC3: five tabs on a phone, frosted glass", () => {
  it("keeps Home, Health, Calendar and Chat on the tab bar and moves Approvals behind More", () => {
    expect(shellItems.filter((i) => i.tab).map((i) => i.label)).toEqual(["Home", "Health", "Calendar", "Chat"]);
    expect(shellItems.find((i) => i.label === "Approvals")?.tab).toBe(false);
  });

  it("carries the Approvals count onto the More tab, in its name", () => {
    const extra = items.filter((i) => !i.tab);
    expect(moreTab(extra)).toEqual({ count: 2, name: "More, 2 waiting in Approvals" });
    expect(moreTab(asItems(shellItems).filter((i) => !i.tab))).toEqual({ count: 0, name: "More" });
    expect(badgeText({ to: "/app/family/chat", badge: 3 })).toBe("3 unread");
    expect(badgeName("Approvals", { to: "/app/guardian/approvals", badge: 0 })).toBeUndefined();
  });

  it("lists Approvals first in the More sheet with its count, then the groups without what's on the tab bar", () => {
    const tabs = items.filter((i) => i.tab);
    const out = html(createElement(GuardianMoreMenu, { menu: guardianMenu(items), onTabBar: tabs, onGo: () => {} }));
    const rows = [...out.matchAll(/<span class="menu-label">([^<]+)<\/span>/g)].map(([, l]) => readable(l));
    expect(rows[0]).toBe("Approvals");
    expect(out).toContain('aria-label="Approvals, 2 waiting"');
    expect(rows).toEqual(expect.arrayContaining(["Medications", "Care tasks", "Care circle", "Notes & documents", TOOLS_LABEL]));
    for (const t of ["Home", "Health", "Calendar", "Chat"]) expect(rows).not.toContain(t);
    expect(rows.slice(-2)).toEqual(["Privacy Center", "Settings"]);
    expect(rows.indexOf(TOOLS_LABEL)).toBe(rows.length - 3);
    expect(out).toContain('<h3 class="more-group-title" id="more-group-care">Care</h3>');
  });

  it("draws the tab bar as frosted glass with a hairline top edge, clear of the home indicator", () => {
    const css = read("src/components/shell.css");
    const bar = css.match(/\.tabbar \{\s*position: fixed[^}]*\}/)![0];
    expect(bar).toContain("background: rgba(255, 255, 255, 0.68)");
    expect(bar).toContain("backdrop-filter: blur(24px) saturate(1.6)");
    expect(bar).toContain("-webkit-backdrop-filter: blur(24px) saturate(1.6)");
    expect(bar).toMatch(/border-top: 0\.5px solid/);
    expect(bar).toContain("env(safe-area-inset-bottom)");
    expect(css).toMatch(/\.tab \{[^}]*flex-direction: column/);
  });
});

describe("CC-330 AC4: focus shows on every menu link and tab", () => {
  it("gives side links, tabs and menu rows a 2px blue ring with an offset", () => {
    const css = read("src/components/shell.css");
    const rule = css.match(/([^{}\n]*):focus-visible \{ outline: 2px solid var\(--blue\); outline-offset: 2px;[^}]*\}/);
    expect(rule, "a focus rule for the menu").toBeTruthy();
    for (const sel of [".side-link:focus-visible", ".tab:focus-visible", ".menu-row:focus-visible"]) expect(rule![0]).toContain(sel);
  });

  it("knows which page a link is for, sub-pages included, but Home only exactly", () => {
    expect(isAt("/app/guardian/tasks/t-bath", "/app/guardian/tasks")).toBe(true);
    expect(isAt("/app/guardian/tasks/", "/app/guardian/tasks")).toBe(true);
    expect(isAt("/app/guardian/meds", "/app/guardian")).toBe(false);
    expect(isAt("/app/guardian", "/app/guardian")).toBe(true);
    expect(isAt("/app/guardian/plan-b", "/app/guardian/plan")).toBe(false);
  });

  it("has a group for each of the groups the page shows", () => {
    expect(GROUPS.map((g) => g.id)).toEqual(["top", "care", "circle", "records", "plan", "more", "bottom"]);
  });
});
