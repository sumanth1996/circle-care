import { describe, it, expect, vi, afterEach } from "vitest";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { clock, todayOf } from "../data/selectors";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import * as wish from "../data/wishList";
import * as recap from "../data/yearRecap";
import * as starters from "../data/starters";
import * as voice from "../data/voicePrefs";
import * as clash from "../data/planClash";
import * as quiet from "../data/quietDays";
import * as vm from "../data/visitMessages";
import * as photo from "../data/photoOfDay";
import * as nt from "../data/notToday";
import * as dates from "../data/datesToRemember";
import { auditLineVisible } from "../data/apptPrivacy";
import { addVisit, liveVisits, planDays } from "../data/visits";
import { requestCall } from "../data/callRequests";
import { nextVisit } from "../data/elderGlance";
import { CALM_PREFIX } from "../data/calmAlerts";
import { setReadPrefs, speak } from "../lib/readAloud";
import type { State } from "../data/types";

// Sprint 55 data rules, on the clearly labelled dummy profiles only. Pinned to noon, Pacific wall time as the app keeps it.

const at = (s: State, time: string) => {
  s.clockOffsetMin += toMin(time) - minutesOfDay(clock(s));
  evaluate(s);
  return s;
};
const noon = () => at(seed(), "12:00");
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));
const lastAudit = (s: State) => s.audit[s.audit.length - 1];
const alertsFor = (s: State, p: string) => s.alerts.filter((a) => a.to.includes(p as never));
/** Moves the clock to a whole day `n` days away, keeping the time of day. */
const shiftDays = (s: State, n: number) => { s.clockOffsetMin += n * 1440; };
/** Moves the clock to a given month, keeping the day and time. */
const toMonth = (s: State, month: number) => {
  const now = clock(s);
  const target = new Date(now);
  target.setMonth(month - 1);
  s.clockOffsetMin += Math.round((target.getTime() - now.getTime()) / 60000);
};

/* ---------------- CC-369: Elder's wish list with claim ---------------- */

describe("CC-369: Elder's wish list with claim", () => {
  it("Elder adds wishes and Please don't notes, and family sees both", () => {
    const s = noon();
    expect(wish.addWish(s, ELDER, "wish", "Warm slippers")).not.toBeNull();
    expect(wish.addWish(s, ELDER, "dont", "Please don't buy perfume")).not.toBeNull();
    expect(lastAudit(s).action).toBe("created");
    const f = wish.wishesFor(s, FAMILY);
    expect(f.some((w) => w.kind === "wish" && w.text === "Warm slippers")).toBe(true);
    expect(f.some((w) => w.kind === "dont" && w.text === "Please don't buy perfume")).toBe(true);
    expect(wish.wishesFor(s, GUARDIAN).filter((w) => !w.waiting).length).toBe(f.length); // plus her own suggestion, which waits for Elder
  });

  it("only Elder writes her list; a paid caregiver doesn't see it", () => {
    const s = noon();
    expect(wish.addWish(s, GUARDIAN, "wish", "A new radio")).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(wish.addWish(s, FAMILY, "wish", "A new radio")).toBeNull();
    expect(wish.wishesFor(s, CAREGIVER)).toEqual([]);
  });

  it("has no price, shop link or payment field, and refuses words that look like one", () => {
    const s = noon();
    const w = wish.addWish(s, ELDER, "wish", "Warm slippers")!;
    expect(Object.keys(w).sort()).toEqual(["at", "by", "id", "kind", "text"]);
    for (const bad of ["Slippers $20", "https://shop.example/slippers", "www.slippers.com", "Slippers 30 dollars"]) {
      expect(wish.wishProblem(bad)).toBe(wish.MONEY_PROBLEM);
      expect(wish.addWish(s, ELDER, "wish", bad)).toBeNull();
    }
    expect(wish.wishProblem("x".repeat(wish.TEXT_MAX + 1))).not.toBeNull();
  });

  it("I'll get this: others see only Taken, never who, and only the claimer sees it's theirs", () => {
    const s = noon();
    const w = wish.addWish(s, ELDER, "wish", "Large-print puzzle book")!;
    expect(wish.claimWish(s, FAMILY, w.id)).toBe(true);
    expect(wish.claimWish(s, GUARDIAN, w.id)).toBe(false); // first claim wins
    const g = wish.wishesFor(s, GUARDIAN).find((x) => x.id === w.id)!;
    expect(g).toMatchObject({ taken: true, mine: false, mayClaim: false });
    const f = wish.wishesFor(s, FAMILY).find((x) => x.id === w.id)!;
    expect(f).toMatchObject({ taken: false, mine: true });
    // No view anywhere names who claimed it.
    for (const viewer of [ELDER, GUARDIAN]) {
      const json = JSON.stringify(wish.wishesFor(s, viewer));
      expect(json).not.toContain(FAMILY);
      expect(json).not.toContain("Family member");
      expect(json).not.toMatch(/claimedBy|claimedAt/);
    }
  });

  it("Elder never sees who claimed a wish, or that it was claimed, in her list or her Privacy Center log", () => {
    const s = noon();
    const e = wish.wishesFor(s, ELDER).find((x) => x.id === "wish-demo-1")!;
    expect(e).toMatchObject({ taken: false, mine: false, mayClaim: false });
    const w = wish.addWish(s, ELDER, "wish", "A warm hat")!;
    wish.claimWish(s, FAMILY, w.id);
    const line = lastAudit(s);
    expect(line.resource).toContain(wish.GIFT_TAG);
    expect(auditLineVisible(s, ELDER, line.resource)).toBe(false);
    expect(auditLineVisible(s, GUARDIAN, line.resource)).toBe(false);
    // Elder gets no alert about a claim.
    expect(alertsFor(s, "elder").some((a) => /claim|getting/i.test(a.detail))).toBe(false);
  });

  it("only the claimer can let a wish go", () => {
    const s = noon();
    expect(wish.unclaimWish(s, GUARDIAN, "wish-demo-1")).toBe(false);
    expect(wish.unclaimWish(s, FAMILY, "wish-demo-1")).toBe(true);
    expect(wish.wishesFor(s, GUARDIAN).find((x) => x.id === "wish-demo-1")!.mayClaim).toBe(true);
  });
});

