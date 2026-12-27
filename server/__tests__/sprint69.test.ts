// Sprint 69 on the API: the recovery sheet (CC-695 to CC-700), a new password after a passkey check (CC-701) and proof
// before a new passkey (CC-702). Every person here is made up.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanupExpired } from "../cleanup";
import { loadConfig } from "../config";
import { looksLikeSheetKey, newSheetKey, normaliseSheetKey } from "../totp";
import { FakePasskey } from "./fakePasskey";
import { harness, nextCode, person, signedUp, signIn, type Agent, type Harness } from "./helpers";

const SLOW = { timeout: 60_000 };
const DAY = 24 * 3600_000;
const MIN = 60_000;
const NEW_PW = "river-stones-and-fern-5";
const THIEF_PW = "copper-kettle-by-dawn-8";
const UNDO_PW = "lantern-over-the-lake-3";

let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.db.close(); });

const START = "/api/auth/recovery-sheet/start";
const FINISH = "/api/auth/recovery-sheet/finish";
const CHECK = "/api/auth/recovery-sheet/undo/check";
const UNDO = "/api/auth/recovery-sheet/undo/finish";
const ME = "/api/me/recovery-sheet";

const actions = async (id: string, like = "sheet.%") =>
  (await h.db.query<{ action: string }>("SELECT action FROM audit_events WHERE subject_user_id = $1 AND action LIKE $2 ORDER BY id", [id, like])).rows.map((x) => x.action);
const count = async (table: string, id: string) => (await h.db.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [id])).rows.length;

/** A sheet for a signed-in person, with whichever proof their account asks for. */
async function sheetFor(ag: Agent, proof: object, waitDays: number = 7): Promise<string> {
  const r = await ag.post(ME, { waitDays, proof });
  if (r.status !== 201) throw new Error(`no sheet: ${r.status} ${r.text}`);
  return r.body.key as string;
}
async function guardianWithSheet(waitDays = 7) {
  const g = await signedUp(h, "guardian");
  const key = await sheetFor(g.ag, { code: nextCode(h, g.secret!) }, waitDays);
  return { ...g, key, email: g.body.email, pw: g.body.password, secret: g.secret! };
}
async function elderWithSheet(waitDays = 7) {
  const e = await signedUp(h, "elder");
  const key = await sheetFor(e.ag, { password: e.body.password }, waitDays);
  return { ...e, key, email: e.body.email, pw: e.body.password };
}
async function addPasskey(ag: Agent, body: object = {}) {
  const pk = new FakePasskey(new URL(h.cfg.publicUrl).hostname, h.cfg.publicUrl);
  const o = await ag.post("/api/me/passkeys/options", body);
  if (o.status !== 200) throw new Error(`no passkey options: ${o.status} ${o.text}`);
  const r = await ag.post("/api/me/passkeys", pk.create(o.body.challenge));
  if (r.status !== 201) throw new Error(`no passkey: ${r.status} ${r.text}`);
  return pk;
}
const passkeyProof = async (ag: Agent, pk: FakePasskey) => ({ passkey: pk.get((await ag.post("/api/me/passkeys/proof-options")).body.challenge) });
const passkeySignIn = async (pk: FakePasskey) => {
  const ag = h.agent();
  const r = await ag.post("/api/auth/passkeys/signin", pk.get((await ag.post("/api/auth/passkeys/options")).body.challenge));
  return { ag, r };
};
/** The sheet alone, all the way through its wait. */
async function recoverAlone(p: { email: string; key: string }, days: number, password = THIEF_PW) {
  const ag = h.agent();
  expect((await ag.post(START, { email: p.email, key: p.key })).body.next).toBe("wait");
  h.clock.t += days * DAY + 1000;
  const r = await ag.post(START, { email: p.email, key: p.key });
  expect(r.body.next).toBe("password");
  const done = await ag.post(FINISH, { token: r.body.token, password });
  expect(done.status).toBe(200);
  return { ag, done };
}

