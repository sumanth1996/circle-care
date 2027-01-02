import { expiryIn } from "../src/phone/version";
import { awayTooLong, RELOCK_MIN } from "../src/phone/gate";
import { doseTarget, linkTarget, peekTarget, setTarget } from "../src/phone/target";
import { redirectSystemPath } from "../app/+native-intent";

it("CC-801 AC2: About reads the day the app stops opening from Apple's signing file", () => {
  const file = "\x30\x82junk<key>CreationDate</key>\n\t<date>2027-01-02T03:04:05Z</date>\n\t<key>ExpirationDate</key>\n\t<date>2027-01-09T03:04:05Z</date>\x00\xff";
  expect(expiryIn(file)?.toISOString()).toBe("2027-01-09T03:04:05.000Z");
  expect(expiryIn("nothing here")).toBeNull();
  expect(expiryIn("<key>ExpirationDate</key><date>soon</date>")).toBeNull();
});

it("CC-99 AC1: 5 minutes away locks the app, and so does a clock set back", () => {
  const t = 1_000_000_000;
  expect(RELOCK_MIN).toBe(5);
  expect(awayTooLong(t, t + 299_999)).toBe(false);
  expect(awayTooLong(t, t + 300_000)).toBe(true);
  expect(awayTooLong(t, t - 1)).toBe(true);
});

describe("CC-99 AC7: where a link or a reminder may go", () => {
  it("accepts the app's own screens", () => {
    expect(linkTarget("circlecare://dose?date=2027-01-02&time=08%3A00")).toEqual({ screen: "dose", date: "2027-01-02", time: "08:00" });
    expect(linkTarget("/medicines")).toEqual({ screen: "medicines" });
  });
  it.each(["circlecare://erase", "https://example.com/dose", "circlecare://dose?date=x&time=08:00", "circlecare://dose", "circlecare://dose?date=2027-01-02&time=25:00", "circlecare://dose?date=%E0%A4%A", ""])("refuses %s", (link) => {
    expect(linkTarget(link)).toBeNull();
  });
  it("holds a link until the unlock instead of opening it", () => {
    setTarget(null);
    expect(redirectSystemPath({ path: "circlecare://medicines", initial: true })).toBe("/");
    expect(peekTarget()).toEqual({ screen: "medicines" });
  });
  it("reads a day and a time from a reminder, and nothing else", () => {
    expect(doseTarget({ date: "2027-01-02", time: "08:00", extra: 1 })).toEqual({ screen: "dose", date: "2027-01-02", time: "08:00" });
    expect(doseTarget(null)).toBeNull();
    expect(doseTarget({ date: 5 })).toBeNull();
  });
});