/* ---------------- CC-370: Guardian suggests a safety item ---------------- */

describe("CC-370: Guardian suggests a safety-minded item", () => {
  it("shows to Elder as Suggested by Guardian with Accept and No thanks, and waits out of family's sight", () => {
    const s = noon();
    const w = wish.suggestWish(s, GUARDIAN, "A grab bar by the bath")!;
    expect(w.suggested).toBe(true);
    const e = wish.wishesFor(s, ELDER).find((x) => x.id === w.id)!;
    expect(e).toMatchObject({ suggested: true, waiting: true, mayAnswer: true });
    expect(wish.wishesFor(s, FAMILY).some((x) => x.id === w.id)).toBe(false);
    expect(alertsFor(s, "elder").some((a) => a.detail.includes("Guardian suggested"))).toBe(true);
    expect(wish.suggestWish(s, FAMILY, "A night light")).toBeNull();
  });

  it("Accept puts it on the list for everyone to claim", () => {
    const s = noon();
    expect(wish.answerSuggestion(s, ELDER, "wish-demo-4", true)).toBe(true);
    const f = wish.wishesFor(s, FAMILY).find((x) => x.id === "wish-demo-4")!;
    expect(f).toMatchObject({ suggested: false, waiting: false, mayClaim: true });
  });

  it("No thanks removes it, and Guardian sees only a neutral note", () => {
    const s = noon();
    expect(wish.answerSuggestion(s, GUARDIAN, "wish-demo-4", false)).toBe(false);
    expect(wish.answerSuggestion(s, ELDER, "wish-demo-4", false)).toBe(true);
    expect(lastAudit(s).action).toBe("declined");
    expect(wish.wishesFor(s, ELDER).some((x) => x.id === "wish-demo-4")).toBe(false);
    expect(wish.wishesFor(s, GUARDIAN).some((x) => x.id === "wish-demo-4")).toBe(false);
    const note = alertsFor(s, "guardian").find((a) => a.key === "wish-declined-wish-demo-4")!;
    expect(note.detail).toContain(wish.DECLINED_NOTE);
    expect(note.detail).not.toMatch(/why|because|reason|reject|refus/i);
    expect(wish.declinedFor(s, GUARDIAN).map((d) => d.id)).toEqual(["wish-demo-4"]);
    expect(wish.declinedFor(s, FAMILY)).toEqual([]);
  });
});

