// Sprint 69: the pages for someone who is locked out and has a recovery sheet. With the authenticator app's code too,
// a new password at once (CC-697). With the sheet alone, the wait its owner chose, then a new password (CC-698). And
// undoing a recovery someone else made, with the sign-in the account had before (CC-700).
// Nothing here says whether an email has an account: every miss gets the server's one answer.

import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Clock, ShieldCheck } from "lucide-react";
import { Logo } from "../../components/Logo";
import { MotionIcon, useToast } from "../../components/ui";
import { useAccount } from "../../data/account";
import { ApiError, recoverySheet, type Recovered, type SheetWait } from "../../lib/api";
import { pacificDay, pacificWhen, timeLeft } from "../../lib/recoverySheet";
import { normEmail, passwordRules } from "../../lib/validation";
import { apiErrors, describedBy, Field, focusFirstError, FormError, PasswordChecklist, type Errors } from "./parts";
import "./account.css";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // A new step's heading takes the focus, so it's read out and Tab starts there. Not when the page first opens.
  useEffect(() => { if (first.current) first.current = false; else head.current?.focus(); }, [title]);
  return (
    <main className="acct-shell">
      <Link to="/app/login" className="welcome-back"><ArrowLeft size={18} /> Sign in</Link>
      <div className="acct-head">
        <Logo size={56} />
        <h1 className="t-lg" tabIndex={-1} ref={head}>{title}</h1>
      </div>
      <section className="acct-card panel narrow">{children}</section>
    </main>
  );
}

const firstMessage = (e: unknown) => { const x = apiErrors(e); return x.message ?? Object.values(x.errors).find(Boolean); };

/** Two password fields and the rules, for the last step of both pages. */
function NewPassword({ email, button, busyLabel, onSave, children }: { email: string; button: string; busyLabel: string; onSave: (password: string) => Promise<void>; children?: React.ReactNode }) {
  const [f, setF] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Errors = {
      password: passwordRules(f.password, email).find((r) => !r.ok)?.label,
      confirm: f.confirm !== f.password ? "Passwords don't match" : undefined,
    };
    setErrors(errs); setMessage(undefined);
    if (Object.values(errs).some(Boolean)) { focusFirstError(ref.current, errs); return; }
    setBusy(true);
    try { await onSave(f.password); }
    catch (err) { const x = apiErrors(err); setErrors(x.errors); setMessage(x.message); focusFirstError(ref.current, x.errors); setBusy(false); }
  };
  return (
    <form ref={ref} className="stack" onSubmit={submit} noValidate>
      <FormError message={message} />
      {children}
      <Field id="rw-password" label="New password" error={errors.password}>
        <input id="rw-password" name="password" className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} aria-invalid={!!errors.password} aria-describedby={errors.password ? "rw-password-err" : "rw-rules"} />
      </Field>
      <div id="rw-rules"><PasswordChecklist password={f.password} email={email} /></div>
      <Field id="rw-confirm" label="Confirm new password" error={errors.confirm}>
        <input id="rw-confirm" name="confirm" className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} aria-invalid={!!errors.confirm} aria-describedby={describedBy("rw-confirm", errors.confirm)} />
      </Field>
      <button className="btn lg block" disabled={busy}>{busy ? busyLabel : button}</button>
    </form>
  );
}

/** The step ran out or was used: back to the start, saying so. */
const isLate = (e: unknown) => e instanceof ApiError && e.code === "recovery_ticket_invalid";

/* ---------------- Use my recovery sheet (CC-697, CC-698) ---------------- */

