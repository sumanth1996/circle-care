// Sprint 62: the homepage's front door. One "Try the demo" button used in every place (CC-571) and a small copy in the
// header once the hero has scrolled away (CC-572); How it works in three numbered cards, each opening its demo screen
// (CC-573, CC-574); one plain promise under the headline (CC-575); a "Demo data" tag on every picture (CC-576); the
// 60-second walkthrough, or a still picture with three captions when motion is reduced (CC-581, CC-582); and a short
// "Why I built this" note (CC-583). Every person shown is a dummy profile. No health, legal, price or HIPAA claims.

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { CirclePlus, ShieldCheck, Sunset, Play } from "lucide-react";
import { MotionIcon } from "../../components/ui";
import { RingArcs } from "../../components/ring";
import { seePath, type SeeKey } from "../../lib/itemLink";
import { reducesMotion } from "../../lib/motionPref";
import { useT } from "./homeLang";
import "./sprint62-site.css";

/* ---------- CC-571, CC-572: one Try the demo button ---------- */

export const TRY_DEMO = "Try the demo";
/** Where Try the demo goes: the demo start page, with the guided demo and the four labelled dummy profiles. */
export const DEMO_START = "/app";

/** CC-571: the one button, so its words and look can't drift. `compact` is the header's smaller copy (CC-572). */
export function TryDemoButton({ compact = false }: { compact?: boolean }) {
  const t = useT();
  return <Link to={DEMO_START} className={compact ? "hbtn dark s62-demo-sm" : "hbtn dark"}>{t(TRY_DEMO)}</Link>;
}

/** CC-571: the same button after a section, centred on its own row. */
export function TryDemoRow() {
  return <div className="home-ctas center s62-demo-row"><TryDemoButton /></div>;
}

/** Whether the homepage should hold still: the device setting or the in-app switch (CC-497, CC-498), kept up to date. */
export function useStill() {
  const [still, setStill] = useState(reducesMotion);
  useEffect(() => {
    setStill(reducesMotion());
    const q = typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : undefined;
    const on = () => setStill(reducesMotion());
    q?.addEventListener?.("change", on);
    return () => q?.removeEventListener?.("change", on);
  }, []);
  return still;
}

/**
 * CC-572: the header's small Try the demo, shown only while the hero is out of view. An IntersectionObserver watches the
 * hero (no scroll listener); when the hero comes back, the header copy goes, so the two are never on screen together.
 * With motion reduced it appears without sliding. It sits at the right of the header, away from the skip link.
 */
export function HeaderDemoButton() {
  const [show, setShow] = useState(false);
  const still = useStill();
  useEffect(() => {
    const hero = document.querySelector("section.home-hero");
    if (!hero || typeof IntersectionObserver === "undefined") return;
    // The header covers the top 56px, so the hero counts as gone once it slips under it.
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting), { rootMargin: "-56px 0px 0px 0px" });
    io.observe(hero);
    return () => io.disconnect();
  }, []);
  if (!show) return null;
  return <span className={`s62-head-demo${still ? " is-still" : ""}`} data-testid="header-demo"><TryDemoButton compact /></span>;
}

/* ---------- CC-575: the promise ---------- */

export const PROMISE = "The Elder decides who sees what. The family closes the day together.";

/** Right after the headline, so a screen reader reads it next. */
export function PromiseLine() {
  const t = useT();
  return <p className="s62-promise">{t(PROMISE)}</p>;
}

/* ---------- CC-576: Demo data on every picture ---------- */

export const DEMO_TAG = "Demo data";
export const DEMO_ALT_END = "(demo data)";

/**
 * CC-576: every picture on the homepage is drawn inside this wrapper: one accessible picture whose description ends with
 * "(demo data)", and a "Demo data" tag in its corner. The tag is hidden from screen readers, which hear the description.
 */
export function DemoImage({ alt, className = "", as: Tag = "div", children }: { alt: string; className?: string; as?: "div" | "figure"; children: ReactNode }) {
  const t = useT();
  return (
    <Tag className={`${className} s62-demo-img`.trim()} role="img" aria-label={`${t(alt)} ${t(DEMO_ALT_END)}`} data-demo-image="">
      {children}
      <span className="s62-demo-tag" aria-hidden="true">{t(DEMO_TAG)}</span>
    </Tag>
  );
}

/* ---------- CC-573, CC-574: How it works ---------- */

export const HOW_TITLE = "How it works";
export const HOW_SUB = "Three steps, shown with dummy profiles.";
export const SEE_IT = "See it";
export const HOW_STEPS: { n: number; title: string; text: string; see: SeeKey; icon: typeof CirclePlus; tone: string; as: string }[] = [
  { n: 1, title: "Start a circle", text: "Invite the people who help, one at a time.", see: "setup", icon: CirclePlus, tone: "var(--guard)", as: "Opens the setup checklist as the dummy Guardian." },
  { n: 2, title: "Elder chooses who sees what", text: "Elder picks what each person can see.", see: "sharing", icon: ShieldCheck, tone: "var(--elder)", as: "Opens the sharing settings as the dummy Elder." },
  { n: 3, title: "Close the day together", text: "Each evening the ring shows what got done.", see: "ring", icon: Sunset, tone: "var(--care)", as: "Opens the day ring as the dummy Guardian." },
];