describe("the sheet's key", () => {
  it("is 28 letters and digits in groups of four, never the same twice, and forgives how it's typed", () => {
    const k = newSheetKey();
    expect(k).toMatch(/^([A-Z2-7]{4}-){6}[A-Z2-7]{4}$/);
    expect(newSheetKey()).not.toBe(k);
    expect(normaliseSheetKey(` ${k.toLowerCase().replace(/-/g, " ")} `)).toBe(normaliseSheetKey(k));
    expect(normaliseSheetKey("0-1-8")).toBe("oib");
    expect(looksLikeSheetKey(k)).toBe(true);
    expect(looksLikeSheetKey(k.slice(0, -1))).toBe(false);
  });
});

describe("CC-695: making a sheet", () => {
  it("asks for proof again, shows the key once and keeps only a keyed hash", SLOW, async () => {
    const g = await signedUp(h, "guardian");
    h.clock.t += 11 * MIN; // later than the code that turned two-step sign-in on
    expect((await g.ag.post(ME, { waitDays: 7 })).body.code).toBe("proof_required");
    expect((await g.ag.post(ME, { waitDays: 7, proof: { password: g.body.password } })).body.code).toBe("proof_required"); // two-step is on, so the password isn't enough
    expect((await g.ag.post(ME, { waitDays: 7, proof: { code: g.recoveryCodes![0] } })).status).toBe(401); // nor is a recovery code
    const r = await g.ag.post(ME, { waitDays: 7, proof: { code: nextCode(h, g.secret!) } });
    expect(r.status).toBe(201);
    expect(looksLikeSheetKey(r.body.key)).toBe(true);
    const row = (await h.db.query<{ key_hash: string; wait_days: number }>("SELECT key_hash, wait_days FROM recovery_sheets WHERE user_id = $1", [g.id])).rows[0];
    expect(row.key_hash).toMatch(/^rs1\.[0-9a-f]{64}$/);
    expect(row.wait_days).toBe(7);
    const state = (await g.ag.get(ME)).body;
    expect(state.sheet).toEqual({ madeAt: new Date(h.clock.t).toISOString(), waitDays: 7 });
    expect(state).toMatchObject({ waiting: null, stopped: null, undo: null, proof: ["code"], canUndo: true });
    const all = JSON.stringify(state) + JSON.stringify((await h.db.query("SELECT detail FROM audit_events WHERE subject_user_id = $1", [g.id])).rows);
    expect(all).not.toContain(r.body.key);
    expect(all).not.toContain(normaliseSheetKey(r.body.key));
    expect(await actions(g.id)).toEqual(["sheet.made"]);
  });

  it("takes only 7 or 3 days, and an account with just a password proves it with that", SLOW, async () => {
    const e = await signedUp(h, "elder");
    for (const waitDays of [undefined, 0, 1, 30, "3"]) expect((await e.ag.post(ME, { waitDays, proof: { password: e.body.password } })).status).toBe(400);
    expect((await e.ag.post(ME, { waitDays: 3, proof: { password: "not-my-password-1" } })).status).toBe(403);
    expect((await e.ag.post(ME, { waitDays: 3, proof: { password: e.body.password } })).status).toBe(201);
    expect((await e.ag.get(ME)).body).toMatchObject({ sheet: { waitDays: 3 }, proof: ["password"], canUndo: false });
  });

  it("replaces and removes a sheet, and the old key stops working", SLOW, async () => {
    const e = await elderWithSheet();
    const second = await e.ag.post(ME, { waitDays: 3, proof: { password: e.pw } });
    expect(second.body.replaced).toBe(true);
    expect((await h.agent().post(START, { email: e.email, key: e.key })).status).toBe(401);
    expect((await e.ag.del(ME)).status).toBe(200);
    expect((await e.ag.get(ME)).body.sheet).toBeNull();
    expect((await h.agent().post(START, { email: e.email, key: second.body.key })).status).toBe(401);
    expect(await actions(e.id)).toEqual(["sheet.made", "sheet.replaced", "sheet.removed"]);
  });

  it("needs a session, and five wrong passwords sign everyone out", SLOW, async () => {
    expect((await h.agent().post(ME, { waitDays: 7 })).status).toBe(401);
    const e = await signedUp(h, "elder");
    const tries = [];
    for (let i = 0; i < 5; i++) tries.push((await e.ag.post(ME, { waitDays: 7, proof: { password: "not-my-password-1" } })).status);
    expect(tries).toEqual([403, 403, 403, 403, 429]);
    expect((await e.ag.get("/api/auth/me")).status).toBe(401);
  });
});

