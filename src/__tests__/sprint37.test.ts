// Sprint 37, bug fixes found in Sprint 36's QA.
// CC-313: the sign-in page explains a sign out everywhere (and an expired session) even when the page
//         the person was on redirects to sign-in first.
// CC-314: the weekly digest's daily doses chart draws its bars. It shared the class names `bars` and
//         `bar-fill` with the pilot dashboard, and every stylesheet ends up in one bundle, so whichever
//         loaded last won. The browser checks for both are in tests/e2e/accounts.py and tests/e2e/e2e.py.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative } from "node:path";
import { SIGN_OUT_MESSAGE, signInPath, signOutMessage } from "../lib/signOutNotice";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("CC-313 sign-in address and message", () => {
  it("keeps the reason in the sign-in address", () => {
    expect(signInPath("everywhere")).toBe("/app/login?everywhere=1");
    expect(signInPath("expired")).toBe("/app/login?expired=1");
    expect(signInPath(null)).toBe("/app/login");
    expect(signInPath()).toBe("/app/login");
  });

  it("shows the message for the reason in the address, and none without one", () => {
    expect(signOutMessage(new URLSearchParams("everywhere=1"))).toBe("You've been signed out on every device.");
    expect(signOutMessage(new URLSearchParams("expired=1"))).toBe("For your security we signed you out. Please sign in again.");
    expect(signOutMessage(new URLSearchParams("expired=1&everywhere=1"))).toBe(SIGN_OUT_MESSAGE.expired);
    expect(signOutMessage(new URLSearchParams(""))).toBeUndefined();
    expect(signOutMessage(new URLSearchParams("next=account"))).toBeUndefined();
  });

  it("round-trips: the address made for each reason opens with that reason's message", () => {
    for (const reason of ["everywhere", "expired"] as const) {
      const query = signInPath(reason).split("?")[1];
      expect(signOutMessage(new URLSearchParams(query))).toBe(SIGN_OUT_MESSAGE[reason]);
    }
  });

  it("account pages redirect to sign-in with the reason, never to the bare address", () => {
    // The bug: My account redirected to "/app/login" the moment the person was cleared, before the
    // page that carried ?everywhere=1 opened, so the message was dropped.
    for (const file of ["src/pages/account/MyAccount.tsx", "src/pages/account/TwoStep.tsx"]) {
      const src = read(file);
      expect(src, file).not.toMatch(/<Navigate to="\/app\/login"/);
      expect(src, file).toMatch(/<Navigate to=\{signInPath\(signedOutReason\)\} replace \/>/);
    }
  });

  it("sign out everywhere and an expired session record the reason as they sign the person out", () => {
    const security = read("src/pages/account/security.tsx");
    const soe = security.slice(security.indexOf("function SignOutEverywhere"));
    expect(soe).toMatch(/endSession\("everywhere"\);\s*\n\s*nav\(signInPath\("everywhere"\)\);/);
    expect(soe.slice(0, soe.indexOf("return ("))).not.toContain("setMe(null)");

    const account = read("src/data/account.tsx");
    expect(account).toMatch(/const onExpired = \(\) => \{ endSession\("expired"\); nav\(signInPath\("expired"\)\); \};/);
    // Signing in again, or an ordinary sign-out, forgets the reason so the message doesn't come back.
    expect(account).toMatch(/setMe\(r\.me\);\s*\n\s*setNeedsSetup\(null\);\s*\n\s*setSignedOutReason\(null\);/);
    expect(account).toMatch(/finally \{ setMe\(null\); setNeedsSetup\(null\); setSignedOutReason\(null\); \}/);
  });

  it("the sign-in page reads its opening message from the shared helper", () => {
    const login = read("src/pages/account/Login.tsx");
    expect(login).toContain("useState<string | undefined>(() => signOutMessage(params))");
    expect(login).not.toContain("START_MESSAGE");
  });

  it("the account browser suite, which signs out everywhere, runs in the Browser tests workflow", () => {
    const wf = read(".github/workflows/browser-tests.yml").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    expect(wf).toContain("APP_ENV=test PORT=4180 npx tsx server/index.ts");
    expect(wf).toContain("E2E_BASE=http://127.0.0.1:4180 python tests/e2e/retry.py tests/e2e/accounts.py");
    expect(wf).toMatch(/pip install playwright==[\d.]+ pillow==[\d.]+/); // accounts.py draws its test photo with Pillow
  });
});

