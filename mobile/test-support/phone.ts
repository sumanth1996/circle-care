// A pretend iPhone for the tests: a Keychain, a documents folder, a clock for reminders and someone to unlock it. The
// encryption is real (Node's AES-256-GCM), so the tests can try to read what the app saved.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const phone = {
  keychain: new Map<string, { value: string; accessible: unknown }>(),
  files: new Map<string, Uint8Array>(),
  /** Set to make the next writes fail, as on a full phone. */
  full: false,
  /** What the phone answers, in order; then yes. */
  faces: [] as (true | string)[],
  passcodes: [] as (null | string)[],
  level: 3,
  asked: [] as string[],
  notifications: { status: 0 as 0 | 1 | 2, ask: 2 as 1 | 2, waiting: new Map<string, { text: string; at: number; data: Record<string, string> }>(), shown: new Map<string, string>() },
  opened: [] as string[],
  /** The logo cover that Apple's code puts over the app in the background. */
  covered: false,
  onUncover: null as (() => void) | null,
};

export function resetPhone() {
  phone.keychain.clear();
  phone.files.clear();
  Object.assign(phone, { full: false, faces: [], passcodes: [], level: 3, asked: [], opened: [], covered: false, onUncover: null });
  phone.notifications.status = 0;
  phone.notifications.ask = 2;
  phone.notifications.waiting.clear();
  phone.notifications.shown.clear();
}

export const secureStore = {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "when-unlocked-this-device-only",
  getItemAsync: async (k: string) => phone.keychain.get(k)?.value ?? null,
  setItemAsync: async (k: string, value: string, o: { keychainAccessible: unknown }) => { phone.keychain.set(k, { value, accessible: o.keychainAccessible }); },
  deleteItemAsync: async (k: string) => { phone.keychain.delete(k); },
};

class Key {
  constructor(private raw: Buffer) {}
  static generate = async (size: number) => new Key(randomBytes(size / 8));
  static import = async (text: string) => new Key(Buffer.from(text, "hex"));
  encoded = async () => this.raw.toString("hex");
  get bytes() { return this.raw; }
}
class Sealed {
  constructor(public all: Buffer) {}
  static fromCombined = (b: Uint8Array) => new Sealed(Buffer.from(b));
  combined = async () => this.all.toString("base64");
}
export const crypto = {
  AESKeySize: { AES256: 256 },
  AESEncryptionKey: Key,
  AESSealedData: Sealed,
  async aesEncryptAsync(plain: Uint8Array, key: Key) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key.bytes, iv);
    return new Sealed(Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]));
  },
  async aesDecryptAsync(s: Sealed, key: Key) {
    const d = createDecipheriv("aes-256-gcm", key.bytes, s.all.subarray(0, 12));
    d.setAuthTag(s.all.subarray(-16));
    return new Uint8Array(Buffer.concat([d.update(s.all.subarray(12, -16)), d.final()]));
  },
  getRandomValues: <T extends Uint8Array>(a: T) => { a.set(randomBytes(a.length)); return a; },
};

class FakeFile {
  path: string;
  constructor(dir: string, name: string) { this.path = `${dir}/${name}`; }
  get exists() { return phone.files.has(this.path); }
  delete() { if (!phone.files.delete(this.path)) throw new Error("no such file"); }
  bytesSync() { const f = phone.files.get(this.path); if (!f) throw new Error("no such file"); return f; }
  writeSync(text: string, o: { encoding: string }) {
    if (phone.full) throw new Error("No space left on device: circle with Elder's Lisinopril");
    phone.files.set(this.path, new Uint8Array(Buffer.from(text, o.encoding as BufferEncoding)));
  }
  moveSync(to: FakeFile, o?: { overwrite?: boolean }) {
    if (to.exists && !o?.overwrite) throw new Error("already there");
    phone.files.set(to.path, this.bytesSync());
    phone.files.delete(this.path);
    this.path = to.path;
  }
}
export const fileSystem = { File: FakeFile, Paths: { document: "documents", bundle: "bundle" } };

export const localAuthentication = {
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC: 3 },
  getEnrolledLevelAsync: async () => phone.level,
  async authenticateAsync(o: { disableDeviceFallback: boolean }) {
    phone.asked.push(o.disableDeviceFallback ? "face" : "face or passcode");
    const a = phone.faces.shift() ?? true;
    return a === true ? { success: true } : { success: false, error: a };
  },
};
export const circleCarePhone = {
  uncover: () => { phone.covered = false; phone.onUncover?.(); },
  askPasscode: async () => { phone.asked.push("passcode"); return phone.passcodes.length ? phone.passcodes.shift()! : null; },
};

const status = () => ({ granted: phone.notifications.status === 2, canAskAgain: phone.notifications.status === 0, ios: { status: phone.notifications.status } });
type Request = { identifier: string; content: { body: string; data: Record<string, string> }; trigger: { date: Date } };
type Tap = (r: { notification: { request: { identifier: string; content: { data: unknown } } } }) => void;
export const taps: { listener: Tap | null } = { listener: null };
export const notifications = {
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: async () => status(),
  requestPermissionsAsync: async () => { if (phone.notifications.status === 0) phone.notifications.status = phone.notifications.ask; return status(); },
  getAllScheduledNotificationsAsync: async () => [...phone.notifications.waiting.keys()].map((identifier) => ({ identifier })),
  getPresentedNotificationsAsync: async () => [...phone.notifications.shown.keys()].map((identifier) => ({ request: { identifier } })),
  scheduleNotificationAsync: async (r: Request) => { phone.notifications.waiting.set(r.identifier, { text: r.content.body, at: r.trigger.date.getTime(), data: r.content.data }); return r.identifier; },
  cancelScheduledNotificationAsync: async (id: string) => { phone.notifications.waiting.delete(id); },
  cancelAllScheduledNotificationsAsync: async () => { phone.notifications.waiting.clear(); },
  dismissNotificationAsync: async (id: string) => { phone.notifications.shown.delete(id); },
  dismissAllNotificationsAsync: async () => { phone.notifications.shown.clear(); },
  setNotificationHandler: () => {},
  addNotificationResponseReceivedListener: (fn: Tap) => { taps.listener = fn; return { remove() {} }; },
  getLastNotificationResponse: () => null,
  clearLastNotificationResponse: () => {},
};
