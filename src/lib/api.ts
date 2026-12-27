// Browser client for the Circle Care API. Same-origin cookies only; every
// data-changing request carries the CSRF header the server requires (CC-174).

import { noteActivity } from "./activity"; // Sprint 50, CC-465
import { previewing } from "./previewFlag";

export class ApiError extends Error {
  constructor(public status: number, message: string, public field?: string, public fields?: Record<string, string>, public code?: string, public ref?: string) {
    super(message);
  }
}

export const SESSION_EXPIRED_EVENT = "cc:session-expired";

type Opts = { method?: string; body?: unknown; raw?: Blob; rawType?: string };

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined || opts.raw ? "POST" : "GET");
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-Requested-With"] = "circle-care";
  // Sprint 47, CC-385: the server refuses every change made while Elder previews what someone else sees.
  if (previewing()) headers["X-Circle-Preview"] = "1";
  let body: BodyInit | undefined;
  if (opts.raw) { body = opts.raw; headers["Content-Type"] = opts.rawType ?? opts.raw.type; }
  else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers["Content-Type"] = "application/json"; }

  let res: Response;
  try {
    res = await fetch(path, { method, headers, body, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "We couldn't reach Circle Care. Check your connection and try again.");
  }
  const text = await res.text();
  // Sprint 50, CC-465: the server marked the session active, so the idle warning starts counting again, in every tab.
  if (res.status !== 401 && path.startsWith("/api/")) noteActivity();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON (e.g. static host without the API) */ }
  if (!res.ok) {
    if (res.status === 401 && data.code === "session_expired") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    const base = typeof data.error === "string" ? data.error : res.status === 404 ? "Accounts aren't available on this copy of the site." : "Something went wrong. Please try again.";
    // Sprint 50, CC-468: an unexpected error carries a short reference code that matches the server's log line.
    const ref = typeof data.ref === "string" && /^E-[2-9A-HJKMNP-Z]{6}$/.test(data.ref) ? data.ref : undefined;
    const message = ref ? `${base} Reference code ${ref}.` : base;
    throw new ApiError(res.status, message, data.field as string | undefined, data.fields as Record<string, string> | undefined, data.code as string | undefined, ref);
  }
  return data as T;
}

/* ---------- Types shared with the server responses ---------- */

export type Role = "elder" | "caregiver" | "guardian";
export interface Me {
  id: string; role: Role; loginEmail: string; firstName: string; lastName: string; phone: string; email: string;
  ssnLast4: string | null; hasPhoto: boolean; profileStatus: "complete" | "incomplete"; missing: ("ssn" | "bank_account")[]; createdAt: string;
  /** CC-200: an authenticator app is set up. Required for guardians and caregivers. */
  mfaEnrolled: boolean;
}
export interface AppConfig {
  env: string; testData: boolean; paymentProvider: string; achFeeCents: number;
  /** Sprint 47, CC-380, CC-405: this copy is the public demo, and when it last started fresh. */
  demo?: boolean; demoResetAt?: string;
  /** Sprint 50, CC-465: minutes of no activity before the server signs this account out. */
  sessionIdleMinutes?: number;
  testValues?: { ssn: string; routingNumber: string; accountNumber: string; cards: { number: string; label: string }[] };
  /** Sprint 51, CC-382: passkeys work only on this host name, the one the public address uses. */
  passkeys?: { rpId: string };
  /** Sprint 68, CC-693: account emails reach people. Missing or false, the reset pages say no link is sent. */
  emailDelivery?: boolean;
  /** Sprint 70, CC-704: a provider is connected but isn't working right now. */
  emailPaused?: boolean;
}
export interface BankAccount { id: string; bankName: string; holderName: string; accountType: "checking" | "savings"; accountLast4: string; routingLast4: string; achFeeCents: number; createdAt: string }
export interface Card { id: string; holderName: string; brand: string; brandLabel: string; funding: string; last4: string; expMonth: number; expYear: number; isPrimary: boolean; createdAt: string }
export interface PaymentMethods { bankAccount: BankAccount | null; cards: Card[]; fees: { achCents: number; note: string }; maxCards: number; promoted?: { brandLabel: string; last4: string } | null }
export interface ActivityEvent { at: string; action: string; text: string }

