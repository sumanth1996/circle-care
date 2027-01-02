// CC-804: what the phone keeps, and what anyone could read from it.
import { phone, resetPhone } from "../test-support/phone";
import * as vault from "../src/phone/vault";
import { seed, STATE_VERSION } from "@shared/data/demo";

const FILE = "documents/circle.bin";
const save = async (s = seed()) => vault.write(await vault.encrypt(s));

beforeEach(() => { resetPhone(); vault.close(); });

it("AC1: what was saved is there after the app is closed and opened, with no network", async () => {
  const s = seed();
  s.persona = "elder";
  await save(s);
  vault.close();
  const o = await vault.open();
  expect(o).toEqual({ kind: "open", state: JSON.parse(JSON.stringify(s)) });
});

it("AC2: the file holds no readable word of the circle, and every save starts from new random bytes", async () => {
  const s = seed();
  await save(s);
  const first = Buffer.from(phone.files.get(FILE)!);
  for (const coding of ["utf8", "latin1", "utf16le"] as const) {
    const text = first.toString(coding);
    for (const word of [...s.meds.map((m) => m.name), ...s.members.map((m) => m.name), "Elder", "version", "persona"]) expect(text).not.toContain(word);
  }
  await save(s);
  const second = Buffer.from(phone.files.get(FILE)!);
  expect(second.subarray(0, 12).equals(first.subarray(0, 12))).toBe(false);
  expect(second.equals(first)).toBe(false);
});

it("AC3: the key is 256 bits, in the Keychain, only while the phone is unlocked and only on this phone", async () => {
  await save();
  const entry = phone.keychain.get("circle-care-key")!;
  expect(entry.value).toMatch(/^[0-9a-f]{64}$/);
  expect(entry.accessible).toBe("when-unlocked-this-device-only");
  expect([...phone.files.keys()]).toEqual([FILE]);
});

it("AC3: two first saves at once share one key, and the file opens with it", async () => {
  await Promise.all([save(), save()]);
  vault.close();
  expect((await vault.open()).kind).toBe("open");
});

it("AC5: a key still being made when the circle is erased doesn't stay behind", async () => {
  const making = vault.encrypt(seed());
  await vault.erase();
  await making.catch(() => {});
  expect(phone.keychain.size).toBe(0);
});

describe("AC4: a circle that can't be read is never shown in part", () => {
  it("when the file was changed", async () => {
    await save();
    phone.files.get(FILE)![200] ^= 1;
    expect(await vault.open()).toEqual({ kind: "unreadable" });
  });
  it("when it was cut short", async () => {
    await save();
    phone.files.set(FILE, phone.files.get(FILE)!.slice(0, 500));
    expect(await vault.open()).toEqual({ kind: "unreadable" });
  });
  it("when its key is gone, without making a new one over it", async () => {
    await save();
    phone.keychain.delete("circle-care-key");
    vault.close();
    expect(await vault.open()).toEqual({ kind: "unreadable" });
    expect(phone.keychain.size).toBe(0);
  });
  it("and a fresh demo starts only after it is erased", async () => {
    await save();
    phone.files.get(FILE)![50] ^= 1;
    await vault.erase();
    expect((await vault.open()).kind).toBe("fresh");
  });
});

describe("AC5: nothing old comes back", () => {
  it("erase removes the key and the file", async () => {
    await save();
    await vault.erase();
    expect(phone.files.size).toBe(0);
    expect(phone.keychain.size).toBe(0);
  });
  it("a key left in the Keychain by a deleted app is removed on the first run", async () => {
    phone.keychain.set("circle-care-key", { value: "ab".repeat(32), accessible: "" });
    expect((await vault.open()).kind).toBe("fresh");
    expect(phone.keychain.size).toBe(0);
    await save();
    expect(phone.keychain.get("circle-care-key")!.value).not.toBe("ab".repeat(32));
  });
});

it("AC7: a save that fails leaves the last good circle, and its message holds nothing from the circle", async () => {
  const s = seed();
  await save(s);
  phone.full = true;
  const e = await save().then(() => null, (x: Error) => x);
  expect(e?.message).toBe("The circle wasn't saved on this phone.");
  phone.full = false;
  vault.close();
  expect((await vault.open()).kind).toBe("open");
});

it("finishes a save that was cut off between the old file going and the new one arriving", async () => {
  await save();
  phone.files.set("documents/circle.new", phone.files.get(FILE)!);
  phone.files.delete(FILE);
  expect((await vault.open()).kind).toBe("open");
  expect([...phone.files.keys()]).toEqual([FILE]);
});

it("a circle from an older version of the demo starts over, as on the website", async () => {
  await save({ ...seed(), version: STATE_VERSION - 1 });
  expect((await vault.open()).kind).toBe("fresh");
});
