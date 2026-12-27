// Sprint 47, CC-350, the server half: no health detail reaches a server log line or an email.
// Health records stay encrypted on the device (the server keeps only the encrypted vault), so the risks here are an
// error message that quotes what a request carried, a client error record, and an email builder that takes more
// than account details. The client half is src/__tests__/sprint47-phi.test.ts.
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { errorHandler, errorLine } from "../http";
import { messages } from "../mailer";
import { harness, type Harness } from "./helpers";

// Several cases start a server on a fresh, migrated database, which can pass 5 seconds under coverage on CI.
vi.setConfig({ testTimeout: 30_000 });

const MARK = "ZZ-PHI-0001";
const open: Harness[] = [];
afterAll(async () => { for (const h of open) await h.db.close(); });
afterEach(() => vi.restoreAllMocks());

/** Everything the server wrote to the console while `fn` ran. */
async function logged(fn: () => Promise<unknown> | unknown): Promise<string> {
  const lines: string[] = [];
  const keep = (...a: unknown[]) => { lines.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" ")); };
  for (const k of ["log", "info", "warn", "error"] as const) vi.spyOn(console, k).mockImplementation(keep);
  await fn();
  return lines.join("\n");
}

function fakeRes() {
  const res = { statusCode: 200, body: undefined as unknown, status(c: number) { this.statusCode = c; return this; }, json(b: unknown) { this.body = b; return this; } };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("CC-350 AC2: an error during a request that carries a marker is logged without it", () => {
  it("logs the kind of error and where it was thrown, never its message", async () => {
    const err = new TypeError(`Cannot read property of ${MARK} (Lisinopril 10 mg)`);
    const res = fakeRes();
    const out = await logged(() => errorHandler(err, {} as Request, res, () => {}));
    expect(out).toContain("[api] unexpected error: TypeError");
    expect(out).not.toContain(MARK);
    expect(out).not.toContain("Lisinopril");
    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain(MARK);
  });

  it("keeps a short database code, and drops anything else that could carry a value", () => {
    const db = Object.assign(new Error(`duplicate key value (${MARK})`), { code: "23502" });
    expect(errorLine(db)).toMatch(/^Error code 23502( at [\w.-]+:\d+)?$/);
    const odd = Object.assign(new Error("x"), { name: `Weird ${MARK}`, code: `${MARK}` });
    expect(errorLine(odd)).not.toContain(MARK);
    expect(errorLine(MARK)).toBe("unknown");
  });

  it("a request whose body can't be read, and quotes a marker, logs nothing with the marker", async () => {
    const h = await harness();
    open.push(h);
    let status = 0;
    const out = await logged(async () => { status = (await h.agent().raw.post("/api/auth/signin").set("X-Requested-With", "circle-care").set("Content-Type", "application/json").send(`{"email":"${MARK}`)).status; });
    expect(status).toBe(400);
    expect(out).not.toContain(MARK);
  });

  it("a client error record with a marker in it is refused and not logged; a clean one logs only route, time and kind", async () => {
    const h = await harness();
    open.push(h);
    const out = await logged(async () => {
      expect((await h.agent().post("/api/client-errors", { route: "/app/elder", at: "2026-12-12T10:00:00.000Z", name: "TypeError", message: MARK })).status).toBe(400);
      expect((await h.agent().post("/api/client-errors", { route: `/app/${MARK}`, at: "2026-12-12T10:00:00.000Z", name: "TypeError" })).status).toBe(400);
      expect((await h.agent().post("/api/client-errors", { route: "/app/elder/:id", at: "2026-12-12T10:00:00.000Z", name: "TypeError" })).status).toBe(200);
    });
    expect(out).not.toContain(MARK);
    // Sprint 50, CC-468: the reference code the person sees is on the same line.
    expect(out).toMatch(/\[client-error\] \{"route":"\/app\/elder\/:id","at":"2026-12-12T10:00:00\.000Z","name":"TypeError","ref":"E-[2-9A-HJKMNP-Z]{6}"\}/);
  });
});

describe("CC-350 AC1: no email carries a health detail", () => {
  // Every email is about the account itself. Each builder takes only an address, a link, an id or a number, so
  // there's no way for a health detail to reach one.
  const ACCOUNT_ARGS = new Set(["to", "link", "userId", "how", "minutes", "waitHours", "readyAt", "cancelLink",
    "hours", "waitDays", "undoLink", "undoUntil"]); // Sprint 70

  it("each email builder takes account details only", () => {
    for (const [kind, fn] of Object.entries(messages)) {
      const params = fn.toString().match(/^\(([^)]*)\)/)?.[1].split(",").map((p) => p.split(":")[0].trim()).filter(Boolean) ?? [];
      expect(params.length, kind).toBeGreaterThan(0);
      for (const p of params) expect(ACCOUNT_ARGS.has(p), `${kind}: ${p}`).toBe(true);
    }
  });

  it("no email subject or text names a medicine, a reading or a condition", () => {
    const all = [
      messages.passwordReset("a@example.com", "https://x/reset", "u1"), messages.passwordChanged("a@example.com", "u1", "reset"),
      messages.accountLocked("a@example.com", "u1", 15), messages.mfaLocked("a@example.com", "u1", 15),
      messages.mfaResetConfirm("a@example.com", "https://x/c", "u1", 24), messages.mfaResetStarted("a@example.com", "u1", "Dec 13", "https://x/x"),
      messages.mfaResetCancelled("a@example.com", "u1"), messages.mfaResetDone("a@example.com", "u1"),
      messages.confirmEmail("a@example.com", "https://x/e", "u1", 24), messages.passwordWait("a@example.com", "u1", "Dec 13"),
      messages.sheetMade("a@example.com", "u1", 7), messages.sheetWait("a@example.com", "u1", "Dec 13"), messages.sheetLink("a@example.com", "https://x/s", "u1", 30),
      messages.sheetRecovered("a@example.com", "u1", "https://x/u", "Jan 12"),
    ];
    expect(all).toHaveLength(Object.keys(messages).length);
    for (const m of all) expect(`${m.subject} ${m.text}`).not.toMatch(/\b(medicine|medication|dose|pill|heart rate|oxygen|diagnos|condition|allerg|blood)/i);
  });
});
