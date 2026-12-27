// Sprint 70, CC-705: the address an account signs in with. A line in Sign-in & security, a card that asks an older
// account once, and the page the emailed link opens. All of it stays out of sight while Circle Care sends no email.

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { MailCheck } from "lucide-react";
import { Logo } from "../../components/Logo";
import { useToast } from "../../components/ui";
import { useAccount } from "../../data/account";
import { ApiError, auth, type EmailState } from "../../lib/api";
import { pacificDay } from "../../lib/recoverySheet";
import { apiErrors, FormError } from "./parts";
import "./account.css";

/** The address's state, once the server says email works. Null before that, and when it can't be read. */
export function useEmailState() {
  const { config } = useAccount();
  const on = !!config?.emailDelivery;
  const [state, setState] = useState<EmailState | null>(null);
  const reload = useCallback(async () => { try { setState(on ? await auth.emailState() : null); } catch { setState(null); } }, [on]);
  useEffect(() => { void reload(); }, [reload]);
  return { state, setState };
}

/** Asked for: how the link is getting on. */
function useSend(done: () => void) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const send = async () => {
    setBusy(true); setMessage(undefined);
    try { const r = await auth.sendEmailLink(); if (r.sent) setSent(true); else if (r.confirmed) done(); else setMessage("We couldn't send it just now. Please try again later."); }
    catch (e) { setMessage(apiErrors(e).message); }
    setBusy(false);
  };
  return { sent, busy, message, send };
}
const SENT = (address: string) => `We sent a link to ${address}. Open it within 24 hours and sign in there to confirm it.`;

/** In Sign-in & security: whether the address is confirmed, and a link to confirm it. */
export function EmailAddress({ state, setState }: { state: EmailState | null; setState: (s: EmailState | null) => void }) {
  const { sent, busy, message, send } = useSend(() => { if (state) setState({ ...state, confirmedAt: new Date().toISOString() }); });
  if (!state) return null;
  return (
    <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties} data-testid="email-address">
      <div className="kv"><span>Email</span><span className={`badge ${state.confirmedAt ? "green" : "yellow"}`}>{state.confirmedAt ? "Confirmed" : "Not confirmed"}</span></div>
      <p className="hint">{state.confirmedAt
        ? `${state.address}, confirmed ${pacificDay(state.confirmedAt)}. We can email you a link if you forget your password.`
        : `${state.address}. Until you confirm it, we can't email you a link if you forget your password.`}</p>
      <FormError message={message} />
      {!state.confirmedAt && (sent
        ? <p role="status">{SENT(state.address)}</p>
        : <div className="row wrap"><button type="button" className="btn secondary" onClick={() => void send()} disabled={busy}>{busy ? "Sending…" : "Email me a link"}</button></div>)}
    </div>
  );
}

/** AC2: an account from before email worked is asked once, at the top of My account. Either answer ends it. */
export function AskForEmail({ state, setState }: { state: EmailState | null; setState: (s: EmailState | null) => void }) {
  const { sent, busy, message, send } = useSend(() => undefined);
  if (!state?.ask) return null;
  const skip = () => { setState({ ...state, ask: false }); void auth.skipEmail().catch(() => undefined); };
  return (
    <section className="panel tint stack" aria-labelledby="ask-email-h" data-testid="ask-email">
      <h2 id="ask-email-h" className="t-sm">Is {state.address} your email?</h2>
      {sent ? (
        <>
          <p role="status">{SENT(state.address)}</p>
          <div className="row wrap"><button type="button" className="btn secondary" onClick={() => setState({ ...state, ask: false })}>Got it</button></div>
        </>
      ) : (
        <>
          <p>Confirm it, and we can email you a link if you ever forget your password. Skip this if the address isn't yours.</p>
          <FormError message={message} />
          <div className="row wrap">
            <button type="button" className="btn" onClick={() => void send()} disabled={busy}>{busy ? "Sending…" : "Email me a link"}</button>
            <button type="button" className="btn plain" onClick={skip} disabled={busy}>Skip</button>
          </div>
        </>
      )}
    </section>
  );
}

/** What the emailed link opens. It confirms only signed in to the account it was sent for, and only on a press. */
export function ConfirmEmail() {
  const nav = useNavigate();
  const toast = useToast();
  const at = useLocation();
  const [params] = useSearchParams();
  const { me, needsSetup, ready } = useAccount();
  // Read the token once, from the link or from the sign-in page, then take it out of the address and the history.
  const [token] = useState(() => params.get("token") ?? (at.state as { confirmEmail?: string } | null)?.confirmEmail ?? "");
  useEffect(() => { if (params.get("token") || at.state) nav("/app/confirm-email", { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [address, setAddress] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (address) head.current?.focus(); }, [address]);
  const signedIn = !!me || !!needsSetup;
  const home = needsSetup ? "/app/two-step" : "/app/account";
  const signIn = () => nav("/app/login", { state: { confirmEmail: token } });
  const confirm = async () => {
    setBusy(true); setMessage(undefined);
    try { setAddress((await auth.confirmEmail(token)).address); toast("Your email is confirmed"); }
    catch (e) { if (e instanceof ApiError && e.status === 401) signIn(); else setMessage(apiErrors(e).message); }
    setBusy(false);
  };
  return (
    <main className="acct-shell">
      <div className="acct-head">
        <Logo size={56} />
        <h1 className="t-lg" tabIndex={-1} ref={head}>{address ? "Your email is confirmed" : "Confirm your email"}</h1>
      </div>
      <section className="acct-card panel narrow">
        <div className="stack">
          {address ? (
            <>
              <p className="row" style={{ "--gap": "8px", alignItems: "flex-start" } as React.CSSProperties}><MailCheck size={22} aria-hidden="true" /> <span>If you ever forget your password, we can send a link to <b>{address}</b>.</span></p>
              <Link to={home} className="btn lg block">{needsSetup ? "Carry on setting up" : "Go to My account"}</Link>
            </>
          ) : !token ? (
            <>
              <p>This page opens from the link we email you. You can ask for one in My account, under Sign-in & security.</p>
              <Link to={signedIn ? home : "/app/login"} className="btn lg block">{signedIn ? "Go to My account" : "Sign in"}</Link>
            </>
          ) : !ready ? <p className="muted" role="status">One moment…</p> : !signedIn ? (
            <>
              <p>Sign in to the account this email was sent for, and we'll confirm the address. That way nobody else can do it with the link alone.</p>
              <button type="button" className="btn lg block" onClick={signIn}>Sign in to confirm</button>
              <p className="small muted">You don't have a Circle Care account? Then someone typed your address by mistake. Close this page and nothing happens.</p>
            </>
          ) : (
            <>
              <FormError message={message} />
              <p>Is the email this link came to yours? Confirming it lets us send you a link there if you forget your password.</p>
              <button type="button" className="btn lg block" onClick={() => void confirm()} disabled={busy}>{busy ? "Confirming…" : "Yes, confirm it"}</button>
              <Link to={home} className="btn plain block">Not now</Link>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
