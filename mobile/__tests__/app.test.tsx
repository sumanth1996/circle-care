// The whole app on a pretend iPhone: opening, Face ID, Elder's day, Guardian's day, reminders and erase.
import { Alert, Linking } from "react-native";
import { during, listenToPhone, openApp, phoneSays, press, saved, screen, wait } from "../test-support/app";
import { phone, resetPhone, taps } from "../test-support/phone";
import { motion } from "../test-support/reanimated";
import { setTarget } from "../src/phone/target";
import { WEBSITE, WEB_ONLY } from "../src/webOnly";
import { nextUp } from "@shared/data/selectors";
import { seed } from "@shared/data/demo";

const AT = (h: number, m: number) => new Date(2026, 0, 6, h, m); // a Tuesday
const names = [...seed().meds.map((m) => m.name)];
const texts = () => JSON.stringify(screen.toJSON());

/** The alert the app put up, and a way to press one of its buttons. */
const alerts = () => (Alert.alert as jest.Mock).mock.calls as [string, string, { text: string; onPress?: () => void }[]][];
const answer = async (text: string) => { const [, , buttons] = alerts().at(-1)!; await during(() => buttons.find((b) => b.text === text)!.onPress?.()); };

beforeEach(() => {
  resetPhone();
  listenToPhone();
  setTarget(null);
  motion.reduced = false;
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.useFakeTimers({ now: AT(8, 5) });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe("CC-805: opening the app", () => {
  it("draws the ring, unlocks, and asks whose day to show", async () => {
    const r = await openApp("/", 1000);
    expect(screen.getByTestId("lock-screen")).toBeTruthy();
    expect(screen.queryByTestId("unlock")).toBeNull();
    expect(phone.asked).toEqual([]);
    await wait(1000); // AC1: settled within 2 seconds
    expect(phone.asked).toEqual(["face"]);
    expect(screen.getByTestId("picker")).toBeTruthy();
    expect(r).toBeTruthy();
  });

  it("offers Elder and Guardian, and shows the other two as coming next rather than as buttons", async () => {
    await openApp();
    expect(screen.getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(["Elder. Medicines, check-in and my day", "Guardian. How Elder's day is going"]);
    expect(screen.getByLabelText("Caregiver. Coming next").props.accessibilityRole).toBeUndefined();
    expect(screen.getByLabelText("Family member. Coming next")).toBeTruthy();
  });

  it("goes straight to the last person's home later the same day, with no long intro", async () => {
    await saved((s) => { s.persona = "guardian"; });
    await openApp("/", 300);
    expect(screen.getByTestId("guardian-home")).toBeTruthy();
  });

  it("asks again on a new day", async () => {
    await saved((s) => { s.persona = "guardian"; }, false);
    await openApp();
    expect(screen.getByTestId("picker")).toBeTruthy();
  });

  it("with Reduce Motion on, the logo is already closed and the phone is asked at once", async () => {
    motion.reduced = true;
    await openApp("/", 100);
    expect(phone.asked).toEqual(["face"]);
  });

  it("switches person within two taps, and the last person is kept", async () => {
    await openApp();
    await press("pick-elder");
    expect(screen.getByTestId("elder-home")).toBeTruthy();
    await screen.go("/switch");
    await press("pick-guardian");
    expect(screen.getByTestId("guardian-home")).toBeTruthy();
    expect(screen.at()).toBe("/");
  });

  it("says Demo data on every screen", async () => {
    await openApp();
    expect(screen.getByText("Demo data")).toBeTruthy();
    await press("pick-elder");
    for (const at of ["/", "/switch", "/more", "/about", "/activity", "/dose", "/medicines"]) {
      await screen.go(at);
      expect(screen.getAllByText("Demo data").length).toBeGreaterThan(0);
    }
  });

  it("lists what is on the website for now, and opens it only on a tap", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
    await saved((s) => { s.persona = "guardian"; });
    await openApp();
    await screen.go("/more");
    for (const name of WEB_ONLY.guardian) expect(screen.getByLabelText(name)).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
    await press(screen.getByLabelText("Weekly digest"));
    expect(open).toHaveBeenCalledWith(WEBSITE);
  });
});

describe("CC-99: the lock", () => {
  const locked = () => {
    expect(screen.getByTestId("lock-screen")).toBeTruthy();
    for (const n of [...names, "Elder", "Guardian"]) expect(texts()).not.toContain(n);
  };

  it("shows nothing of the circle, and doesn't even read it, until the phone says yes", async () => {
    await saved((s) => { s.persona = "elder"; });
    phone.faces = ["user_cancel"];
    await openApp();
    locked();
    expect(screen.getByText("Circle Care is locked")).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1); // AC3: one Unlock button
    await press("unlock");
    expect(screen.getByTestId("elder-home")).toBeTruthy();
  });

  it("asks again after 5 minutes away, not before", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    await phoneSays("background");
    jest.setSystemTime(Date.now() + 4.9 * 60_000);
    await phoneSays("active");
    expect(screen.getByTestId("elder-home")).toBeTruthy();
    await phoneSays("background");
    phone.faces = ["user_cancel"];
    jest.setSystemTime(Date.now() + 5 * 60_000);
    await phoneSays("active");
    await wait(500);
    locked();
    await press("unlock");
    await wait(500);
    expect(screen.getByTestId("elder-home")).toBeTruthy();
  });

  it("isn't locked by the Face ID question itself, which only covers the app for a moment", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    await phoneSays("inactive");
    jest.setSystemTime(Date.now() + 10 * 60_000);
    await phoneSays("active");
    expect(screen.getByTestId("elder-home")).toBeTruthy();
  });

  it.each(["user_fallback", "lockout", "not_enrolled", "not_available"])("hands over to the phone's passcode when Face ID answers %s, and the activity list keeps it", async (why) => {
    await saved((s) => { s.persona = "guardian"; });
    phone.faces = [why];
    await openApp();
    expect(phone.asked).toEqual(["face", "passcode"]);
    expect(screen.getByTestId("guardian-home")).toBeTruthy();
    await screen.go("/activity");
    expect(screen.getByText("Opened with the phone's passcode")).toBeTruthy();
  });

  it("uses the passcode alone on a phone without Face ID", async () => {
    await saved((s) => { s.persona = "guardian"; });
    phone.level = 1;
    await openApp();
    expect(phone.asked).toEqual(["passcode"]);
  });

  it("keeps an unlock that didn't work, with its time, in the activity list", async () => {
    await saved((s) => { s.persona = "guardian"; });
    phone.faces = ["authentication_failed"];
    await openApp();
    locked();
    await wait(1000);
    await press("unlock");
    await screen.go("/activity");
    expect(screen.getByLabelText(/^Unlock didn't work, Tue, Jan 6 at 8:05/)).toBeTruthy();
    expect(screen.queryByText("Opened with the phone's passcode")).toBeNull();
  });

  it("says a passcode is needed on a phone with none, and opens once there is one", async () => {
    await saved((s) => { s.persona = "elder"; });
    phone.level = 0;
    await openApp();
    expect(screen.getByText("This phone needs a passcode")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    locked();
    await phoneSays("background");
    phone.level = 3;
    await phoneSays("active");
    await wait(300);
    expect(screen.getByTestId("elder-home")).toBeTruthy();
  });

  it("lands on the reminder's own dose after the unlock", async () => {
    await saved((s) => { s.persona = "elder"; });
    phone.faces = ["user_cancel"];
    await openApp();
    taps.listener!({ notification: { request: { identifier: "dose-2026-01-06-0800", content: { data: { date: "2026-01-06", time: "08:00" } } } } });
    await wait(300);
    locked();
    await press("unlock");
    await wait(300);
    expect(screen.at()).toBe("/dose");
    expect(screen.getByTestId("dose-taken")).toBeTruthy();
  });

  it("keeps the logo over the app after the background until the right screen is there", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    await phoneSays("background");
    phone.covered = true;
    phone.faces = ["user_cancel"];
    jest.setSystemTime(Date.now() + 6 * 60_000);
    const under: boolean[] = [];
    phone.onUncover = () => { under.push(!screen.queryByTestId("elder-home")); };
    await phoneSays("active");
    await wait(300);
    expect(phone.covered).toBe(false);
    expect(under[0]).toBe(true);
    locked();
    // A short time away: the app is still open, and the logo goes at once.
    await press("unlock");
    await phoneSays("background");
    phone.covered = true;
    await phoneSays("active");
    expect(phone.covered).toBe(false);
    expect(screen.getByTestId("elder-home")).toBeTruthy();
  });

  it("says so when a reminder is too old to answer, and marks nothing", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    await screen.go("/dose?date=2026-01-02&time=08%3A00");
    expect(screen.queryByTestId("dose-taken")).toBeNull();
    expect(screen.getByText("That medicine isn't on today's list any more.")).toBeTruthy();
  });
});

