// Sprint 70 on the API: account email through a provider's web API (CC-704), and confirming an address before it can
// reset an account (CC-705). The provider here is a stand-in that keeps what it's sent. No email leaves these tests.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { RESET_REPLY_CONFIRMED } from "../auth";
import { cleanupExpired } from "../cleanup";
import { loadConfig } from "../config";
import { ApiMailer, createMailer, emailTime, NO_EMAIL_REPLY, TEST_INBOX } from "../mailer";
import { UNCONFIRMED_REPLY } from "../mfaRecovery";
import { harness, makeAgent, nextCode, person, signIn, signedUp, type Agent, type Harness } from "./helpers";

const SLOW = { timeout: 60_000 };
const HOUR = 3600_000, DAY = 24 * HOUR;
const KEY = "re_test_0123456789abcdef";
const NEW_PW = "river-stones-and-fern-5";

type Sent = { to: string; subject: string; text: string; from: string; once: string };
/** Stands in for the provider. `status` is what it answers next; 200 keeps the message. */
class Provider {
  sent: Sent[] = [];
  asked: { url: string; headers: Record<string, string> }[] = [];
  status: number | "down" = 200;
  fetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    this.asked.push({ url, headers: init.headers });
    if (this.status === "down") throw new TypeError("fetch failed");
    const b = JSON.parse(init.body);
    if (this.status === 200) this.sent.push({ to: b.to[0], subject: b.subject, text: b.text, from: b.from, once: init.headers["Idempotency-Key"] });
    return new Response(JSON.stringify({ id: "x", message: `about ${b.to[0]}` }), { status: this.status });
  }) as unknown as typeof fetch;
  to(address: string) { return this.sent.filter((m) => m.to === address); }
}
const O = { apiKey: KEY, from: "Circle Care <account@circlecare.example.com>", url: "https://api.resend.com/emails" };
const FAST = { pauseMs: 1 };

let h: Harness, p: Provider, mailer: ApiMailer, app: ReturnType<typeof createApp>;
beforeAll(async () => { h = await harness(); p = new Provider(); mailer = new ApiMailer(O, { fetch: p.fetch, ...FAST }); app = createApp({ cfg: h.cfg, db: h.db, now: () => new Date(h.clock.t), mailer }); await mailer.check(); });
afterAll(async () => { await h.db.close(); });
beforeEach(() => { p.status = 200; });

const agent = () => makeAgent(app);
const settle = () => app.locals.settle() as Promise<void>;
const linkIn = (text: string, page: string) => { const m = text.match(new RegExp(`/#/app/${page}\\?(?:token|link)=([\\w%-]+)`)); if (!m) throw new Error(`no ${page} link`); return decodeURIComponent(m[1]); };
const actions = async (id: string) => (await h.db.query<{ action: string }>("SELECT action FROM audit_events WHERE subject_user_id = $1 ORDER BY id", [id])).rows.map((x) => x.action);

/** Someone who signed up while email works, and opened the link they got. */
async function member(role: "elder" | "guardian", confirm = true) {
  const ag = agent();
  const body = person(role);
  const id = (await ag.post("/api/auth/signup", body)).body.user.id as string;
  await settle();
  if (confirm) expect((await ag.post("/api/auth/email/confirm", { token: linkIn(p.to(body.email).at(-1)!.text, "confirm-email") })).status).toBe(200);
  let secret: string | undefined;
  if (role === "guardian") {
    secret = (await ag.post("/api/auth/mfa/enrol/start")).body.secret as string;
    expect((await ag.post("/api/auth/mfa/enrol/confirm", { code: nextCode(h, secret) })).status).toBe(200);
  }
  return { ag, id, email: body.email, pw: body.password, secret };
}
/** Asks for a reset link and returns its token, or null when nothing came. */
async function resetLink(email: string): Promise<string | null> {
  const before = p.to(email).length;
  expect((await agent().post("/api/auth/password-reset/request", { email })).body.message).toBe(RESET_REPLY_CONFIRMED);
  await settle();
  const m = p.to(email)[before];
  return m ? linkIn(m.text, "reset-password") : null;
}
const passwordIn = (ag: Agent, email: string, password: string) => ag.post("/api/auth/signin", { email, password });