export function RecoverWithSheet() {
  const nav = useNavigate();
  const toast = useToast();
  const { refresh } = useAccount();
  const [how, setHow] = useState<"code" | "alone">("code");
  const [f, setF] = useState({ email: "", key: "", code: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState<{ waiting: SheetWait; savedCode?: boolean; canEmail?: boolean; key: string } | null>(null);
  // Sprint 70, CC-705 AC4: opened from the emailed link. With the sheet it skips the wait. Read once, then out of the address.
  const [params] = useSearchParams();
  const [link, setLink] = useState(() => params.get("link") ?? "");
  useEffect(() => { if (params.get("link")) nav("/app/recover-with-sheet", { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [mail, setMail] = useState<{ busy?: boolean; sent?: boolean; message?: string }>({});
  const sendLink = async () => {
    setMail({ busy: true });
    try { await recoverySheet.emailLink(f.email, wait!.key); setMail({ sent: true }); }
    catch (e) { setMail({ message: firstMessage(e) }); }
  };
  const [ticket, setTicket] = useState<{ token: string; alone: boolean } | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = normEmail(f.email);
    const errs: Errors = {
      email: email.error ? (email.error === "Required" ? "Enter the email you sign in with" : email.error) : undefined,
      key: f.key.trim() ? undefined : "Enter the key from your sheet",
      code: !link && how === "code" && !f.code.trim() ? "Enter the 6-digit code from your authenticator app" : undefined,
    };
    setErrors(errs); setMessage(undefined);
    if (Object.values(errs).some(Boolean)) { focusFirstError(ref.current, errs); return; }
    setBusy(true);
    try {
      const r = await recoverySheet.start(f.email, f.key, !link && how === "code" ? f.code : undefined, link || undefined);
      setLink(""); setMail({});
      setF({ ...f, key: "", code: "" });
      if (r.next === "password") setTicket({ token: r.token, alone: r.alone }); else setWait({ waiting: r.waiting, savedCode: r.savedCode, canEmail: r.canEmail, key: f.key });
    } catch (err) {
      if (err instanceof ApiError && err.code === "recovery_link_invalid") { setLink(""); setHow("alone"); }
      const x = apiErrors(err); setErrors(x.errors); setMessage(x.message); setF({ ...f, code: "" }); focusFirstError(ref.current, x.errors);
    } finally { setBusy(false); }
  };

  const finish = async (password: string) => {
    try {
      const r = await recoverySheet.finish(ticket!.token, password);
      await refresh();
      toast("You're back in. Every other device was signed out.");
      if (r.mustSetUp) nav("/app/two-step"); else nav("/app/account", { state: { open: "ways" } });
    } catch (err) {
      if (!isLate(err)) throw err;
      setTicket(null); setMessage(firstMessage(err));
    }
  };

  if (ticket) return (
    <Shell title="Choose a new password">
      <NewPassword email={f.email} button="Save and sign in" busyLabel="Saving…" onSave={finish}>
        <p className="muted">{ticket.alone
          ? "When you save it, your old password, authenticator app, recovery codes, passkeys and this sheet all stop working, and every device is signed out."
          : "When you save it, every device is signed out and this sheet stops working. Your authenticator app and passkeys stay as they are."}</p>
      </NewPassword>
    </Shell>
  );

  if (wait) return (
    <Shell title="Your wait has started">
      <div className="stack" data-testid="sheet-waiting">
        <p className="row" style={{ "--gap": "8px", alignItems: "flex-start" } as React.CSSProperties}><MotionIcon icon={Clock} size={22} /> <span>Come back after <b>{pacificWhen(wait.waiting.readyAt)}</b> with your sheet. That's in {timeLeft(wait.waiting.readyAt)}.</span></p>
        {wait.savedCode && <p className="small">That was a recovery code. It can't skip the wait, because it may be kept with your sheet. Only a code from your authenticator app can.</p>}
        {wait.canEmail && (mail.sent
          ? <p role="status" data-testid="link-sent">We sent a link to {f.email}. Open it within 30 minutes with your sheet at hand, and there's no wait.</p>
          : (
            <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
              <p>Can you read your email? Your sheet and a link we send there are enough together, so you don't have to wait.</p>
              <FormError message={mail.message} />
              <button type="button" className="btn secondary block" onClick={() => void sendLink()} disabled={mail.busy}>{mail.busy ? "Sending…" : "Email me a link"}</button>
            </div>
          ))}
        <p>Nothing on your account has changed yet. Opening this page again doesn't restart the wait.</p>
        <p className="small muted">The wait of {wait.waiting.waitDays} days was chosen when the sheet was made. It gives the owner time to notice: signing in the normal way stops it, and this sheet with it. So if you remember your password or find your phone, just sign in.</p>
        <Link to="/app/login" className="btn lg block">Back to sign in</Link>
        <button type="button" className="btn plain block" onClick={() => { setWait(null); setHow("code"); }}>I found my authenticator app</button>
      </div>
    </Shell>
  );

  return (
    <Shell title="Use my recovery sheet">
      <form ref={ref} className="stack" onSubmit={submit} noValidate>
        <FormError message={message} />
        {link ? <p data-testid="with-link">Your emailed link is ready. Type the key from your sheet, and you can choose a new password right away.</p> : <fieldset className="field rs-waits">
          <legend className="label">What do you still have?</legend>
          <label className="row check-row rs-wait"><input type="radio" name="how" checked={how === "code"} onChange={() => setHow("code")} /><span><b>The sheet and my authenticator app</b><span className="small muted rs-wait-text">You choose a new password right away.</span></span></label>
          <label className="row check-row rs-wait"><input type="radio" name="how" checked={how === "alone"} onChange={() => setHow("alone")} /><span><b>Only the sheet</b><span className="small muted rs-wait-text">You wait 7 days or 3, as you chose when you made it.</span></span></label>
        </fieldset>}
        <Field id="rw-email" label="Email" error={errors.email}>
          <input id="rw-email" name="email" className="input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-invalid={!!errors.email} aria-describedby={describedBy("rw-email", errors.email)} />
        </Field>
        <Field id="rw-key" label="Key from your sheet" error={errors.key} hint="Seven groups of four. Capitals and dashes don't matter.">
          <input id="rw-key" name="key" className="input tnum" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={f.key} onChange={(e) => setF({ ...f, key: e.target.value.slice(0, 80) })} aria-invalid={!!errors.key} aria-describedby={describedBy("rw-key", errors.key, true)} />
        </Field>
        {!link && how === "code" && (
          <Field id="rw-code" label="Code from your authenticator app" error={errors.code}>
            <input id="rw-code" name="code" className="input tnum" inputMode="text" autoComplete="one-time-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.slice(0, 32) })} aria-invalid={!!errors.code} aria-describedby={describedBy("rw-code", errors.code)} />
          </Field>
        )}
        <button className="btn lg block" disabled={busy}>{busy ? "Checking…" : link || how === "code" ? "Continue" : "Start or check my wait"}</button>
        <Link to="/app/undo-recovery" className="btn plain block">Someone else used my sheet</Link>
      </form>
    </Shell>
  );
}

/* ---------------- Undo a recovery I didn't ask for (CC-700) ---------------- */

export function UndoRecovery() {
  const nav = useNavigate();
  const toast = useToast();
  const at = useLocation();
  const { refresh } = useAccount();
  // An old passkey at sign-in brings its own step along. It's read once and taken out of the address's history.
  const [found, setFound] = useState<(Recovered & { token: string }) | null>(() => (at.state as { recovered?: Recovered & { token: string } } | null)?.recovered ?? null);
  useEffect(() => { if (at.state) nav(at.pathname, { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState({ email: "", password: "", code: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Errors = {
      email: normEmail(f.email).error ? "Enter the email you sign in with" : undefined,
      password: f.password ? undefined : "Enter the password you used before",
      code: /^\d{6}$/.test(f.code) ? undefined : "Enter the 6-digit code from your authenticator app",
    };
    setErrors(errs); setMessage(undefined);
    if (Object.values(errs).some(Boolean)) { focusFirstError(ref.current, errs); return; }
    setBusy(true);
    try { setFound((await recoverySheet.undoCheck(f.email, f.password, f.code)).recovered); }
    catch (err) { const x = apiErrors(err); setErrors(x.errors); setMessage(x.message); }
    finally { setBusy(false); setF((v) => ({ ...v, password: "", code: "" })); }
  };
  const undo = async (password: string) => {
    try {
      await recoverySheet.undoFinish(found!.token, password);
      await refresh();
      toast("The recovery is undone. Your account is yours again.");
      nav("/app/account", { state: { open: "sheet" } });
    } catch (err) {
      if (!isLate(err)) throw err;
      setFound(null); setMessage(firstMessage(err));
    }
  };

  if (found) return (
    <Shell title="Undo the recovery?">
      <NewPassword email={f.email} button="Undo the recovery" busyLabel="Undoing…" onSave={undo}>
        <div className="stack" data-testid="undo-found">
          <p className="row" style={{ "--gap": "8px", alignItems: "flex-start" } as React.CSSProperties}><MotionIcon icon={ShieldCheck} size={22} /> <span>This account was recovered with a recovery sheet on <b>{pacificDay(found.recoveredAt)}</b>. You can undo it until {pacificDay(found.until)}.</span></p>
          <p className="muted">Undoing brings back the authenticator app and passkeys you had before. The password, app, codes, passkeys and sheet added since then are removed, and every device is signed out. Your old recovery codes don't come back, so make new ones after this.</p>
          <p>Choose a new password, in case someone knows the old one.</p>
        </div>
      </NewPassword>
    </Shell>
  );

  return (
    <Shell title="Someone else used my sheet">
      <form ref={ref} className="stack" onSubmit={check} noValidate>
        <FormError message={message} />
        <p>If your account was recovered with your sheet and it wasn't you, the sign-in you had before can undo it for 30 days.</p>
        <p className="small muted">Have a passkey from before? Go to Sign in and use it there. It brings you back here.</p>
        <Field id="ur-email" label="Email" error={errors.email}>
          <input id="ur-email" name="email" className="input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-invalid={!!errors.email} aria-describedby={describedBy("ur-email", errors.email)} />
        </Field>
        <Field id="ur-password" label="The password you used before" error={errors.password}>
          <input id="ur-password" name="password" className="input" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} aria-invalid={!!errors.password} aria-describedby={describedBy("ur-password", errors.password)} />
        </Field>
        <Field id="ur-code" label="6-digit code" error={errors.code} hint="From the authenticator app you used before.">
          <input id="ur-code" name="code" className="input otp tnum" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 6) })} aria-invalid={!!errors.code} aria-describedby={describedBy("ur-code", errors.code, true)} />
        </Field>
        <button className="btn lg block" disabled={busy}>{busy ? "Checking…" : "Check"}</button>
      </form>
    </Shell>
  );
}