/* ---------------- CC-372: conversation starters ---------------- */

describe("CC-372: conversation starters before a visit or first shift", () => {
  it("a caregiver on shift today gets starters only from sections shared with her, and the fixed tip", () => {
    const s = noon();
    s.shifts = [{ id: "sh", caregiverId: CAREGIVER, days: [new Date(`${todayOf(s)}T12:00:00`).getDay()], start: "08:00", end: "14:00", accepted: true }];
    const r = starters.startersFor(s, CAREGIVER)!;
    expect(r.tip).toBe("Speak slowly, one idea at a time.");
    expect(r.starters.map((x) => x.id)).toEqual(["ls-demo-1"]); // ls-demo-2 waits for Elder, so it's left out
    expect(r.starters[0].text).toContain("growing up by the sea");
  });

  it("shows at most three, and none when no section is shared with that person", () => {
    const s = noon();
    s.lifeStory = Array.from({ length: 5 }, (_, i) => ({ id: `ls-${i}`, title: `Story ${i}`, text: "Words", by: ELDER, at: `2026-01-0${i + 1}T10:00:00.000Z`, approvedAt: `2026-01-0${i + 1}T10:00:00.000Z`, sharedWith: [FAMILY] }));
    s.familyVisits = [...(s.familyVisits ?? []), { id: "v-today", by: FAMILY, date: todayOf(s), start: "15:00", end: "16:00", at: clock(s).toISOString() }];
    expect(starters.startersFor(s, FAMILY)!.starters).toHaveLength(starters.MAX);
    // Guardian visits today too, but nothing is shared with her: no starters at all.
    s.familyVisits.push({ id: "v-g", by: GUARDIAN, date: todayOf(s), start: "17:00", end: "18:00", at: clock(s).toISOString() });
    expect(starters.startersFor(s, GUARDIAN)).toBeNull();
  });

  it("shows nothing on a day with no visit or shift", () => {
    const s = noon();
    s.shifts = [];
    s.visits = [];
    s.rota = undefined;
    expect(starters.startersFor(s, CAREGIVER)).toBeNull();
    expect(starters.startersFor(s, FAMILY)).toBeNull();
  });
});

/* ---------------- CC-396, CC-397: our year together ---------------- */

describe("CC-396: Our year together", () => {
  it("opens in December, with counts of visits, requests claimed and thanks sent", () => {
    const s = noon();
    toMonth(s, 12);
    expect(recap.recapOpen(s)).toBe(true);
    const c = recap.yearCounts(s);
    const year = String(clock(s).getFullYear());
    expect(c.visits).toBe((s.familyVisits ?? []).filter((v) => !v.removedAt && v.date.startsWith(year) && v.date <= todayOf(s)).length);
    expect(c.claimed).toBe(s.help.filter((h) => (h.status === "claimed" || h.status === "done") && h.claimedAt?.startsWith(year)).length);
    expect(c.thanks).toBe((s.thanks ?? []).filter((t) => t.at.startsWith(year)).length);
    expect(recap.recapFor(s, CAREGIVER)?.open).toBe(true);
    toMonth(s, 7);
    expect(recap.recapOpen(s)).toBe(false);
  });

  it("never reads health data", () => {
    const s = noon();
    toMonth(s, 12);
    const trap = { ...s } as State;
    for (const k of ["meds", "doses", "vitals", "dailyLogs", "checkins", "notes", "health", "supply", "appointments", "wellbeing", "visitCheckins", "medHistory"]) {
      Object.defineProperty(trap, k, { get: () => { throw new Error(`read ${k}`); } });
    }
    expect(() => recap.yearCounts(trap)).not.toThrow();
  });

  it("has no ranking: no names, no per-person counts", () => {
    const s = noon();
    toMonth(s, 12);
    const lines = recap.recapLines(recap.yearCounts(s));
    expect(lines.map((l) => l.key)).toEqual(["visits", "claimed", "thanks"]);
    const json = JSON.stringify(recap.recapFor(s, GUARDIAN));
    for (const id of [ELDER, GUARDIAN, FAMILY, CAREGIVER]) expect(json).not.toContain(id);
    expect(json).not.toMatch(/most|top|rank|best/i);
  });
});

