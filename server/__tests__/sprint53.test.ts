// Sprint 53 on the API: uptime by day on the status page (CC-482).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _resetPending, dayState, lastSevenDays, pacificDay, recordCheck, uptimeDays } from "../sprint53";
import { harness, type Harness } from "./helpers";

const SLOW = { timeout: 30_000 };
let h: Harness;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.db.close(); });
beforeEach(async () => { _resetPending(); await h.db.query("DELETE FROM health_days"); });

describe("CC-482: uptime by day", () => {
  it("names each day in words, never Up without data", () => {
    expect(dayState()).toBe("No data");
    expect(dayState({ ok: 0, failed: 0 })).toBe("No data");
    expect(dayState({ ok: 5, failed: 0 })).toBe("Up");
    expect(dayState({ ok: 5, failed: 1 })).toBe("Some trouble");
  });

  it("counts the 7 Pacific days ending today", () => {
    const now = new Date("2026-12-17T06:30:00Z"); // Dec 16, 10:30 PM PT
    expect(pacificDay(now)).toBe("2026-12-16");
    const days = lastSevenDays(now);
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-12-10");
    expect(days[6]).toBe("2026-12-16");
  });

  it("records checks per day and keeps failures until the database answers", SLOW, async () => {
    const now = new Date(h.clock.t);
    await recordCheck(h.db, true, now);
    let days = await uptimeDays(h.db, now);
    expect(days[6]).toMatchObject({ label: "Today", state: "Up" });
    expect(days.slice(0, 6).every((d) => d.state === "No data")).toBe(true);
    await recordCheck(h.db, false, now);
    days = await uptimeDays(h.db, now);
    expect(days[6].state).toBe("Some trouble");
    await recordCheck(h.db, true, now);
    const row = (await h.db.query<{ ok: number; failed: number }>("SELECT ok, failed FROM health_days")).rows[0];
    expect({ ok: Number(row.ok), failed: Number(row.failed) }).toEqual({ ok: 2, failed: 1 });
  });

  it("answers /api/status/days with words and nothing about the server", SLOW, async () => {
    const r = await h.agent().get("/api/status/days");
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.body.days).toHaveLength(7);
    for (const d of r.body.days) expect(["Up", "Some trouble", "No data"]).toContain(d.state);
    expect(JSON.stringify(r.body)).not.toMatch(/postgres|pglite|localhost|error/i);
  });
});
