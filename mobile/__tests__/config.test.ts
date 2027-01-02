// CC-801 AC4, AC5: what the app is allowed to be. No push, analytics, crash reporting, over-the-air updates or cloud
// builds, and nothing of it reaches the website.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const app = resolve(__dirname, "..");
const json = (p: string) => JSON.parse(readFileSync(join(app, p), "utf8"));
const config = json("app.json").expo;
const pkg = json("package.json");
const root = json("../package.json");

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const code = ["app", "src", "modules"].flatMap((d) => walk(join(app, d)));

it("asks for no push alerts", () => {
  expect(config.plugins).toContainEqual(["expo-notifications", { enableRemoteNotifications: false }]);
  expect(JSON.stringify(config)).not.toMatch(/aps-environment|remote-notification|UIBackgroundModes/);
  for (const f of code) expect(readFileSync(f, "utf8")).not.toMatch(/PushToken|registerForRemoteNotifications/);
});

it("has no analytics, crash reporting, over-the-air updates or cloud builds", () => {
  const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  expect(all.filter((n) => /updates|eas|analytics|sentry|bugsnag|crash|firebase|amplitude|segment|posthog|observe|insights/.test(n.replace(/^expo-/, "")) && n !== "expo-system-ui")).toEqual([]);
  expect(existsSync(join(app, "eas.json"))).toBe(false);
  expect(config.updates).toBeUndefined();
  expect(config.extra).toBeUndefined();
  expect(config.owner).toBeUndefined();
});

it("calls no server: the only address in the app's own code is the public website, opened on a tap", () => {
  for (const f of code) {
    const text = readFileSync(f, "utf8");
    expect(text).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket/);
    if (/\.(ts|tsx)$/.test(f)) for (const [url] of text.matchAll(/https?:\/\/[^\s"'`)]+/g)) expect(url).toBe("https://circlecare.sumanthbalijepalli.com/");
  }
});

it("keeps its packages out of the website", () => {
  expect(root.workspaces).toBeUndefined();
  expect(Object.keys({ ...root.dependencies, ...root.devDependencies }).filter((n) => /^(expo|react-native)/.test(n))).toEqual([]);
});

it("is for iPhone, with its own name and icon, and says why it asks for Face ID", () => {
  expect(config.name).toBe("Circle Care");
  expect(config.platforms).toEqual(["ios"]);
  const icon = readFileSync(join(app, config.icon));
  expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([1024, 1024]);
  expect(icon[25]).toBe(2); // no see-through pixels, which Apple refuses
  const face = (config.plugins as [string, { faceIDPermission: string }][]).find((p) => p[0] === "expo-local-authentication")!;
  expect(face[1].faceIDPermission).toMatch(/only you can open/);
});