describe("CC-397: Elder's message on the recap", () => {
  it("Elder adds a message and it shows for members; others can't write it", () => {
    const s = noon();
    toMonth(s, 12);
    expect(recap.setYearNote(s, GUARDIAN, "Hello")).toBe(false);
    expect(recap.setYearNote(s, ELDER, "Thank you all for a lovely year.")).toBe(true);
    expect(recap.recapFor(s, FAMILY)!.message!.text).toBe("Thank you all for a lovely year.");
    expect(recap.recapFor(s, GUARDIAN)!.mayWrite).toBe(false);
    expect(recap.setYearNote(s, ELDER, "x".repeat(recap.MESSAGE_MAX + 1))).toBe(false);
  });

  it("skipped: no message, nothing to show", () => {
    const s = noon();
    toMonth(s, 12);
    expect(recap.recapFor(s, FAMILY)!.message).toBeNull();
    recap.setYearNote(s, ELDER, "Hi");
    recap.setYearNote(s, ELDER, "");
    expect(recap.recapFor(s, FAMILY)!.message).toBeNull();
  });
});

/* ---------------- CC-448: reading speed and voice ---------------- */

describe("CC-448: Elder's reading speed and voice", () => {
  afterEach(() => { setReadPrefs(null); vi.unstubAllGlobals(); });

  it("stores the speed and the voice's name in Elder's settings; only Elder changes it", () => {
    const s = noon();
    expect(voice.speedOf(s)).toBe("normal");
    expect(voice.setReadVoice(s, GUARDIAN, "slow")).toBe(false);
    expect(voice.setReadVoice(s, ELDER, "slow", "Demo Voice")).toBe(true);
    expect(s.settings.voice).toEqual({ rate: "slow", name: "Demo Voice" });
    expect(voice.readPrefsOf(s)).toEqual({ rate: voice.rateOf("slow"), voice: "Demo Voice" });
    expect(voice.SPEEDS.map((x) => x.label)).toEqual(["Slow", "Normal", "Fast"]);
    expect(voice.rateOf("slow")).toBeLessThan(voice.rateOf("normal"));
    expect(voice.rateOf("fast")).toBeGreaterThan(voice.rateOf("normal"));
  });

  it("Read aloud and Try it use the browser's own voices at the chosen rate", () => {
    const spoken: { rate: number; voice?: { name: string } }[] = [];
    class Utter { text: string; rate = 1; voice?: { name: string }; onend?: () => void; onerror?: () => void; constructor(t: string) { this.text = t; } }
    vi.stubGlobal("SpeechSynthesisUtterance", Utter);
    vi.stubGlobal("window", { speechSynthesis: { cancel: () => undefined, speak: (u: Utter) => spoken.push(u), getVoices: () => [{ name: "Demo Voice", lang: "en-US" }] } });
    setReadPrefs({ rate: voice.rateOf("fast"), voice: "Demo Voice" });
    speak("Hello");
    expect(spoken[0].rate).toBe(voice.rateOf("fast"));
    expect(spoken[0].voice?.name).toBe("Demo Voice");
    speak(voice.SAMPLE, undefined, { rate: voice.rateOf("slow") });
    expect(spoken[1].rate).toBe(voice.rateOf("slow"));
  });
});

/* ---------------- CC-449: clash with Elder's appointment ---------------- */

