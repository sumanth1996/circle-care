import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, LifeBuoy, Phone, UserRoundCheck, Volume2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, nameOf } from "../data/selectors";
import {
  PAID_PROBLEM, activeRun, backupPlanB, currentPlanB, liveRun, planBCandidates, planBProblem, planBSummary, guardianPlanB,
  unseenFail, unseenPlanBSummary,
} from "../data/planB";
import { activeAway, summaryLines } from "../data/away";
import { activeBreak, breakLines } from "../data/breaks";
import { GUARDIAN } from "../data/demo";
import type { Alert, PlanBRun } from "../data/types";
import { Avatar, useSpeech, useToast } from "./ui";
import { fmtShortDay, fmtTime } from "../lib/time";
import "./sprint20.css";
import "./sprint34.css";

/** CC-300 – CC-302: Guardian's Plan B page, and the backup's view of it. */
export function PlanBPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  return (
    <div className="page narrow stack planb-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      {me === GUARDIAN ? <GuardianPlanB /> : <BackupPlanB />}
    </div>
  );
}

function AlertRow({ a }: { a: Alert }) {
  return (
    <li className="away-alert">
      <span className="tiny">{fmtShortDay(a.at)} {fmtTime(new Date(a.at))}</span>
      <span>{a.detail.replace(/^Plan B: covering for Guardian\. /, "")}</span>
      {a.movedToGuardian && <span className="badge">Guardian's now</span>}
    </li>
  );
}

const whenText = (at?: string) => (at ? `${fmtShortDay(at)}, ${fmtTime(new Date(at))}` : "");

function GuardianPlanB() {
  const { state, actions } = useStore();
  const toast = useToast();
  const { plan, run, alerts } = guardianPlanB(state);
  const family = planBCandidates(state);
  const paid = state.members.filter((m) => m.role === "pro" && m.status === "active");
  const [editing, setEditing] = useState(!plan);
  const [pick, setPick] = useState(plan?.backupId ?? family[0]?.id ?? "");
  const problem = pick ? planBProblem(state, pick) : null;
  const covered = !!activeAway(state) || !!activeBreak(state);
  const who = plan ? nameOf(state, plan.backupId) : "";

  const save = () => {
    if (problem || !pick) return;
    actions.setPlanB(pick);
    setEditing(false);
    toast(`Asked ${nameOf(state, pick)} and Elder`);
  };

  return (
    <>
      <div className="page-head"><div><p className="page-kicker">Plan B</p><h1>If you can't be reached</h1></div></div>
      <p className="muted small">Pick one family member as your Plan B. If two urgent alerts to you sit unopened for 30 minutes, or you tap I can't right now, they're asked to take over. Once they say yes, the alerts you'd get that their own role can see go to them, and an SOS reaches you both. They won't see anything new.</p>

      <PlanBFailNote />
      <PlanBSummaryCard />

      {plan && (
        <section className={`panel stack away-status ${run?.status === "on" ? "on" : run ? "warn" : ""}`} style={{ "--gap": "10px" } as CSSProperties} aria-label="Your Plan B">
          <div className="row">
            <Avatar m={member(state, plan.backupId)!} size={44} />
            <div className="grow">
              <b>{run?.status === "on" ? `${who} has taken over your alerts` : run ? `Asked ${who} to take over` : plan.status === "ready" ? `${who} is your Plan B` : `Waiting for ${who} and Elder to say yes`}</b>
              <p className="muted small" style={{ margin: 0 }}>
                {run?.status === "on" ? `Since ${whenText(run.startedAt)}. Tap I'm back when you're free.`
                  : run ? `Waiting for ${who} to answer, up to 30 minutes.`
                  : plan.status === "ready" ? `${who} and Elder both said yes.`
                  : `${plan.backupYesAt ? `${who} said yes` : `${who} hasn't answered`}. ${plan.elderYesAt ? "Elder said yes." : "Elder hasn't answered."}`}
              </p>
            </div>
            {run?.status === "on" ? <span className="badge green">Covering now</span> : plan.status === "ready" ? <span className="badge">Ready</span> : <span className="badge orange">Waiting</span>}
          </div>
          {run?.status === "on" && run.keepAskedAt && !run.keptAt && <KeepQuestion who="guardian" />}
          <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
            {run && <button className="btn" onClick={() => { actions.imBackPlanB(); toast(run.status === "on" ? "Welcome back. Your alerts come to you again" : `${who} doesn't need to take over`); }}>I'm back</button>}
            {!run && plan.status === "ready" && !covered && <button className="btn" onClick={() => { actions.guardianCant(); toast(`Asked ${who} to take over`); }}>I can't right now</button>}
            {!run && !editing && <button className="btn secondary" onClick={() => setEditing(true)}>Change</button>}
            {!run && <button className="btn plain" onClick={() => { actions.removePlanB(); setEditing(true); toast("Plan B removed"); }}>Remove Plan B</button>}
          </div>
          {!run && plan.status === "ready" && covered && <p className="tiny" style={{ margin: 0 }}>Away mode or your break cover is on, so Plan B waits until it ends.</p>}
        </section>
      )}

      {editing && !run && (
        <form className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Choose Plan B" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <fieldset className="stack away-who" style={{ "--gap": "8px" } as CSSProperties}>
            <legend className="small"><b>Who is your Plan B</b></legend>
            {family.length === 0 && <p className="muted small">Nobody in the family can be Plan B yet. Invite someone from Circle first.</p>}
            {[...family, ...paid].map((m) => (
              <label key={m.id} className="row away-pick">
                <input type="radio" name="planb" value={m.id} checked={pick === m.id} onChange={() => setPick(m.id)} aria-label={m.short} />
                <Avatar m={m} size={34} />
                <span className="grow">{m.short} <span className="tiny">{m.role === "pro" ? "Paid caregiver" : m.relation}</span></span>
              </label>
            ))}
          </fieldset>
          {problem && <p className="small away-note" role="alert">{problem}</p>}
          <p className="tiny">{pick && !problem ? `${nameOf(state, pick)} and Elder are each asked first. Plan B is listed once both say yes.` : PAID_PROBLEM}</p>
          <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
            <button className="btn" disabled={!pick || !!problem}>{pick && !problem ? `Ask ${nameOf(state, pick)}` : "Ask them"}</button>
            {plan && <button type="button" className="btn ghost" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
        </form>
      )}

      {alerts.length > 0 && (
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="planb-alerts">
          <h2 id="planb-alerts" className="notes-h" style={{ margin: 0 }}>Alerts that went to {who}</h2>
          <ul className="away-alerts">{alerts.map((x) => <AlertRow key={x.id} a={x} />)}</ul>
        </section>
      )}
    </>
  );
}

/** CC-302 criterion 3: after 72 hours, keep Plan B on, or end it. */
function KeepQuestion({ who }: { who: "guardian" | "backup" }) {
  const { actions } = useStore();
  const toast = useToast();
  return (
    <div className="stack planb-keep" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-label="Keep Plan B on">
      <b className="small">It's been 3 days. Keep Plan B on?</b>
      <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn sm" onClick={() => { actions.keepPlanB(true); toast("Plan B stays on"); }}>Keep it on</button>
        {who === "backup" && <button className="btn secondary sm" onClick={() => { actions.keepPlanB(false); toast("Guardian's alerts go to her again"); }}>Hand back to Guardian</button>}
      </div>
    </div>
  );
}

function BackupPlanB() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const { plan, run, last, alerts } = backupPlanB(state, me);
  const head = <div className="page-head"><div><p className="page-kicker">Plan B</p><h1>Guardian's Plan B</h1></div></div>;
  if (!plan && !run && !last) {
    return <>{head}<section className="panel"><p className="muted" style={{ margin: 0 }}>Guardian hasn't asked you to be her Plan B.</p></section></>;
  }
  const lastSum = last && planBSummary(state, last);
  return (
    <>
      {head}
      {run?.status === "asked" && (
        <section className="panel stack away-status warn" style={{ "--gap": "10px" } as CSSProperties} aria-label="Take over from Guardian">
          <b>{run.trigger === "guardian" ? "Guardian can't answer right now. Can you take over?" : "Guardian isn't answering. Can you take over?"}</b>
          <p className="small" style={{ margin: 0 }}>You'd get the alerts she would, for what you can already see, until she's back. An SOS reaches you both.</p>
          <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
            <button className="btn" onClick={() => { actions.answerTakeOver(true); toast("Thanks. Guardian and Elder have been told"); }}>Yes, I'll take over</button>
            <button className="btn secondary" onClick={() => { actions.answerTakeOver(false); toast("Guardian has been told"); }}>I can't right now</button>
          </div>
        </section>
      )}
      {run?.status === "on" && (
        <section className="panel stack away-status on" style={{ "--gap": "10px" } as CSSProperties} aria-label="Taking over from Guardian">
          <b>You've taken over for Guardian</b>
          <p className="small" style={{ margin: 0 }}>Since {whenText(run.startedAt)}. Her alerts that you can see come to you until she taps I'm back.</p>
          {run.keepAskedAt && !run.keptAt && <KeepQuestion who="backup" />}
        </section>
      )}
      {plan && !run && (
        <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Guardian's request">
          {plan.status === "asked" && !plan.backupYesAt ? (
            <>
              <b>Guardian asked you to be her Plan B</b>
              <p className="small" style={{ margin: 0 }}>If Guardian can't be reached, you'd be asked to take over her alerts until she's back. Nothing changes in what you can see. Elder is asked too.</p>
              <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
                <button className="btn" onClick={() => { actions.answerPlanB(true); toast("Thanks. Guardian will hear once Elder says yes too"); }}>Yes, I'll be Plan B</button>
                <button className="btn secondary" onClick={() => { actions.answerPlanB(false); toast("Guardian has been told"); }}>I can't</button>
              </div>
            </>
          ) : (
            <>
              <b>{plan.status === "ready" ? "You're Guardian's Plan B" : "You said yes. Waiting for Elder."}</b>
              <p className="small" style={{ margin: 0 }}>If Guardian can't be reached, you'll be asked to take over. Nothing changes in what you can see until then.</p>
              <button className="btn plain" style={{ alignSelf: "flex-start" }} onClick={() => { actions.leavePlanB(); toast("Guardian has been told"); }}>Stop being Plan B</button>
            </>
          )}
        </section>
      )}
      {!run && last && lastSum && (
        <section className="panel stack away-thanks" style={{ "--gap": "6px" } as CSSProperties} aria-label="Last time you took over">
          <b>Thank you for taking over. Guardian is back.</b>
          <ul className="away-sum">{summaryLines(lastSum).map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      )}
      {alerts.length > 0 && (
        <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="planb-alerts">
          <h2 id="planb-alerts" className="notes-h" style={{ margin: 0 }}>Alerts while you've taken over</h2>
          <ul className="away-alerts">{alerts.map((x) => <AlertRow key={x.id} a={x} />)}</ul>
        </section>
      )}
    </>
  );
}

/** CC-301 criterion 5: "Family member couldn't take over", until Guardian has seen it. */
function PlanBFailNote() {
  const { state, actions } = useStore();
  const r = unseenFail(state);
  if (!r) return null;
  return (
    <section className="panel away-banner warn row" aria-label="Plan B couldn't take over" role="status">
      <LifeBuoy size={22} color="var(--warn-ink)" aria-hidden="true" />
      <span className="grow"><b>{nameOf(state, r.backupId)} couldn't take over</b><span className="muted small" style={{ display: "block" }}>Your alerts are still with you.</span></span>
      <button className="btn secondary sm" onClick={() => actions.seenPlanBFail(r.id)}>Got it</button>
    </section>
  );
}

/** CC-302 criterion 2: one short summary after Plan B hands back, within what Guardian can already see. */
function PlanBSummaryCard() {
  const { state, actions } = useStore();
  const r = unseenPlanBSummary(state);
  if (!r) return null;
  return <SummaryCard run={r} onSeen={() => actions.seenPlanBSummary(r.id)} />;
}

function SummaryCard({ run, onSeen }: { run: PlanBRun; onSeen: () => void }) {
  const { state } = useStore();
  const who = nameOf(state, run.backupId);
  const sum = planBSummary(state, run);
  const open = state.alerts.filter((x) => x.planBId === run.id && x.movedToGuardian);
  return (
    <section className="panel stack away-summary" style={{ "--gap": "10px" } as CSSProperties} aria-label="While Plan B covered">
      <div className="row"><UserRoundCheck size={22} color="var(--green)" aria-hidden="true" /><h2 className="notes-h grow" style={{ margin: 0 }}>While {who} covered</h2></div>
      <ul className="away-sum">{breakLines(sum, who).map((l) => <li key={l}>{l}</li>)}</ul>
      {open.length > 0 && (
        <div className="stack" style={{ "--gap": "6px" } as CSSProperties}>
          <b className="small">Still open, now yours</b>
          <ul className="away-alerts">{open.map((x) => <AlertRow key={x.id} a={x} />)}</ul>
        </div>
      )}
      <button className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={onSeen}><CheckCircle2 size={16} /> Got it</button>
    </section>
  );
}

/** On Guardian's home: Plan B has taken over, is being asked, couldn't, or has just handed back. */
export function PlanBHome() {
  const { state, actions } = useStore();
  const toast = useToast();
  const run = liveRun(state);
  if (run) {
    const who = nameOf(state, run.backupId);
    return (
      <section className={`panel away-banner row ${run.status === "on" ? "on" : "warn"}`} aria-label="Plan B">
        <LifeBuoy size={22} color={run.status === "on" ? "var(--blue)" : "var(--warn-ink)"} aria-hidden="true" />
        <span className="grow"><b>{run.status === "on" ? `${who} has taken over your alerts` : `Asked ${who} to take over`}</b><span className="muted small" style={{ display: "block" }}>{run.status === "on" ? "Tap I'm back when you're free." : "Waiting for an answer."}</span></span>
        <button className="btn sm" onClick={() => { actions.imBackPlanB(); toast("Welcome back. Your alerts come to you again"); }}>I'm back</button>
      </section>
    );
  }
  return <><PlanBFailNote /><PlanBSummaryCard /></>;
}

/** On a family member's home: Guardian's request to be Plan B, a take-over to answer, or that they've taken over. */
export function PlanBCard() {
  const { state } = useStore();
  const me = meId(state.persona);
  const { plan, run } = backupPlanB(state, me);
  const asked = plan?.status === "asked" && !plan.backupYesAt;
  if (!run && !asked) return null;
  const title = run?.status === "on" ? "You've taken over for Guardian" : run ? "Guardian needs you to take over" : "Guardian asked you to be her Plan B";
  return (
    <Link to={`/app/${state.persona}/plan-b`} className={`panel away-banner row ${run?.status === "on" ? "on" : "warn"}`} aria-label={title}>
      <LifeBuoy size={22} color="var(--blue)" aria-hidden="true" />
      <span className="grow"><b>{title}</b><span className="muted small" style={{ display: "block" }}>{run?.status === "asked" ? "Can you take over?" : run ? "Her alerts come to you until she's back." : "Tap to answer."}</span></span>
    </Link>
  );
}

/**
 * CC-302 criterion 4: Guardian opens her alerts while Plan B is asked or on. The app asks "Are you back?" and never
 * ends Plan B by itself.
 */
export function AreYouBack() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [later, setLater] = useState(false);
  const run = liveRun(state);
  if (!run || later || meId(state.persona) !== GUARDIAN) return null;
  const who = nameOf(state, run.backupId);
  return (
    <section className="panel stack away-status on planb-back" style={{ "--gap": "10px" } as CSSProperties} aria-label="Are you back?">
      <b>Are you back?</b>
      <p className="small" style={{ margin: 0 }}>{run.status === "on" ? `${who} has your alerts until you say you're back.` : `${who} has been asked to take over.`}</p>
      <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
        <button className="btn sm" onClick={() => { actions.imBackPlanB(); toast("Welcome back. Your alerts come to you again"); }}>I'm back</button>
        <button className="btn secondary sm" onClick={() => setLater(true)}>Not yet</button>
      </div>
    </section>
  );
}

/** CC-300, CC-301: on Elder's home, Guardian's question about Plan B, then who's looking after things. */
export function ElderPlanB() {
  const { state, actions } = useStore();
  const { speak, supported } = useSpeech();
  const toast = useToast();
  const plan = currentPlanB(state);
  const run = activeRun(state);
  const read = supported && state.settings.readAloud;
  if (run) {
    const who = member(state, run.backupId);
    const line = `${who?.short ?? "Someone"} is looking after things for now, until Guardian is back.`;
    return (
      <section className="elder-covering panel" aria-label="Who is looking after things">
        <div className="row">
          {who && <Avatar m={who} size={56} />}
          <p className="grow covering-line">{line}</p>
          {read && <button className="btn secondary" style={{ width: 48, height: 48, padding: 0 }} aria-label="Read this to me" onClick={() => speak(line)}><Volume2 size={24} /></button>}
        </div>
        <Link to="/app/elder/call" className="btn lg"><Phone size={22} /> Call {who?.short}</Link>
      </section>
    );
  }
  if (!plan || plan.status !== "asked" || plan.elderYesAt) return null;
  const who = member(state, plan.backupId);
  const line = `Guardian would like ${who?.short ?? "someone"} to take over if she can't be reached. Is that OK with you?`;
  return (
    <section className="elder-covering panel" aria-label="Guardian's Plan B">
      <div className="row">
        {who && <Avatar m={who} size={56} />}
        <p className="grow covering-line">{line}</p>
        {read && <button className="btn secondary" style={{ width: 48, height: 48, padding: 0 }} aria-label="Read this to me" onClick={() => speak(line)}><Volume2 size={24} /></button>}
      </div>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <button className="btn lg grow" onClick={() => { actions.answerPlanB(true); toast("Thank you. Guardian will know"); if (read) speak("Thank you. Guardian will know."); }}>Yes, that's OK</button>
        <button className="btn secondary lg" onClick={() => { actions.answerPlanB(false); toast("Guardian has been told"); }}>No</button>
      </div>
    </section>
  );
}

/** CC-300 criterion 4: in the Privacy Center, Elder can say no to Plan B later. Guardian sees the state. */
export function PrivacyPlanB() {
  const { state, actions } = useStore();
  const toast = useToast();
  const plan = currentPlanB(state);
  const isElder = state.persona === "elder";
  if (!plan) return null;
  const who = nameOf(state, plan.backupId);
  const said = !!plan.elderYesAt;
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-planb">
      <div className="row">
        <LifeBuoy size={30} color="var(--blue)" style={{ flex: "none" }} />
        <div className="grow"><b id="pc-planb">Plan B</b><p className="muted small">If Guardian can't be reached, {who} is asked to take over her alerts. {who} sees nothing new. {said ? `${isElder ? "You" : "Elder"} said yes.` : `${isElder ? "You haven't" : "Elder hasn't"} said yes yet.`}</p></div>
        {isElder
          ? <button className="btn secondary sm" onClick={() => { actions.leavePlanB(); toast("Guardian has been told"); }}>{said ? "I'd rather not" : "No"}</button>
          : <span className={`badge ${said ? "green" : "orange"}`}>{said ? "Elder said yes" : "Waiting"}</span>}
      </div>
    </section>
  );
}
