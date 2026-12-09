// CC-349 weekly security activity review.
import { describe, expect, it } from "vitest";
import { audit } from "../audit";
import { formatReport, markReviewed, maskedDetail, maskId, securityReview } from "../cli/security-review";
import { harness } from "./helpers";

const SLOW_DB = { timeout: 20_000 };
const NOW = new Date("2026-12-08T20:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const ID = "1b2c3d4e-0000-4000-8000-000000000001";

describe("CC-349 security activity review", () => {
  it("groups the last 7 days of security events, masked, and leaves out older and unrelated events", SLOW_DB, async () => {
    const h = await harness();
    await audit(h.db, { action: "auth.failed", subject: ID, detail: { attempts: 2 }, at: ago(1) });
    await audit(h.db, { action: "auth.locked", subject: ID, at: ago(2) });
    await audit(h.db, { action: "mfa.locked", subject: ID, at: ago(2) });
    await audit(h.db, { action: "auth.mfa_failed", subject: ID, at: ago(3) });
    await audit(h.db, { action: "mfa.reset_requested", subject: ID, at: ago(4) });
    await audit(h.db, { action: "ratelimit.exceeded", subject: ID, detail: { limit: "ssn" }, at: ago(5) });
    await audit(h.db, { action: "password.reset", subject: ID, at: ago(6) });
    await audit(h.db, { action: "nonprod.blocked", subject: ID, detail: { field: "ssn" }, at: ago(6) });
    await audit(h.db, { action: "auth.failed", subject: ID, at: ago(9) }); // older than 7 days
    await audit(h.db, { action: "auth.signin", subject: ID, at: ago(1) }); // not a security event
    const r = await securityReview(h.db, { now: NOW });
    const count = Object.fromEntries(r.groups.map((g) => [g.name, g.count]));
    expect(count).toEqual({
      "Sign-ins locked": 2, "Wrong passwords": 1, "Wrong sign-in codes": 1, "Two-step sign-in resets": 1,
      "Rate limits hit": 1, "Password resets": 1, "Non-test data blocked": 1,
    });
    expect(r.total).toBe(8);
    const text = formatReport(r);
    expect(text).toContain("account 1b2c3d4e…");
    expect(text).not.toContain(ID);
    expect(text).toMatch(/PT/);
  });

  it("is Overdue with no review, not after one, and Overdue again after 14 days", SLOW_DB, async () => {
    const h = await harness();
    expect((await securityReview(h.db, { now: NOW })).overdue).toBe(true);
    expect(formatReport(await securityReview(h.db, { now: NOW }))).toContain("never. Overdue");
    await markReviewed(h.db, "Security officer (Dummy)", { now: ago(3) });
    const r = await securityReview(h.db, { now: NOW });
    expect(r.overdue).toBe(false);
    expect(r.lastReview?.reviewer).toBe("Security officer (Dummy)");
    expect((await securityReview(h.db, { now: new Date(NOW.getTime() + 12 * 86_400_000) })).overdue).toBe(true);
    const ev = (await h.db.query("SELECT action, detail FROM audit_events WHERE action = 'security.reviewed'")).rows;
    expect(ev).toHaveLength(1);
  });

  it("takes a role as the reviewer, never an email or a number", SLOW_DB, async () => {
    const h = await harness();
    await expect(markReviewed(h.db, "")).rejects.toThrow(/needs a role/);
    await expect(markReviewed(h.db, "riley@example.com")).rejects.toThrow(/role name/);
  });

  it("masks ids and refuses full numbers in details", () => {
    expect(maskId(ID)).toBe("1b2c3d4e…");
    expect(maskId(null)).toBe("—");
    expect(maskedDetail({ limit: "ssn" })).toBe('{"limit":"ssn"}');
    expect(() => maskedDetail({ n: "123456789" })).toThrow(/unmasked/);
  });
});
