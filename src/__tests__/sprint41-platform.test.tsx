// Sprint 41 Platform. CC-326: a link that doesn't exist opens a friendly page instead of jumping to Home without a
// word. CC-327: the website downloads without the /app screens, and CI checks the homepage's size. CC-111: a test-only
// longer language checks for clipped text, never reachable in the app. The browser checks are in
// tests/e2e/sprint41_platform.py (focus, sizes, slow 4G, which files download) and tests/e2e/sprint41_longtext.py;
// these are the rules underneath, drawn on the server and read from the source.
import { describe, it, expect, vi } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import type { State } from "../data/types";
import { AccountProvider } from "../data/account";
import NotFound, { NOT_FOUND_TITLE, NotFoundView, inApp, notFoundLinks } from "../pages/site/NotFound";
import { RouteWait, ScreenLoadBoundary, WARM_AFTER_MS, appPage, isLoadError, warmAppScreens } from "../components/lazyRoutes";
import { motionFor } from "../components/iconMotion";
import { Compass } from "lucide-react";
// The size check is a plain Node script (it runs in CI before anything else is installed); its helpers are tested here.
import { check, homepageFiles, htmlScripts, staticImports } from "../../scripts/check-bundle-size.mjs";

// The page reads who is signed in from the store. Here it reads a state this file sets.
const store = vi.hoisted(() => ({ state: { persona: null, signedIn: {} } as unknown as State }));
vi.mock("../data/storeContext", async (importOriginal) => {
  const real = await importOriginal<typeof import("../data/storeContext")>();
  const fake = () => ({ state: store.state, actions: new Proxy({}, { get: () => () => undefined }), me: null });
  return { ...real, useStore: fake, useOptionalStore: fake };
});

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const rel = (p: string) => relative(ROOT, p).split("\\").join("/");
const NOTICE = "Everyone shown is a fictional demo profile.";
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const count = (hay: string, needle: string) => hay.split(needle).length - 1;
/** Source without its comments, so a comment that says what the code doesn't do can't trip a check. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** The page as the app draws it at a path, inside the router and the account provider. */
const page = (path: string, persona: State["persona"] = null, signedIn: Partial<State["signedIn"]> = {}) => {
  store.state = { persona, signedIn } as unknown as State;
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(NotFound))));
};
const view = (el: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, el));
/** The page's own buttons, in order: [label, href]. */
const buttons = (html: string) => [...html.matchAll(/<a class="nf-btn (dark|glass)" href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(([, kind, href, label]) => [label, href, kind]);

/* ---------------- CC-326: the page for a link that doesn't exist ---------------- */

describe("CC-326 AC1: a link that doesn't exist says so", () => {
  it("is the app's catch-all route, in place of the silent jump to Home", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('<Route path="*" element={<NotFound />} />');
    expect(app).not.toMatch(/path="\*" element=\{<Navigate/);
    expect(app.match(/path="\*"/g)).toHaveLength(1);
    // Sprint 46, CC-375: part of the website's first download, reading only the small route and store-context modules.
    expect(app).toMatch(/^import NotFound from "\.\/pages\/site\/NotFound";$/m);
    // Sprint 46, CC-375: a missing /app link is drawn inside the store, so it knows who is signed in.
    expect(app).toContain('<Route path="/app/*" element={<NotFound />} />');
  });

  it("says it can't find the page, with Home and Sign in", () => {
    const html = page("/no-such-page");
    expect(words(html)).toContain(NOT_FOUND_TITLE);
    expect(NOT_FOUND_TITLE).toBe("We can't find that page");
    expect(words(html)).toContain("This link may be out of date, or part of it may be missing.");
    expect(buttons(html)).toEqual([["Go home", "/", "dark"], ["Sign in", "/app/login", "glass"]]);
    expect(html).not.toContain("Back to my circle");
  });
});

describe("CC-326 AC2: inside the app, Back to my circle comes first", () => {
  it("opens the circle the link names, then Home, then Sign in", () => {
    expect(buttons(page("/app/guardian/no-such-screen"))).toEqual([["Back to my circle", "/app/guardian", "dark"], ["Go home", "/", "glass"], ["Sign in", "/app/login", "glass"]]);
    expect(buttons(page("/app/elder/nope"))[0]).toEqual(["Back to my circle", "/app/elder", "dark"]);
    expect(buttons(page("/app/family/x/y"))[0]).toEqual(["Back to my circle", "/app/family", "dark"]);
  });

  it("opens the signed-in person's circle when the link names none, else the demo start page", () => {
    expect(notFoundLinks("/app/nope", "caregiver", { caregiver: true }, true)).toEqual({ circle: "/app/caregiver", signIn: "/app/login" });
    expect(notFoundLinks("/app/nope", "caregiver", { caregiver: false }, true)).toEqual({ circle: "/app", signIn: "/app/login" });
    expect(notFoundLinks("/app/nope", null, {}, false)).toEqual({ circle: "/app", signIn: "/app" });
    expect(buttons(page("/app/nope", "guardian", { guardian: true }))[0]).toEqual(["Back to my circle", "/app/guardian", "dark"]);
  });

  it("knows which links are inside the app", () => {
    for (const p of ["/app", "/app/", "/app/elder", "/app/guardian/no-such-screen"]) expect(inApp(p), p).toBe(true);
    for (const p of ["/", "/no-such-page", "/apple", "/pilot/app"]) expect(inApp(p), p).toBe(false);
    expect(notFoundLinks("/apple", "guardian", { guardian: true }, true).circle).toBeNull();
  });

  it("sends Sign in to the demo start page where this copy of the site has no accounts", () => {
    expect(notFoundLinks("/x", null, {}, false).signIn).toBe("/app");
    expect(buttons(view(createElement(NotFoundView, { circle: null, signIn: "/app" })))).toEqual([["Go home", "/", "dark"], ["Sign in", "/app", "glass"]]);
  });
});

describe("CC-326 AC3: focus starts on the heading, and the buttons are easy to tap", () => {
  it("draws the heading as the page's one h1, focusable from code only", () => {
    const html = page("/no-such-page");
    expect(count(html, "<h1")).toBe(1);
    expect(html).toContain(`<h1 id="nf-title" tabindex="-1" class="t-xl balance nf-title">We can&#x27;t find that page</h1>`);
    expect(html).toContain('<section class="nf" aria-labelledby="nf-title">');
    const src = read("src/pages/site/NotFound.tsx");
    expect(src).toMatch(/useEffect\(\(\) => \{ title\.current\?\.focus\(\{ preventScroll: true \}\); \}, \[\]\);/);
    // A new link opens the page fresh, so focus moves to the heading again.
    expect(src).toContain("<NotFoundView key={pathname} {...links} />");
  });

  it("makes every button at least 44px tall, 56px by design", () => {
    const css = read("src/pages/site/sprint41-platform.css");
    const btn = css.match(/\n\.nf-btn \{([^}]*)\}/)![1];
    expect(Number(btn.match(/min-height:\s*(\d+)px/)![1])).toBeGreaterThanOrEqual(44);
    expect(Number(btn.match(/min-width:\s*(\d+)px/)![1])).toBeGreaterThanOrEqual(44);
    expect(btn).toMatch(/font-size:\s*17px/);
  });

  it("keeps the drawing out of the reading order, and its motion off for reduced motion", () => {
    const html = page("/no-such-page");
    expect(html).toContain('<div class="nf-ring" aria-hidden="true">');
    expect(read("src/pages/site/sprint41-platform.css")).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.nf-arcs circle \{ animation: none !important; \}/);
    expect(motionFor(Compass)).toBe("turn");
  });
});