describe("CC-696: the sheet right after two-step set-up", () => {
  it("asks for no second code straight after the one that turned it on, once and only in that session", SLOW, async () => {
    const g = await signedUp(h, "guardian");
    expect((await g.ag.get(ME)).body.justProved).toBe(true);
    const { ag: other } = await signIn(h, g.body.email, g.body.password, g.secret);
    expect((await other.post(ME, { waitDays: 7 })).body.code).toBe("proof_required");
    expect((await g.ag.post(ME, { waitDays: 7 })).status).toBe(201);
    expect((await g.ag.post(ME, { waitDays: 3 })).body.code).toBe("proof_required"); // used up: a second sheet asks again
  });
});

describe("CC-697: the sheet and an authenticator code", () => {
  it("gives a new password with no wait, ends every session and the sheet, and keeps the app and passkeys", SLOW, async () => {
    const g = await guardianWithSheet();
    await addPasskey(g.ag);
    const ag = h.agent();
    const r = await ag.post(START, { email: g.email.toUpperCase(), key: g.key.toLowerCase().replace(/-/g, " "), code: nextCode(h, g.secret) });
    expect(r.body).toEqual({ next: "password", token: expect.any(String), alone: false });
    expect((await ag.post(FINISH, { token: r.body.token, password: "short" })).body.field).toBe("password"); // doesn't use the step up
    const done = await ag.post(FINISH, { token: r.body.token, password: NEW_PW });
    expect(done.body).toMatchObject({ user: { id: g.id }, mustSetUp: false });
    expect((await ag.get("/api/me")).status).toBe(200);
    expect((await g.ag.get("/api/auth/me")).status).toBe(401);
    expect((await ag.get(ME)).body.sheet).toBeNull();
    expect((await ag.get("/api/me/passkeys")).body.passkeys).toHaveLength(1);
    expect((await signIn(h, g.email, g.pw, g.secret)).r.status).toBe(401);
    expect((await signIn(h, g.email, NEW_PW, g.secret)).r.status).toBe(200);
    expect((await ag.post(FINISH, { token: r.body.token, password: NEW_PW })).body.code).toBe("recovery_ticket_invalid"); // works once
    expect(await actions(g.id)).toEqual(["sheet.made", "sheet.password_set"]);
  });

  it("doesn't let a recovery code skip the wait, and doesn't use it up", SLOW, async () => {
    const g = await guardianWithSheet(3);
    const r = await h.agent().post(START, { email: g.email, key: g.key, code: g.recoveryCodes![0] });
    expect(r.body).toMatchObject({ next: "wait", savedCode: true, waiting: { waitDays: 3, ready: false } });
    expect((await h.db.query("SELECT 1 FROM mfa_recovery_codes WHERE user_id = $1 AND used_at IS NULL", [g.id])).rows).toHaveLength(10);
  });

  it("answers a wrong key, code or email the same way, and never accepts a code twice", SLOW, async () => {
    const g = await guardianWithSheet();
    const code = nextCode(h, g.secret);
    const wrong = [
      { email: "nobody.here@example.com", key: g.key },
      { email: g.email, key: newSheetKey() },
      { email: g.email, key: "too short" },
      { email: g.email, key: g.key, code: "000000" },
      { email: g.email, key: g.key, code: "not a code" },
    ];
    const answers = [];
    for (const w of wrong) { const r = await h.agent().post(START, w); answers.push(`${r.status} ${JSON.stringify(r.body)}`); }
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toMatch(/^401 .*sheet_no_match/);
    expect((await h.agent().post(START, { email: g.email, key: g.key, code })).body.next).toBe("password");
    expect((await h.agent().post(START, { email: g.email, key: g.key, code })).body.code).toBe("sheet_no_match");
    expect((await h.db.query("SELECT 1 FROM sheet_recoveries WHERE user_id = $1", [g.id])).rows).toHaveLength(0); // no wait was started either
  });

  it("stops after 10 tries for an email, whether or not it has an account", SLOW, async () => {
    const e = await elderWithSheet();
    const last: string[] = [];
    for (const email of [e.email, "nobody.at.all@example.com"]) {
      let r;
      for (let i = 0; i < 11; i++) r = await h.agent().post(START, { email, key: newSheetKey() });
      last.push(JSON.stringify(r!.body));
      expect(r!.status).toBe(429);
      expect(Number(r!.headers["retry-after"])).toBeGreaterThan(0);
    }
    expect(last[0]).toBe(last[1]);
    expect((await h.agent().post(START, { email: e.email, key: e.key })).status).toBe(429); // even the right key waits
    h.clock.t += 16 * MIN;
    expect((await h.agent().post(START, { email: e.email, key: e.key })).status).toBe(200);
  });

  it("allows only 10 wrong codes a day beside a right key", SLOW, async () => {
    const g = await guardianWithSheet();
    for (let i = 0; i < 10; i++) { expect((await h.agent().post(START, { email: g.email, key: g.key, code: "000000" })).status).toBe(401); if (i === 4) h.clock.t += 16 * MIN; }
    h.clock.t += 16 * MIN;
    expect((await h.agent().post(START, { email: g.email, key: g.key, code: nextCode(h, g.secret) })).status).toBe(401);
    h.clock.t += DAY;
    expect((await h.agent().post(START, { email: g.email, key: g.key, code: nextCode(h, g.secret) })).status).toBe(200);
  });
});

