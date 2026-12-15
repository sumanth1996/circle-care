// Sprint 50, CC-465: warn before an idle session signs out. Lives apart from the other Sprint 50 screens because it
// runs around the whole app, for anyone signed in to an account, outside the demo's store.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useAccount } from "../data/account";
import { api } from "../lib/api";
import { lastActivity, noteActivity, onActivity } from "../lib/activity";
import { signInPath } from "../lib/signOutNotice";

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-465: warn before an idle session signs out                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

export const WARN_BEFORE_MS = 2 * 60_000;

/**
 * Two minutes before the idle limit, a dialog asks "Stay signed in?" with a countdown. Stay signed in refreshes the
 * server session without a reload; Sign out now signs out. Activity in any tab (an API call) resets every tab, through
 * a BroadcastChannel. Focus moves into the dialog and it is announced as an alert dialog.
 */
export function IdleWarning({ idleMinutes, lastActivity, onStay, onSignOut, onExpired }: {
  idleMinutes: number;
  /** Epoch ms of the last activity the server saw. */
  lastActivity: number;
  onStay: () => void | Promise<void>;
  onSignOut: () => void;
  /** The limit passed with no answer: the server has already ended the session. */
  onExpired?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const stayRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = lastActivity + idleMinutes * 60_000 - now;
  const show = left <= WARN_BEFORE_MS && left > 0;
  useEffect(() => { if (show) stayRef.current?.focus(); }, [show]);
  const expired = left <= 0;
  useEffect(() => { if (expired) onExpired?.(); }, [expired]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null;
  const secs = Math.max(0, Math.ceil(left / 1000));
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, "0");
  return (
    <div className="iw-backdrop">
      <div className="iw-dialog" role="alertdialog" aria-modal="true" aria-labelledby="iw-title" aria-describedby="iw-desc">
        <h2 id="iw-title">Stay signed in?</h2>
        <p id="iw-desc">You'll be signed out in <b className="iw-count">{mm}:{ss}</b> because nothing has happened for a while.</p>
        <div className="row iw-actions" style={gap("8px")}>
          <button ref={stayRef} type="button" className="btn" onClick={() => void onStay()}>Stay signed in</button>
          <button type="button" className="btn secondary" onClick={onSignOut}>Sign out now</button>
        </div>
      </div>
    </div>
  );
}

/** Watches the signed-in account's activity and shows the warning when it is due. Nothing for the demo personas. */
export function IdleWatch() {
  const { me, config, signOut, endSession } = useAccount();
  const nav = useNavigate();
  const [last, setLast] = useState(lastActivity);
  useEffect(() => onActivity(setLast), []);
  // Signing in counts as activity.
  useEffect(() => { if (me) noteActivity(); }, [me]);
  const minutes = config?.sessionIdleMinutes;
  if (!me || !minutes) return null;
  return (
    <IdleWarning idleMinutes={minutes} lastActivity={last}
      onStay={async () => { try { await api("/api/session/touch", { method: "POST" }); } catch { /* the expiry handler takes over */ } }}
      onSignOut={() => { void signOut().then(() => nav(signInPath())); }}
      onExpired={() => { endSession("expired"); nav(signInPath("expired")); }} />
  );
}
