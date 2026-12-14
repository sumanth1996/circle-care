// Sprint 49, CC-431, CC-432 (signed-in devices) and CC-441 (time zone) on the API.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { describeDevice } from "../../src/lib/devices";
import { harness, makeAgent, signedUp, type Harness } from "./helpers";

const SLOW = { timeout: 30_000 };
let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.db.close(); });

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function signInWith(email: string, password: string, ua: string) {
  const ag = makeAgent(h.app);
  ag.raw.set("User-Agent", ua);
  const r = await ag.raw.post("/api/auth/signin").set("X-Requested-With", "circle-care").set("User-Agent", ua).send({ email, password });
  expect(r.status).toBe(200);
  return ag;
}

describe("CC-431: see where I'm signed in", () => {
  it("describes a device roughly, from the browser name and device class only", () => {
    expect(describeDevice(IPHONE)).toEqual({ browser: "Safari", device: "phone" });
    expect(describeDevice(MAC_CHROME)).toEqual({ browser: "Chrome", device: "computer" });
    expect(describeDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Version/17.0 Safari/605.1.15")).toEqual({ browser: "Safari", device: "tablet" });
    expect(describeDevice(undefined)).toEqual({ browser: "Browser", device: "computer" });
  });

  it("lists two sessions with browser, device type, sign-in and last active times, and marks this device", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const phone = await signInWith(e.body.email, e.body.password, IPHONE);
    const r = await phone.get("/api/me/sessions");
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    const list = r.body.devices as { id: string; browser: string; device: string; signedInAt: string; lastActiveAt: string; current: boolean }[];
    expect(list).toHaveLength(2);
    const mine = list.find((x) => x.current)!;
    expect(mine).toMatchObject({ browser: "Safari", device: "phone" });
    expect(list.filter((x) => x.current)).toHaveLength(1);
    for (const x of list) {
      expect(Object.keys(x).sort()).toEqual(["browser", "current", "device", "id", "lastActiveAt", "signedInAt"]);
      expect(Date.parse(x.signedInAt)).not.toBeNaN();
    }
    // Never an IP address, a location or the raw user-agent string.
    expect(r.text).not.toMatch(/\d+\.\d+\.\d+\.\d+|iPhone OS|Mozilla/);
    const stored = (await h.db.query("SELECT * FROM sessions WHERE user_id = $1", [e.id])).rows;
    expect(JSON.stringify(stored)).not.toMatch(/Mozilla|iPhone OS/);
  });

  it("doesn't list expired sessions", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const phone = await signInWith(e.body.email, e.body.password, IPHONE);
    await h.db.query("UPDATE sessions SET expires_at = $2 WHERE user_id = $1 AND browser = 'Browser'", [e.id, new Date(h.clock.t - 60_000)]);
    const r = await phone.get("/api/me/sessions");
    expect(r.body.devices).toHaveLength(1);
  });

  it("needs a sign-in", async () => {
    expect((await h.agent().get("/api/me/sessions")).status).toBe(401);
  });
});

describe("CC-432: sign out one device", () => {
  it("ends the other session at once: its next request asks to sign in; the log has the time and device type", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const phone = await signInWith(e.body.email, e.body.password, IPHONE);
    const other = (await phone.get("/api/me/sessions")).body.devices.find((x: { current: boolean }) => !x.current);
    const r = await phone.post(`/api/me/sessions/${other.id}/sign-out`);
    expect(r.status).toBe(200);
    expect(r.body.signedOut).toBe("other-device");
    expect((await e.ag.get("/api/me")).status).toBe(401);
    expect((await phone.get("/api/me")).status).toBe(200);
    const log = (await h.db.query<{ at: Date; detail: { device: string } }>("SELECT at, detail FROM audit_events WHERE actor_user_id = $1 AND action = 'auth.signout_device'", [e.id])).rows;
    expect(log).toHaveLength(1);
    expect(log[0].detail.device).toBe("computer");
    expect(log[0].at).toBeTruthy();
  });

  it("signing out this device works like a normal sign out", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const mine = (await e.ag.get("/api/me/sessions")).body.devices.find((x: { current: boolean }) => x.current);
    const r = await e.ag.post(`/api/me/sessions/${mine.id}/sign-out`);
    expect(r.body.signedOut).toBe("this-device");
    expect(String(r.headers["set-cookie"])).toMatch(/Max-Age=0/);
    expect((await e.ag.get("/api/me")).status).toBe(401);
  });

  it("refuses another account's session id with the same answer as an unknown one, and ends nothing", SLOW, async () => {
    const a = await signedUp(h, "elder");
    const b = await signedUp(h, "elder");
    const bId = (await b.ag.get("/api/me/sessions")).body.devices[0].id;
    const r = await a.ag.post(`/api/me/sessions/${bId}/sign-out`);
    expect(r.status).toBe(404);
    expect((await a.ag.post("/api/me/sessions/0123456789abcdef/sign-out")).status).toBe(404);
    expect((await b.ag.get("/api/me")).status).toBe(200);
  });
});

describe("CC-441: time zone on the account", () => {
  it("saves a valid zone and refuses an invalid one with a clear message", SLOW, async () => {
    const e = await signedUp(h, "elder");
    expect((await e.ag.get("/api/me/time-zone")).body.timeZone).toBeNull();
    const ok = await e.ag.put("/api/me/time-zone", { timeZone: "America/New_York" });
    expect(ok.status).toBe(200);
    expect((await e.ag.get("/api/me/time-zone")).body.timeZone).toBe("America/New_York");
    const bad = await e.ag.put("/api/me/time-zone", { timeZone: "Mars/Olympus_Mons" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/isn't a time zone we recognise/);
    expect((await e.ag.get("/api/me/time-zone")).body.timeZone).toBe("America/New_York");
  });
});
