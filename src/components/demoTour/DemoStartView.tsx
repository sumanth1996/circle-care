// CC-333 AC1, AC4, AC5: the demo start page (/app), drawn from props so the unit tests can render it.
// A five-step closing ring and the steps of the guided demo, the button that starts it, and the four people
// a visitor can explore as on their own. Welcome.tsx wires it to the store and the router.

import { ArrowRight, Check, Compass, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { ROLE_TOUR_BUTTON } from "./roleTour";
import type { Persona } from "../../data/types";
import { ClosingRing, RingArcs } from "../ring";
import { ROLE_NAMES, TOUR_ARCS, TOUR_NOTICE, TOUR_STEPS, TOUR_TOTAL, doneCount, ringLabel, type TourProgress } from "./model";
import "./demo-start.css";

/** The four people, in the order the demo introduces them, with their role colours. */
export const DEMO_PEOPLE: { p: Persona; tone: string }[] = [
  { p: "elder", tone: "var(--elder)" },
  { p: "caregiver", tone: "var(--care)" },
  { p: "guardian", tone: "var(--guard)" },
  { p: "family", tone: "var(--green)" },
];

export interface DemoStartViewProps {
  progress: TourProgress;
  onStart: () => void;
  onContinue: () => void;
  onPick: (p: Persona) => void;
  /** Sprint 47, CC-404: opens the four-step role tour. */
  onRoleTour?: () => void;
}

export function DemoStartView({ progress, onStart, onContinue, onPick, onRoleTour }: DemoStartViewProps) {
  const done = doneCount(progress);
  const running = progress.active && !progress.finished;
  const now = running ? progress.step : -1;
  const size = 208;
  const stroke = 16;
  return (
    <>
      <section className="ds" aria-labelledby="ds-title">
        <div className="ds-head">
          <h1 id="ds-title" className="t-xl balance">See a full day of care in three minutes</h1>
          <p className="lede balance">You play each person in turn, and the tour shows you the one thing to press.</p>
          <p className="ds-notice"><ShieldCheck size={16} aria-hidden="true" /> <span>{TOUR_NOTICE}</span></p>
        </div>

        <div className="ds-body">
          <div className="ds-ring-wrap" style={{ width: size, height: size }}>
            {/* The five segments, faint, so the shape of the tour shows before it starts. */}
            <RingArcs className="dr ds-ghost" total={TOUR_TOTAL} done={TOUR_TOTAL} size={size} stroke={stroke} colors={TOUR_ARCS} track="transparent" />
            <ClosingRing className="ds-ring" total={TOUR_TOTAL} done={done} size={size} stroke={stroke} glow colors={TOUR_ARCS} track="transparent" label={ringLabel(done)}>
              <span className="cr-count ds-count">{done ? `${done} of 5` : "3 min"}<small>{done ? "steps done" : "5 steps"}</small></span>
            </ClosingRing>
          </div>

          <ol className="ds-steps" aria-label="The five steps">
            {TOUR_STEPS.map((s, i) => (
              <li key={s.id} className={`ds-step${i < done ? " is-done" : ""}${i === now ? " is-now" : ""}`} aria-current={i === now ? "step" : undefined}>
                <span className="ds-num" style={{ "--step": s.ink } as React.CSSProperties} aria-hidden="true">{i < done ? <Check size={16} /> : i + 1}</span>
                <span className="ds-step-text">
                  <span className="ds-step-title">{s.title}</span>
                  <span className="ds-step-sub">{s.sub}{i < done ? <span className="sr-only">. Done.</span> : null}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="ds-cta">
          {running ? (
            <>
              <button type="button" className="btn lg ds-go" onClick={onContinue}>Continue the guided demo <ArrowRight size={20} aria-hidden="true" /></button>
              <button type="button" className="btn lg plain" onClick={onStart}><RotateCcw size={18} aria-hidden="true" /> Start over</button>
            </>
          ) : (
            <button type="button" className="btn lg ds-go" onClick={onStart}><Play size={18} aria-hidden="true" /> Start the guided demo</button>
          )}
          <p className="small muted center">{progress.finished ? "You've finished the guided demo. Start it again any time." : running ? `You're on step ${progress.step + 1} of 5.` : "Starts from a fresh copy of the demo data."}</p>
        </div>
      </section>

      <section className="ds-roles" aria-labelledby="ds-roles-title">
        <h2 id="ds-roles-title" className="ds-roles-title">Or explore as one person</h2>
        {onRoleTour && <button type="button" className="btn secondary ds-role-tour" onClick={onRoleTour}><Compass size={18} aria-hidden="true" /> {ROLE_TOUR_BUTTON}</button>}
        <div className="ds-role-row">
          {DEMO_PEOPLE.map(({ p, tone }) => (
            <button key={p} type="button" className="ds-role" onClick={() => onPick(p)}>
              <span className="ds-dot" style={{ background: tone }} aria-hidden="true" />{ROLE_NAMES[p]}
            </button>
          ))}
        </div>
        <p className="small muted balance center">Elder is 80 and lives at home. Caregiver is a home care aide. Guardian is Elder's daughter, with healthcare power of attorney. Family member is Elder's grandson. You can switch person any time.</p>
      </section>
    </>
  );
}
