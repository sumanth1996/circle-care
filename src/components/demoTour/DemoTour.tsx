// CC-333 (Sprint 42): the guided three-minute demo.
// <DemoTourCoach /> is mounted once in App.tsx, over every screen of the demo apps. It says which step this is and
// whose screen it is, finds the one control to press with the roles and words the screens already use, highlights
// it, and moves on by itself when the store shows the step happened, switching person the way the Demo menu does.
// <DemoNotice /> puts the fictional-demo line on every demo screen. useTourDriver() starts and steers the tour.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, LogOut, RotateCcw, ShieldCheck, X, ListPlus } from "lucide-react";
import { useStore } from "../../data/store";
import { activeSos, clock, todayVisit } from "../../data/selectors";
import { CAREGIVER } from "../../data/demo";
import type { Persona } from "../../data/types";
import { minutesOfDay } from "../../lib/time";
import { useToast } from "../ui";
import { ClosingRing } from "../ring";
import {
  IDLE, ROLE_NAMES, TARGETS, TOUR_ARCS, TOUR_NOTICE, TOUR_STEPS, TOUR_TOTAL, awayHint, currentStep, doneCount, doneNote,
  ringLabel, routePersona, showsNotice, stepComplete, type TourProgress,
} from "./model";
import { getTourProgress, setTourProgress, useTourProgress } from "./progress";
import { bringIntoView, findTarget, markTarget, routeSpec } from "./targets";
import { RoleSwitcher } from "./RoleTour"; // Sprint 47, CC-405
import "./demo-tour.css";

const PEOPLE: Persona[] = ["elder", "caregiver", "guardian", "family"];
/** Step 3 needs the dose time to land today, so the tour moves the demo clock past 1:15 AM when it's earlier. */
const EARLIEST_MIN = 75;
/** How long the coach shows "done" before it moves on. */
const PAUSE_MS = 1600;

const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Set by start(): the coach takes focus once when it first shows, so keyboard and screen reader users land on it. */
let focusCoachOnShow = false;

/** Starts, steers and ends the guided demo. Used by the coach and by the demo start page. */
export function useTourDriver() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const latest = useRef(state);
  useLayoutEffect(() => { latest.current = state; });

  return useMemo(() => {
    /** Signs the person in if they aren't yet and makes them the one on screen, as the Demo menu does. */
    const become = (who: Persona) => {
      const s = latest.current;
      if (!s.signedIn[who]) actions.signIn(who);
      else if (s.persona !== who) actions.setPersona(who);
    };

    /** Opens step `i` (0 to 4) on its person's screen, or the finish card once all five are done. */
    const goTo = (i: number) => {
      const s = latest.current;
      const p = getTourProgress();
      markTarget(null);
      if (i >= TOUR_TOTAL) {
        become("guardian");
        setTourProgress({ active: true, step: TOUR_TOTAL, finished: true, ...(p.tourSince ? { tourSince: p.tourSince } : {}) });
        nav("/app/guardian");
        return;
      }
      const step = TOUR_STEPS[i];
      become(step.persona);
      let setupDone = !!p.setupDone;
      if (step.id === "missed-dose" && !setupDone) {
        // AC3: the tour makes the dose late itself, with the same store action as the presenter's "Simulate a missed dose".
        // Guardian has arrived at Elder's by now, so the SOS from step 1 is closed first.
        if (activeSos(s)) actions.sosResolve("Guardian arrived. Closed by the guided demo.");
        const m = minutesOfDay(clock(s));
        if (m < EARLIEST_MIN) actions.skipAhead(EARLIEST_MIN - m);
        actions.simulate("missed-dose");
        setupDone = true;
      }
      if (step.persona === "caregiver") {
        // Caregiver sees medicines only on shift, so the tour checks her in when she isn't.
        const v = todayVisit(s, CAREGIVER);
        if (!v?.checkIn || v.checkOut) actions.visitCheckIn();
      }
      const since = new Date(clock(s).getTime() - 1000).toISOString();
      setTourProgress({ active: true, step: i, since, ...(p.tourSince ? { tourSince: p.tourSince } : {}), ...(setupDone ? { setupDone } : {}) });
      nav(step.route);
    };

    /** Starts the tour from a fresh copy of the demo, as Elder. */
    const start = () => {
      actions.resetDemo();
      // The tour is the getting-started guide here, so each person's own first-visit tour doesn't cover the screen.
      PEOPLE.forEach((p) => actions.toured(p));
      actions.signIn("elder");
      const t = new Date(Date.now() - 1000).toISOString();
      setTourProgress({ active: true, step: 0, tourSince: t, since: t });
      focusCoachOnShow = true;
      nav(TOUR_STEPS[0].route);
    };

    const exit = () => {
      markTarget(null);
      setTourProgress(IDLE);
      toast("Guided demo closed. Keep exploring, or restart it from the demo start page.");
    };

    /** Ends the tour but keeps the ring full on the start page. */
    const explore = () => {
      markTarget(null);
      setTourProgress({ active: false, step: TOUR_TOTAL, finished: true });
    };

    /** Sprint 65, CC-603: ends the tour the same way, on Guardian's Circle starters. */
    const starters = () => {
      explore();
      become("guardian");
      nav("/app/guardian/circle-starters");
    };

    return { become, goTo, start, exit, explore, starters };
  }, [actions, nav, toast]);
}

