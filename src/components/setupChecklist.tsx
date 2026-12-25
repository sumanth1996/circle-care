import { Link } from "react-router-dom";
import { Check, ListPlus, PhoneCall } from "lucide-react";
import { useStore } from "../data/store";
import { setupLabel, setupShows, setupSteps } from "../data/setup";
import { ClosingRing } from "./ring";
import { MotionIcon, useToast } from "./ui";
import { STARTERS } from "../data/circleStarters"; // Sprint 65, CC-602
import { fmtShortDay } from "../lib/time";
import { AlertLevelStep } from "./s58Widgets"; // Sprint 58, CC-553

/** CC-335 (Sprint 42): "Set up Elder's circle" on a new Guardian account's Home, in place of the welcome tour.
 *  Five steps, each with one action. Done steps are ticked and the ring closes as they are. */
export function SetupChecklist() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (!setupShows(state)) return null;
  const steps = setupSteps(state);
  const done = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);
  const called = state.settings.setupCallRequested;
  return (
    <section className="panel setup-card" aria-labelledby="setup-h">
      <div className="setup-head">
        <ClosingRing size={64} stroke={7} glow total={steps.length} done={done} label={setupLabel(done, steps.length)}>
          <b className="setup-count">{done}/{steps.length}</b>
        </ClosingRing>
        <div className="grow">
          <h2 id="setup-h" className="setup-title">Set up Elder's circle</h2>
          <p className="muted small setup-sub">{setupLabel(done, steps.length)}. {next ? `Next: ${next.title.toLowerCase()}.` : ""}</p>
        </div>
      </div>
      <ol className="setup-steps">
        {steps.map((x) => (
          <li key={x.id} className={`setup-step ${x.done ? "done" : ""}`} data-step={x.id}>
            <span className="setup-tick" aria-hidden="true">{x.done ? <Check size={15} /> : null}</span>
            <span className="grow">
              <span className="setup-step-title">{x.title}<span className="sr-only">{x.done ? ", done" : ", not done yet"}</span></span>
              {!x.done && <span className="setup-step-sub">{x.sub}</span>}
              {/* Sprint 58, CC-553: picked right on the list. Skipping picks Calm. */}
              {!x.done && x.id === "alerts" && <AlertLevelStep />}
            </span>
            {!x.done && x.action && <Link to={x.to} className={`btn sm ${x === next ? "" : "secondary"}`} aria-label={`${x.action}: ${x.title}`}>{x.action}</Link>}
          </li>
        ))}
      </ol>
      {/* Sprint 65, CC-602, CC-603: ready lists to start from. Picking one opens it for review; nothing is added yet. */}
      <div className="s65-setup" role="group" aria-labelledby="setup-start-h">
        <h3 id="setup-start-h" className="s65-setup-h"><MotionIcon icon={ListPlus} size={18} /> Start from a ready list</h3>
        <div className="s65-row">
          {STARTERS.map((x) => <Link key={x.key} className="btn sm secondary" to={`/app/guardian/circle-starters?list=${x.key}`}>{x.title}</Link>)}
        </div>
      </div>
      <div className="setup-foot">
        {called ? (
          <p className="small muted">You asked for a free setup call on {fmtShortDay(called)}. We'll call within one business day.</p>
        ) : (
          <button className="btn plain sm" onClick={() => { actions.requestSetupCall(); toast("We'll call within one business day to help set up"); }}><PhoneCall size={16} /> I'd like a free setup call</button>
        )}
        <button className="btn plain sm" onClick={() => { actions.hideSetup(); toast("Setup list hidden"); }}>Hide this list</button>
      </div>
    </section>
  );
}
