import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Compass } from "lucide-react";
import { SitePage } from "../../components/Site";
import { RingArcs } from "../../components/ring";
import { MotionIcon } from "../../components/ui";
import { routePersona } from "../../components/demoTour/routePersona";
import { useOptionalStore } from "../../data/storeContext";
import { useAccount } from "../../data/account";
import type { Persona } from "../../data/types";

/* Sprint 41, CC-326: a friendly page for a link that doesn't exist.
   It used to send every unknown link to Home without a word. Now it says so, in the website's header, text sizes
   and fine print, and offers Home and Sign in; inside the app, Back to my circle comes first. Focus starts on the
   heading, so a screen reader says it first. The page only reads: it writes nothing to the audit log, raises no
   alert and calls no server, so nothing about the visit is kept beyond the normal server log. */

export const NOT_FOUND_TITLE = "We can't find that page";

export type NotFoundLinks = {
  /** Where Back to my circle goes, or null outside the app (the button isn't shown). */
  circle: string | null;
  /** Where Sign in goes. */
  signIn: string;
};

/** Whether a path is inside the app (/app and everything under it). */
export const inApp = (path: string) => /^\/app(\/|$)/.test(path);

/**
 * The page's links for a path. Back to my circle opens the person's own home: the person the path names
 * (/app/elder/... is Elder's), else whoever is signed in on this device, else the demo start page to pick one.
 * Sign in opens the account sign-in where this copy of the site has accounts, else the demo start page.
 */
export function notFoundLinks(path: string, persona: Persona | null, signedIn: Partial<Record<Persona, boolean>>, accounts: boolean): NotFoundLinks {
  let circle: string | null = null;
  if (inApp(path)) {
    const who = routePersona(path) ?? (persona && signedIn[persona] ? persona : null);
    circle = who ? `/app/${who}` : "/app";
  }
  return { circle, signIn: accounts ? "/app/login" : "/app" };
}

/** The page's own content, without the website's header and footer. */
export function NotFoundView({ circle, signIn }: NotFoundLinks) {
  const title = useRef<HTMLHeadingElement>(null);
  const nav = useNavigate();
  // AC3: focus starts on the heading, so it's the first thing a screen reader says.
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className="nf" aria-labelledby="nf-title">
      <div className="nf-ring" aria-hidden="true">
        <RingArcs total={4} done={3} size={168} stroke={14} glow className="dr nf-arcs" />
        <span className="nf-mark"><MotionIcon icon={Compass} size={30} /></span>
      </div>
      <h1 id="nf-title" ref={title} tabIndex={-1} className="t-xl balance nf-title">{NOT_FOUND_TITLE}</h1>
      <p className="lede balance nf-lede">This link may be out of date, or part of it may be missing.</p>
      <div className="nf-actions">
        {circle && <Link to={circle} className="nf-btn dark">Back to my circle</Link>}
        <Link to="/" className={circle ? "nf-btn glass" : "nf-btn dark"}>Go home</Link>
        <Link to={signIn} className="nf-btn glass">Sign in</Link>
        {/* Sprint 50, CC-467: Go back returns to the page the person came from; with nowhere to go back to, Home. */}
        <button type="button" className="nf-btn glass" data-testid="nf-back" onClick={() => (window.history.length > 1 ? nav(-1) : nav("/"))}>Go back</button>
      </div>
    </section>
  );
}

export default function NotFound() {
  const { pathname } = useLocation();
  const store = useOptionalStore();
  const { available } = useAccount();
  const links = notFoundLinks(pathname, store?.state.persona ?? null, store?.state.signedIn ?? {}, available);

  // The browser tab says so too, and goes back to the site's name when the person moves on.
  useEffect(() => {
    const before = document.title;
    document.title = "Page not found - Circle Care";
    return () => { document.title = before; };
  }, []);

  return (
    <SitePage>
      {/* A new link opens fresh, so focus starts on the heading again. */}
      <NotFoundView key={pathname} {...links} />
    </SitePage>
  );
}
