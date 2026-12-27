// Signed-in account state for the real (server-backed) experience (CC-172 – CC-178).

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError, auth, MFA_ENROLMENT_REQUIRED, SESSION_EXPIRED_EVENT, type AppConfig, type Me, type Role } from "../lib/api";
import { signInPath, type SignOutReason } from "../lib/signOutNotice";

interface AccountCtx {
  me: Me | null;
  config: AppConfig | null;
  /** False until the first /api/auth/me check finishes. */
  ready: boolean;
  /** False when this copy of the site has no API (e.g. a static preview). */
  available: boolean;
  setMe: (m: Me | null) => void;
  /**
   * CC-200: signed in, but a guardian or caregiver who hasn't set up two-step
   * sign-in yet. Account pages send them to the setup screen.
   */
  needsSetup: Role | null;
  refresh: () => Promise<Me | null>;
  signOut: () => Promise<void>;
  /**
   * CC-313: why this person was just signed out (everywhere, or an expired session), until they
   * sign in again. Account pages redirect to signInPath(signedOutReason) so the sign-in page can
   * still say why after their own redirect runs first.
   */
  signedOutReason: SignOutReason | null;
  /** CC-313: sign this person out here for a reason the sign-in page explains. The caller then navigates to signInPath(reason). */
  endSession: (reason: SignOutReason) => void;
  /** Cache-busting key for the profile photo URL. */
  photoKey: number;
  bumpPhoto: () => void;
}

const Ctx = createContext<AccountCtx | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [needsSetup, setNeedsSetup] = useState<Role | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);
  const [photoKey, setPhotoKey] = useState(() => Date.now());
  const [signedOutReason, setSignedOutReason] = useState<SignOutReason | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ me: Me }>("/api/me");
      setMe(r.me);
      setNeedsSetup(null);
      setSignedOutReason(null);
      return r.me;
    } catch (e) {
      setMe(null);
      if (e instanceof ApiError && e.code === MFA_ENROLMENT_REQUIRED) {
        try { setNeedsSetup((await auth.me()).user.role); } catch { setNeedsSetup(null); }
      } else setNeedsSetup(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const c = await api<AppConfig>("/api/config");
        if (alive) setConfig(c);
        await refresh();
      } catch {
        if (alive) setAvailable(false);
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => { alive = false; };
  }, [refresh]);

  const endSession = useCallback((reason: SignOutReason) => {
    setSignedOutReason(reason);
    setMe(null);
    setNeedsSetup(null);
  }, []);

  useEffect(() => {
    const onExpired = () => { endSession("expired"); nav(signInPath("expired")); };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [nav, endSession]);

  const signOut = useCallback(async () => {
    try { await api("/api/auth/signout", { method: "POST", body: {} }); } finally { setMe(null); setNeedsSetup(null); setSignedOutReason(null); }
  }, []);

  return (
    <Ctx.Provider value={{ me, config, ready, available, setMe, needsSetup, refresh, signOut, signedOutReason, endSession, photoKey, bumpPhoto: () => setPhotoKey(Date.now()) }}>
      {children}
    </Ctx.Provider>
  );
}

/** For cards on the demo's screens, which are also drawn on their own with no account around them: null there. */
export const useAccountIfAny = () => useContext(Ctx);

export function useAccount(): AccountCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAccount must be used inside <AccountProvider>");
  return c;
}

export const ROLE_INFO = {
  elder: { label: "Elder", title: "I'm the elder", line: "The person at the center of the circle. You decide who sees what.", tone: "var(--elder)", soft: "var(--elder-soft)" },
  caregiver: { label: "Caregiver", title: "I'm a caregiver", line: "Family or professional. Shifts, doses, tasks and hand-offs.", tone: "var(--care)", soft: "var(--care-soft)" },
  guardian: { label: "Legal guardian", title: "I'm the legal guardian", line: "Oversight, approvals and payments for care.", tone: "var(--guard)", soft: "var(--guard-soft)" },
} as const;
