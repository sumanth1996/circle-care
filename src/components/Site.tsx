import { useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { Logo } from "./Logo";
import { useAccount } from "../data/account";
import { photos } from "../data/images";
import { HomeScreenFooterButton } from "./homeScreenSheet"; // Sprint 60, CC-569
import "../pages/landing.css";
import "../pages/site/sprint42-website.css";

const links = [
  { to: "/how-it-works", label: "How it works" },
  { to: "/features", label: "Features" },
  { to: "/who-its-for", label: "Who it's for" },
  { to: "/privacy", label: "Privacy" },
  { to: "/pilot", label: "Join the pilot" },
];

/** Shared marketing-site chrome: translucent Apple-style nav (with a mobile menu) and footer. */
export function SiteNav() {
  const [open, setOpen] = useState(false);
  const { me, available } = useAccount();
  return (
    <nav className="lp-nav" aria-label="Main">
      <div className="lp-nav-inner">
        <Link to="/" className="lp-brand" aria-label="Circle Care home"><Logo size={24} /> Circle Care</Link>
        <div className="lp-links">
          {links.map((l) => <NavLink key={l.to} to={l.to}>{l.label}</NavLink>)}
        </div>
        {available && !me && <Link to="/app/login" className="lp-signin">Sign in</Link>}
        {me ? <Link to="/app/account" className="btn sm lp-open">My account</Link> : <Link to={available ? "/app/join" : "/app"} className="btn sm lp-open">{available ? "Get started" : "Open the app"}</Link>}
        <button className="lp-burger" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={22} /> : <Menu size={22} />}</button>
      </div>
      {open && (
        <div className="lp-menu">
          {links.map((l) => <NavLink key={l.to} to={l.to} onClick={() => setOpen(false)}>{l.label}</NavLink>)}
          {available && !me && <NavLink to="/app/login" onClick={() => setOpen(false)}>Sign in</NavLink>}
          <NavLink to="/app" onClick={() => setOpen(false)}>Try the demo</NavLink>
          {me ? <Link to="/app/account" className="btn block" onClick={() => setOpen(false)}>My account</Link> : <Link to={available ? "/app/join" : "/app"} className="btn block" onClick={() => setOpen(false)}>{available ? "Get started" : "Open the app"}</Link>}
        </div>
      )}
    </nav>
  );
}

/** CC-334: the footer's three columns. Product, Pilot and Trust reach every website page and the demo. */
export const FOOTER_COLUMNS: { id: string; title: string; links: { to: string; label: string }[] }[] = [
  { id: "product", title: "Product", links: [{ to: "/features", label: "Features" }, { to: "/how-it-works", label: "How it works" }, { to: "/who-its-for", label: "Who it's for" }] },
  { id: "pilot", title: "Pilot", links: [{ to: "/pilot", label: "Join the pilot" }, { to: "/app", label: "Try the demo" }] },
  { id: "trust", title: "Trust", links: [{ to: "/privacy", label: "Privacy" }, { to: "/accessibility", label: "Accessibility" }, { to: "/whats-new", label: "What's new" }, { to: "/status", label: "Status" }] },
];

export function SiteFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap stack" style={{ "--gap": "14px" } as React.CSSProperties}>
        <div className="foot-grid">
          <div className="foot-brand">
            <Link to="/" className="foot-home"><Logo size={22} /> Circle Care</Link>
            <span className="foot-blurb">One private circle for an older adult, their caregivers and family.</span>
          </div>
          <nav className="foot-nav" aria-label="Footer">
            {FOOTER_COLUMNS.map((c) => (
              <div key={c.id} className="foot-col">
                <h2 id={`foot-${c.id}`} className="foot-h">{c.title}</h2>
                <ul aria-labelledby={`foot-${c.id}`}>
                  {c.links.map((l) => <li key={l.to}><Link to={l.to}>{l.label}</Link></li>)}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        {/* Sprint 60, CC-569: how to add Circle Care to a phone's home screen, step by step. */}
        <HomeScreenFooterButton />
        {/* CC-334: the only place on each website page that says so (the homepage hero's copy of it moved here). */}
        <p className="fine-print foot-demo-note">Everyone shown is a fictional demo profile.</p>
        {/* CC-315: the disclaimer and photo credits are fine print (12px, grey), as on apple.com and Google. */}
        <p className="fine-print foot-disclaimer"><b>Circle Care</b> is a product concept. The demo uses fictional people and runs entirely in your browser. Accounts are stored in Circle Care's database with Social Security numbers encrypted and payment details tokenized; test environments accept test data only.</p>
        <p className="fine-print foot-credits">
          Photos from Unsplash, used under the Unsplash License:{" "}
          {Object.values(photos).map((p, i, arr) => (
            <span key={p.page}><a href={p.page} target="_blank" rel="noreferrer">{p.credit}</a>{i < arr.length - 1 ? ", " : "."}</span>
          ))}
        </p>
      </div>
    </footer>
  );
}

export function SitePage({ children }: { children: ReactNode }) {
  return (
    <div className="lp">
      <SiteNav />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}

export function PageHero({ kicker, title, lede, children }: { kicker: string; title: string; lede: string; children?: ReactNode }) {
  return (
    <header className="sub-hero">
      <p className="sub-kicker">{kicker}</p>
      <h1 className="t-xl balance">{title}</h1>
      <p className="lede balance">{lede}</p>
      {children}
    </header>
  );
}
