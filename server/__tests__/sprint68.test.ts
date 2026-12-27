// Sprint 68, CC-693 and CC-694: while no email goes out, the server says so too: in /api/config, which the reset pages
// read, and in its replies to both reset requests.
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { RESET_REPLY } from "../auth";
import { loadConfig } from "../config";
import { createMailer, NO_EMAIL_REPLY, NoProviderMailer, OutboxMailer } from "../mailer";
import { harness, signedUp, type Harness } from "./helpers";

const SLOW = { timeout: 30_000 };
const key = (n: number) => Buffer.alloc(32, n).toString("base64");

let h: Harness;
beforeAll(async () => { h = await harness({ DATA_ENCRYPTION_KEY: key(1), DATA_HMAC_KEY: key(2) }); });
afterAll(async () => { await h.db.close(); });

/** The app as it is served today: its own mailer, over the same database. */
const today = () => createApp({ cfg: h.cfg, db: h.db, now: () => new Date(h.clock.t) });
const post = (app: ReturnType<typeof createApp>, path: string, body: object) => request(app).post(path).set("X-Requested-With", "circle-care").send(body);

describe("whether account emails reach people", () => {
  it("is false when messages only stay in memory or have no provider, and true when someone can read them", () => {
    expect(createMailer(loadConfig({ APP_ENV: "test" })).delivers).toBe(false);
    expect(new NoProviderMailer().delivers).toBe(false);
    expect(new OutboxMailer(true).delivers).toBe(true); // development prints each message for the developer
  });

  it("is in /api/config, so the pages promise a link only when one arrives", async () => {
    expect((await request(today()).get("/api/config")).body.emailDelivery).toBe(false);
    expect((await h.agent().get("/api/config")).body.emailDelivery).toBe(true);
  });
});

describe("the replies to a reset request", () => {
  it("CC-693: says no link was sent, in the same words whether or not the email has an account", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const app = today();
    const known = await post(app, "/api/auth/password-reset/request", { email: e.body.email });
    const unknown = await post(app, "/api/auth/password-reset/request", { email: "no-such-person@example.com" });
    expect(known.status).toBe(200);
    expect(known.body).toEqual({ ok: true, message: NO_EMAIL_REPLY });
    expect(unknown.body).toEqual(known.body);
    await app.locals.settle();
    expect((await h.agent().post("/api/auth/password-reset/request", { email: e.body.email })).body.message).toBe(RESET_REPLY);
    await h.settle();
  });

  it("CC-694: says the same for two-step sign-in, and a recovery code still signs in", SLOW, async () => {
    const g = await signedUp(h, "guardian");
    const app = today();
    const { challenge } = (await post(app, "/api/auth/signin", { email: g.body.email, password: g.body.password })).body;
    expect((await post(app, "/api/auth/mfa/recovery/request", { challenge })).body).toEqual({ ok: true, message: NO_EMAIL_REPLY });
    await app.locals.settle();
    expect((await post(app, "/api/auth/mfa/verify", { challenge, recoveryCode: g.recoveryCodes![0] })).status).toBe(200);
  });
});