describe("CC-449: a new plan that clashes with Elder's appointment", () => {
  const withAppt = (priv = false) => {
    const s = noon();
    const date = day(s, 3);
    // The demo's own appointments move with the real calendar; clear that day so only the test's appointment can clash.
    s.appointments = s.appointments.filter((a) => a.date !== date);
    s.appointments.push({ id: "appt-test", date, time: "10:00", durationMin: 30, kind: "doctor", title: "Eye check", provider: "Eye doctor", location: "Clinic", medIds: [], status: "scheduled", createdBy: GUARDIAN, ...(priv ? { elderPrivate: true } : {}) });
    return { s, date };
  };

  it("warns calmly and names the clash before saving", () => {
    const { s, date } = withAppt();
    const found = clash.clashesFor(s, FAMILY, { date, start: "10:30", end: "12:00" });
    expect(found.map((c) => c.id)).toEqual(["appt-test"]);
    expect(found[0].label).toContain("Eye check");
    expect(clash.clashWarning(found)).toContain("Eye check");
    expect(clash.clashesFor(s, FAMILY, { date, start: "14:00", end: "15:00" })).toEqual([]);
  });

  it("Save anyway keeps both, and the plan marks the clash", () => {
    const { s, date } = withAppt();
    const saved = addVisit(s, FAMILY, { date, start: "10:30", end: "12:00" })!;
    expect(saved).not.toBeNull();
    expect(s.appointments.some((a) => a.id === "appt-test")).toBe(true);
    expect(planDays(s, FAMILY).find((d) => d.date === date)!.visits.some((v) => v.id === saved.visit.id)).toBe(true);
    expect(clash.clashesFor(s, FAMILY, saved.visit)).toHaveLength(1);
  });

  it("an appointment the planner can't see shows only as Busy", () => {
    const { s, date } = withAppt(true);
    const found = clash.clashesFor(s, FAMILY, { date, start: "10:30", end: "12:00" });
    expect(found).toEqual([{ id: "appt-test", label: "Busy" }]);
    const w = clash.clashWarning(found)!;
    expect(w).not.toContain("Eye check");
    expect(w).not.toContain("10");
    expect(w.toLowerCase()).toContain("busy");
    // Elder herself sees her own appointment by name.
    expect(clash.clashesFor(s, ELDER, { date, start: "10:30", end: "12:00" })[0].label).toContain("Eye check");
  });
});

/* ---------------- CC-450: quiet day each week ---------------- */

describe("CC-450: Elder's quiet day each week", () => {
  const saturdayAhead = (s: State) => { for (let i = 1; i <= 7; i++) { const d = day(s, i); if (new Date(`${d}T12:00:00`).getDay() === 6) return d; } return day(s, 1); };

  it("planning on the quiet day suggests the nearest open day", () => {
    const s = noon();
    expect(quiet.quietWeekdays(s)).toEqual([6]);
    const sat = saturdayAhead(s);
    expect(quiet.isQuietWeekday(s, sat)).toBe(true);
    const hint = clash.quietHint(s, sat)!;
    expect(hint.suggest).not.toBeNull();
    expect(quiet.isQuietWeekday(s, hint.suggest!)).toBe(false);
    expect(Math.abs(new Date(hint.suggest!).getTime() - new Date(sat).getTime())).toBe(86_400_000);
    // Sprint 58: today itself can be a Saturday (a quiet weekday), so check the first day this week that isn't one.
    const plain = [0, 1, 2].map((n) => day(s, n)).find((d) => !quiet.isQuietWeekday(s, d))!;
    expect(clash.quietHint(s, plain)).toBeNull();
  });

  it("picking it anyway saves the visit and marks it Quiet day; nothing is blocked", () => {
    const s = noon();
    const sat = saturdayAhead(s);
    const saved = addVisit(s, GUARDIAN, { date: sat, start: "11:00", end: "12:00" });
    expect(saved).not.toBeNull();
    expect(liveVisits(s).some((v) => v.id === saved!.visit.id)).toBe(true);
    expect(clash.QUIET_CHIP).toBe("Quiet day");
  });

  it("only Elder sets her quiet weekday, with no reason", () => {
    const s = noon();
    expect(quiet.setQuietWeekday(s, GUARDIAN, 2, true)).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
    expect(quiet.setQuietWeekday(s, ELDER, 2, true)).toBe(true);
    expect(s.quietWeekdays).toEqual([2, 6]);
    expect(quiet.setQuietWeekday(s, ELDER, 6, false)).toBe(true);
    expect(s.quietWeekdays).toEqual([2]);
    expect(quiet.setQuietWeekday.length).toBe(4);
  });
});

/* ---------------- CC-472: a message on the countdown ---------------- */

