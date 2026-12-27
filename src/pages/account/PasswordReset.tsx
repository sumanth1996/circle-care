// Forgotten password (CC-201): ask for a link, then set a new password with it.
// The reply is the same whether or not the email has an account.
// Sprint 68, CC-693: while no email goes out, the page says so and lists what still works, with no form to wait on.

import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, MailCheck } from "lucide-react";
import { Logo } from "../../components/Logo";
import { useAccount } from "../../data/account";
import { ApiError, auth } from "../../lib/api";
import { pacificWhen, timeLeft } from "../../lib/recoverySheet";
import { normEmail, passwordRules } from "../../lib/validation";
import { apiErrors, describedBy, Field, focusFirstError, FormError, PasswordChecklist, type Errors } from "./parts";
import "./account.css";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="acct-shell">
      <Link to="/app/login" className="welcome-back"><ArrowLeft size={18} /> Sign in</Link>
      <div className="acct-head">
        <Logo size={56} />
        <h1 className="t-lg">{title}</h1>
      </div>
      <section className="acct-card panel narrow">{children}</section>
    </main>
  );
}

/** CC-693: what someone can do about a forgotten password while Circle Care sends no email. */
function NoResetEmail() {
  const { config } = useAccount();
  return (
    <Shell title="Forgot your password?">
      <div className="stack" data-testid="no-reset-email">
        <p><b>{config?.emailPaused ? "Circle Care can't send email right now" : "Circle Care doesn't send email yet"}, so we can't send you a link to choose a new password.</b></p>
        <p>You can still get in if one of these works:</p>
        <ul className="reset-steps">
          <li>Look for a saved password in your phone, your browser or your password app.</li>
          <li>Sign in with a passkey, if you added one. It doesn't need your password. You can then choose a new one in My account, without the old one.</li>
          <li>Use your recovery sheet, if you made one. With a code from your authenticator app you're back in right away. With only the sheet you wait 7 days or 3, as you chose when you made it.</li>
        </ul>
        <Link to="/app/recover-with-sheet" className="btn lg block">Use my recovery sheet</Link>
        <p>If you have none of these, there's no way back into that account yet. You can <Link to="/app/join" style={{ textDecoration: "underline" }}>start a new account</Link> with a different email address.</p>
        <Link to="/app/login" className="btn secondary block">Back to sign in</Link>
        <Link to="/app/undo-recovery" className="btn plain block">Someone else used my sheet</Link>
        <Link to="/app" className="btn plain block">Try the demo, no account needed</Link>
      </div>
    </Shell>
  );
}

export function ForgotPassword() {
  const { config } = useAccount();
  return config?.emailDelivery ? <AskForLink /> : <NoResetEmail />;
}

function AskForLink() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [sent, setSent] = useState<string>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(undefined);
    const v = normEmail(email);
    if (v.error) { setError(v.error === "Required" ? "Enter your email" : v.error); ref.current?.focus(); return; }
    setError(undefined); setBusy(true);
    try { setSent((await auth.requestReset(email)).message); }
    catch (err) { const x = apiErrors(err); setError(x.errors.email); setMessage(x.message); }
    finally { setBusy(false); }
  };

  return (
    <Shell title="Reset your password">
      {sent ? (
        <div className="stack" role="status">
          <p className="row" style={{ "--gap": "8px", alignItems: "flex-start" } as React.CSSProperties}><MailCheck size={22} aria-hidden="true" /> <span>{sent}</span></p>
          <p className="small muted">Didn't get it? Check your spam folder, or wait a few minutes and ask again.</p>
          <Link to="/app/login" className="btn lg block">Back to sign in</Link>
        </div>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          <FormError message={message} />
          <p className="muted">Enter the email you sign in with. If it's the confirmed email of an account, we'll send it a link to choose a new password.</p>
          <Field id="fp-email" label="Email" error={error}>
            <input ref={ref} id="fp-email" name="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} aria-describedby={describedBy("fp-email", error)} />
          </Field>
          <button className="btn lg block" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
          <Link to="/app/recover-with-sheet" className="btn plain block">Use my recovery sheet instead</Link>
        </form>
      )}
    </Shell>
  );
}