/* ---------- Sign-in security (CC-200, CC-201) ---------- */

/** Who is signed in, even before the second step is set up. */
export interface AuthUser { id: string; role: Role; email: string; mfaEnrolled: boolean; mfaRequired: boolean }
/** A correct password either signs in, or (with two-step sign-in on) asks for a code. */
export type SignInResult = { user: { id: string; role: Role } } | { mfaRequired: true; challenge: string; expiresInSeconds: number; recovery?: RecoveryWait };
/** A reset of two-step sign-in that has been confirmed by email and is in its waiting period (CC-235). */
export interface RecoveryWait { readyAt: string; ready: boolean }
export interface MfaSetup { secret: string; otpauthUri: string; issuer: string; account: string }

/* ---------- The recovery sheet (Sprint 69) ---------- */

/** What a passkey sends back when it's used. */
export interface PasskeyAnswer { credentialId: string; clientDataJSON: string; authenticatorData: string; signature: string }
export type ProofWay = "code" | "passkey" | "password";
export type Proof = { code: string } | { password: string } | { passkey: PasskeyAnswer };
export type WaitDays = 7 | 3;
export interface SheetInfo { madeAt: string; waitDays: WaitDays }
export interface SheetWait { startedAt: string; readyAt: string; waitDays: WaitDays; ready: boolean }
/** A finished recovery that its earlier sign-in can still undo. */
export interface Recovered { recoveredAt: string; until: string }
export interface SheetState {
  sheet: SheetInfo | null;
  waiting: SheetWait | null;
  /** A recovery that was stopped and hasn't been shown to the owner yet. */
  stopped: { startedAt: string; stoppedAt: string } | null;
  undo: Recovered | null;
  /** What this account can prove it's still you with, best first. */
  proof: ProofWay[];
  canUndo: boolean;
  /** Sprint 70, CC-705: a new password chosen with an emailed link that is waiting, or was stopped and not shown yet. */
  reset?: { waiting: { startedAt: string; readyAt: string; ready: boolean } | null; stopped: { startedAt: string; stoppedAt: string } | null };
  justProved: boolean;
}
export type SheetStart = { next: "password"; token: string; alone: boolean } | { next: "wait"; waiting: SheetWait; savedCode?: boolean; /** Sprint 70: a link can go to the confirmed address, to skip the wait. */ canEmail?: boolean };
/** Sprint 70, CC-705: the sign-in address, and whether to ask about it. */
export interface EmailState { address: string; confirmedAt: string | null; ask: boolean; canSend: boolean }

export const recoverySheet = {
  state: () => api<SheetState>("/api/me/recovery-sheet"),
  make: (waitDays: WaitDays, proof?: Proof) => api<{ key: string; sheet: SheetInfo; replaced: boolean }>("/api/me/recovery-sheet", { body: { waitDays, ...(proof ? { proof } : {}) } }),
  remove: () => api<{ ok: true }>("/api/me/recovery-sheet", { method: "DELETE" }),
  stop: () => api<{ stopped: boolean }>("/api/me/recovery-sheet/stop", { body: {} }),
  seen: () => api<{ ok: true }>("/api/me/recovery-sheet/seen", { body: {} }),
  start: (email: string, key: string, code?: string, link?: string) => api<SheetStart>("/api/auth/recovery-sheet/start", { body: { email, key, ...(code ? { code } : {}), ...(link ? { link } : {}) } }),
  /** Sprint 70, CC-705 AC4: a link to the confirmed address, which with the sheet skips the wait. */
  emailLink: (email: string, key: string) => api<{ ok: true }>("/api/auth/recovery-sheet/email", { body: { email, key } }),
  finish: (token: string, password: string) => api<{ user: { id: string; role: Role }; mustSetUp: boolean; sessionsEnded: number }>("/api/auth/recovery-sheet/finish", { body: { token, password } }),
  undoCheck: (email: string, password: string, code: string) => api<{ recovered: Recovered & { token: string } }>("/api/auth/recovery-sheet/undo/check", { body: { email, password, code } }),
  undoFinish: (token: string, password: string) => api<{ user: { id: string; role: Role }; sessionsEnded: number }>("/api/auth/recovery-sheet/undo/finish", { body: { token, password } }),
};