export function HowItWorksCards() {
  const t = useT();
  return (
    <section className="home-sec s62-how" id="how" aria-labelledby="how-title">
      <div className="home-head">
        <h2 id="how-title" className="home-h2">{t(HOW_TITLE)}</h2>
        <p className="home-sub">{t(HOW_SUB)}</p>
      </div>
      <ol className="s62-how-list">
        {HOW_STEPS.map((s) => (
          <li key={s.n} className="s62-how-card glass">
            <span className="s62-how-n" aria-hidden="true">{s.n}</span>
            <span className="icon-tile s62-how-icon" style={{ ["--ic" as string]: s.tone, color: s.tone }} aria-hidden="true"><MotionIcon icon={s.icon} size={26} color={s.tone} /></span>
            <h3 id={`how-${s.see}`} className="s62-how-h">{t(s.title)}</h3>
            <p className="s62-how-p">{t(s.text)}</p>
            <p id={`how-${s.see}-as`} className="s62-how-as">{t(s.as)}</p>
            <Link to={seePath(s.see)} className="s62-see" aria-describedby={`how-${s.see} how-${s.see}-as`}>{t(SEE_IT)}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- CC-581, CC-582: the 60-second walkthrough, or a still ---------- */

export const WATCH = "Watch 60 seconds";
export const STILL_ALT = "Guardian's day in the demo: the ring three quarters closed, with Caregiver's check-in and the lunch dose confirmed";
export const STILL_CAPTIONS = [
  "In the morning, Elder taps I'm OK and Caregiver checks in.",
  "At lunch, the dose is confirmed, so no alert is needed.",
  "In the evening, the ring closes and Guardian reads one calm recap.",
];

const Walkthrough = lazy(() => import("./Walkthrough"));

/**
 * CC-581: "Watch 60 seconds" opens the walkthrough, which downloads only after the tap. CC-582: when motion is reduced
 * (the device or the in-app switch), a still picture and three captions take the button's place.
 * CC-689: the dialog is drawn at the end of .home, not inside the hero. The hero's copy is a layer of its own (home.css), so a
 * dialog inside it stayed under the Language and Larger text bar, which then covered Close on a phone. Staying within
 * .home keeps the homepage's styles and Larger text.
 */
export function WatchOrStill() {
  const t = useT();
  const still = useStill();
  const [host, setHost] = useState<Element | null>(null); // where the open dialog is drawn; null while it is closed
  const watch = useRef<HTMLButtonElement>(null);
  if (still) {
    return (
      <div className="s62-still" data-testid="walkthrough-still">
        <DemoImage alt={STILL_ALT} className="s62-still-pic glass">
          <RingArcs total={4} done={3} size={84} stroke={11} />
          <span className="s62-still-lines" aria-hidden="true">
            <span><b>{t("I'm OK")}</b> 8:00 AM</span>
            <span><b>{t("Lunch dose confirmed")}</b> 12:31 PM</span>
          </span>
        </DemoImage>
        <ol className="s62-still-caps">{STILL_CAPTIONS.map((c) => <li key={c}>{t(c)}</li>)}</ol>
      </div>
    );
  }
  const close = () => { setHost(null); requestAnimationFrame(() => watch.current?.focus()); };
  return (
    <>
      <button ref={watch} type="button" className="hbtn glass s62-watch" aria-haspopup="dialog" onClick={(e) => setHost(e.currentTarget.closest(".home") ?? document.body)}>
        <MotionIcon icon={Play} size={18} /> {t(WATCH)}
      </button>
      {host && createPortal(
        <Suspense fallback={<span className="sr-only" role="status">{t("Loading the walkthrough")}</span>}>
          <Walkthrough onClose={close} />
        </Suspense>,
        host,
      )}
    </>
  );
}

/* ---------- CC-583: Why I built this ---------- */

/**
 * DRAFT for the Product Owner to edit: the note's words, its sign-off and the case study link. Since Sprint 66 the link
 * opens the case study on this site (CaseStudy.tsx), as he asked on Dec 25, 2026.
 */
export const WHY_NOTE = {
  title: "Why I built this",
  lines: [
    "Circle Care is a portfolio demo. Everyone in it is a dummy profile, and none of it is real data.",
    "I built it to show how a family and an elder could share care, with the elder choosing who sees what.",
    "Each part was planned, built and checked in short sprints, the way a real product team works.",
  ],
  sign: "Sumanth, Product Owner",
  link: { label: "Read the case study", to: "/case-study" },
} as const;

export function WhyIBuiltThis() {
  const t = useT();
  return (
    <section className="home-sec s62-why" id="why" aria-labelledby="why-title">
      <div className="s62-why-card glass">
        <h2 id="why-title" className="home-h2 s62-why-h">{t(WHY_NOTE.title)}</h2>
        {WHY_NOTE.lines.map((l) => <p key={l} className="s62-why-p">{t(l)}</p>)}
        <p className="s62-why-sign">{t(WHY_NOTE.sign)}</p>
        <Link className="s62-why-link" to={WHY_NOTE.link.to}>{t(WHY_NOTE.link.label)}</Link>
      </div>
    </section>
  );
}