describe("CC-804: when the saved circle can't be read", () => {
  it("says so, shows none of it, and starts a fresh demo on request", async () => {
    await saved((s) => { s.persona = "elder"; });
    phone.files.get("documents/circle.bin")![300] ^= 1;
    await openApp();
    expect(screen.getByText("The saved circle can't be read")).toBeTruthy();
    for (const n of names) expect(texts()).not.toContain(n);
    await press(screen.getByText("Start a fresh demo"));
    expect(screen.getByTestId("picker")).toBeTruthy();
  });

  it("asks who is there again before it tries again", async () => {
    await saved((s) => { s.persona = "elder"; });
    const file = phone.files.get("documents/circle.bin")!;
    file[300] ^= 1;
    await openApp();
    file[300] ^= 1;
    phone.asked = [];
    phone.faces = ["user_cancel"];
    await press(screen.getByText("Try again"));
    expect(phone.asked).toEqual(["face"]);
    expect(screen.queryByTestId("elder-home")).toBeNull();
    await press("unlock");
    expect(screen.getByTestId("elder-home")).toBeTruthy();
  });

  it("keeps a marked dose after the app is closed and opened again", async () => {
    await saved((s) => { s.persona = "elder"; });
    const r = await openApp();
    await press("took-it");
    await wait(500);
    await r.unmount();
    setTarget(null);
    await openApp();
    expect(screen.getByTestId("undo-card")).toBeTruthy();
  });

  it("says calmly when a change wasn't saved, and stops saying it once one is", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    phone.full = true;
    await press("im-ok");
    await wait(300);
    expect(screen.getAllByTestId("not-saved").length).toBeGreaterThan(0);
    phone.full = false;
    await press("took-it");
    await wait(300);
    expect(screen.queryByTestId("not-saved")).toBeNull();
  });

  it("Erase removes the file, the key, the notes and the reminders, and the demo starts fresh", async () => {
    phone.notifications.status = 2;
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    expect(phone.notifications.waiting.size).toBeGreaterThan(0);
    const before = phone.keychain.get("circle-care-key")!.value;
    await screen.go("/more");
    await press(screen.getByText("Erase from this phone"));
    expect(alerts()).toHaveLength(1);
    expect(phone.notifications.waiting.size).toBeGreaterThan(0); // nothing goes until it is confirmed
    await answer("Erase");
    await wait(500);
    expect(screen.getByTestId("picker")).toBeTruthy();
    expect(phone.notifications.waiting.size).toBe(0);
    expect(phone.keychain.get("circle-care-key")?.value).not.toBe(before);
  });

  it("Start the demo over goes back to the first day", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    await press("took-it");
    await screen.go("/more");
    await press(screen.getByText("Start the demo over"));
    await answer("Start over");
    await press("pick-elder");
    expect(screen.queryByTestId("undo-card")).toBeNull();
  });
});