describe("CC-472: visitor adds a short message to the countdown", () => {
  it("shows the visitor's plain message on Elder's countdown", () => {
    const s = noon();
    const v = nextVisit(s)!;
    expect(v.id).toBe("visit-family");
    expect(vm.messageFor(s, v.id)!.text).toBe("Bringing the photo album");
    expect(vm.setVisitMessage(s, FAMILY, "visit-family", "<b>Bringing</b> the cards")).toBe(true);
    expect(vm.messageFor(s, "visit-family")!.text).toBe("Bringing the cards");
    expect(vm.setVisitMessage(s, FAMILY, "visit-family", "x".repeat(vm.TEXT_MAX + 1))).toBe(false);
  });

  it("only the person who planned the visit writes it", () => {
    const s = noon();
    expect(vm.setVisitMessage(s, GUARDIAN, "visit-family", "Hello")).toBe(false);
    expect(lastAudit(s).action).toBe("denied");
  });

  it("Hide message stops it showing, and the visit stays", () => {
    const s = noon();
    const m = vm.messageFor(s, "visit-family")!;
    expect(vm.hideVisitMessage(s, FAMILY, m.id)).toBe(false);
    expect(vm.hideVisitMessage(s, ELDER, m.id)).toBe(true);
    expect(vm.messageFor(s, "visit-family")).toBeUndefined();
    expect(liveVisits(s).some((v) => v.id === "visit-family")).toBe(true);
  });
});

/* ---------------- CC-487, CC-488: photo of the day ---------------- */

describe("CC-487: family shares a photo of the day", () => {
  it("shows on Elder's home for that Pacific day, with a plain caption up to 80", () => {
    const s = noon();
    expect(photo.todaysPhotos(s).map((p) => p.id)).toEqual(["dp-demo-2"]);
    const p = photo.sharePhoto(s, GUARDIAN, "couple", "<i>Our</i> garden in spring")!;
    expect(p.caption).toBe("Our garden in spring");
    expect(p.day).toBe(todayOf(s));
    expect(photo.todaysPhotos(s).map((x) => x.id)).toEqual(["dp-demo-2", p.id]); // more than one: Elder steps through them
    expect(photo.sharePhoto(s, FAMILY, "family", "x".repeat(photo.CAPTION_MAX + 1))).toBeNull();
    shiftDays(s, 1);
    expect(photo.todaysPhotos(s)).toEqual([]);
  });

  it("uses only stock photos that ship with the app, and Elder or a caregiver can't share", () => {
    const s = noon();
    expect(photo.sharePhoto(s, FAMILY, "upload" as never, "Hi")).toBeNull();
    expect(photo.sharePhoto(s, ELDER, "family", "Hi")).toBeNull();
    expect(photo.sharePhoto(s, CAREGIVER, "family", "Hi")).toBeNull();
    for (const k of photo.STOCK) expect(photo.photoSrc({ photo: k })).toMatch(/^\/photos\/[a-zA-Z]+\.jpg$/);
  });
});

describe("CC-488: Elder hides or keeps a photo", () => {
  it("Hide takes it off her home, and the sender isn't told", () => {
    const s = noon();
    const before = s.alerts.length;
    const sentBefore = JSON.stringify(photo.sentBy(s, FAMILY));
    expect(photo.hidePhoto(s, FAMILY, "dp-demo-2")).toBe(false);
    expect(photo.hidePhoto(s, ELDER, "dp-demo-2")).toBe(true);
    expect(photo.todaysPhotos(s)).toEqual([]);
    expect(s.alerts.length).toBe(before);
    expect(JSON.stringify(photo.sentBy(s, FAMILY))).toBe(sentBefore);
    expect(JSON.stringify(photo.sentBy(s, FAMILY))).not.toContain("hidden");
  });

  it("Keep moves it to Favourites", () => {
    const s = noon();
    expect(photo.keepPhoto(s, ELDER, "dp-demo-2")).toBe(true);
    expect(photo.todaysPhotos(s)).toEqual([]);
    expect(photo.favourites(s).map((p) => p.id)).toEqual(["dp-demo-2", "dp-demo-1"]);
  });
});

/* ---------------- CC-522, CC-523: Not today ---------------- */