/** Error code the server sends when a guardian or caregiver must set up two-step sign-in first. */
export const MFA_ENROLMENT_REQUIRED = "mfa_enrolment_required";

export const auth = {
  me: () => api<{ user: AuthUser }>("/api/auth/me"),
  signIn: (email: string, password: string) => api<SignInResult>("/api/auth/signin", { body: { email, password } }),
  /** Send either the 6-digit code or a recovery code with the challenge from signIn(). */
  verify: (challenge: string, answer: { code: string } | { recoveryCode: string }) =>
    api<{ user: { id: string; role: Role }; recoveryCodesLeft?: number }>("/api/auth/mfa/verify", { body: { challenge, ...answer } }),
  /** A sign-in older than 10 minutes must send the password again (code "reauth_required"). */
  startSetup: (password?: string) => api<MfaSetup>("/api/auth/mfa/enrol/start", { method: "POST", body: password ? { password } : {} }),
  confirmSetup: (code: string) => api<{ recoveryCodes: string[] }>("/api/auth/mfa/enrol/confirm", { body: { code } }),
  /** Sprint 65, CC-614: how many recovery codes are left, and ten new ones for a code from the app. */
  codesLeft: () => api<{ left: number; total: number }>("/api/auth/mfa/codes"),
  newCodes: (code: string) => api<{ recoveryCodes: string[] }>("/api/auth/mfa/codes", { body: { code } }),
  signOutEverywhere: () => api<{ sessionsEnded: number }>("/api/auth/signout-everywhere", { method: "POST", body: {} }),
  changePassword: (currentPassword: string, newPassword: string) => api<{ otherSessionsEnded: number }>("/api/auth/password", { body: { currentPassword, newPassword } }),
  /** Sprint 69, CC-701: a passkey check in place of a forgotten password. */
  changePasswordWithPasskey: (passkey: PasskeyAnswer, newPassword: string) => api<{ otherSessionsEnded: number }>("/api/auth/password", { body: { newPassword, proof: { passkey } } }),
  /* Sprint 70, CC-705 */
  emailState: () => api<EmailState>("/api/auth/email"),
  sendEmailLink: () => api<{ ok: true; sent?: boolean; confirmed?: boolean }>("/api/auth/email/send", { body: {} }),
  skipEmail: () => api<{ ok: true }>("/api/auth/email/skip", { body: {} }),
  confirmEmail: (token: string) => api<{ ok: true; address: string }>("/api/auth/email/confirm", { body: { token } }),
  requestReset: (email: string) => api<{ message: string }>("/api/auth/password-reset/request", { body: { email } }),
  confirmReset: (token: string, password: string) => api<{ ok: true; wait?: { readyAt: string; waitHours: number } }>("/api/auth/password-reset/confirm", { body: { token, password } }),
  /* Lost phone and recovery codes (CC-235): password, then an emailed link, then a 72-hour wait anyone signed in can cancel. */
  recoveryRequest: (challenge: string) => api<{ ok: true; message?: string; waiting?: RecoveryWait; unconfirmed?: boolean }>("/api/auth/mfa/recovery/request", { body: { challenge } }),
  recoveryConfirm: (token: string) => api<{ ok: true; readyAt: string; waitHours: number }>("/api/auth/mfa/recovery/confirm", { body: { token } }),
  recoveryCancel: (token?: string) => api<{ ok: true; cancelled: boolean }>("/api/auth/mfa/recovery/cancel", { body: token ? { token } : {} }),
  recoveryStatus: () => api<{ waiting: RecoveryWait | null }>("/api/auth/mfa/recovery"),
  recoveryComplete: (challenge: string) => api<{ user: { id: string; role: Role }; mustSetUp: true; sessionsEnded: number }>("/api/auth/mfa/recovery/complete", { body: { challenge } }),
};