describe("CC-698: the sheet alone", () => {
  it.each([7, 3])("waits the %i days its owner chose, and nothing in a request changes that", SLOW, async (days) => {
    const g = await guardianWithSheet(days);
    const t0 = h.clock.t;
    const ag = h.agent();
    const first = await ag.post(START, { email: g.email, key: g.key, waitDays: 0, days: 1, readyAt: new Date(0).toISOString() });
    expect(first.body).toEqual({ next: "wait", waiting: { startedAt: new Date(t0).toISOString(), readyAt: new Date(t0 + days * DAY).toISOString(), waitDays: days, ready: false } });
    // Nothing on the account changed: the old sign-in still has its password, app, codes and sheet.
    expect(await count("mfa_recovery_codes", g.id)).toBe(10);
    h.clock.t += (days - 1) * DAY;
    const again = await h.agent().post(START, { email: g.email, key: g.key, waitDays: 3 });
    expect(again.body.waiting).toEqual(first.body.waiting); // asking again neither shortens nor restarts it
    h.clock.t = t0 + days * DAY - 1000;
    expect((await h.agent().post(START, { email: g.email, key: g.key })).body.next).toBe("wait");
    h.clock.t = t0 + days * DAY;
    expect((await h.agent().post(START, { email: g.email, key: g.key })).body.next).toBe("password");
    expect(await actions(g.id)).toEqual(["sheet.made", "sheet.wait_started"]);
  });

  it("ends the old password, app, codes, passkeys, sessions and sheet, and a guardian sets up two-step sign-in again", SLOW, async () => {
    const g = await guardianWithSheet();
    const pk = await addPasskey(g.ag);
    const { ag, done } = await recoverAlone(g, 7, NEW_PW);
    expect(done.body).toMatchObject({ user: { id: g.id, role: "guardian" }, mustSetUp: true });
    expect((await ag.get("/api/me")).body.code).toBe("mfa_enrolment_required");
    expect((await signIn(h, g.email, g.pw, g.secret)).r.status).toBe(401);
    for (const t of ["mfa_recovery_codes", "passkey_credentials", "recovery_sheets", "recovery_tickets"]) expect(await count(t, g.id), t).toBe(0);
    expect((await passkeySignIn(pk)).r.body.user).toBeUndefined(); // it only offers the undo, with a ticket of its own
    expect(await count("sessions", g.id)).toBe(1); // only the new one
    expect((await h.agent().post(START, { email: g.email, key: g.key })).status).toBe(401);
    expect(await actions(g.id)).toEqual(["sheet.made", "sheet.wait_started", "sheet.recovered"]);
  });

  it("starts one wait when two asks arrive together, and closes one nobody finished in 30 days", SLOW, async () => {
    const e = await elderWithSheet(3);
    const both = await Promise.all([1, 2].map(() => h.agent().post(START, { email: e.email, key: e.key })));
    expect(both.map((r) => r.body.next)).toEqual(["wait", "wait"]);
    expect(await count("sheet_recoveries", e.id)).toBe(1);
    h.clock.t += 34 * DAY;
    expect((await h.agent().post(START, { email: e.email, key: e.key })).body).toMatchObject({ next: "wait", waiting: { ready: false } });
    expect(await count("sheet_recoveries", e.id)).toBe(1);
  });

  it("refuses to finish once the wait was stopped, even with the step in hand", SLOW, async () => {
    const e = await elderWithSheet(3);
    const ag = h.agent();
    await ag.post(START, { email: e.email, key: e.key });
    h.clock.t += 3 * DAY;
    const { token } = (await ag.post(START, { email: e.email, key: e.key })).body;
    expect((await signIn(h, e.email, e.pw)).r.status).toBe(200);
    expect((await ag.post(FINISH, { token, password: THIEF_PW })).body.code).toBe("recovery_ticket_invalid");
    expect((await signIn(h, e.email, e.pw)).r.status).toBe(200);
  });

  it("keeps full days everywhere but in tests", () => {
    expect(loadConfig({ APP_ENV: "test" }).sheetDayMs).toBe(DAY);
    expect(loadConfig({ APP_ENV: "test", SHEET_DAY_SECONDS: "2" }).sheetDayMs).toBe(2000);
    expect(() => loadConfig({ APP_ENV: "staging", SHEET_DAY_SECONDS: "2" })).toThrow(/SHEET_DAY_SECONDS/);
  });
});

