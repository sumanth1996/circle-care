// Sprint 69: the recovery sheet's screens for someone who is signed in. Making one (CC-695), the offer during set-up
// (CC-696), its place in My account, the notice when someone uses it (CC-699) and the check of every way in (CC-702).
// The pages for someone who is locked out are in RecoverWithSheet.tsx.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Clock, Download, FileText, KeyRound, LogOut, Printer, ScanFace, ShieldCheck, Trash2 } from "lucide-react";
import { download, MotionIcon, useToast } from "../../components/ui";
import { useAccount, useAccountIfAny } from "../../data/account";
import { api, auth, recoverySheet, type Proof, type SheetInfo, type SheetState, type WaitDays } from "../../lib/api";
import { DEFAULT_WAIT, KEEP_IT, offerPutOff, pacificDay, pacificWhen, putOffOffer, SHEET_WARNING, sheetSteps, sheetText, timeLeft, WAITS } from "../../lib/recoverySheet";
import { signInPath } from "../../lib/signOutNotice";
import { apiErrors, FormError } from "./parts";
import { passkeysUsable, type PasskeyRow } from "./passkeys";
import { ProofForm } from "./proof";

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
const address = () => (typeof location === "undefined" ? "" : location.host);

/* ---------------- The sheet itself, shown once (CC-695) ---------------- */

function TheSheet({ sheetKey, info, onDone, doneLabel }: { sheetKey: string; info: SheetInfo; onDone: () => void; doneLabel: string }) {
  const [saved, setSaved] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, []);
  const groups = sheetKey.split("-");
  return (
    <div className="stack" data-testid="new-sheet">
      <div className="panel rs-sheet">
        <h3 className="t-sm" tabIndex={-1} ref={head}>Circle Care recovery sheet</h3>
        <p className="small muted">Made {pacificDay(info.madeAt)}</p>
        <p className="key-groups tnum" data-testid="sheet-key" aria-label={`Your key: ${groups.map((g) => g.split("").join(" ")).join(", ")}`}>
          {groups.map((g, i) => <span key={i}>{g}</span>)}
        </p>
        <p><b>If you're locked out</b></p>
        <ol className="reset-steps">{sheetSteps(info.waitDays, address()).map((s) => <li key={s}>{s}</li>)}</ol>
        <p>{KEEP_IT}</p>
        <p className="small">{SHEET_WARNING}</p>
      </div>
      <p><b>This is the only time the key shows.</b> Print the sheet or save it before you go on.</p>
      <div className="row wrap">
        <button type="button" className="btn" onClick={() => window.print()}><Printer size={18} aria-hidden="true" /> Print</button>
        <button type="button" className="btn secondary" onClick={() => download("circle-care-recovery-sheet.txt", sheetText(sheetKey, info.waitDays, info.madeAt, address()), "text/plain")}><Download size={18} aria-hidden="true" /> Save</button>
      </div>
      <label className="row check-row">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>I've saved it</span>
      </label>
      <button type="button" className="btn lg block" disabled={!saved} onClick={onDone}>{doneLabel}</button>
    </div>
  );
}

