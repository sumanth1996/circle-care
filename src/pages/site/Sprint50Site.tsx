import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Keyboard, ZoomIn, Eye, MessageSquareText, UserRound, HeartHandshake, ShieldCheck, Users, Sparkles, CirclePlus, MailOpen } from "lucide-react";
import { SitePage, PageHero } from "../../components/Site";
import { MotionIcon } from "../../components/ui";
import { useT } from "./homeLang"; // Sprint 62, CC-585
import whatsNew from "../../data/whats-new.json";

/* Sprint 50: three public pages (Accessibility, What's new, I was invited) and the two doors into the app.
   Wording rule for all three: they say what the product does today, in plain words. They make no promise about
   laws, certifications or prices (Sumanth's limit on legal and money wording). */

export function useTitle(title: string) {
  useEffect(() => {
    const before = document.title;
    document.title = `${title} - Circle Care`;
    return () => { document.title = before; };
  }, [title]);
}

/* ---------- CC-454: two doors ---------- */

/** The two ways into Circle Care: starting a new circle, or joining one someone else started. */
export function TwoDoors({ className = "" }: { className?: string }) {
  const t = useT(); // Sprint 62, CC-585
  return (
    <div className={`two-doors ${className}`.trim()} role="group" aria-label={t("How do you want to start?")}>
      <Link to="/app/join" className="door" data-testid="door-start">
        <span className="door-icon" aria-hidden="true"><MotionIcon icon={CirclePlus} size={24} /></span>
        <span className="door-text"><b>{t("Start a circle")}</b><span>{t("Set one up for yourself or someone you help.")}</span></span>
      </Link>
      <Link to="/invited" className="door" data-testid="door-invited">
        <span className="door-icon" aria-hidden="true"><MotionIcon icon={MailOpen} size={24} /></span>
        <span className="door-text"><b>{t("I was invited")}</b><span>{t("Someone asked you to join their circle.")}</span></span>
      </Link>
    </div>
  );
}

export const INVITED_ROLES: { id: string; name: string; icon: typeof UserRound; text: string }[] = [
  { id: "elder", name: "Elder", icon: UserRound, text: "The person the circle is for. Elder decides who sees what, and can change it any time." },
  { id: "caregiver", name: "Caregiver", icon: HeartHandshake, text: "Visits and helps day to day. Sees the schedule, tasks and medicines Elder shares with them." },
  { id: "guardian", name: "Legal guardian", icon: ShieldCheck, text: "Helps with bigger decisions and is told when something needs attention." },
  { id: "family", name: "Family member", icon: Users, text: "Stays close. Sees the updates Elder chooses to share with family." },
];

/** The demo circle's waiting invitation (the respite caregiver), where a real invitation link would land. */
export const DEMO_INVITATION = "/app/invite/m-respite";

/** CC-454: what joining a circle means, before the invitation code step. */
export function Invited() {
  useTitle("I was invited");
  return (
    <SitePage>
      <PageHero kicker="I was invited" title="Someone wants you in their circle." lede="A circle is a small, private group around one older adult. Here is what each person does, and what happens next." />
      <section className="lp-wrap inv" aria-labelledby="inv-roles">
        <h2 id="inv-roles" className="t-md">Who's in a circle</h2>
        <ul className="inv-roles">
          {INVITED_ROLES.map((r) => (
            <li key={r.id} className="inv-role" data-testid={`inv-role-${r.id}`}>
              <span className="inv-icon" aria-hidden="true"><MotionIcon icon={r.icon} size={22} /></span>
              <span><b>{r.name}</b><span>{r.text}</span></span>
            </li>
          ))}
        </ul>
        <p className="inv-note"><b>Elder decides who sees what.</b> You'll only see what Elder chooses to share with your role, and every view is logged where Elder can read it.</p>
        <h2 className="t-md">What happens next</h2>
        <ol className="inv-steps">
          <li>Open the invitation link from your text or email. It brings you to your invitation.</li>
          <li>Check your name and your role, then choose a password.</li>
          <li>You're in. Elder can see that you joined.</li>
        </ol>
        <div className="inv-actions">
          <Link to={DEMO_INVITATION} className="hbtn dark" data-testid="open-invitation">See an example invitation</Link>
          <Link to="/how-it-works" className="hbtn glass">How Circle Care works</Link>
        </div>
        <p className="fine-print">Lost the link? Ask the person who invited you to send it again. Invitations are only for the person they were sent to.</p>
      </section>
    </SitePage>
  );
}