describe("CC-699: stopping a recovery I didn't start", () => {
  it("stops when the owner signs in with the password and a code, kills the sheet and tells them once", SLOW, async () => {
    const g = await guardianWithSheet();
    const t0 = h.clock.t;
    await h.agent().post(START, { email: g.email, key: g.key });
    h.clock.t += 2 * DAY;
    const { ag } = await signIn(h, g.email, g.pw, g.secret);
    const state = (await ag.get(ME)).body;
    expect(state).toMatchObject({ sheet: null, waiting: null, stopped: { startedAt: new Date(t0).toISOString() } });
    expect((await h.agent().post(START, { email: g.email, key: g.key })).status).toBe(401);
    await ag.post(`${ME}/seen`);
    expect((await ag.get(ME)).body.stopped).toBeNull();
    expect(await actions(g.id)).toEqual(["sheet.made", "sheet.wait_started", "sheet.wait_stopped"]);
  });

  it("stops for a passkey, and for a password when that's the whole sign-in", SLOW, async () => {
    const a = await guardianWithSheet();
    const pk = await addPasskey(a.ag);
    await h.agent().post(START, { email: a.email, key: a.key });
    const { ag } = await passkeySignIn(pk);
    expect((await ag.get(ME)).body.stopped).not.toBeNull();
    const e = await elderWithSheet();
    await h.agent().post(START, { email: e.email, key: e.key });
    expect((await (await signIn(h, e.email, e.pw)).ag.get(ME)).body.stopped).not.toBeNull();
  });

  it("isn't stopped by the password alone when two-step sign-in is on", SLOW, async () => {
    const g = await guardianWithSheet();
    await h.agent().post(START, { email: g.email, key: g.key });
    expect((await h.agent().post("/api/auth/signin", { email: g.email, password: g.pw })).body.mfaRequired).toBe(true);
    expect((await h.agent().post(START, { email: g.email, key: g.key })).body.next).toBe("wait");
  });

  it("shows on a session that was already open, which can stop it", SLOW, async () => {
    const g = await guardianWithSheet();
    await h.agent().post(START, { email: g.email, key: g.key });
    expect((await g.ag.get(ME)).body.waiting).toMatchObject({ waitDays: 7, ready: false });
    expect((await g.ag.post(`${ME}/stop`)).body).toEqual({ ok: true, stopped: true });
    expect((await g.ag.get(ME)).body).toMatchObject({ waiting: null, sheet: null });
    expect((await h.agent().post(`${ME}/stop`)).status).toBe(401);
  });

  it("stops when the password changes", SLOW, async () => {
    const e = await elderWithSheet();
    await h.agent().post(START, { email: e.email, key: e.key });
    expect((await e.ag.post("/api/auth/password", { currentPassword: e.pw, newPassword: NEW_PW })).status).toBe(200);
    expect((await h.agent().post(START, { email: e.email, key: e.key })).status).toBe(401);
  });
});