/** Every stylesheet under src, and the class names each one defines in its selectors. */
function stylesheets(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (name !== "__tests__") walk(p); continue; }
      if (!name.endsWith(".css")) continue;
      if (name === "dark.css" && dir.endsWith("src")) continue; // CC-339: generated from these sheets, so it repeats their selectors
      const css = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const classes = new Set<string>();
      for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) {
        if (selector.trim().startsWith("@")) continue; // @media, @keyframes: their rules are matched on their own
        for (const [, cls] of selector.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) classes.add(cls);
      }
      out.set(relative(ROOT, p).split("\\").join("/"), classes);
    }
  };
  walk(resolve(ROOT, "src"));
  return out;
}

const definedIn = (sheets: Map<string, Set<string>>, cls: string) => [...sheets].filter(([, set]) => set.has(cls)).map(([f]) => f).sort();

describe("CC-314 chart styles don't collide", () => {
  const sheets = stylesheets();
  const CHARTS: { page: string; sheet: string; classes: string[] }[] = [
    { page: "src/pages/guardian/Digest.tsx", sheet: "src/pages/guardian/guardian.css", classes: ["dose-bars", "dose-bar", "dose-bar-fill", "dose-bar-val", "dose-bar-label"] },
    { page: "src/pages/internal/PilotDashboard.tsx", sheet: "src/pages/internal/internal.css", classes: ["bars", "bar-row", "bar-track", "bar-fill"] },
  ];

  it("finds the stylesheets to check", () => {
    expect(sheets.size).toBeGreaterThan(10);
    expect(sheets.has("src/pages/guardian/guardian.css")).toBe(true);
    expect(sheets.has("src/pages/internal/internal.css")).toBe(true);
  });

  for (const chart of CHARTS) {
    it(`${chart.page.split("/").pop()} chart classes are defined in ${chart.sheet.split("/").pop()} only`, () => {
      for (const cls of chart.classes) {
        // Fails naming every file that defines the class, so a later clash says where it is.
        expect(definedIn(sheets, cls), `.${cls}`).toEqual([chart.sheet]);
      }
    });

    it(`${chart.page.split("/").pop()} uses those classes and imports that stylesheet`, () => {
      const src = read(chart.page);
      expect(src).toContain(`import "./${chart.sheet.split("/").pop()}";`);
      for (const cls of chart.classes) expect(src, cls).toMatch(new RegExp(`className=[{"\`]+${cls}[\\s"\`]`));
    });
  }

  it("the digest chart no longer uses the pilot dashboard's class names", () => {
    const digest = read("src/pages/guardian/Digest.tsx");
    for (const cls of ["bars", "bar", "bar-fill", "bar-val", "bar-label"]) {
      expect(digest, cls).not.toMatch(new RegExp(`className=[{"\`]+${cls}[\\s"\`]`));
    }
  });

  it("days under 90% still get the orange bar, and bar height follows the percentage", () => {
    const digest = read("src/pages/guardian/Digest.tsx");
    expect(digest).toContain('className={`dose-bar-fill ${d.pct < 90 ? "low" : ""}`}');
    expect(digest).toContain("style={{ height: `${Math.max(6, d.pct) * 0.7}%` }}");
    const guardian = read("src/pages/guardian/guardian.css");
    expect(guardian).toMatch(/\.dose-bars \{ display: flex; align-items: flex-end;[^}]*height: 180px;/);
    expect(guardian).toMatch(/\.dose-bar-fill \{ display: block; flex-shrink: 0;/); // never squeezed, so heights stay in proportion
    expect(guardian).toMatch(/\.dose-bar-fill\.low \{ background: linear-gradient\(180deg, #ff9f0a, #ffc46b\); \}/);
  });
});