/** Choosing the wait (7 days is already picked), proving it's you, and then the sheet. */
export function SheetMaker({ state, onDone, onLater, doneLabel = "Done", submitLabel = "Make my sheet" }: {
  state: SheetState;
  onDone: (made: SheetInfo) => void;
  onLater?: () => void;
  doneLabel?: string;
  submitLabel?: string;
}) {
  const { config } = useAccount();
  const [waitDays, setWaitDays] = useState<WaitDays>(DEFAULT_WAIT);
  const [made, setMade] = useState<{ key: string; sheet: SheetInfo } | null>(null);
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);

  const make = async (proof?: Proof) => { setMade(await recoverySheet.make(waitDays, proof)); };
  const makeNow = async () => {
    setBusy(true); setMessage(undefined);
    try { await make(); } catch (e) { const x = apiErrors(e); setMessage(x.message ?? Object.values(x.errors).find(Boolean)); }
    setBusy(false);
  };

  if (made) return <TheSheet sheetKey={made.key} info={made.sheet} doneLabel={doneLabel} onDone={() => onDone(made.sheet)} />;

  const choice = (
    <>
      <fieldset className="field rs-waits">
        <legend className="label">If the sheet is all you have, how long should it wait?</legend>
        {WAITS.map((w) => (
          <label key={w.days} className="row check-row rs-wait">
            <input type="radio" name="waitDays" value={w.days} checked={waitDays === w.days} onChange={() => setWaitDays(w.days)} />
            <span><b>{w.label}</b>{w.days === DEFAULT_WAIT ? " (suggested)" : ""}<span className="small muted rs-wait-text">{w.text}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="small muted">With a code from your authenticator app there's no wait. Signing in the normal way stops a wait at any time. To change this later, make a new sheet.</p>
      {!state.canUndo && (
        <p className="small" data-testid="no-undo"><b>One limit:</b> undoing a recovery someone else made needs a passkey or two-step sign-in, and your account has neither. {passkeysUsable(config) ? "Add a passkey under Sign-in & security first, or " : "You can "}<Link to="/app/two-step" className="link">set up two-step sign-in</Link>.</p>
      )}
    </>
  );

  return (
    <div className="stack" data-testid="sheet-maker">
      {state.justProved ? (
        <div className="stack">
          <FormError message={message} />
          {choice}
          <button type="button" className="btn lg block" onClick={makeNow} disabled={busy}>{busy ? "Making it…" : submitLabel}</button>
        </div>
      ) : (
        <ProofForm ways={state.proof} idPrefix="rs" submitLabel={submitLabel} why="A sheet can open your whole account, so show us it's still you." onProof={make}>{choice}</ProofForm>
      )}
      {onLater && <button type="button" className="btn plain block" onClick={onLater}>Not now</button>}
    </div>
  );
}

/** CC-696 AC1: the step after the recovery codes when two-step sign-in is turned on. Skipped if it can't be loaded. */
export function SheetStep({ onNext }: { onNext: () => void | Promise<void> }) {
  const { config } = useAccount();
  const [state, setState] = useState<SheetState | null>(null);
  const [busy, setBusy] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const next = useCallback(async () => { setBusy(true); try { await onNext(); } finally { setBusy(false); } }, [onNext]);
  useEffect(() => {
    let live = true;
    recoverySheet.state().then((s) => { if (live) { if (s.sheet) void next(); else setState(s); } }).catch(() => { if (live) void next(); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state) head.current?.focus(); }, [state]);
  if (!state || busy) return <p className="muted" role="status">One moment…</p>;
  return (
    <div className="stack">
      <h2 className="t-sm row" tabIndex={-1} ref={head} style={gap("8px")}><MotionIcon icon={KeyRound} size={20} /> Make a recovery sheet</h2>
      <p>One printed page that gets you back in if you forget your password, even if your phone is gone too. Without it there may be no way back into your account.</p>
      <p className="small muted">{KEEP_IT}</p>
      {passkeysUsable(config) && <p className="small muted">A passkey helps too, since many are kept on more than one device. You can add one in My account.</p>}
      <SheetMaker state={state} doneLabel="Continue" onDone={() => void next()} onLater={() => void next()} />
    </div>
  );
}

/* ---------------- My account (CC-695, CC-696, CC-700) ---------------- */

/** Reads the sheet's state once for the panel and the hint above it. Null while loading or when it can't be read. */
export function useSheetState() {
  const [state, setState] = useState<SheetState | null>(null);
  const reload = useCallback(async () => { try { setState(await recoverySheet.state()); } catch { setState(null); } }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { state, reload };
}

export function RecoverySheetPanel({ state, reload, wanted = 0 }: { state: SheetState | null; reload: () => Promise<void>; /** Counts up each time something asks for the sheet to open. */ wanted?: number }) {
  const toast = useToast();
  const { config } = useAccount();
  const [mode, setMode] = useState<"none" | "make" | "remove">("none");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (wanted && state) { setMode("make"); box.current?.scrollIntoView({ block: "start" }); } }, [wanted, !!state]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!state) return null;
  const { sheet, undo } = state;

  const remove = async () => {
    setBusy(true); setMessage(undefined);
    try { await recoverySheet.remove(); setMode("none"); await reload(); toast("Recovery sheet removed. It no longer works."); }
    catch (e) { setMessage(apiErrors(e).message); }
    setBusy(false);
  };

  return (
    <div id="recovery-sheet" ref={box} className="stack rs-panel" style={gap("10px")} data-testid="recovery-sheet">
      <div className="kv"><span>Recovery sheet</span><span className={`badge ${sheet ? "green" : "yellow"}`}>{sheet ? "Made" : "None yet"}</span></div>
      {sheet
        ? <p className="hint">Made {pacificDay(sheet.madeAt)}. On its own it waits {sheet.waitDays} days. With a code from your authenticator app there's no wait.</p>
        : <p className="hint">Without one there may be no way back into your account if you're locked out. It's one printed page with a long key. {KEEP_IT}{passkeysUsable(config) ? " A passkey helps too, since many are kept on more than one device." : ""}</p>}
      {undo && <p className="hint" data-testid="undo-open">This account was recovered with a sheet on {pacificDay(undo.recoveredAt)}. Until {pacificDay(undo.until)}, the password and authenticator app or passkey it had before can undo that. This can't be switched off here.</p>}
      <FormError message={message} />
      {mode === "make" ? (
        <>
          {sheet && <p className="small">Your old sheet stops working as soon as the new one is made.</p>}
          <SheetMaker state={state} submitLabel={sheet ? "Make a new sheet" : "Make my sheet"} onDone={() => { setMode("none"); void reload(); }} onLater={() => { setMode("none"); void reload(); }} />
        </>
      ) : mode === "remove" ? (
        <div className="confirm-row" role="group" aria-labelledby="rs-remove-q">
          <p id="rs-remove-q" className="small">Remove your recovery sheet? The paper stops working, and without another way in you could be locked out.</p>
          <div className="row wrap">
            <button type="button" className="btn danger" onClick={remove} disabled={busy}>{busy ? "Removing…" : "Remove it"}</button>
            <button type="button" className="btn plain" onClick={() => setMode("none")} disabled={busy}>Keep it</button>
          </div>
        </div>
      ) : (
        <div className="row wrap">
          <button type="button" className="btn secondary" onClick={() => { void reload(); setMode("make"); }}><FileText size={18} aria-hidden="true" /> {sheet ? "Make a new sheet" : "Make a recovery sheet"}</button>
          {sheet && <button type="button" className="btn plain" onClick={() => setMode("remove")}><Trash2 size={16} aria-hidden="true" /> Remove sheet</button>}
        </div>
      )}
    </div>
  );
}

/* ---------------- Every way in, after a new password (CC-697 AC3, CC-702 AC3) ---------------- */

export function WaysIn({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [passkeys, setPasskeys] = useState<PasskeyRow[] | null>(null);
  const [sheet, setSheet] = useState<SheetInfo | null>(null);
  const [message, setMessage] = useState<string>();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let live = true;
    Promise.all([api<{ passkeys: PasskeyRow[] }>("/api/me/passkeys"), recoverySheet.state()])
      .then(([p, s]) => { if (live) { setPasskeys(p.passkeys); setSheet(s.sheet); } }).catch(() => { if (live) setPasskeys([]); });
    return () => { live = false; };
  }, []);
  useEffect(() => { if (passkeys) head.current?.focus(); }, [passkeys]);
  if (!passkeys) return null;
  const drop = async (what: () => Promise<unknown>, after: () => void, said: string) => {
    setMessage(undefined);
    try { await what(); after(); toast(said); } catch (e) { setMessage(apiErrors(e).message); }
  };
  return (
    <section className="sub-form stack" aria-labelledby="ways-h" data-testid="ways-in">
      <h3 id="ways-h" className="pm-h" tabIndex={-1} ref={head}>Your password is changed. Are these all yours?</h3>
      <FormError message={message} />
      {passkeys.length + (sheet ? 1 : 0) === 0
        ? <p className="small">There's no passkey or recovery sheet on your account. A recovery sheet gets you back in if you forget your password.</p>
        : (
          <>
            <p className="small">These still open your account after a password change. Remove any you don't know.</p>
            <ul className="pk-list" aria-label="Other ways into your account">
              {passkeys.map((p) => (
                <li key={p.id} className="pk-row">
                  <span><b>Passkey: {p.label}</b><span className="small muted">Added {pacificDay(p.addedAt)}</span></span>
                  <button type="button" className="btn plain sm" aria-label={`Remove the passkey ${p.label}, added ${pacificDay(p.addedAt)}`} onClick={() => void drop(() => api(`/api/me/passkeys/${p.id}`, { method: "DELETE" }), () => setPasskeys(passkeys.filter((x) => x.id !== p.id)), "Passkey removed")}><Trash2 size={16} aria-hidden="true" /> Remove</button>
                </li>
              ))}
              {sheet && (
                <li className="pk-row">
                  <span><b>Recovery sheet</b><span className="small muted">Made {pacificDay(sheet.madeAt)}</span></span>
                  <button type="button" className="btn plain sm" aria-label={`Remove the recovery sheet made ${pacificDay(sheet.madeAt)}`} onClick={() => void drop(() => recoverySheet.remove(), () => setSheet(null), "Recovery sheet removed. It no longer works.")}><Trash2 size={16} aria-hidden="true" /> Remove</button>
                </li>
              )}
            </ul>
          </>
        )}
      <div className="row wrap"><button type="button" className="btn" onClick={onClose}>{passkeys.length || sheet ? "They're all mine" : "Got it"}</button></div>
    </section>
  );
}

/* ---------------- Someone used my sheet (CC-699) ---------------- */

const CHECK_EVERY_MS = 60_000;

/**
 * A full page for anyone signed in, wherever they are on the site: a waiting recovery with Stop it, or the news that
 * signing in just stopped one. Checked when a page opens, at most once a minute.
 */
export function RecoveryNotice() {
  const { me, endSession } = useAccount();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [state, setState] = useState<SheetState | null>(null);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const last = useRef(0);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (Date.now() - last.current < CHECK_EVERY_MS) return;
    last.current = Date.now();
    let live = true;
    recoverySheet.state().then((s) => { if (live) setState(s); }).catch(() => undefined);
    return () => { live = false; };
  }, [pathname, me?.id]);

  // Sprint 70, CC-705: the same page for a new password that is waiting after an emailed link. The sheet comes first.
  const bySheet = !!(state?.stopped || (!mine && state?.waiting));
  const waiting = mine ? null : state?.waiting ?? state?.reset?.waiting;
  const stopped = state?.stopped ?? (bySheet ? null : state?.reset?.stopped);
  const show = !!(waiting || stopped);
  useEffect(() => { if (show) head.current?.focus(); }, [show, !!stopped]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMessage(undefined);
    try { await fn(); } catch (e) { setMessage(apiErrors(e).message); }
    setBusy(false);
  };
  const stop = () => run(async () => { await recoverySheet.stop(); setState(await recoverySheet.state()); });
  const leave = (open?: "sheet" | "password") => run(async () => {
    await recoverySheet.seen();
    setState((s) => (s ? { ...s, stopped: null, reset: undefined } : s));
    if (open) nav("/app/account", { state: { open } });
  });
  const signOutAll = () => run(async () => { await recoverySheet.seen(); await auth.signOutEverywhere(); setState(null); endSession("everywhere"); nav(signInPath("everywhere")); });
  /** Tab stays inside the page while it's open, as in the other dialogs. */
  const keep = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled])")];
    const first = all[0], end = all.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === head.current)) { e.preventDefault(); end?.focus(); }
    else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first?.focus(); }
  };

  return (
    <div className="iw-backdrop rs-notice" onKeyDown={keep}>
      <div className="iw-dialog" role="alertdialog" aria-modal="true" aria-labelledby="rn-title" aria-describedby="rn-text" data-testid="recovery-notice">
        <h2 id="rn-title" tabIndex={-1} ref={head} className="row" style={gap("8px")}>{stopped ? <MotionIcon icon={ShieldCheck} size={24} /> : <MotionIcon icon={Clock} size={24} />} {bySheet ? "Someone used your recovery sheet" : "Someone asked for a new password"}</h2>
        <FormError message={message} />
        {stopped ? (
          <>
            <p id="rn-text">They started on {pacificWhen(stopped.startedAt)}. <b>We stopped it on {pacificWhen(stopped.stoppedAt)}{bySheet ? ", and that sheet no longer works" : ", and the new password never worked"}.</b> Nothing on your account was changed.</p>
            <p className="small muted">{bySheet ? "If that was you, you're back in and only need a new sheet. If it wasn't, choose a new password too." : "They used a link we emailed you. If that was you, you're back in. If it wasn't, someone can read your email: change its password too."}</p>
            <div className="stack" style={gap("8px")}>
              {bySheet && <button type="button" className="btn block" onClick={() => void leave("sheet")} disabled={busy}><FileText size={18} aria-hidden="true" /> Make a new sheet</button>}
              <button type="button" className="btn secondary block" onClick={() => void leave("password")} disabled={busy}><KeyRound size={18} aria-hidden="true" /> Change my password</button>
              <button type="button" className="btn secondary block" onClick={() => void signOutAll()} disabled={busy}><LogOut size={18} aria-hidden="true" /> Sign out everywhere</button>
              <button type="button" className="btn plain block" onClick={() => void leave()} disabled={busy}>Continue</button>
            </div>
          </>
        ) : waiting ? (
          <>
            <p id="rn-text">They started on {pacificWhen(waiting.startedAt)}. {waiting.ready ? <b>The wait is over, so they can {bySheet ? "choose a new password for your account" : "sign in with the new password"} now.</b> : <><b>In {timeLeft(waiting.readyAt)}, on {pacificWhen(waiting.readyAt)}</b>, they can {bySheet ? "choose a new password for your account" : "sign in with it and your old password stops working"}.</>}</p>
            <p className="small muted">If this wasn't you, stop it now.{bySheet ? " The sheet stops working too." : ""}</p>
            <div className="stack" style={gap("8px")}>
              <button type="button" className="btn danger block" onClick={() => void stop()} disabled={busy}>{busy ? "Stopping…" : "Stop it"}</button>
              <button type="button" className="btn plain block" onClick={() => setMine(true)} disabled={busy}>It was me, keep waiting</button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------- Elder's home (CC-696 AC2) ---------------- */

/** One calm card for an Elder signed in to an account with no sheet. Not now puts it off for a week. */
export function ElderSheetCard() {
  const { me, config } = useAccountIfAny() ?? { me: null, config: null };
  const nav = useNavigate();
  const [state, setState] = useState<SheetState | null>(null);
  const [later, setLater] = useState(() => offerPutOff());
  const elder = me?.role === "elder";
  useEffect(() => {
    if (!elder || later) return;
    let live = true;
    recoverySheet.state().then((s) => { if (live) setState(s); }).catch(() => undefined);
    return () => { live = false; };
  }, [elder, later]);
  if (!elder || later || !state || state.sheet) return null;
  return (
    <section className="panel ts-card" aria-labelledby="rs-offer-h" data-testid="sheet-offer">
      <div className="stack" style={gap("10px")}>
        <h2 id="rs-offer-h" className="ts-title">A way back in, on paper</h2>
        <p className="ts-text">If you forget your password, one printed page can get you back into your account. {KEEP_IT}</p>
        {passkeysUsable(config) && <p className="ts-text"><ScanFace size={20} aria-hidden="true" /> A passkey helps too, since many are kept on more than one device.</p>}
        <div className="row wrap" style={gap("10px")}>
          <button type="button" className="btn lg" onClick={() => nav("/app/account", { state: { open: "sheet" } })}>Make my sheet</button>
          <button type="button" className="btn lg plain" onClick={() => { putOffOffer(); setLater(true); }}>Not now</button>
        </div>
      </div>
    </section>
  );
}
