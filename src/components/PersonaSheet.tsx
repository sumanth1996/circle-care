import { useNavigate } from "react-router-dom";
import { FastForward, Pill, Sun, Clock3, Siren, Lock, RotateCcw, Globe, Check, ShieldAlert, MessageSquareHeart, BarChart3, FileCheck2, Hourglass, HeartPulse, Droplets, PackageOpen, Utensils, Moon, Sunset, ShieldCheck, MessageCircle, CalendarRange, Eye, CalendarCheck, KeyRound, Play, UserPlus, ClipboardList } from "lucide-react";
import { setTourProgress } from "./demoTour/progress";
import { IDLE } from "./demoTour/model";
import { useStore } from "../data/store";
import { member, meId, clock } from "../data/selectors";
import type { Persona } from "../data/types";
import { Avatar, Sheet, useToast } from "./ui";
import { fmtTime } from "../lib/time";
import { storeWord } from "./safeWord";
import { DEMO_WORD } from "../data/safeWord";

const options: { p: Persona; role: string }[] = [
  { p: "elder", role: "Elder" },
  { p: "caregiver", role: "Caregiver" },
  { p: "guardian", role: "Legal guardian" },
  { p: "family", role: "Family" },
];

/** Approved feature: Persona switcher demo mode. One tap between views, plus presenter controls. */
export default function PersonaSheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const go = (p: Persona) => {
    onClose();
    if (!state.signedIn[p]) actions.signIn(p);
    actions.setPersona(p);
    nav(`/app/${p}`);
  };
  const run = (msg: string, fn: () => void) => { fn(); toast(msg); onClose(); };

  // CC-191 demo: jump to just after 7 PM, when the evening recap notification goes out.
  const toRecap = 19 * 60 + 5 - (clock(state).getHours() * 60 + clock(state).getMinutes());
  return (
    <Sheet title="Demo mode" onClose={onClose}>
      <div className="stack">
        <p className="muted small">Everyone below is fictional. Switch to see the same care circle through each person's eyes.</p>
        <div className="list">
          {options.map((o) => {
            const m = member(state, meId(o.p));
            const current = state.persona === o.p;
            return (
              <button key={o.p} className="list-row" onClick={() => go(o.p)} aria-current={current}>
                <Avatar m={m} size={48} />
                <span className="grow"><span className="list-title" style={{ display: "block" }}>{m?.name}</span><span className="list-sub">{o.role}</span></span>
                {current && <Check size={22} color="var(--blue)" />}
              </button>
            );
          })}
        </div>

        <h3 className="section-title" style={{ fontSize: 17 }}>Presenter controls</h3>
        <p className="tiny" style={{ marginTop: -10 }}>Demo time: {fmtTime(clock(state))}{state.clockOffsetMin ? ` (+${state.clockOffsetMin >= 1440 ? `${Math.floor(state.clockOffsetMin / 1440)} days ${state.clockOffsetMin % 1440} min` : `${state.clockOffsetMin} min`})` : ""}</p>
        <div className="list">
          <button className="list-row has-icon" onClick={() => run("Skipped ahead 30 minutes", () => actions.skipAhead(30))}><FastForward size={22} color="var(--blue)" /><span className="grow">Skip ahead 30 minutes</span></button>
          <button className="list-row has-icon" onClick={() => run("A dose is now 70 minutes late", () => actions.simulate("missed-dose"))}><Pill size={22} color="var(--blue)" /><span className="grow">Simulate a missed dose</span></button>
          <button className="list-row has-icon" onClick={() => run("Elder missed today's check-in", () => actions.simulate("missed-checkin"))}><Sun size={22} color="var(--blue)" /><span className="grow">Simulate a missed check-in</span></button>
          <button className="list-row has-icon" onClick={() => run("Caregiver is running late", () => actions.simulate("late-caregiver"))}><Clock3 size={22} color="var(--blue)" /><span className="grow">Simulate a late caregiver</span></button>
          <button className="list-row has-icon" onClick={() => run("SOS sent from Elder's phone", () => actions.sosStart())}><Siren size={22} color="var(--red)" /><span className="grow">Trigger SOS from Elder</span></button>
          <button className="list-row has-icon" onClick={() => run("Caregiver's request is now 26 hours old", () => actions.simulate("old-request"))}><Hourglass size={22} color="var(--blue)" /><span className="grow">Simulate a request waiting a day</span></button>
          <button className="list-row has-icon" onClick={() => run("Elder's watch sent a fast heart-rate reading", () => actions.simulate("heart-rate"))}><HeartPulse size={22} color="var(--red)" /><span className="grow">Simulate a sudden heart-rate change</span></button>
          <button className="list-row has-icon" onClick={() => run("Elder's watch sent a low oxygen reading", () => actions.simulate("oxygen"))}><Droplets size={22} color="var(--blue)" /><span className="grow">Simulate a low blood-oxygen reading</span></button>
          <button className="list-row has-icon" onClick={() => run("Metformin is down to about a week", () => actions.simulate("low-supply"))}><PackageOpen size={22} color="#eb6834" /><span className="grow">Simulate low Metformin supply</span></button>
          <button className="list-row has-icon" onClick={() => run("No meals logged for 2 days", () => actions.simulate("no-meals"))}><Utensils size={22} color="var(--blue)" /><span className="grow">Simulate 2 days with no meals logged</span></button>
          <button className="list-row has-icon" onClick={() => run("It's 7 PM and Elder hasn't added anything today", () => actions.simulate("nothing-logged"))}><Moon size={22} color="var(--guard)" /><span className="grow">Simulate no check-ins by 7 PM</span></button>
          {toRecap > 0 && <button className="list-row has-icon" onClick={() => run(`It's now ${fmtTime("19:05")}`, () => actions.skipAhead(toRecap))}><Sunset size={22} color="var(--guard)" /><span className="grow">Skip to 7 PM for the evening recap</span></button>}
          {/* CC-248: Sprint 26's dose story, on labelled dummy profiles. */}
          <button className="list-row has-icon" onClick={() => run("Safer Doses scenario loaded (dummy profiles)", () => actions.loadSaferDoses())}><ShieldCheck size={22} color="var(--green)" /><span className="grow">Load the Safer Doses scenario</span></button>
          <button className="list-row has-icon" onClick={() => run("Circle Messages scenario loaded (dummy profiles)", () => actions.loadCircleMessages())}><MessageCircle size={22} color="var(--guard)" /><span className="grow">Load the Circle Messages scenario</span></button>
          {/* CC-271: Sprint 28's rota story, on labelled dummy profiles. */}
          <button className="list-row has-icon" onClick={() => run("Shift Patterns scenario loaded (dummy profiles)", () => actions.loadShiftPatterns())}><CalendarRange size={22} color="var(--care)" /><span className="grow">Load the Shift Patterns scenario</span></button>
          {/* CC-263: Sprint 29's change-notes story, on labelled dummy profiles. */}
          <button className="list-row has-icon" onClick={() => run("Noticed a Change scenario loaded (dummy profiles)", () => actions.loadNoticedChange())}><Eye size={22} color="var(--blue)" /><span className="grow">Load the Noticed a Change scenario</span></button>
          {/* CC-303: Sprint 35's 3-month check, 90 days ahead over dummy data. */}
          <button className="list-row has-icon" onClick={() => run("3-Month Care Check scenario loaded (dummy profiles, 90 days ahead)", () => actions.loadCareCheck())}><CalendarCheck size={22} color="var(--guard)" /><span className="grow">Load the 3-Month Care Check scenario</span></button>
          {/* CC-316 – CC-321: Sprint 39's safe word and power-out story, on labelled dummy profiles. */}
          <button className="list-row has-icon" onClick={async () => { const id = await storeWord(DEMO_WORD); run("Safe Word & Power-Out scenario loaded (dummy profiles)", () => actions.loadSafeWordPower(id)); }}><KeyRound size={22} color="var(--guard)" /><span className="grow">Load the Safe Word &amp; Power-Out scenario</span></button>
          {/* CC-215, CC-216, CC-220, CC-223 – CC-225: Sprint 45, after a hospital stay, on labelled dummy profiles. */}
          <button className="list-row has-icon" onClick={() => run("Nothing Left Behind scenario loaded (dummy profiles)", () => actions.loadNothingLeftBehind())}><ClipboardList size={22} color="var(--blue)" /><span className="grow">Load the Nothing Left Behind scenario</span></button>
          {/* CC-335: Sprint 42's setup checklist, on a family that has just signed up. */}
          <button className="list-row has-icon" onClick={() => run("New account loaded: only Guardian has joined so far", () => actions.loadNewAccount())}><UserPlus size={22} color="var(--guard)" /><span className="grow">Load the New Account scenario</span></button>
          <button className="list-row has-icon" onClick={() => run("Family member opened 9 records in a minute", () => actions.simulate("suspicious-access"))}><ShieldAlert size={22} color="var(--orange, #ff9f0a)" /><span className="grow">Simulate suspicious access</span></button>
          <button className="list-row has-icon" onClick={() => { onClose(); window.dispatchEvent(new Event("cc:lock")); }}><Lock size={22} color="var(--blue)" /><span className="grow">Lock the app now</span></button>
          <button className="list-row has-icon" onClick={() => { onClose(); window.dispatchEvent(new Event("cc:nps")); }}><MessageSquareHeart size={22} color="var(--blue)" /><span className="grow">Show the feedback survey</span></button>
        </div>
        <h3 className="section-title" style={{ fontSize: 17 }}>Behind the scenes</h3>
        <div className="list">
          <button className="list-row has-icon" onClick={() => { onClose(); nav("/app/review"); }}><FileCheck2 size={22} color="var(--blue)" /><span className="grow">Review team console</span></button>
          <button className="list-row has-icon" onClick={() => { onClose(); nav("/app/pilot"); }}><BarChart3 size={22} color="var(--blue)" /><span className="grow">Pilot dashboard</span></button>
        </div>
        <div className="list">
          {/* CC-333: the guided three-minute demo starts from the demo start page. */}
          <button className="list-row has-icon" onClick={() => { onClose(); nav("/app"); }}><Play size={22} color="var(--blue)" /><span className="grow">Guided three-minute demo</span></button>
          {/* A reset ends a guided demo that's under way: its steps read the data being reset. */}
          <button className="list-row has-icon" onClick={() => { if (confirm("Reset the demo to its starting data?")) { actions.resetDemo(); setTourProgress(IDLE); onClose(); nav("/app"); } }}><RotateCcw size={22} color="var(--muted)" /><span className="grow">Reset demo</span></button>
          <button className="list-row has-icon" onClick={() => { onClose(); nav("/"); }}><Globe size={22} color="var(--muted)" /><span className="grow">Back to the website</span></button>
        </div>
      </div>
    </Sheet>
  );
}