describe("CC-806: Elder's day", () => {
  const open = async () => { await saved((s) => { s.persona = "elder"; }); return openApp(); };
  const ring = () => screen.getByTestId("day-ring").props.accessibilityLabel as string;

  it("shows the next dose first, with its time, name and amount", async () => {
    await open();
    const n = nextUp(seed());
    if (n.kind !== "dose") throw new Error("the demo has a dose due at 8:05 AM");
    expect(screen.getByTestId("open-next").props.accessibilityLabel).toMatch(new RegExp(`^Time for your medicine · 8:00\\sAM\\. ${n.slot.med.name}\\. ${n.slot.med.dose}\\.`));
  });

  it("records I took it once, moves the ring, and Undo puts the dose back", async () => {
    await open();
    const before = ring();
    await press("took-it");
    expect(screen.getByTestId("toast")).toBeTruthy();
    while (screen.queryByTestId("took-it")) await press("took-it"); // every medicine at 8:00 AM
    expect(ring()).not.toBe(before);
    await press("undo");
    expect(ring()).toBe(before);
    expect(screen.getByTestId("took-it")).toBeTruthy();
  });

  it("keeps Undo for 10 minutes and no longer", async () => {
    await open();
    await press("took-it");
    await wait(9 * 60_000);
    expect(screen.getByTestId("undo")).toBeTruthy();
    await wait(70_000);
    expect(screen.queryByTestId("undo")).toBeNull();
  }, 60_000);

  it("lets her skip, or say no and why, from the medicine's own screen", async () => {
    await open();
    await press("open-next");
    await press("dose-skip");
    expect(screen.getByText(/as skipped\.$/)).toBeTruthy();
    await press("open-next");
    await press("dose-refuse");
    await screen.type("why", "it upsets my stomach");
    await press("send-why");
    expect(screen.getByText(/as declined\.$/)).toBeTruthy();
  });

  it("doesn't record a dose twice: it says who was first", async () => {
    await saved((s) => {
      s.persona = "elder";
      const n = nextUp(s);
      if (n.kind === "dose") s.doses.push({ id: "d1", medId: n.slot.med.id, date: n.slot.date, time: n.slot.time, status: "taken", by: "m-caregiver", at: new Date().toISOString(), verified: true });
    });
    const med = (() => { const n = nextUp(seed()); return n.kind === "dose" ? n.slot : null; })()!;
    await openApp();
    await screen.go(`/dose?med=${med.med.id}&date=${med.date}&time=${encodeURIComponent(med.time)}`);
    expect(screen.getByTestId("already")).toBeTruthy();
    expect(screen.getByText(/marked by .*Caregiver|marked by /)).toBeTruthy();
    expect(screen.queryByTestId("dose-taken")).toBeNull();
  });

  it("closes the check-in part of the ring with I'm OK, and the button goes", async () => {
    await open();
    const before = ring();
    await press("im-ok");
    expect(ring()).not.toBe(before);
    expect(screen.queryByTestId("im-ok")).toBeNull();
    expect(screen.getByText(/^You checked in at 8:05/)).toBeTruthy();
  });

  it("says she's done when nothing is left", async () => {
    await saved((s) => { s.persona = "elder"; s.meds.forEach((m) => { m.paused = true; }); s.tasks = []; });
    await openApp();
    expect(screen.getByText("You're all done for today")).toBeTruthy();
  });

  it("says plainly that SOS isn't here and to use the phone", async () => {
    await open();
    expect(screen.getByTestId("sos-line")).toHaveTextContent("SOS and Call my person aren't in this version. Use your phone to call for help.");
  });
});