describe("CC-700: undoing a recovery", () => {
  it("brings the old sign-in back with the old password and code, and removes everything added since", SLOW, async () => {
    const g = await guardianWithSheet();
    const { ag: thief } = await recoverAlone(g, 7);
    // Whoever recovered it sets up their own app and sheet. My account says the undo is open, with no way to close it.
    const start = await thief.post("/api/auth/mfa/enrol/start");
    await thief.post("/api/auth/mfa/enrol/confirm", { code: nextCode(h, start.body.secret) });
    const view = (await thief.get(ME)).body.undo;
    expect(Date.parse(view.until) - Date.parse(view.recoveredAt)).toBe(30 * DAY);
    const theirKey = await sheetFor(thief, {});
    await addPasskey(thief);

    h.clock.t += 20 * DAY;
    const ag = h.agent();
    const c = await ag.post(CHECK, { email: g.email, password: g.pw, code: nextCode(h, g.secret) });
    expect(c.body.recovered).toMatchObject({ recoveredAt: view.recoveredAt, until: view.until });
    expect((await ag.post(FINISH, { token: c.body.recovered.token, password: UNDO_PW })).status).toBe(400); // the step fits only the undo
    const done = await ag.post(UNDO, { token: c.body.recovered.token, password: UNDO_PW });
    expect(done.body.user).toEqual({ id: g.id, role: "guardian" });
    expect((await ag.get("/api/me")).status).toBe(200);
    expect((await ag.get(ME)).body).toMatchObject({ sheet: null, undo: null });
    expect((await ag.get("/api/me/passkeys")).body.passkeys).toEqual([]);
    expect((await signIn(h, g.email, THIEF_PW, start.body.secret)).r.status).toBe(401);
    expect((await h.agent().post(START, { email: g.email, key: theirKey })).status).toBe(401);
    expect((await signIn(h, g.email, UNDO_PW, g.secret)).r.status).toBe(200); // the old app works again
    expect((await actions(g.id)).at(-1)).toBe("sheet.undone");
    const kept = (await h.db.query("SELECT 1 FROM sheet_recoveries WHERE user_id = $1 AND (old_password_hash IS NOT NULL OR old_mfa_secret_enc IS NOT NULL OR undo_until IS NOT NULL)", [g.id])).rows;
    expect(kept).toHaveLength(0);
  });

  it("works with an old passkey, which can undo but not sign in", SLOW, async () => {
    const e = await signedUp(h, "elder");
    const pk = await addPasskey(e.ag);
    const key = await sheetFor(e.ag, await passkeyProof(e.ag, pk), 3);
    await recoverAlone({ email: e.body.email, key }, 3);
    const { ag, r } = await passkeySignIn(pk);
    expect(r.body.user).toBeUndefined();
    expect((await ag.get("/api/auth/me")).status).toBe(401);
    expect((await ag.post(UNDO, { token: r.body.recovered.token, password: UNDO_PW })).status).toBe(200);
    expect((await passkeySignIn(pk)).r.body.user).toEqual({ id: e.id, role: "elder" });
  });

  it("gives the old password alone no undo and no hint, and keeps nothing for an account that had only a password", SLOW, async () => {
    const g = await guardianWithSheet();
    await recoverAlone(g, 7);
    const hint = await h.agent().post(CHECK, { email: g.email, password: g.pw, code: "000000" });
    const never = await h.agent().post(CHECK, { email: "nobody.ever@example.com", password: g.pw, code: "000000" });
    expect([hint.status, hint.body]).toEqual([never.status, never.body]);
    expect((await h.agent().post("/api/auth/signin", { email: g.email, password: g.pw })).body).toEqual({ error: "Email or password is incorrect." });

    const e = await elderWithSheet();
    const { ag } = await recoverAlone(e, 7);
    expect((await ag.get(ME)).body.undo).toBeNull();
    const row = (await h.db.query("SELECT undo_until, old_password_hash, old_mfa_secret_enc FROM sheet_recoveries WHERE user_id = $1", [e.id])).rows[0];
    expect(row).toEqual({ undo_until: null, old_password_hash: null, old_mfa_secret_enc: null });
    expect((await h.agent().post(CHECK, { email: e.email, password: e.pw, code: "000000" })).body).toEqual(never.body);
  });

  it("still undoes the first recovery after a second one, and the second can't undo the undo", SLOW, async () => {
    const g = await guardianWithSheet();
    const { ag: thief } = await recoverAlone(g, 7);
    const start = await thief.post("/api/auth/mfa/enrol/start");
    await thief.post("/api/auth/mfa/enrol/confirm", { code: nextCode(h, start.body.secret) });
    const theirKey = await sheetFor(thief, {}, 3);
    await recoverAlone({ email: g.email, key: theirKey }, 3, "a-third-password-here-4");
    const ag = h.agent();
    const c = await ag.post(CHECK, { email: g.email, password: g.pw, code: nextCode(h, g.secret) });
    expect((await ag.post(UNDO, { token: c.body.recovered.token, password: UNDO_PW })).status).toBe(200);
    expect((await h.agent().post(CHECK, { email: g.email, password: THIEF_PW, code: nextCode(h, start.body.secret) })).status).toBe(401);
    expect((await signIn(h, g.email, UNDO_PW, g.secret)).r.status).toBe(200);
  });

  it("closes after 30 days, when the clean-up deletes the old sign-in", SLOW, async () => {
    const g = await guardianWithSheet();
    const pk = await addPasskey(g.ag);
    await recoverAlone(g, 7);
    h.clock.t += 29 * DAY;
    await cleanupExpired(h.db, h.cfg, new Date(h.clock.t));
    expect((await h.db.query("SELECT 1 FROM sheet_recoveries WHERE user_id = $1 AND old_password_hash IS NOT NULL", [g.id])).rows).toHaveLength(1);
    h.clock.t += DAY + 1000;
    expect((await h.agent().post(CHECK, { email: g.email, password: g.pw, code: nextCode(h, g.secret) })).status).toBe(401);
    expect((await passkeySignIn(pk)).r.status).toBe(401);
    const r = await cleanupExpired(h.db, h.cfg, new Date(h.clock.t));
    expect(r.sheetRecoveries).toBeGreaterThanOrEqual(1);
    expect(await count("sheet_recoveries", g.id)).toBe(0);
    expect((await h.db.query("SELECT 1 FROM recovery_undo_passkeys WHERE credential_id = $1", [pk.get("x").credentialId])).rows).toHaveLength(0);
  });

  it("stops after 5 wrong tries for an email", SLOW, async () => {
    const email = person("elder").email;
    const s = [];
    for (let i = 0; i < 6; i++) s.push((await h.agent().post(CHECK, { email, password: "x", code: "000000" })).status);
    expect(s).toEqual([401, 401, 401, 401, 401, 429]);
  });
});