describe("CC-522: Elder says Not today for visits", () => {
  it("holds visits for today or tomorrow without cancelling or deleting them, and restores them", () => {
    const s = noon();
    const tomorrow = day(s, 1);
    addVisit(s, FAMILY, { date: tomorrow, start: "15:00", end: "16:00" });
    const count = (s.familyVisits ?? []).length;
    expect(nt.setNotToday(s, ELDER, tomorrow)).not.toBeNull();
    expect(nt.heldOn(s, tomorrow)).toBeDefined();
    expect((s.familyVisits ?? []).length).toBe(count);
    expect(liveVisits(s).filter((v) => v.date === tomorrow)).toHaveLength(1);
    expect(nt.visitHeld(s, { date: tomorrow })).toBe(true);
    expect(nt.undoNotToday(s, ELDER, tomorrow)).toBe(true);
    expect(nt.heldOn(s, tomorrow)).toBeUndefined();
    expect(liveVisits(s).filter((v) => v.date === tomorrow)).toHaveLength(1);
  });

  it("only Elder, only today or tomorrow, and never a reason", () => {
    const s = noon();
    expect(nt.setNotToday(s, GUARDIAN, todayOf(s))).toBeNull();
    expect(lastAudit(s).action).toBe("denied");
    expect(nt.setNotToday(s, ELDER, day(s, 2))).toBeNull();
    const h = nt.setNotToday(s, ELDER, todayOf(s))!;
    expect(Object.keys(h).sort()).toEqual(["at", "date", "id", "noted"]);
    expect(nt.setNotToday.length).toBe(3);
  });

  it("the countdown skips a held day", () => {
    const s = noon();
    const tomorrow = day(s, 1);
    addVisit(s, FAMILY, { date: tomorrow, start: "15:00", end: "16:00" });
    const id = nextVisit(s)!.id;
    nt.setNotToday(s, ELDER, tomorrow);
    expect(nextVisit(s)!.id).not.toBe(id);
  });

  it("on a held day, medicine reminders and Please call me still work", () => {
    const plain = noon();
    const held = noon();
    for (const s of [plain, held]) s.doses = s.doses.filter((d) => d.date !== todayOf(s));
    expect(nt.setNotToday(held, ELDER, todayOf(held))).not.toBeNull();
    evaluate(plain);
    evaluate(held);
    const reminders = (s: State) => s.alerts.filter((a) => a.title === "You have a reminder from Circle Care").length;
    expect(reminders(held)).toBeGreaterThan(0);
    expect(reminders(held)).toBe(reminders(plain));
    expect(requestCall(held, ELDER, FAMILY)).not.toBeNull();
    expect(held.alerts.some((a) => a.to.includes("family") && /call/i.test(a.title + a.detail))).toBe(true);
  });
});

describe("CC-523: planned visitors get one calm note", () => {
  const heldScene = () => {
    const s = noon();
    const tomorrow = day(s, 1);
    addVisit(s, FAMILY, { date: tomorrow, start: "15:00", end: "16:00" });
    return { s, tomorrow };
  };
  const calm = (s: State) => s.alerts.filter((a) => a.key?.startsWith(`${CALM_PREFIX}not-today`));

  it("sends one calm note with no reason, offering Send a message and Call, and deletes no visit", () => {
    const { s, tomorrow } = heldScene();
    nt.setNotToday(s, ELDER, tomorrow);
    const notes = calm(s);
    expect(notes).toHaveLength(1);
    expect(notes[0].to).toEqual(["family"]);
    expect(notes[0].severity).toBe("info");
    expect(notes[0].urgent).toBeFalsy();
    expect(notes[0].detail).toContain("Elder would like a quiet day");
    expect(notes[0].detail).toContain("send a message or call");
    expect(notes[0].detail).not.toMatch(/because|reason|sick|ill|tired|unwell/i);
    const held = nt.heldVisitsFor(s, FAMILY);
    expect(held).toHaveLength(1);
    expect(held[0].phone).not.toBe("");
    expect(liveVisits(s).some((v) => v.date === tomorrow)).toBe(true);
  });

  it("a second toggle sends nothing new", () => {
    const { s, tomorrow } = heldScene();
    nt.setNotToday(s, ELDER, tomorrow);
    nt.setNotToday(s, ELDER, tomorrow);
    nt.undoNotToday(s, ELDER, tomorrow);
    nt.setNotToday(s, ELDER, tomorrow);
    expect(calm(s)).toHaveLength(1);
    expect((s.notToday ?? []).filter((h) => h.date === tomorrow)).toHaveLength(1);
  });

  it("waits in quiet hours and goes out when they end", () => {
    const s = at(seed(), "22:30");
    const tomorrow = day(s, 1);
    addVisit(s, FAMILY, { date: tomorrow, start: "15:00", end: "16:00" });
    nt.setNotToday(s, ELDER, tomorrow);
    expect(calm(s)[0].held).toContain("family");
    at(s, "08:00");
    shiftDays(s, 0);
    evaluate(s);
    // Quiet hours ended: the calm note is no longer held for family.
    const n = s.alerts.find((a) => a.key === calm(s)[0].key)!;
    expect(n.held ?? []).not.toContain("family");
  });
});