/** The fictional-demo line on every screen of the demo apps and their sign-in pages (AC5). */
export function DemoNotice() {
  const { pathname } = useLocation();
  const p = useTourProgress();
  // While the coach shows, it carries the same line.
  if (!showsNotice(pathname) || (p.active && routePersona(pathname))) return null;
  return (
    <div className="fine-print dt-strip">
      <span><ShieldCheck size={13} aria-hidden="true" /> <span>{TOUR_NOTICE}</span></span>
      {/* Sprint 47, CC-405: on the demo apps, which person this is, and the other three a tap away. */}
      <RoleSwitcher />
    </div>
  );
}

/** The coach card. Shows only while the tour runs and a demo app is on screen. */
export function DemoTourCoach() {
  const p = useTourProgress();
  const { pathname } = useLocation();
  if (!p.active || !routePersona(pathname)) return null;
  return <Coach p={p} path={pathname} />;
}

type Hint = { say: string; found: boolean; look: boolean; known: boolean };
const sameHint = (a: Hint | null, b: Hint | null) => a === b || (!!a && !!b && a.say === b.say && a.found === b.found && a.look === b.look && a.known === b.known);

function Coach({ p, path }: { p: TourProgress; path: string }) {
  const { state } = useStore();
  const drive = useTourDriver();
  const step = currentStep(p);
  const finished = !!p.finished;
  const here = routePersona(path);
  const onTheirScreen = !!step && here === step.persona;
  const [hint, setHint] = useState<Hint | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const target = useRef<HTMLElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const focusInside = useRef(false);

  // The page makes room under its last control for the card, while the card shows.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("dt-on");
    return () => { root.classList.remove("dt-on"); markTarget(null); window.clearTimeout(timer.current); timer.current = undefined; };
  }, []);

  // AC2: when the store shows the step happened, say so for a moment, then open the next person's screen.
  useEffect(() => {
    if (!step || timer.current !== undefined || !stepComplete(step.id, state, p)) return;
    const at = p.step;
    setNote(doneNote(step.id, state));
    markTarget(null);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setNote(null);
      const now = getTourProgress();
      if (now.active && !now.finished && now.step === at) drive.goTo(at + 1);
    }, step.id === "missed-dose" ? 0 : PAUSE_MS);
  }, [state, p, step, drive]);

  // A new step starts with a clean slate, even if the last one was left mid-pause.
  useEffect(() => { setNote(null); }, [p.step]);

  // Finds and highlights the control for this step, again whenever the screen changes.
  useEffect(() => {
    if (!step || !onTheirScreen) { markTarget(null); target.current = null; setHint(null); return; }
    const specs = TARGETS[step.id];
    let frame = 0;
    let scrollTimer: number | undefined;
    const scan = () => {
      frame = 0;
      if (timer.current !== undefined) return; // done and about to move on: nothing left to press
      const hit = findTarget(specs, path);
      const spec = hit?.spec ?? routeSpec(specs, path);
      markTarget(hit?.el ?? null, hit?.spec.look ? "look" : "press");
      const next: Hint | null = spec ? { say: spec.say, found: !!hit, look: !!spec.look, known: true } : { say: awayHint(step, step.persona), found: false, look: false, known: false };
      setHint((h) => (sameHint(h, next) ? h : next));
      if (hit && hit.el !== target.current) {
        target.current = hit.el;
        window.clearTimeout(scrollTimer);
        // After the app's own scroll-to-top on a new screen.
        scrollTimer = window.setTimeout(() => { if (hit.el.isConnected) bringIntoView(hit.el, prefersReducedMotion(), card.current); }, 180);
      } else if (!hit) target.current = null;
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(scan); };
    queue();
    const watch = new MutationObserver(queue);
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => { watch.disconnect(); cancelAnimationFrame(frame); window.clearTimeout(scrollTimer); markTarget(null); };
  }, [step, onTheirScreen, path]);

  // Focus: once when the tour starts, and after each step when the visitor was using the card.
  useEffect(() => {
    if (focusCoachOnShow || focusInside.current) {
      focusCoachOnShow = false;
      title.current?.focus({ preventScroll: true });
    }
  }, [p.step, finished]);

  // Escape ends the tour, unless a sheet or dialog is open: Escape closes that first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("[aria-modal='true']")) return;
      drive.exit();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drive]);

  const showMe = () => {
    const el = target.current;
    if (!el || !el.isConnected) return;
    bringIntoView(el, prefersReducedMotion(), card.current);
    const focusable = el.matches("a[href], button, input, select, textarea, summary, [tabindex]") ? el : el.querySelector<HTMLElement>("a[href], button");
    focusable?.focus({ preventScroll: true });
  };

  const done = doneCount(p);
  const who = step ? ROLE_NAMES[step.persona] : "Guardian";
  const say = note ?? (finished
    ? "Guardian now has Caregiver's hand-off, with the missed dose and the SOS in the day's record. Switch person any time with the Demo button at the top."
    : !onTheirScreen
      ? awayHint(step!, here)
      : hint?.say ?? "");

  return (
    <section ref={card} className={`dt-coach${note ? " is-done" : ""}`} role="dialog" aria-modal="false" aria-label="Guided demo"
      onFocus={() => { focusInside.current = true; }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focusInside.current = false; }}>
      <div className="dt-head">
        <ClosingRing className="dt-ring" total={TOUR_TOTAL} done={done} partial={note ? 1 : 0} size={52} stroke={6} glow colors={TOUR_ARCS} label={ringLabel(note ? done + 1 : done)}>
          <span className="dt-ring-n">{finished ? TOUR_TOTAL : p.step + 1}</span>
        </ClosingRing>
        <div className="dt-head-text">
          <p className="dt-kicker">{finished ? "Guided demo · All 5 steps done" : `Step ${p.step + 1} of 5 · You're ${who}`}</p>
          <h2 ref={title} tabIndex={-1} className="dt-title">{finished ? "That's a day of care" : step!.title}</h2>
        </div>
        <button type="button" className="dt-exit" onClick={drive.exit}><X size={16} aria-hidden="true" /> Exit tour</button>
      </div>

      <p className="dt-say" aria-live="polite" aria-atomic="true">{say}</p>

      <div className="dt-actions">
        {finished ? (
          <>
            <button type="button" className="btn dt-primary" onClick={drive.explore}><LogOut size={18} aria-hidden="true" /> Explore on your own</button>
            <button type="button" className="btn secondary" onClick={drive.start}><RotateCcw size={18} aria-hidden="true" /> Restart</button>
            {/* Sprint 65, CC-603: how a circle gets set up, with the three starter lists on dummy data. */}
            <button type="button" className="btn secondary" onClick={drive.starters}><ListPlus size={18} aria-hidden="true" /> See how a circle starts</button>
          </>
        ) : note ? null : !onTheirScreen ? (
          <button type="button" className="btn dt-primary" onClick={() => drive.goTo(p.step)}><ArrowRight size={18} aria-hidden="true" /> Go to {who}</button>
        ) : step!.id === "missed-dose" ? (
          <>
            <button type="button" className="btn dt-primary" disabled={!p.setupDone} onClick={() => setTourProgress({ ...p, acked: true })}>Continue to Caregiver <ArrowRight size={18} aria-hidden="true" /></button>
            {hint?.found && <button type="button" className="btn secondary" onClick={showMe}><Eye size={18} aria-hidden="true" /> Show me</button>}
          </>
        ) : hint?.found ? (
          <button type="button" className="btn secondary" onClick={showMe}><Eye size={18} aria-hidden="true" /> Show me</button>
        ) : !hint?.known ? (
          <button type="button" className="btn secondary" onClick={() => drive.goTo(p.step)}><ArrowRight size={18} aria-hidden="true" /> Take me there</button>
        ) : null}
      </div>

      <p className="fine-print dt-notice"><ShieldCheck size={13} aria-hidden="true" /> <span>{TOUR_NOTICE}</span></p>
    </section>
  );
}