describe("CC-701: a new password after a passkey check", () => {
  it("needs no old password, works once, and ends every other session", SLOW, async () => {
    const g = await signedUp(h, "guardian");
    const pk = await addPasskey(g.ag);
    const { ag: other } = await signIn(h, g.body.email, g.body.password, g.secret);
    const proof = await passkeyProof(g.ag, pk);
    expect((await g.ag.post("/api/auth/password", { newPassword: "short", proof })).body.field).toBe("newPassword");
    const r = await g.ag.post("/api/auth/password", { newPassword: NEW_PW, proof });
    expect(r.body).toEqual({ ok: true, otherSessionsEnded: 1 });
    expect((await other.get("/api/auth/me")).status).toBe(401);
    expect((await g.ag.post("/api/auth/password", { newPassword: UNDO_PW, proof })).status).toBe(403); // the same check again
    expect((await signIn(h, g.body.email, NEW_PW, g.secret)).r.status).toBe(200);
    const row = (await h.db.query<{ detail: { method?: string } }>("SELECT detail FROM audit_events WHERE subject_user_id = $1 AND action = 'password.changed'", [g.id])).rows[0];
    expect(row.detail.method).toBe("passkey");
  });

  it("refuses a check older than 5 minutes, someone else's passkey, and a code in its place", SLOW, async () => {
    const g = await signedUp(h, "guardian");
    const pk = await addPasskey(g.ag);
    const late = await passkeyProof(g.ag, pk);
    h.clock.t += 5 * MIN + 1000;
    expect((await g.ag.post("/api/auth/password", { newPassword: NEW_PW, proof: late })).status).toBe(403);
    const e = await signedUp(h, "elder");
    const theirs = await addPasskey(e.ag);
    const c = (await g.ag.post("/api/me/passkeys/proof-options")).body.challenge;
    expect((await g.ag.post("/api/auth/password", { newPassword: NEW_PW, proof: { passkey: theirs.get(c) } })).status).toBe(403);
    expect((await g.ag.post("/api/auth/password", { newPassword: NEW_PW, proof: { code: nextCode(h, g.secret!) } })).body.field).toBe("currentPassword");
    expect(await actions(g.id, "proof.%")).toEqual(["proof.failed", "proof.failed"]);
  });

  it("asks for the current password as before when there's no passkey", SLOW, async () => {
    const e = await signedUp(h, "elder");
    expect((await e.ag.post("/api/me/passkeys/proof-options")).status).toBe(409);
    expect((await e.ag.post("/api/auth/password", { newPassword: NEW_PW })).body.field).toBe("currentPassword");
  });
});