/* ---------- CC-455: accessibility ---------- */

export const ACCESSIBILITY_CHECKS: { id: string; icon: typeof Eye; title: string; text: string }[] = [
  { id: "auto", icon: Eye, title: "Checked on every change", text: "Each build runs an automatic accessibility check (axe, set to the WCAG 2.1 AA rules) on the website and the app's main screens. A failing check stops the build." },
  { id: "text", icon: ZoomIn, title: "Text at 200%", text: "Pages are tested with text twice as large. Nothing should be cut off or overlap, and you shouldn't need to scroll sideways." },
  { id: "keys", icon: Keyboard, title: "Keyboard only", text: "Every button and link can be reached with Tab and used with Enter or Space. The first Tab on the home page offers Skip to content." },
  { id: "words", icon: MessageSquareText, title: "Plain words and read aloud", text: "Screens use short sentences, and Elder can have reminders read aloud at a slower speed." },
];

/** CC-455: how the site and app are checked for accessibility, and how to tell us about a problem. */
export function Accessibility() {
  useTitle("Accessibility");
  return (
    <SitePage>
      <PageHero kicker="Accessibility" title="Made to be used by everyone in the circle." lede="Many people in a circle have trouble seeing, hearing or using a phone. Here is how we check Circle Care, and how to tell us when something doesn't work for you." />
      <section className="lp-wrap acc" aria-labelledby="acc-checks">
        <h2 id="acc-checks" className="t-md">How we check</h2>
        <ul className="acc-list">
          {ACCESSIBILITY_CHECKS.map((c) => (
            <li key={c.id} className="acc-item" data-testid={`acc-${c.id}`}>
              <span className="acc-icon" aria-hidden="true"><MotionIcon icon={c.icon} size={22} /></span>
              <span><b>{c.title}</b><span>{c.text}</span></span>
            </li>
          ))}
        </ul>
        <h2 className="t-md">Tell us about a problem</h2>
        <p>In the app, open <b>Help</b> and choose <b>Report a problem</b>. Say what you were trying to do and what got in the way. You don't need to include anything about your health.</p>
        <p className="fine-print">This page describes how we test today. We keep finding things to fix, and we list what changed on <Link to="/whats-new">What's new</Link>.</p>
      </section>
    </SitePage>
  );
}

/* ---------- CC-469: what's new ---------- */

export type WhatsNewEntry = { sprint: number; date: string; notes: string[] };
export const WHATS_NEW: WhatsNewEntry[] = [...(whatsNew as WhatsNewEntry[])].sort((a, b) => b.sprint - a.sprint);

/** CC-469: short notes on what changed, newest first. Written by each build from docs/wiki/whats-new.md. */
export function WhatsNew() {
  useTitle("What's new");
  return (
    <SitePage>
      <PageHero kicker="What's new" title="What changed lately." lede="A few plain lines for each update, newest first." />
      <section className="lp-wrap wn" aria-label="Updates">
        <ol className="wn-list">
          {WHATS_NEW.map((e) => (
            <li key={e.sprint} className="wn-entry" data-testid={`wn-${e.sprint}`}>
              <h2 className="wn-head"><span className="wn-mark" aria-hidden="true"><MotionIcon icon={Sparkles} size={18} /></span>{e.date}</h2>
              <ul className="wn-notes">{e.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </li>
          ))}
        </ol>
      </section>
    </SitePage>
  );
}

/** CC-455: the home page's first Tab stop. It moves focus to the page's main content. HashRouter owns the address's
    #, so this is a button that focuses main rather than a #main link. */
export function SkipToContent() {
  const t = useT(); // Sprint 62, CC-585
  const go = () => {
    const main = document.querySelector("main");
    if (!main) return;
    if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
    (main as HTMLElement).focus();
  };
  return <button type="button" className="skip-link" data-testid="skip-to-content" onClick={go}>{t("Skip to content")}</button>;
}

