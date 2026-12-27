// Sprint 69: show again that it's you, before a lasting way into the account is made (CC-695, CC-702). A code from the
// authenticator app, a passkey, or the password when the account has neither. The server decides which ones count.

import { useEffect, useRef, useState } from "react";
import { ScanFace } from "lucide-react";
import { useAccount } from "../../data/account";
import { ApiError, type Proof, type ProofWay } from "../../lib/api";
import { apiErrors, describedBy, Field, FormError } from "./parts";
import { passkeyProblem, passkeysUsable, provePasskey } from "./passkeys";

export function ProofForm({ ways, why, submitLabel, idPrefix, onProof, onCancel, children }: {
  ways: ProofWay[];
  why: string;
  submitLabel: string;
  idPrefix: string;
  /** Sends the proof with the thing it unlocks. Throws what the server said if it was refused. */
  onProof: (proof: Proof) => Promise<void>;
  onCancel?: () => void;
  /** What is being made, shown above the proof in the same form. */
  children?: React.ReactNode;
}) {
  const { config, setMe } = useAccount();
  const typed: "code" | "password" | null = ways.includes("code") ? "code" : ways.includes("password") ? "password" : null;
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const passkey = ways.includes("passkey") && passkeysUsable(config);
  useEffect(() => { if (!children) input.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (get: () => Promise<Proof>) => {
    setBusy(true); setError(undefined); setMessage(undefined);
    try { await onProof(await get()); }
    catch (e) {
      // Too many wrong passwords ends the session: go to sign in, which says why.
      if (e instanceof ApiError && e.status === 429 && typed === "password") { setMe(null); return; }
      const x = e instanceof ApiError ? apiErrors(e) : { errors: {} as Record<string, string | undefined>, message: passkeyProblem(e) };
      const own = typed ? x.errors[typed] : undefined;
      setError(own); setMessage(own ? undefined : x.message ?? Object.values(x.errors).find(Boolean));
      setValue(""); input.current?.focus();
    } finally { setBusy(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (typed === "code" && !/^\d{6}$/.test(value)) { setError("Enter the 6-digit code from your authenticator app"); input.current?.focus(); return; }
    if (typed === "password" && !value) { setError("Enter your password"); input.current?.focus(); return; }
    if (typed) void send(async () => (typed === "code" ? { code: value } : { password: value }));
  };
  const id = `${idPrefix}-proof`;

  return (
    <form className="sub-form stack" onSubmit={submit} noValidate data-testid="proof-form">
      {children}
      <p className="small muted">{why}</p>
      <FormError message={message} />
      {typed === "code" && (
        <Field id={id} label="6-digit code" error={error} hint="From your authenticator app.">
          <input ref={input} id={id} name="code" className="input otp tnum" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-invalid={!!error} aria-describedby={describedBy(id, error, true)} />
        </Field>
      )}
      {typed === "password" && (
        <Field id={id} label="Your password" error={error}>
          <input ref={input} id={id} name="password" type="password" className="input" autoComplete="current-password"
            value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} aria-describedby={describedBy(id, error)} />
        </Field>
      )}
      {!typed && !passkey && <p className="small">Your passkey can't be used in this browser. Open My account on a device that has it.</p>}
      <div className="row wrap">
        {typed && <button className="btn" disabled={busy}>{busy ? "Checking…" : submitLabel}</button>}
        {passkey && <button type="button" className={typed ? "btn secondary" : "btn"} disabled={busy} onClick={() => void send(async () => ({ passkey: await provePasskey() }))}><ScanFace size={18} aria-hidden="true" /> {typed ? "Use a passkey instead" : `${submitLabel} with my passkey`}</button>}
        {onCancel && <button type="button" className="btn plain" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  );
}