export function ResetPassword() {
  const { config } = useAccount();
  const [params] = useSearchParams();
  // Read the token once, then take it out of the address bar and history.
  const [token] = useState(() => {
    const t = params.get("token") ?? "";
    if (t) { try { window.history.replaceState(null, "", "#/app/reset-password"); } catch { /* ignore */ } }
    return t;
  });
  const [f, setF] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string>();
  const [expired, setExpired] = useState(!token);
  const [done, setDone] = useState<{ wait?: { readyAt: string } }>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Errors = {
      password: passwordRules(f.password).find((r) => !r.ok)?.label,
      confirm: f.confirm !== f.password ? "Passwords don't match" : undefined,
    };
    setErrors(errs); setMessage(undefined);
    if (Object.values(errs).some(Boolean)) { focusFirstError(ref.current, errs); return; }
    setBusy(true);
    try { setDone(await auth.confirmReset(token, f.password)); }
    catch (err) {
      if (err instanceof ApiError && err.code === "reset_invalid") { setExpired(true); return; }
      const x = apiErrors(err); setErrors(x.errors); setMessage(x.message); focusFirstError(ref.current, x.errors);
    } finally { setBusy(false); }
  };

  // Sprint 70, CC-705 AC3: with no second step on the account, the new password starts after a wait.
  if (done?.wait) return (
    <Shell title="Your new password starts after a wait">
      <div className="stack" role="status" data-testid="reset-wait">
        <p>Sign in with it after <b>{pacificWhen(done.wait.readyAt)}</b>. That's in {timeLeft(done.wait.readyAt)}.</p>
        <p>Nothing on your account has changed yet, and your old password still works.</p>
        <p className="small muted">This account has only a password, so we wait in case someone else opened your email. Signing in with the old password or a passkey stops the new one. Two-step sign-in means no wait next time.</p>
        <Link to="/app/login" className="btn lg block">Back to sign in</Link>
        <Link to="/app/recover-with-sheet" className="btn plain block">Use my recovery sheet instead</Link>
      </div>
    </Shell>
  );

  if (done) return (
    <Shell title="Password reset">
      <div className="stack" role="status">
        <p>Your password has been changed, and every device that was signed in has been signed out.</p>
        <Link to="/app/login" className="btn lg block">Sign in with your new password</Link>
      </div>
    </Shell>
  );

  // CC-693: with no email there is no new link to ask for, so a dead link gets the same honest page.
  if (expired && !config?.emailDelivery) return <NoResetEmail />;
  if (expired) return (
    <Shell title="This link doesn't work">
      <div className="stack">
        <p className="form-error" role="alert">This reset link has expired or was already used. Links work once, for 30 minutes.</p>
        <Link to="/app/forgot-password" className="btn lg block">Ask for a new link</Link>
      </div>
    </Shell>
  );

  return (
    <Shell title="Choose a new password">
      <form ref={ref} className="stack" onSubmit={submit} noValidate>
        <FormError message={message} />
        <Field id="rp-password" label="New password" error={errors.password}>
          <input id="rp-password" name="password" className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} aria-invalid={!!errors.password} aria-describedby={errors.password ? "rp-password-err" : "rp-rules"} />
        </Field>
        <div id="rp-rules"><PasswordChecklist password={f.password} email="" /></div>
        <Field id="rp-confirm" label="Confirm new password" error={errors.confirm}>
          <input id="rp-confirm" name="confirm" className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} aria-invalid={!!errors.confirm} aria-describedby={describedBy("rp-confirm", errors.confirm)} />
        </Field>
        <p className="hint">Every device signed in to your account will be signed out. If the account has only a password, the new one starts after 72 hours.</p>
        <button className="btn lg block" disabled={busy}>{busy ? "Saving…" : "Reset password"}</button>
      </form>
    </Shell>
  );
}