describe("CC-704: turning email on", () => {
  const live = { APP_ENV: "staging", DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"), DATA_HMAC_KEY: Buffer.alloc(32, 2).toString("base64"), DATABASE_URL: "postgres://x", PUBLIC_URL: "https://circlecare.example.com" };

  it("takes only the key: the address comes from the site's own", () => {
    expect(loadConfig(live)).toMatchObject({ mailer: "outbox" });
    expect(loadConfig(live).email).toBeUndefined();
    const on = loadConfig({ ...live, EMAIL_API_KEY: ` ${KEY}\n` });
    expect(on.mailer).toBe("provider");
    expect(on.email).toEqual({ apiKey: KEY, from: "Circle Care <account@circlecare.example.com>", url: "https://api.resend.com/emails" });
    expect(createMailer(on)).toBeInstanceOf(ApiMailer);
    expect(loadConfig({ ...live, EMAIL_API_KEY: KEY, EMAIL_FROM: "hello@example.com" }).email!.from).toBe("hello@example.com");
  });

  it("a slip in the settings leaves email off and never stops the site or repeats the key", () => {
    for (const env of [{ EMAIL_API_KEY: "not-the-key" }, { EMAIL_API_KEY: KEY, EMAIL_FROM: "nobody" }, { EMAIL_API_KEY: KEY, PUBLIC_URL: "" }]) {
      const c = loadConfig({ ...live, ...env });
      expect(c.email).toBeUndefined();
      expect(c.warnings.join(" ")).toContain("email stays off");
      expect(c.warnings.join(" ")).not.toContain(env.EMAIL_API_KEY);
    }
    expect(loadConfig({ APP_ENV: "development", DATA_DIR: h.cfg.dataDir, EMAIL_API_KEY: KEY, DATA_ENCRYPTION_KEY: live.DATA_ENCRYPTION_KEY, DATA_HMAC_KEY: live.DATA_HMAC_KEY }).email).toBeUndefined();
    expect(() => loadConfig({ ...live, EMAIL_API_URL: "https://elsewhere.example.com" })).toThrow(/test environment/);
  });
});

describe("CC-704: the provider", () => {
  it("gets plain text over its web API, with the key only in the header", async () => {
    const q = new Provider(), m = new ApiMailer(O, { fetch: q.fetch, ...FAST });
    await m.send({ to: "a@example.com", subject: "Hi", text: "Hello" });
    expect(q.asked[0]).toMatchObject({ url: O.url, headers: { Authorization: `Bearer ${KEY}` } });
    expect(q.sent[0]).toMatchObject({ to: "a@example.com", from: O.from, subject: "Hi", text: "Hello" });
  });

  it("promises nothing until a message was accepted, and says so again when email stops working", async () => {
    const q = new Provider(), m = new ApiMailer(O, { fetch: q.fetch, ...FAST });
    expect(m.delivers).toBe(false);
    q.status = 403; // the key is in, but the domain isn't verified yet
    expect(await m.check()).toBe(false);
    q.status = 200;
    expect(await m.check()).toBe(true);
    expect(q.sent).toHaveLength(1);
    expect(q.sent[0].to).toBe(TEST_INBOX); // never a person
    expect(m.delivers).toBe(true);
    q.status = 422; // one address it won't take: only that message fails
    await expect(m.send({ to: "x", subject: "", text: "" })).rejects.toThrow("422");
    expect(m.delivers).toBe(true);
    for (const s of [401, 429, 500, "down"] as const) {
      q.status = 200; await m.check();
      q.status = s;
      const e = await m.send({ to: "private@example.com", subject: "s", text: "secret link" }).catch((x: Error) => x);
      expect(String(e)).not.toMatch(/private@|secret|re_test/);
      expect(m.delivers, String(s)).toBe(false);
    }
  });

  it("tries once more after a passing problem, and the provider can tell it's the same message", async () => {
    const q = new Provider(), m = new ApiMailer(O, { fetch: q.fetch, ...FAST });
    q.status = 500;
    await m.send({ to: "a@example.com", subject: "s", text: "t" }).catch(() => undefined);
    expect(q.asked).toHaveLength(2);
    expect(q.asked[0].headers["Idempotency-Key"]).toBe(q.asked[1].headers["Idempotency-Key"]);
    q.status = 401;
    await m.send({ to: "a@example.com", subject: "s", text: "t" }).catch(() => undefined);
    expect(q.asked).toHaveLength(3); // a refused key isn't tried again
  });

  it("is in /api/config, and a failed send is recorded without the address or the link", SLOW, async () => {
    expect((await agent().get("/api/config")).body).toMatchObject({ emailDelivery: true });
    const e = await member("elder");
    p.status = 500;
    expect((await agent().post("/api/auth/password-reset/request", { email: e.email })).body.message).toBe(RESET_REPLY_CONFIRMED);
    await settle();
    const row = (await h.db.query<{ detail: unknown }>("SELECT detail FROM audit_events WHERE subject_user_id = $1 AND action = 'email.undeliverable'", [e.id])).rows[0];
    expect(row.detail).toEqual({ kind: "password_reset", reason: "send_failed" });
    expect((await agent().get("/api/config")).body).toMatchObject({ emailDelivery: false, emailPaused: true });
    // From then on the page promises nothing, and nothing is sent.
    p.status = 200;
    const before = p.sent.length;
    expect((await agent().post("/api/auth/password-reset/request", { email: e.email })).body.message).toBe(NO_EMAIL_REPLY);
    await settle();
    expect(p.sent).toHaveLength(before);
    expect(await mailer.check()).toBe(true);
    expect((await agent().get("/api/config")).body.emailPaused).toBeUndefined();
  });

  it("AC4: every time in an email is Pacific", () => {
    expect(emailTime(new Date("2027-01-03T04:15:00Z"))).toBe("Sat, Jan 2, 2027, 8:15 PM Pacific time");
    expect(emailTime(new Date("2027-07-03T04:15:00Z"))).toBe("Fri, Jul 2, 2027, 9:15 PM Pacific time");
  });
});

describe("CC-705: confirming the address", () => {
  it("AC1: sends one link at sign-up, and nothing else until its owner opens it", SLOW, async () => {
    const e = await member("elder", false);
    expect(p.to(e.email)).toHaveLength(1);
    const text = p.to(e.email)[0].text;
    expect(text).not.toMatch(/Elder|Test/); // it may reach a stranger
    expect((await e.ag.get("/api/auth/email")).body).toEqual({ address: e.email, confirmedAt: null, ask: false, canSend: true });
    expect(await resetLink(e.email)).toBeNull();
    for (let i = 0; i < 5; i++) await passwordIn(agent(), e.email, "not-my-password-1"); // a lock would normally be written about
    await settle();
    expect(p.to(e.email)).toHaveLength(1);
    expect((await e.ag.post("/api/auth/email/confirm", { token: linkIn(text, "confirm-email") })).body).toEqual({ ok: true, address: e.email });
    expect((await e.ag.get("/api/auth/email")).body.confirmedAt).toBeTruthy();
    expect(await resetLink(e.email)).toBeTruthy();
    expect(await actions(e.id)).toContain("email.confirmed");
  });

  it("the link does nothing for a stranger: not signed in, signed in as someone else, used twice, or a day old", SLOW, async () => {
    const e = await member("elder", false), other = await member("elder", false);
    const token = linkIn(p.to(e.email)[0].text, "confirm-email");
    expect((await agent().post("/api/auth/email/confirm", { token })).status).toBe(401);
    expect((await other.ag.post("/api/auth/email/confirm", { token })).body.code).toBe("email_link_invalid");
    expect((await e.ag.post("/api/auth/email/confirm", { token })).status).toBe(200);
    expect((await e.ag.post("/api/auth/email/confirm", { token })).body.code).toBe("email_link_invalid");
    const late = linkIn(p.to(other.email)[0].text, "confirm-email");
    h.clock.t += 24 * HOUR + 1000;
    const again = agent(); await passwordIn(again, other.email, other.pw);
    expect((await again.post("/api/auth/email/confirm", { token: late })).body.code).toBe("email_link_invalid");
  });

  it("AC2: an account from before is asked once, can skip it, and can ask for the link later", SLOW, async () => {
    const e = await signedUp(h, "elder"); // through the app with no provider
    const ag = agent(); await passwordIn(ag, e.body.email, e.body.password);
    expect((await ag.get("/api/auth/email")).body).toMatchObject({ confirmedAt: null, ask: true, canSend: true });
    expect(p.to(e.body.email)).toHaveLength(0);
    expect((await ag.post("/api/auth/email/skip")).status).toBe(200);
    expect((await ag.get("/api/auth/email")).body.ask).toBe(false);
    expect((await ag.post("/api/auth/email/send")).body).toEqual({ ok: true, sent: true });
    expect(p.to(e.body.email)).toHaveLength(1);
    await ag.post("/api/auth/email/send"); await ag.post("/api/auth/email/send");
    expect((await ag.post("/api/auth/email/send")).status).toBe(429);
    expect(p.to(e.body.email)).toHaveLength(3);
    // Only the newest link works.
    expect((await ag.post("/api/auth/email/confirm", { token: linkIn(p.to(e.body.email)[0].text, "confirm-email") })).status).toBe(400);
    expect((await ag.post("/api/auth/email/confirm", { token: linkIn(p.to(e.body.email)[2].text, "confirm-email") })).status).toBe(200);
  });

  it("a reset of two-step sign-in needs a confirmed address too, and says so to someone who knows the password", SLOW, async () => {
    const g = await member("guardian", false);
    const c = (await passwordIn(agent(), g.email, g.pw)).body.challenge;
    expect((await agent().post("/api/auth/mfa/recovery/request", { challenge: c })).body).toEqual({ ok: true, unconfirmed: true, message: UNCONFIRMED_REPLY });
    await settle();
    expect(p.to(g.email)).toHaveLength(1);
  });
});

describe("CC-705 AC3: a reset link on an account with no second step", () => {
  const reset = async (email: string, password = NEW_PW) => agent().post("/api/auth/password-reset/confirm", { token: (await resetLink(email))!, password });

  it("starts a 72-hour wait, then the new password signs in and the old one doesn't", SLOW, async () => {
    const e = await member("elder");
    const r = await reset(e.email);
    const readyAt = new Date(h.clock.t + 72 * HOUR);
    expect(r.body).toEqual({ ok: true, wait: { readyAt: readyAt.toISOString(), waitHours: 72 } });
    await settle();
    expect(p.to(e.email).at(-1)!.text).toContain(emailTime(readyAt));
    expect((await e.ag.get("/api/me")).status).toBe(200); // nothing has changed
    const early = await passwordIn(agent(), e.email, NEW_PW);
    expect(early.status).toBe(403);
    expect(early.body.code).toBe("reset_waiting");
    h.clock.t += 72 * HOUR + 1000;
    const ag = agent();
    expect((await passwordIn(ag, e.email, NEW_PW)).body.user.id).toBe(e.id);
    expect((await ag.get("/api/me")).status).toBe(200);
    expect((await passwordIn(agent(), e.email, e.pw)).status).toBe(401);
    expect(await actions(e.id)).toEqual(expect.arrayContaining(["password.reset_wait", "password.reset"]));
    expect((await h.db.query("SELECT 1 FROM password_waits WHERE user_id = $1 AND password_hash IS NOT NULL", [e.id])).rows).toHaveLength(0);
  });

  it("stops when she signs in, tells her, and the new password never works", SLOW, async () => {
    const e = await member("elder");
    await reset(e.email);
    const ag = agent();
    expect((await passwordIn(ag, e.email, e.pw)).status).toBe(200);
    const seen = (await ag.get("/api/me/recovery-sheet")).body.reset;
    expect(seen.waiting).toBeNull();
    expect(seen.stopped).toBeTruthy();
    await ag.post("/api/me/recovery-sheet/seen");
    expect((await ag.get("/api/me/recovery-sheet")).body.reset.stopped).toBeNull();
    h.clock.t += 73 * HOUR;
    expect((await passwordIn(agent(), e.email, NEW_PW)).status).toBe(401);
    expect(await actions(e.id)).toContain("password.wait_stopped");
  });

  it("stops from a device that is still signed in, and choosing another password starts the wait again", SLOW, async () => {
    const e = await member("elder");
    await reset(e.email);
    h.clock.t += 60 * HOUR;
    await reset(e.email, "a-different-password-9"); // nobody can swap theirs in near the end
    h.clock.t += 13 * HOUR;
    expect((await passwordIn(agent(), e.email, NEW_PW)).status).toBe(401);
    expect((await passwordIn(agent(), e.email, "a-different-password-9")).body.code).toBe("reset_waiting");

    const f = await member("elder");
    await reset(f.email);
    expect((await f.ag.get("/api/me/recovery-sheet")).body.reset.waiting).toMatchObject({ ready: false });
    expect((await f.ag.post("/api/me/recovery-sheet/stop")).body).toEqual({ ok: true, stopped: true });
    h.clock.t += 73 * HOUR;
    expect((await passwordIn(agent(), f.email, NEW_PW)).status).toBe(401);
  });

  it("isn't needed with two-step sign-in on: the password changes at once and a code is still asked for", SLOW, async () => {
    const g = await member("guardian");
    expect((await reset(g.email)).body).toEqual({ ok: true });
    expect((await passwordIn(agent(), g.email, NEW_PW)).body.mfaRequired).toBe(true);
  });

  it("the clean-up deletes what ran out, passwords included", SLOW, async () => {
    const e = await member("elder");
    await reset(e.email);
    const r = await cleanupExpired(h.db, h.cfg, new Date(h.clock.t + 40 * DAY));
    expect(r.passwordWaits).toBeGreaterThanOrEqual(1);
    expect((await h.db.query("SELECT 1 FROM password_waits WHERE user_id = $1", [e.id])).rows).toHaveLength(0);
    expect((await h.db.query("SELECT 1 FROM email_links")).rows).toHaveLength(0);
  });
});

describe("CC-705 AC4: a recovery sheet and an emailed link", () => {
  const S = "/api/auth/recovery-sheet";
  async function withSheet(confirm = true) {
    const g = await member("guardian", confirm);
    const key = (await g.ag.post("/api/me/recovery-sheet", { waitDays: 7, proof: { code: nextCode(h, g.secret!) } })).body.key as string;
    await settle();
    return { ...g, key };
  }

  it("together skip the wait, and the owner is written to at each step", SLOW, async () => {
    const g = await withSheet();
    const ag = agent();
    expect((await ag.post(`${S}/start`, { email: g.email, key: g.key })).body).toMatchObject({ next: "wait", canEmail: true });
    expect((await ag.post(`${S}/email`, { email: g.email, key: g.key })).body).toEqual({ ok: true });
    await settle();
    const link = linkIn(p.to(g.email).at(-1)!.text, "recover-with-sheet");
    const r = await ag.post(`${S}/start`, { email: g.email, key: g.key, link });
    expect(r.body).toMatchObject({ next: "password", alone: true });
    expect((await ag.post(`${S}/finish`, { token: r.body.token, password: NEW_PW })).body.mustSetUp).toBe(true);
    await settle();
    expect(p.to(g.email).map((m) => m.subject)).toEqual([
      "Confirm your email for Circle Care", "A recovery sheet was made for your Circle Care account", "Someone used your Circle Care recovery sheet",
      "Your link to use with your recovery sheet", "Your Circle Care account was recovered with your recovery sheet"]);
    expect(p.to(g.email).at(-1)!.text).toContain("undo it until");
    expect(await actions(g.id)).toContain("sheet.wait_skipped");
  });

  it("the link alone does nothing, and neither does one that was used, is old or belongs to someone else", SLOW, async () => {
    const g = await withSheet(), other = await withSheet();
    const ag = agent();
    for (const x of [g, other]) { await ag.post(`${S}/start`, { email: x.email, key: x.key }); await ag.post(`${S}/email`, { email: x.email, key: x.key }); }
    await settle();
    const link = linkIn(p.to(g.email).at(-1)!.text, "recover-with-sheet");
    expect((await ag.post(`${S}/start`, { email: g.email, key: other.key, link })).status).toBe(401);
    expect((await ag.post(`${S}/start`, { email: other.email, key: other.key, link })).body.code).toBe("recovery_link_invalid");
    h.clock.t += 31 * 60_000;
    expect((await ag.post(`${S}/start`, { email: g.email, key: g.key, link })).body.code).toBe("recovery_link_invalid");
    expect((await ag.post(`${S}/start`, { email: g.email, key: g.key })).body.waiting.ready).toBe(false); // the wait goes on
  });

  it("isn't offered for an address nobody confirmed, or with a wrong key", SLOW, async () => {
    const g = await withSheet(false);
    const ag = agent();
    const r = await ag.post(`${S}/start`, { email: g.email, key: g.key });
    expect(r.body.canEmail).toBeUndefined();
    expect((await ag.post(`${S}/email`, { email: g.email, key: g.key })).status).toBe(409);
    expect((await ag.post(`${S}/email`, { email: g.email, key: "ABCD-ABCD-ABCD-ABCD-ABCD-ABCD-ABCD" })).status).toBe(401);
    expect(p.to(g.email)).toHaveLength(1); // the confirm link, and nothing about the sheet
  });
});

it("signing in with two-step still works with a provider connected", SLOW, async () => {
  const g = await member("guardian");
  expect((await signIn(h, g.email, g.pw, g.secret!)).r.status).toBe(200);
});