describe("CC-326 AC4: the website's header, fine print and text sizes", () => {
  it("sits in the website layout: header, then the page, then the footer with its fine print once", () => {
    for (const path of ["/no-such-page", "/app/guardian/no-such-screen"]) {
      const html = page(path);
      expect(html.startsWith('<div class="lp"><nav class="lp-nav" aria-label="Main">'), path).toBe(true);
      expect(count(html, '<footer class="lp-footer">'), path).toBe(1);
      expect(html.trimEnd().endsWith("</footer></div>"), path).toBe(true);
      expect(count(html, NOTICE), path).toBe(1);
      expect(html, path).toContain('<p class="fine-print foot-disclaimer"><b>Circle Care</b> is a product concept.');
    }
  });

  it("uses the shared type scale for its words (Large title and Lede), with no sizes of its own", () => {
    const html = page("/no-such-page");
    expect(html).toMatch(/<h1[^>]*class="t-xl /);
    expect(html).toContain('<p class="lede balance nf-lede">');
    const scale = JSON.parse(read("tests/e2e/type-scale.json")) as { scale: { px: number[] } };
    const css = code(read("src/pages/site/sprint41-platform.css"));
    for (const [, px] of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(scale.scale.px).toContain(Number(px));
    expect(css).not.toMatch(/\.nf-(title|lede)\s*\{[^}]*font-size/);
  });

  it("is in the accessibility sweep, so the text-size and longer-text suites open it too", () => {
    const a11y = read("tests/e2e/a11y.py");
    expect(a11y).toContain('"/no-such-page", "/app/guardian/no-such-screen",  # Sprint 41, CC-326');
  });
});

describe("CC-326 AC5: the page records nothing", () => {
  it("writes nothing: no store action, no audit entry, no alert, no request, no storage", () => {
    const src = code(read("src/pages/site/NotFound.tsx"));
    for (const word of ["actions.", "logView", "audit", "pushAlert", "toast", "fetch(", "XMLHttpRequest", "sendBeacon", "localStorage", "sessionStorage", "indexedDB", "navigate("]) {
      expect(src, word).not.toContain(word);
    }
    // It reads who is signed in, and nothing else, from the store (when there is one: the website has none).
    expect(src.match(/useOptionalStore\(\)/g)).toHaveLength(1);
    expect(src).toContain("const store = useOptionalStore();");
  });

  it("keeps every link the app has: each one in the source matches a route", () => {
    // Every literal link target in src (to="/...", navigate("/..."), href="#/...") must match a route, so no known
    // link lands on this page. Paths built at run time are checked in the browser (sprint41_platform.py).
    const app = read("src/App.tsx");
    const patterns: RegExp[] = [];
    const stack: string[] = [];
    for (const line of app.split("\n")) {
      const m = line.match(/<Route (?:path="([^"]*)"|index)[^>]*>/);
      if (m) {
        const base = stack[stack.length - 1] ?? "";
        const full = m[1] === undefined ? base : m[1].startsWith("/") ? m[1] : `${base.replace(/\/$/, "")}/${m[1]}`;
        if (full !== "*") patterns.push(new RegExp(`^${full.replace(/:\w+/g, "[^/]+")}/?$`));
        if (!/\/>\s*$/.test(line) && !line.includes("</Route>")) stack.push(full);
      } else if (line.includes("</Route>")) stack.pop();
    }
    expect(patterns.length).toBeGreaterThan(100);
    const targets = new Set<string>();
    for (const file of sources("src", /\.tsx?$/)) {
      for (const [, t] of read(file).matchAll(/(?:to=|navigate\(|href=|to:\s*)["'`](#?\/[^"'`$?{]*)["'`]/g)) targets.add(t);
    }
    expect(targets.size).toBeGreaterThan(50);
    const dead = [...targets].filter((t) => !patterns.some((re) => re.test(t.replace(/^#/, "").split("#")[0] || "/")));
    expect(dead).toEqual([]);
  });
});

/* ---------------- CC-327: the website downloads without the app ---------------- */

/** Every file under a folder (tests left out), as paths from the repo root. */
function sources(dir: string, ext: RegExp): string[] {
  return readdirSync(resolve(ROOT, dir)).flatMap((n) => {
    const p = `${dir}/${n}`;
    if (statSync(resolve(ROOT, p)).isDirectory()) return n === "__tests__" ? [] : sources(p, ext);
    return ext.test(n) ? [p] : [];
  });
}

function resolveImport(from: string, spec: string) {
  const base = resolve(ROOT, dirname(from), spec);
  for (const c of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")]) {
    if (existsSync(c) && statSync(c).isFile()) return rel(c);
  }
  throw new Error(`can't find ${spec}, imported by ${from}`);
}

/** The modules a file imports before it runs, in source order (type-only imports and packages left out). */
function importsOf(file: string): string[] {
  const src = read(file);
  const found: { at: number; spec: string }[] = [];
  for (const m of src.matchAll(/^\s*(import|export)\s+(type\s+)?([^;'"]*?\s+from\s+)?["']([^"']+)["']/gm)) {
    if (m[2] || (m[1] === "export" && !m[3]) || !m[4].startsWith(".")) continue;
    found.push({ at: m.index!, spec: m[4] });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => resolveImport(file, f.spec));
}

/** Every module reached from a file, in the order a browser runs them (first visit), stylesheets included.
    import() isn't followed: what it loads is a later download. */
function closure(entry: string): string[] {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (file.endsWith(".css")) return;
    for (const dep of importsOf(file)) walk(dep);
  };
  walk(entry);
  return [...seen];
}

const APP_SCREEN = /^src\/(pages\/(elder|caregiver|guardian|shared|internal|account)\/|pages\/(Welcome|SignIn|Invite)\.tsx$|components\/AppShell\.tsx$)/;
const lazyTargets = () => [...read("src/App.tsx").matchAll(/appPage\(\(\) => import\("([^"]+)"\)/g)].map((m) => resolveImport("src/App.tsx", m[1]));

describe("CC-327 AC1: the website's first download has none of the /app screens", () => {
  const first = closure("src/main.tsx");

  it("finds the first download (self-check)", () => {
    expect(first).toContain("src/App.tsx");
    // Sprint 46, CC-375: the store, the data modules and the guided demo download later. The not-found page is part
    // of the website, so a mistyped link opens it without downloading the data layer.
    for (const p of ["src/data/store.tsx", "src/data/demo.ts", "src/data/selectors.ts", "src/components/demoTour/model.ts", "src/components/demoTour/DemoTour.tsx"]) expect(first, p).not.toContain(p);
    expect(first).toContain("src/pages/site/NotFound.tsx");
    for (const p of ["src/pages/Landing.tsx", "src/pages/site/HowItWorks.tsx", "src/pages/site/Features.tsx", "src/pages/site/WhoItsFor.tsx", "src/pages/site/Privacy.tsx", "src/pages/site/Pilot.tsx"]) {
      expect(first, p).toContain(p);
    }
  });

  it("leaves every app screen out of it", () => {
    // Code only: the screens' stylesheets are in the first download on purpose (AC2 below).
    expect(first.filter((f) => /\.tsx?$/.test(f) && APP_SCREEN.test(f))).toEqual([]);
    const targets = lazyTargets();
    expect(targets.length).toBeGreaterThan(50);
    expect(targets.filter((t) => first.includes(t))).toEqual([]);
  });

  it("loads each app screen with one appPage line, and the website pages directly", () => {
    const app = read("src/App.tsx");
    for (const name of ["Landing", "HowItWorks", "Features", "WhoItsFor", "Privacy", "Pilot"]) {
      expect(app, name).toMatch(new RegExp(`^import ${name} from "\\./pages/`, "m"));
    }
    // An app screen imported directly would pull it back into the first download.
    const direct = [...app.matchAll(/^import\s+[^;]*?from\s+"(\.[^"]+)";$/gm)].map((m) => resolveImport("src/App.tsx", m[1]));
    expect(direct.filter((f) => APP_SCREEN.test(f))).toEqual([]);
    // Every element a route draws is either imported (the website) or an appPage screen.
    const drawn = new Set([...app.matchAll(/element=\{<(\w+)/g)].map((m) => m[1]));
    const lazy = new Set([...app.matchAll(/^const (\w+) = (?:appPage|lazy)\(/gm)].map((m) => m[1]));
    const eager = ["Landing", "HowItWorks", "Features", "WhoItsFor", "Privacy", "Pilot", "NotFound", "AppData", "Navigate", "SosRedirect", "div",
      // Sprint 50, CC-455, CC-469, CC-454: three small website pages.
      "Accessibility", "WhatsNew", "Invited",
      // Sprint 51, CC-481: the public status page.
      "Status",
      // Sprint 61, CC-564: a shared link's redirect, small like SosRedirect.
      "ItemLinkGate",
      // Sprint 62, CC-574: "See it" on the homepage's How it works cards, a redirect like ItemLinkGate.
      "SeeGate",
      // Sprint 66: the case study, a website page.
      "CaseStudy"];
    expect([...drawn].filter((n) => !lazy.has(n) && !eager.includes(n))).toEqual([]);
  });

  it("waits for a screen inside Suspense, with the demo notice and coach where they were", () => {
    const app = read("src/App.tsx");
    expect(app).toMatch(/<AppScreensWarmer \/>\s*<ScreenLoadBoundary>\s*<Suspense fallback=\{<RouteWait \/>\}>/);
    expect(app).toMatch(/<\/Routes>\s*<\/Suspense>\s*<\/ScreenLoadBoundary>\s*<\/AccountProvider>/);
    expect(app).toMatch(/<DemoNotice \/>\s*<Outlet \/>\s*<DemoTourCoach \/>/);
  });
});

/** The stylesheets in the order the one-bundle build loaded them (main at 1a51e90), before src/styles.css. */
const SINGLE_BUNDLE_ORDER = [
  "components/ring.css", "components/icon-motion.css", "pages/landing.css", "pages/site/sprint42-website.css", "pages/home.css",
  "components/demoTour/demo-start.css", "components/demoTour/demo-tour.css", "pages/welcome.css", "pages/account/account.css",
  "components/sprint39.css", "components/shell.css", "components/everyday.css", "components/chat.css", "components/sprint42-lists.css",
  "components/sprint33.css", "components/sprint18.css", "components/sprint20.css", "components/sprint34.css", "components/sprint22.css",
  "components/sprint35.css", "pages/elder/elder.css", "pages/elder/sprint42-elder.css", "components/sprint19.css", "components/sprint40.css",
  "components/sprint29.css", "pages/caregiver/caregiver.css", "pages/caregiver/sprint42-caregiver.css", "pages/guardian/guardian.css",
  "components/sprint32.css", "pages/guardian/health.css", "pages/guardian/calendar.css", "pages/guardian/tools.css", "components/help.css",
  "components/sprint17.css", "pages/internal/internal.css", "pages/account/sprint42-login.css",
].map((f) => `src/${f}`);

describe("CC-327 AC2: nothing looks different (every stylesheet in the first download, in the old order)", () => {
  const listed = [...read("src/appStyles.ts").matchAll(/^import "\.\/([^"]+\.css)";$/gm)].map((m) => `src/${m[1]}`);

  it("lists every stylesheet under src once, except styles.css, which main.tsx loads last as before", () => {
    // Sprint 46, CC-339: src/dark.css, generated from these sheets, loads after styles.css (sprint46-dark.test.ts).
    const all = sources("src", /\.css$/).filter((f) => f !== "src/styles.css" && f !== "src/dark.css");
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...all].sort());
    expect(read("src/App.tsx")).toMatch(/^(\/\/[^\n]*\n)*import "\.\/appStyles";\n/);
    expect(read("src/main.tsx")).toMatch(/import App from "\.\/App";\nimport "\.\/styles\.css";/);
  });

  it("keeps the order the single bundle had, so rules of equal weight still win the same way", () => {
    // The order the stylesheets loaded in when the app was one bundle (main at 1a51e90, before Sprint 41): each one
    // where the browser first reached it from src/main.tsx. A sheet added later can go anywhere after them.
    expect(listed.filter((f) => SINGLE_BUNDLE_ORDER.includes(f))).toEqual(SINGLE_BUNDLE_ORDER);
    // The first download reaches every stylesheet through appStyles.ts first, in that order, then styles.css, then
    // (Sprint 46, CC-339) the generated dark mode sheet, which only applies when the phone is set to dark.
    const now = closure("src/main.tsx").filter((f) => f.endsWith(".css"));
    expect(now).toEqual([...listed, "src/styles.css", "src/dark.css"]);
  });
});

describe("CC-327: screens that download later", () => {
  it("names the wait for a screen reader and shows the logo", () => {
    const html = renderToStaticMarkup(createElement(RouteWait));
    expect(html).toMatch(/^<div class="route-wait" role="status" aria-label="Opening the page"><svg/);
  });

  it("tells a failed download from any other error, in Chrome, Firefox and Safari's words", () => {
    expect(isLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/Rota-ab12.js"))).toBe(true);
    expect(isLoadError(new TypeError("error loading dynamically imported module: https://x/assets/Rota-ab12.js"))).toBe(true);
    expect(isLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isLoadError(new Error("Cannot read properties of undefined (reading 'name')"))).toBe(false);
    expect(isLoadError(null)).toBe(false);
  });

  it("says calmly that the page didn't open, with Try again, and passes any other error on", () => {
    const b = new ScreenLoadBoundary({ children: null });
    b.state = { error: new TypeError("Failed to fetch dynamically imported module: /assets/Feed-x1.js") };
    const html = renderToStaticMarkup(b.render() as ReactElement);
    expect(words(html)).toBe("This page didn't open Check your connection, then try again. Try again");
    expect(html).toContain('<button type="button" class="btn">Try again</button>');
    const boom = new Error("a real bug");
    b.state = { error: boom };
    expect(() => b.render()).toThrow(boom);
    b.state = { error: null };
    expect(b.render()).toBeNull();
    expect(ScreenLoadBoundary.getDerivedStateFromError(boom)).toEqual({ error: boom });
  });

  it("downloads the rest of the app once, in the background, after the first app screen", async () => {
    const ok = vi.fn(() => Promise.resolve({ default: () => null }));
    const offline = vi.fn(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
    appPage(ok);
    appPage(offline);
    expect(ok).not.toHaveBeenCalled();
    warmAppScreens();
    warmAppScreens();
    await Promise.resolve();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(offline).toHaveBeenCalledTimes(1);
    expect(WARM_AFTER_MS).toBeGreaterThanOrEqual(500);
    expect(read("src/components/lazyRoutes.tsx")).toMatch(/const inApp = \/\^\\\/app\(\\\/\|\$\)\/\.test\(pathname\);/);
  });
});

describe("CC-327 AC3: CI checks the homepage's size", () => {
  const budget = JSON.parse(read("scripts/bundle-budget.json")) as { homepage: { gzipBytes: number; bytes: number }; minChunks: number; reason: string };

  it("has a budget with a reason", () => {
    expect(budget.homepage.gzipBytes).toBeGreaterThan(50_000);
    expect(budget.homepage.bytes).toBeGreaterThan(budget.homepage.gzipBytes);
    expect(budget.minChunks).toBeGreaterThanOrEqual(2);
    expect(budget.reason.length).toBeGreaterThan(10);
  });

  it("runs right after the production build", () => {
    const wf = read(".github/workflows/browser-tests.yml");
    const steps = wf.split(/\n\s+- name: /).map((s) => s.split("\n")[0]);
    const build = steps.indexOf("Production build");
    expect(build).toBeGreaterThan(0);
    expect(steps[build + 1]).toBe("Homepage size budget (check-bundle-size.mjs)");
    expect(wf).toMatch(/- name: Homepage size budget \(check-bundle-size\.mjs\)\n\s+run: node scripts\/check-bundle-size\.mjs\n/);
  });

  it("reads the scripts index.html loads and preloads, and only the imports that run first", () => {
    const html = '<script type="module" crossorigin src="/assets/index-Ab_c-1.js"></script>\n<link rel="modulepreload" crossorigin href="/assets/vendor-X.js">\n<link rel="stylesheet" href="/assets/index-Q.css">\n<script src="https://cdn.example/x.js"></script>';
    expect(htmlScripts(html)).toEqual(["assets/index-Ab_c-1.js", "assets/vendor-X.js"]);
    const js = 'import{a as b,c$ as d}from"./vendor-X.js";import"./ring-r.js";export{x}from"../data-d.js";export*from"./all.js";const W=()=>import("./Welcome-a.js");const m=["assets/Feed-f.js"];';
    expect(staticImports(js)).toEqual(["./vendor-X.js", "./ring-r.js", "../data-d.js", "./all.js"]);
  });

  it("measures the homepage from index.html, leaving out what downloads later, and fails over budget", () => {
    const dist = mkdtempSync(join(tmpdir(), "cc327-"));
    mkdirSync(join(dist, "assets"));
    const put = (p: string, s: string) => writeFileSync(join(dist, p), s);
    put("index.html", '<script type="module" crossorigin src="/assets/index-a.js"></script><link rel="modulepreload" crossorigin href="/assets/vendor-v.js">');
    put("assets/index-a.js", 'import{a}from"./vendor-v.js";import"./ring-r.js";const W=()=>import("./Welcome-w.js");');
    put("assets/vendor-v.js", `export const a=1;${"x".repeat(3000)}`);
    put("assets/ring-r.js", 'import{a}from"./vendor-v.js";export const r=a;');
    put("assets/Welcome-w.js", 'import{r}from"./ring-r.js";export default function W(){return r}');
    put("sw.js", "self.addEventListener('fetch',()=>{})");
    expect(homepageFiles(dist).map((f: { file: string }) => f.file)).toEqual(["assets/index-a.js", "assets/vendor-v.js", "assets/ring-r.js"]);
    const pass = check(dist, { homepage: { gzipBytes: 100_000, bytes: 100_000 }, minChunks: 4 });
    expect(pass.ok).toBe(true);
    expect(pass.lines.join("\n")).toContain("TOTAL");
    expect(pass.lines.join("\n")).toContain("assets/Welcome-w.js");
    const over = check(dist, { homepage: { gzipBytes: 10, bytes: 100_000 }, minChunks: 9 });
    expect(over.ok).toBe(false);
    expect(over.problems.join("\n")).toMatch(/over its budget/);
    expect(over.problems.join("\n")).toMatch(/should download separately/);
    expect(check(join(dist, "nothing"), budget).ok).toBe(false);
  });

  it("uses Node's own modules only, so it runs before anything is installed", () => {
    const src = read("scripts/check-bundle-size.mjs");
    const from = [...src.matchAll(/^import [^;]*? from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(0);
    for (const f of from) expect(f).toMatch(/^node:/);
  });
});

describe("CC-327 AC4: the browser checks run in CI", () => {
  it("has a step for the unknown links and slow-phone checks after Sprint 42's Guardian step", () => {
    const wf = read(".github/workflows/browser-tests.yml");
    const guardian = wf.indexOf("run: python tests/e2e/retry.py tests/e2e/sprint42_guardian.py");
    const platform = wf.indexOf("run: python tests/e2e/retry.py tests/e2e/sprint41_platform.py");
    expect(guardian).toBeGreaterThan(0);
    expect(platform).toBeGreaterThan(guardian);
    expect(wf.slice(guardian, platform)).toContain("if: ${{ !cancelled() && steps.serve.outcome == 'success' }}");
    expect(existsSync(resolve(ROOT, "tests/e2e/sprint41_platform.py"))).toBe(true);
  });
});

/* ---------------- CC-111: longer translated text, in tests only ---------------- */

describe("CC-111: the longer test language", () => {
  it("never reaches the app: nothing under src knows about it", () => {
    const hits = sources("src", /\.(tsx?|css|html)$/).filter((f) => /longtext|pseudo-?loc|pseudo language|data-cc-long/i.test(read(f)));
    expect(hits).toEqual([]);
    expect(read("index.html")).not.toMatch(/longtext|pseudo/i);
  });

  it("is added by the browser test itself, on every page of the accessibility sweep", () => {
    const py = read("tests/e2e/sprint41_longtext.py");
    expect(py).toContain("def sweep_pages():");
    expect(py).toContain('open(os.path.join(HERE, "a11y.py"))');
    expect(py).toMatch(/EXPANSION = 1\.4\b/);
    expect(py).toContain("page.evaluate(LENGTHEN");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf.indexOf("run: python tests/e2e/retry.py tests/e2e/sprint41_longtext.py")).toBeGreaterThan(wf.indexOf("run: python tests/e2e/retry.py tests/e2e/sprint41_platform.py"));
  });

  it("keeps its allowed exceptions in a file, each with a reason", () => {
    const exc = JSON.parse(read("tests/e2e/longtext-exceptions.json")) as { about: string; exceptions: { selector: string; reason: string; pages?: unknown }[] };
    expect(exc.about.length).toBeGreaterThan(20);
    for (const e of exc.exceptions) {
      expect(e.selector, JSON.stringify(e)).toBeTruthy();
      expect(e.reason.length, JSON.stringify(e)).toBeGreaterThan(10);
    }
  });
});