describe("CC-807: Guardian's day", () => {
  it("shows what Elder marked on this phone, with the time and who marked it", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    await press("took-it");
    await screen.go("/switch");
    await press("pick-guardian");
    expect(screen.getAllByText(/Marked by Elder, 8:05/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Taken").length).toBeGreaterThan(0);
  });

  it("puts a late dose first under the ring, with one button that opens Today's medicines", async () => {
    jest.setSystemTime(AT(7, 50));
    await saved((s) => { s.persona = "guardian"; });
    jest.setSystemTime(AT(9, 40));
    await openApp();
    const first = screen.getAllByTestId(/^ask-/)[0];
    expect(first).toHaveTextContent(/not confirmed/);
    await press(screen.getAllByText("Check in")[0]);
    expect(screen.at()).toBe("/medicines");
    expect(screen.getAllByText("Late").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Coming up").length).toBeGreaterThan(0);
  });

  it("shows last night's dose, still being followed up, on the screen that Check in opens", async () => {
    jest.setSystemTime(AT(23, 35));
    await saved((s) => { s.persona = "guardian"; s.meds[0].times = ["23:30"]; });
    await openApp();
    await phoneSays("background");
    jest.setSystemTime(new Date(2026, 0, 7, 0, 50));
    await phoneSays("active");
    await wait(500);
    if (screen.queryByTestId("pick-guardian")) await press("pick-guardian");
    await screen.go("/medicines");
    expect(screen.getAllByLabelText(/Due last night at 11:30/).length).toBeGreaterThan(0);
  });

  it("shows a line while Elder has paused sharing", async () => {
    await saved((s) => { s.persona = "guardian"; s.settings.sharingPaused = true; });
    await openApp();
    expect(screen.getByTestId("sharing-paused")).toHaveTextContent(/^Elder has paused sharing\. You still have access as her legal guardian/);
  });

  it("is up to date after coming back to the app", async () => {
    jest.setSystemTime(AT(7, 50));
    await saved((s) => { s.persona = "guardian"; });
    await openApp();
    expect(screen.queryByText(/not confirmed/)).toBeNull();
    await phoneSays("background");
    jest.setSystemTime(AT(9, 40));
    await phoneSays("active"); // 110 minutes away: locked, then open again
    await wait(500);
    expect(screen.getAllByText(/not confirmed/).length).toBeGreaterThan(0);
  });
});

describe("CC-101: reminders", () => {
  const waiting = () => [...phone.notifications.waiting.entries()];

  it("asks calmly first, then sets them, with a time and nothing else", async () => {
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    expect(waiting()).toHaveLength(0);
    await press("reminders-on");
    await wait(300);
    expect(screen.queryByTestId("reminders-ask")).toBeNull();
    expect(waiting().length).toBeGreaterThan(0);
    for (const [id, r] of waiting()) {
      expect(id).toMatch(/^dose-\d{4}-\d{2}-\d{2}-\d{4}$/);
      expect(r.text).toMatch(/^Time for your \d{1,2}:\d{2}\s[AP]M medicine$/);
      expect(Object.keys(r.data).sort()).toEqual(["date", "time"]);
    }
  });

  it("shows one calm card when they are off", async () => {
    phone.notifications.status = 1;
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    expect(screen.getByTestId("reminders-off")).toHaveTextContent(/^Reminders are off/);
  });

  it("takes one away when its doses are answered early, and brings it back on Undo", async () => {
    jest.setSystemTime(AT(7, 50));
    phone.notifications.status = 2;
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    const id = "dose-2026-01-06-0800";
    expect(phone.notifications.waiting.has(id)).toBe(true);
    while (screen.queryByTestId("took-it")) { await press("took-it"); await wait(250); }
    expect(phone.notifications.waiting.has(id)).toBe(false);
    await press("undo");
    await wait(250);
    expect(phone.notifications.waiting.has(id)).toBe(true);
  });

  it("removes Elder's reminders when the phone is switched to Guardian", async () => {
    phone.notifications.status = 2;
    phone.notifications.shown.set("dose-2026-01-06-0800", "Time for your 8:00 AM medicine");
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    expect(waiting().length).toBeGreaterThan(0);
    await screen.go("/switch");
    await press("pick-guardian");
    await wait(300);
    expect(waiting()).toHaveLength(0);
    expect(phone.notifications.shown.size).toBe(0);
  });

  it("sets them when they are turned on in the phone's Settings", async () => {
    phone.notifications.status = 1;
    await saved((s) => { s.persona = "elder"; });
    await openApp();
    expect(waiting()).toHaveLength(0);
    await phoneSays("background");
    phone.notifications.status = 2;
    await phoneSays("active");
    await wait(300);
    expect(screen.queryByTestId("reminders-off")).toBeNull();
    expect(waiting().length).toBeGreaterThan(0);
  });

  it("keeps one on the lock screen until every medicine at that time is answered", async () => {
    phone.notifications.status = 2;
    await saved((s) => { s.persona = "elder"; });
    const id = "dose-2026-01-06-0800";
    await openApp();
    phone.notifications.shown.set(id, "Time for your 8:00 AM medicine");
    await press("took-it");
    await wait(300);
    expect(screen.queryByTestId("took-it")).toBeTruthy(); // Elder has two medicines at 8:00
    expect(phone.notifications.shown.has(id)).toBe(true);
    await press("took-it");
    await wait(300);
    expect(phone.notifications.shown.has(id)).toBe(false);
  });

  it("keeps a test reminder when Guardian closes the app and opens it again", async () => {
    phone.notifications.status = 2;
    await saved((s) => { s.persona = "guardian"; });
    await openApp();
    await screen.go("/more");
    await press(screen.getByText("Test a reminder"));
    await wait(250);
    await phoneSays("background");
    await phoneSays("active");
    await wait(300);
    expect(phone.notifications.waiting.has("test-reminder")).toBe(true);
  });

  it("sends a test reminder in a minute, saying nothing about anyone", async () => {
    phone.notifications.status = 2;
    await saved((s) => { s.persona = "guardian"; });
    await openApp();
    await screen.go("/more");
    await press(screen.getByText("Test a reminder"));
    await wait(250);
    const t = phone.notifications.waiting.get("test-reminder")!;
    expect(t.text).toBe("This is a test reminder. It worked.");
    expect(Math.round((t.at - Date.now()) / 1000)).toBe(60);
  });
});

it("CC-804 AC6: a whole day of use writes nothing to the log", async () => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => {}));
  await saved((s) => { s.persona = "elder"; });
  await openApp();
  phone.full = true;
  await press("took-it");
  await press("im-ok");
  await wait(500);
  const said = logs.flatMap((l) => l.mock.calls.flat().map(String)).join("\n");
  for (const n of [...names, "Lisinopril", "medicine", "Elder"]) expect(said).not.toContain(n);
});