describe("CC-702: proof before a new passkey", () => {
  it("asks once the sign-in is older than 10 minutes, and adds nothing after a wrong answer", SLOW, async () => {
    const g = await signedUp(h, "guardian");
    expect((await g.ag.get("/api/me/passkeys")).body).toMatchObject({ askProof: false, proof: ["code"] });
    h.clock.t += 11 * MIN;
    expect((await g.ag.get("/api/me/passkeys")).body.askProof).toBe(true);
    expect((await g.ag.post("/api/me/passkeys/options")).body.code).toBe("proof_required");
    expect((await g.ag.post("/api/me/passkeys/options", { proof: { code: "000000" } })).status).toBe(401);
    expect(await count("passkey_challenges", g.id)).toBe(0);
    expect(await actions(g.id, "auth.mfa_failed")).toHaveLength(1);
    const pk = await addPasskey(g.ag, { proof: { code: nextCode(h, g.secret!) } });
    expect((await g.ag.get("/api/me/passkeys")).body.proof).toEqual(["code", "passkey"]);
    h.clock.t += 11 * MIN;
    await addPasskey(g.ag, { proof: await passkeyProof(g.ag, pk) });
    expect((await g.ag.get("/api/me/passkeys")).body.passkeys).toHaveLength(2);
  });

  it("takes the password from an account that has nothing else", SLOW, async () => {
    const e = await signedUp(h, "elder");
    h.clock.t += 11 * MIN;
    expect((await e.ag.post("/api/me/passkeys/options", { proof: { password: "not-my-password-1" } })).status).toBe(403);
    await addPasskey(e.ag, { proof: { password: e.body.password } });
  });
});