/* ---------------- CC-532, CC-533: dates to remember ---------------- */

describe("CC-532: dates to remember", () => {
  it("keeps a name, day, month and kind, never a year", () => {
    const s = noon();
    const d = dates.addDate(s, FAMILY, { name: "Cousin Ada", day: 9, month: 3, kind: "birthday", year: 1950 } as never)!;
    expect(Object.keys(d).sort()).toEqual(["at", "by", "day", "id", "kind", "month", "name"]);
    expect(JSON.stringify(s.datesToRemember)).not.toContain("1950");
    expect(dates.dateProblem({ name: "X", day: 31, month: 4, kind: "other" })).not.toBeNull();
    expect(dates.dateProblem({ name: "X", day: 29, month: 2, kind: "other" })).toBeNull();
    expect(dates.addDate(s, CAREGIVER, { name: "X", day: 1, month: 1, kind: "other" })).toBeNull();
  });

  it("lists in calendar order from today (Pacific), wrapping into next year", () => {
    const s = noon();
    const list = dates.datesFor(s, CAREGIVER);
    expect(list[0].id).toBe("rd-demo-1"); // three days away
    expect(list[0].next.days).toBe(3);
    for (let i = 1; i < list.length; i++) expect(list[i].next.days).toBeGreaterThanOrEqual(list[i - 1].next.days);
    const y = dates.addDate(s, ELDER, { name: "Yesterday's", ...(() => { const d = addDays(new Date(`${todayOf(s)}T12:00:00`), -1); return { day: d.getDate(), month: d.getMonth() + 1 }; })(), kind: "other" })!;
    expect(dates.datesFor(s, ELDER).at(-1)!.id).toBe(y.id);
  });
});

describe("CC-533: a calm note 3 days before", () => {
  it("is off by default, so no one gets a note", () => {
    const s = noon();
    expect(s.members.some((m) => m.datesNote)).toBe(false);
    dates.runDateNotes(s);
    expect(s.alerts.some((a) => a.key?.startsWith(`${CALM_PREFIX}date-`))).toBe(false);
  });

  it("members who turned it on get one in-app note through the calm queue, never urgent", () => {
    const s = noon();
    expect(dates.setDatesNote(s, FAMILY, true)).toBe(true);
    evaluate(s);
    evaluate(s);
    const notes = s.alerts.filter((a) => a.key?.startsWith(`${CALM_PREFIX}date-rd-demo-1`));
    expect(notes).toHaveLength(1);
    expect(notes[0].to).toEqual(["family"]);
    expect(notes[0].urgent).toBeFalsy();
    expect(notes[0].detail).toBe("Aunt June's birthday is in 3 days, on " + dates.dayMonth(s.datesToRemember![0]) + ".");
    expect(notes[0].detail).not.toMatch(/\d{4}|turns|age/);
  });

  it("in quiet hours it waits until they end", () => {
    const s = at(seed(), "23:00");
    dates.setDatesNote(s, GUARDIAN, true);
    dates.setDatesNote(s, FAMILY, true);
    evaluate(s);
    const n = s.alerts.find((a) => a.key?.startsWith(`${CALM_PREFIX}date-rd-demo-1`))!;
    expect(n.held).toEqual(expect.arrayContaining(["family", "guardian"]));
  });
});
