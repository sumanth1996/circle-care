// Sprint 47: the role tour (CC-404) and the demo's role switcher (CC-405).

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, HeartHandshake, ShieldCheck, Stethoscope, UserRound, Users, X } from "lucide-react";
import type { Persona } from "../../data/types";
import { useStore } from "../../data/store";
import { useAccount } from "../../data/account";
import { IconTile } from "../ui";
import { IDLE, ROLE_NAMES } from "./model";
import { DUMMY_PROFILE, SWITCH_LABEL, matchingPath, showsSwitcher } from "./roleSwitch";
import { ROLE_TOUR } from "./roleTour";
import { routePersona } from "./routePersona";
import { getTourProgress, setTourProgress } from "./progress";

const ORDER: Persona[] = ["elder", "guardian", "caregiver", "family"];
const ICONS = { elder: HeartHandshake, guardian: ShieldCheck, caregiver: Stethoscope, family: Users } as const;

/** CC-405: "You're Guardian · Dummy profile" and the four people as a pressed-button group. */
export function RoleSwitcher() {
  const { state, actions } = useStore();
  const { me, config } = useAccount();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const here = routePersona(pathname);
  if (!here || !showsSwitcher(pathname, !!me, config?.demo)) return null;
  const pick = (p: Persona) => {
    if (p === here) return;
    // A person switch ends a guided demo under way, so its coach doesn't follow along.
    if (getTourProgress().active) setTourProgress(IDLE);
    if (!state.signedIn[p]) actions.signIn(p);
    else actions.setPersona(p);
    nav(matchingPath(pathname, p));
  };
  return (
    <div className="rs-wrap">
      <span className="rs-label">You're {ROLE_NAMES[here]}</span>
      <span className="rs-dummy"><UserRound size={12} aria-hidden="true" /> {DUMMY_PROFILE}</span>
      <div className="rs-group" role="group" aria-label={SWITCH_LABEL}>
        {ORDER.map((p) => (
          <button key={p} type="button" aria-pressed={p === here} onClick={() => pick(p)}>{ROLE_NAMES[p]}</button>
        ))}
      </div>
    </div>
  );
}

/** CC-404: four cards, one per person, over the start page. Nothing changes and nobody is signed in. */
/** Sprint 57, CC-534: `startAt` opens on the role "Is this for me?" matched, and `onExplore` adds "Explore as …". */
export function RoleTour({ onClose, startAt, onExplore }: { onClose: () => void; startAt?: Persona; onExplore?: (p: Persona) => void }) {
  const [i, setI] = useState(() => Math.max(0, startAt ? ROLE_TOUR.findIndex((s) => s.p === startAt) : 0));
  const card = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const step = ROLE_TOUR[i];
  const last = i === ROLE_TOUR.length - 1;

  useEffect(() => {
    back.current = document.activeElement as HTMLElement | null;
    return () => back.current?.focus?.();
  }, []);
  useEffect(() => { card.current?.querySelector<HTMLElement>("h2")?.focus(); }, [i]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab" || !card.current) return;
      // Focus stays inside the card.
      const els = [...card.current.querySelectorAll<HTMLElement>("button, [tabindex='-1']")].filter((el) => !el.hasAttribute("disabled"));
      const first = els[0], end = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); }
      else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="rt-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={card} className="rt-card" role="dialog" aria-modal="true" aria-labelledby="rt-title" aria-describedby="rt-text">
        <ol className="rt-steps" aria-label={`Step ${i + 1} of ${ROLE_TOUR.length}`}>
          {ROLE_TOUR.map((s, n) => <li key={s.p} className={n <= i ? "on" : ""} />)}
        </ol>
        <div className="rt-role">
          <IconTile icon={ICONS[step.p]} color={step.tone} size={52} />
          <div>
            <h2 id="rt-title" tabIndex={-1}>{step.name}</h2>
            <span className="rs-dummy"><UserRound size={12} aria-hidden="true" /> {DUMMY_PROFILE}</span>
          </div>
        </div>
        <div id="rt-text" className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
          <p>{step.lines[0]}</p>
          <p>{step.lines[1]}</p>
        </div>
        <div className="rt-actions">
          <button type="button" className="btn plain" onClick={onClose}><X size={16} aria-hidden="true" /> Skip</button>
          <div className="row" style={{ "--gap": "8px" } as React.CSSProperties}>
            {i > 0 && <button type="button" className="btn secondary" onClick={() => setI(i - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</button>}
            {onExplore && <button type="button" className="btn secondary" onClick={() => onExplore(step.p)}>Explore as {step.name}</button>}
            <button type="button" className="btn" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? "Done" : <>Next <ArrowRight size={16} aria-hidden="true" /></>}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
