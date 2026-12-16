// Sprint 51, CC-382: sign in with a passkey (Face ID, a fingerprint or the phone's screen lock) instead of a password.
// My account lists, adds and removes passkeys; Sign in offers "Sign in with a passkey" where the browser can. The
// private key never leaves the device: the server keeps only the public key, the passkey's id and a rough device name.
// Passkeys belong to one host name (the public address's), so the button stays hidden on any other address.

import { useEffect, useState } from "react";
import { ScanFace, Trash2 } from "lucide-react";
import { api, type AppConfig } from "../../lib/api";
import { useToast } from "../../components/ui";
import { fmtShortDay } from "../../lib/time";
import { apiErrors, FormError } from "./parts";

export interface PasskeyRow { id: string; label: string; addedAt: string; lastUsedAt: string | null }

/* ---------- base64url, as the server sends and expects ---------- */

export function toB64u(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64u(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

/** AC4: offered only where the browser has passkeys and this is the address passkeys belong to. */
export function passkeysUsable(config: AppConfig | null, host = typeof location === "undefined" ? "" : location.hostname,
  hasApi = typeof window !== "undefined" && "PublicKeyCredential" in window && !!navigator.credentials): boolean {
  return !!config?.passkeys?.rpId && hasApi && host === config.passkeys.rpId;
}

/** What a browser says when someone closes the passkey prompt, said kindly. */
export function passkeyProblem(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return "The passkey wasn't used. You can try again, or sign in with your password.";
  if (name === "InvalidStateError") return "This device already has a passkey for your account.";
  return apiErrors(e).message ?? "That didn't work. Please try again.";
}

/* ---------- Sign in ---------- */

interface SigninOptions { challenge: string; rpId: string; userVerification: UserVerificationRequirement; timeout: number }

export async function signInWithPasskey(): Promise<void> {
  const o = await api<SigninOptions>("/api/auth/passkeys/options", { method: "POST", body: {} });
  const cred = await navigator.credentials.get({
    publicKey: { challenge: fromB64u(o.challenge), rpId: o.rpId, userVerification: o.userVerification, timeout: o.timeout, allowCredentials: [] },
  }) as PublicKeyCredential | null;
  if (!cred) throw new DOMException("No passkey", "NotAllowedError");
  const r = cred.response as AuthenticatorAssertionResponse;
  await api("/api/auth/passkeys/signin", {
    method: "POST",
    body: { credentialId: toB64u(cred.rawId), clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.authenticatorData), signature: toB64u(r.signature) },
  });
}

export function PasskeySignIn({ config, onSignedIn }: { config: AppConfig | null; onSignedIn: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  if (!passkeysUsable(config)) return null;
  const go = async () => {
    setBusy(true); setMessage(undefined);
    try { await signInWithPasskey(); await onSignedIn(); } catch (e) { setMessage(passkeyProblem(e)); setBusy(false); }
  };
  return (
    <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties} data-testid="passkey-signin">
      <p className="pk-or">or</p>
      <FormError message={message} />
      <button type="button" className="btn secondary block" onClick={go} disabled={busy}><ScanFace size={18} /> {busy ? "Waiting for your passkey…" : "Sign in with a passkey"}</button>
    </div>
  );
}

/* ---------- My account ---------- */

interface CreationOptions {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: PublicKeyCredentialParameters[];
  authenticatorSelection: AuthenticatorSelectionCriteria;
  attestation: AttestationConveyancePreference;
  excludeCredentials: { type: "public-key"; id: string }[];
  timeout: number;
}

export async function addPasskey(): Promise<PasskeyRow> {
  const o = await api<CreationOptions>("/api/me/passkeys/options", { method: "POST", body: {} });
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: fromB64u(o.challenge), rp: o.rp,
      user: { ...o.user, id: fromB64u(o.user.id) },
      pubKeyCredParams: o.pubKeyCredParams, authenticatorSelection: o.authenticatorSelection, attestation: o.attestation, timeout: o.timeout,
      excludeCredentials: o.excludeCredentials.map((c) => ({ type: c.type, id: fromB64u(c.id) })),
    },
  }) as PublicKeyCredential | null;
  if (!cred) throw new DOMException("No passkey", "NotAllowedError");
  const r = cred.response as AuthenticatorAttestationResponse;
  const res = await api<{ passkey: PasskeyRow }>("/api/me/passkeys", {
    method: "POST",
    body: { credentialId: toB64u(cred.rawId), clientDataJSON: toB64u(r.clientDataJSON), attestationObject: toB64u(r.attestationObject) },
  });
  return res.passkey;
}

export function PasskeysPanel({ config }: { config: AppConfig | null }) {
  const toast = useToast();
  const [rows, setRows] = useState<PasskeyRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [message, setMessage] = useState<string>();
  const usable = passkeysUsable(config);

  useEffect(() => {
    let live = true;
    api<{ passkeys: PasskeyRow[] }>("/api/me/passkeys").then((r) => { if (live) setRows(r.passkeys); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, []);

  const add = async () => {
    setBusy(true); setMessage(undefined);
    try {
      const p = await addPasskey();
      setRows((r) => [...(r ?? []), p]);
      toast(`Passkey added on ${p.label}. Next time, sign in with it.`);
    } catch (e) { setMessage(passkeyProblem(e)); }
    setBusy(false);
  };
  const remove = async (p: PasskeyRow) => {
    setBusy(true); setMessage(undefined);
    try {
      await api(`/api/me/passkeys/${p.id}`, { method: "DELETE" });
      setRows((r) => (r ?? []).filter((x) => x.id !== p.id));
      setRemoving(null);
      toast(`Passkey on ${p.label} removed. It can't sign in any more.`);
    } catch (e) { setMessage(apiErrors(e).message); }
    setBusy(false);
  };

  return (
    <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties} data-testid="passkeys">
      <div className="kv"><span>Passkeys</span><span className={`badge ${rows?.length ? "green" : "yellow"}`}>{rows === null ? "Checking…" : rows.length ? `${rows.length} on` : "None yet"}</span></div>
      <p className="hint">A passkey signs you in with Face ID, a fingerprint or your phone's screen lock, so there's no password to type. It stays on your device.</p>
      <FormError message={message} />
      {rows && rows.length > 0 && (
        <ul className="pk-list" aria-label="Your passkeys">
          {rows.map((p) => (
            <li key={p.id} className="pk-row" data-testid="passkey-row">
              <span><b>{p.label}</b><span className="small muted">Added {fmtShortDay(p.addedAt)}{p.lastUsedAt ? ` · last used ${fmtShortDay(p.lastUsedAt)}` : " · not used yet"}</span></span>
              {removing === p.id ? (
                <span className="row wrap">
                  <button type="button" className="btn danger sm" onClick={() => remove(p)} disabled={busy}>Remove</button>
                  <button type="button" className="btn plain sm" onClick={() => setRemoving(null)} disabled={busy}>Keep</button>
                </span>
              ) : <button type="button" className="btn plain sm" onClick={() => setRemoving(p.id)} aria-label={`Remove the passkey on ${p.label}`}><Trash2 size={16} /> Remove</button>}
            </li>
          ))}
        </ul>
      )}
      {usable
        ? <button type="button" className="btn secondary" onClick={add} disabled={busy}><ScanFace size={18} /> {busy ? "Waiting for your device…" : "Add a passkey on this device"}</button>
        : <p className="hint" data-testid="passkey-unavailable">This browser or address can't add a passkey. Open Circle Care at its usual address on your phone or computer to add one.</p>}
    </div>
  );
}
