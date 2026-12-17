// Sprint 48: Care Plan, Catch-up & Clear Chat. The screens for quick replies (CC-423, CC-424), @mentions (CC-421,
// CC-422), important updates with Got it (CC-425, CC-426), "Since you were last here" (CC-417, CC-418), the guided
// care-plan setup (CC-158), Elder's review of it (CC-159) and break-glass emergency access (CC-348). Every rule
// lives in the data modules; these screens show what the rules allow and call the store's actions.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  ArrowLeft, AtSign, BellRing, Check, CheckCheck, ChevronRight, ClipboardList, Clock, MessageSquareReply, Pencil, Pill,
  ShieldAlert, Siren, Sparkles, X,
} from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf } from "../data/selectors";
import { can, roleOf } from "../data/policy";
import { inChat } from "../data/everyday";
import { elderShowsRead } from "../data/circleMessages";
import type { CarePlanStep, ChatMessage, EmergencyReason, Persona } from "../data/types";
import * as chatX from "../data/chatExtras";
import * as cu from "../data/catchUp";
import * as plan from "../data/carePlan";
import * as eg from "../data/emergencyAccess";
import { fmtShortDay, fmtTime } from "../lib/time";
import { EmptyState, IconTile, MotionIcon, Ring, Sheet, useToast } from "./ui";
import "./sprint48.css";

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
const ROLE_LABEL: Record<string, string> = { elder: "Elder", guardian: "Guardian", family: "Family member", pro: "Caregiver" };

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-421: the @ picker                                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The "@word" being typed at the end of the draft, or null. */
export function mentionQuery(draft: string): string | null {
  const m = /(^|\s)@([^\s@]*)$/.exec(draft);
  return m ? m[2] : null;
}

/**
 * The people who can be named, as a listbox under the composer. Arrow keys move, Enter picks, Escape closes. Only
 * circle members in the chat are offered, and each option is named for screen readers.
 */
export function MentionPicker({ query, me, active, onActive, onPick }: { query: string; me: string; active: number; onActive: (i: number) => void; onPick: (id: string) => void }) {
  const { state } = useStore();
  const q = query.toLowerCase();
  const people = chatX.mentionable(state, me).filter((m) => m.short.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
  if (!people.length) return <p className="mx-none small muted" role="status">No one in the chat matches “{query}”.</p>;
  return (
    <ul className="mx-picker glass" role="listbox" id="mx-listbox" aria-label="Mention someone">
      {people.map((m, i) => (
        <li key={m.id} id={`mx-opt-${m.id}`} role="option" aria-selected={i === active} className={i === active ? "on" : undefined}
          onMouseDown={(e) => { e.preventDefault(); onPick(m.id); }} onMouseEnter={() => onActive(i)}>
          <AtSign size={16} aria-hidden="true" /><b>{m.short}</b><span className="muted small">{ROLE_LABEL[m.role]}</span>
        </li>
      ))}
    </ul>
  );
}

/** The ids the picker offers for `query`, in order, for keyboard use in the composer. */
export function mentionOptions(state: Parameters<typeof chatX.mentionable>[0], me: string, query: string) {
  const q = query.toLowerCase();
  return chatX.mentionable(state, me).filter((m) => m.short.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)).map((m) => m.id);
}

/** A message's text with each @mention highlighted. */
export function MentionText({ m }: { m: ChatMessage }) {
  const { state } = useStore();
  const me = meId(state.persona);
  return (
    <p>{chatX.splitMentions(state, m).map((p, i) => p.mention
      ? <mark key={i} className={`mx-name ${p.mention === me ? "me" : ""}`}>{p.text}</mark>
      : <span key={i}>{p.text}</span>)}</p>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-422: Mentioned you                                                                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

export function MentionsChip({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const { state } = useStore();
  const n = chatX.unreadMentions(state, meId(state.persona));
  return (
    <button type="button" className={`mx-chip ${on ? "on" : ""}`} aria-pressed={on} onClick={onToggle}>
      <MotionIcon icon={AtSign} size={16} /> Mentioned you{n > 0 && <span className="mx-count" aria-label={`${n} unread`}>{n}</span>}
    </button>
  );
}

/** Mentions of me, newest first, each marked read or new. Opening one jumps to it in the chat. */
export function MentionsList({ onOpen }: { onOpen: (id: string) => void }) {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const list = chatX.mentionsOf(state, me);
  if (!list.length) return <EmptyState className="mx-empty" icon={AtSign} text="Nobody has mentioned you yet. When someone names you with @, it shows here." tone="var(--blue)" />;
  return (
    <ul className="mx-list" aria-label="Messages that mention you">
      {list.map((m) => {
        const read = chatX.mentionRead(m, me);
        return (
          <li key={m.id}>
            <button type="button" className={`mx-row glass ${read ? "" : "new"}`} onClick={() => { actions.readMention(m.id); onOpen(m.id); }}>
              <span className="grow">
                <b>{nameOf(state, m.by)}</b> <span className="muted small">{fmtShortDay(m.at)}, {fmtTime(m.at)}</span>
                <span className="mx-text">{m.text}</span>
              </span>
              <span className={`mx-state ${read ? "" : "new"}`}>{read ? "Read" : "New"}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-425, CC-426: important updates                                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Under an important update: Got it for readers, Confirmed once tapped, and who confirmed as a closing ring. */
export function ImportantStrip({ m, large = false }: { m: ChatMessage; large?: boolean }) {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [open, setOpen] = useState(false);
  if (!m.important || m.removedAt) return null;
  const c = chatX.confirmations(state, m);
  const askMe = m.by !== me && chatX.confirmAudience(state, m).some((p) => p.id === me);
  const mine = chatX.hasConfirmed(m, me);
  const who = c && chatX.seesWhoConfirmed(state, me, m);
  return (
    <div className="imp-strip">
      <span className="imp-label"><MotionIcon icon={BellRing} size={large ? 20 : 14} /> Important</span>
      {askMe && (mine
        ? <span className="imp-done" role="status"><Check size={large ? 20 : 16} aria-hidden="true" /> Confirmed</span>
        : <button type="button" className={`btn imp-got ${large ? "lg" : "sm"}`} onClick={() => actions.confirmImportant(m.id)} aria-label={`Got it: ${nameOf(state, m.by)}'s important update`}>Got it</button>)}
      {c && c.total > 0 && (who
        ? <button type="button" className="imp-ring" onClick={() => setOpen(true)} aria-label={`${c.done} of ${c.total} confirmed. See who`}>
            <Ring value={c.done / c.total} size={large ? 40 : 30} stroke={large ? 5 : 4} color="var(--orange, #ff9f0a)" glow={c.done === c.total} />
            <span>{c.done} of {c.total}</span>
          </button>
        : <span className="imp-ring" role="img" aria-label={`${c.done} of ${c.total} confirmed`}>
            <Ring value={c.done / c.total} size={large ? 40 : 30} stroke={large ? 5 : 4} color="var(--orange, #ff9f0a)" glow={c.done === c.total} />
            <span aria-hidden="true">{c.done} of {c.total}</span>
          </span>)}
      {open && c && (
        <Sheet title="Who confirmed" onClose={() => setOpen(false)}>
          <ul className="imp-who">
            {c.rows.map((r) => (
              <li key={r.id}><b>{r.name}</b><span className="muted small">{ROLE_LABEL[r.role] ?? ""}</span>
                <span className={`imp-pill ${r.confirmed ? "yes" : ""}`}>{r.confirmed ? <><CheckCheck size={14} aria-hidden="true" /> Got it</> : "Not yet"}</span></li>
            ))}
          </ul>
          {m.by === state.elderId || elderShowsRead(state) ? null : <p className="tiny">Elder isn't sharing when she has read messages, so she isn't counted.</p>}
        </Sheet>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-423, CC-424: quick replies                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The quick replies, on a care task (marked as from that task) or in the chat. Guardian can edit the list. */
export function QuickReplies({ taskId }: { taskId?: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [edit, setEdit] = useState(false);
  const list = chatX.quickReplies(state);
  const isIn = inChat(state, me);
  const canEdit = can(state, me, "write", "quickReplies");
  if (taskId && !isIn) return <p className="qr-off tiny">Quick replies go to the family chat. Elder or Guardian can add you to it.</p>;
  if (!isIn) return null;
  return (
    <section className={`qr ${taskId ? "panel" : ""}`} aria-labelledby={taskId ? "qr-h" : undefined} aria-label={taskId ? undefined : "Quick replies"}>
      {taskId && <h2 id="qr-h" className="notes-h qr-h"><MotionIcon icon={MessageSquareReply} size={18} /> Quick reply to the family</h2>}
      <div className="qr-row">
        {list.map((r) => (
          <button key={r} type="button" className="qr-btn" onClick={() => {
            actions.sendQuickReply(r, taskId);
            toast(taskId && chatX.isDoneReply(r) ? "Sent, and the task is marked done" : "Sent to the family chat");
          }}>{r}</button>
        ))}
        {canEdit && <button type="button" className="qr-btn qr-edit" onClick={() => setEdit(true)} aria-label="Edit quick replies"><Pencil size={16} aria-hidden="true" /></button>}
      </div>
      {taskId && <p className="tiny qr-note">Your reply goes to the family chat, marked as from this task. Done also marks the task done.</p>}
      {edit && <QuickRepliesSheet onClose={() => setEdit(false)} />}
    </section>
  );
}

/** CC-424: Guardian edits the replies. Up to 40 characters each, at least one, no health details. */
export function QuickRepliesSheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [rows, setRows] = useState<string[]>(chatX.quickReplies(state));
  const [problem, setProblem] = useState("");
  const save = () => {
    const p = chatX.quickRepliesProblem(state, rows);
    if (p) { setProblem(p); return; }
    actions.setQuickReplies(rows);
    toast("Quick replies saved");
    onClose();
  };
  return (
    <Sheet title="Quick replies" onClose={onClose}>
      <form className="stack" style={gap("12px")} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="small muted" style={{ margin: 0 }}>Everyone in the family chat can send these with one tap. Keep each one short and free of health details.</p>
        {rows.map((r, i) => (
          <div key={i} className="qr-edit-row">
            <label className="sr-only" htmlFor={`qr-${i}`}>Quick reply {i + 1}</label>
            <input id={`qr-${i}`} className="input grow" value={r} maxLength={chatX.QUICK_MAX + 10} onChange={(e) => { const next = [...rows]; next[i] = e.target.value; setRows(next); setProblem(""); }} aria-invalid={r.trim().length > chatX.QUICK_MAX || undefined} />
            <span className="tiny qr-count" aria-hidden="true">{r.trim().length}/{chatX.QUICK_MAX}</span>
            <button type="button" className="icon-btn" aria-label={`Remove quick reply ${i + 1}`} disabled={rows.length <= 1} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setProblem(""); }}><X size={18} /></button>
          </div>
        ))}
        {rows.length < chatX.QUICK_LIMIT && <button type="button" className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => setRows([...rows, ""])}>Add a reply</button>}
        {problem && <p className="small qr-problem" role="alert">{problem}</p>}
        <button className="btn lg block">Save quick replies</button>
      </form>
    </Sheet>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-417, CC-418: Since you were last here                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Counts of what's new since the last visit, each opening its list. Caught up clears it with one tap. */
export function CatchUpCard({ persona }: { persona: "guardian" | "caregiver" | "family" }) {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [phase, setPhase] = useState<"card" | "leaving" | "done" | "gone">("card");
  const marked = useRef(false);
  // Work out the card from the record as it was when Home opened, then note this visit.
  const [rows] = useState(() => cu.catchUpRows(state, me, cu.CATCH_UP_LINKS[persona]));
  useEffect(() => {
    if (marked.current) return;
    marked.current = true;
    actions.markVisit();
  }, [actions]);
  useEffect(() => {
    if (phase !== "leaving") return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setPhase("done"), reduce ? 0 : 320);
    return () => clearTimeout(t);
  }, [phase]);
  if (phase === "gone" || (!rows.length && phase === "card")) return null;
  if (phase === "done") return <p className="cu-done" role="status"><Sparkles size={18} aria-hidden="true" /> You're caught up</p>;
  return (
    <section className={`panel cu-card ${phase === "leaving" ? "leaving" : ""}`} aria-labelledby="cu-h">
      <h2 id="cu-h" className="cu-h">Since you were last here</h2>
      <ul className="cu-rows">
        {rows.map((r) => (
          <li key={r.key}>
            <Link to={r.link} className="cu-row" aria-label={`${cu.capped(r.count)} ${r.label}`}>
              <span className="cu-n" aria-hidden="true">{cu.capped(r.count)}</span>{" "}
              <span className="grow" aria-hidden="true">{r.label}</span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" className="btn secondary cu-btn" onClick={() => { actions.caughtUp(); setPhase("leaving"); }}><CheckCheck size={18} aria-hidden="true" /> Caught up</button>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-158: guided care-plan setup                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On Guardian Home: how far the care plan is, and the way back in. */
export function CarePlanCard() {
  const { state } = useStore();
  const me = meId(state.persona);
  if (!can(state, me, "write", "carePlan")) return null;
  const done = plan.setUpCount(state);
  const started = !!state.carePlan;
  const change = plan.reviewState(state) === "asked-change";
  return (
    <Link to="/app/guardian/care-plan" className="panel cp-card" aria-label={`Care plan: ${done} of ${plan.STEPS.length} set up${change ? ". Elder would like a change" : ""}. ${started ? "Continue" : "Start"}`}>
      <Ring value={done / plan.STEPS.length} size={52} stroke={6} color="var(--guard)" glow={done === plan.STEPS.length} />
      <span className="grow" aria-hidden="true">
        <b className="cp-card-t">Care plan</b>{" "}
        <span className="small muted cp-card-s">{done} of {plan.STEPS.length} set up{change ? ". Elder would like a change" : ""}</span>
      </span>{" "}
      <span className="btn secondary sm" aria-hidden="true">{started ? "Continue" : "Start"}</span>
    </Link>
  );
}

/** The six steps, one at a time, then the summary. Progress is kept, so Guardian comes back to the same step. */
export function CarePlanPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const allowed = can(state, me, "write", "carePlan");
  useEffect(() => { if (allowed && !state.carePlan) actions.startCarePlan(); }, [allowed, state.carePlan, actions]);
  // The app shell switches to Guardian just after the first render; wait for it rather than sending her away.
  if (state.persona !== "guardian") return null;
  if (!allowed) return <Navigate to="/app" replace />;
  const p = state.carePlan;
  const step = p?.step ?? 0;
  const review = plan.reviewState(state);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head"><div><p className="page-kicker">Set up</p><h1>Care plan</h1></div></div>
      <ol className="cp-steps" aria-label="Steps">
        {plan.STEPS.map((x, i) => {
          const set = plan.stepSet(state, x.key);
          return (
            <li key={x.key}>
              <button type="button" className={`cp-dot ${i === step ? "on" : ""} ${set ? "set" : ""}`} aria-current={i === step ? "step" : undefined}
                aria-label={`Step ${i + 1}, ${x.title}${set ? ", set up" : ""}`} onClick={() => actions.goToPlanStep(i)}>
                {set ? <Check size={16} aria-hidden="true" /> : i + 1}
              </button>
            </li>
          );
        })}
        <li><button type="button" className={`cp-dot sum ${step === plan.SUMMARY_STEP ? "on" : ""}`} aria-current={step === plan.SUMMARY_STEP ? "step" : undefined} aria-label="Summary" onClick={() => actions.goToPlanStep(plan.SUMMARY_STEP)}><ClipboardList size={16} aria-hidden="true" /></button></li>
      </ol>
      {review === "asked-change" && <p className="cp-flag" role="status"><BellRing size={18} aria-hidden="true" /> Elder would like a change. Talk it through with her, then update the plan.</p>}
      {step < plan.SUMMARY_STEP ? <CarePlanStepView index={step} /> : <CarePlanSummary />}
    </div>
  );
}

function CarePlanStepView({ index }: { index: number }) {
  const { state, actions } = useStore();
  const x = plan.STEPS[index];
  const set = plan.stepSet(state, x.key);
  return (
    <section className="panel cp-step stack" style={gap("12px")} aria-labelledby="cp-step-h">
      <p className="page-kicker" style={{ margin: 0 }}>Step {index + 1} of {plan.STEPS.length}</p>
      <h2 id="cp-step-h" className="cp-step-h">{x.title}</h2>
      <p style={{ margin: 0 }}>{x.what}</p>
      <p className={`small cp-state ${set ? "set" : ""}`}>{set ? "Set up" : state.carePlan?.marks[x.key] === "skipped" ? "Skipped for now" : "Not set up yet"}</p>
      <Link to={x.link} className="btn secondary">{x.open} <ChevronRight size={16} aria-hidden="true" /></Link>
      <div className="row wrap" style={gap("10px")}>
        <button type="button" className="btn" onClick={() => actions.markPlanStep(x.key as CarePlanStep, "done")}><Check size={18} aria-hidden="true" /> {index === plan.STEPS.length - 1 ? "Done, see summary" : "Done, next step"}</button>
        <button type="button" className="btn plain" onClick={() => actions.markPlanStep(x.key as CarePlanStep, "skipped")}>Skip for now</button>
        {index > 0 && <button type="button" className="btn plain" onClick={() => actions.goToPlanStep(index - 1)}>Previous step</button>}
      </div>
      <p className="tiny" style={{ margin: 0 }}>Your place is saved. Come back any time and pick up here.</p>
    </section>
  );
}

function CarePlanSummary() {
  const { state, actions } = useStore();
  const missing = plan.missingSteps(state);
  const review = plan.reviewState(state);
  return (
    <section className="panel stack" style={gap("12px")} aria-labelledby="cp-sum-h">
      <h2 id="cp-sum-h" className="cp-step-h">Summary</h2>
      <p style={{ margin: 0 }}>{missing.length ? `${plan.setUpCount(state)} of ${plan.STEPS.length} set up. Skipped steps stay on this list until they're done.` : "Everything is set up."}</p>
      <ul className="cp-sum">
        {plan.STEPS.map((x, i) => {
          const set = plan.stepSet(state, x.key);
          return (
            <li key={x.key} className={set ? "set" : "missing"}>
              <span className="cp-sum-dot" aria-hidden="true">{set ? <Check size={14} /> : <Clock size={14} />}</span>
              <span className="grow"><b>{x.title}</b><span className="small muted" style={{ display: "block" }}>{set ? "Set up" : "Missing"}</span></span>
              {set ? <Link to={x.link} className="btn plain sm" aria-label={`Open ${x.title}`}>Open</Link> : <button type="button" className="btn secondary sm" onClick={() => actions.goToPlanStep(i)} aria-label={`Set up ${x.title}`}>Set up</button>}
            </li>
          );
        })}
      </ul>
      <p className="small muted" style={{ margin: 0 }}>{review === "agreed" ? "Elder said this plan is right." : review === "asked-change" ? "Elder asked for a change." : "Elder sees this plan on her Home and can say it's right or ask for a change."}</p>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-159: Elder reviews the care plan                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On Elder's Home: her plan in plain words and large text, with "This is right" and "I'd like a change". */
export function ElderPlanReview() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const review = plan.reviewState(state);
  const [open, setOpen] = useState(false);
  if (roleOf(state, me) !== "elder" || review === "none" || review === "agreed") return null;
  return (
    <section className="panel cp-elder" aria-labelledby="cp-elder-h">
      <IconTile icon={ClipboardList} color="var(--elder)" size={52} />
      <div className="stack" style={gap("10px")}>
        <h2 id="cp-elder-h" className="cp-elder-h">{review === "asked-change" ? "Guardian knows you'd like a change" : "Your care plan"}</h2>
        <p className="cp-elder-t">{review === "asked-change" ? "She'll talk it through with you. You can read the plan again any time." : "Please read your plan and tell us if it's right."}</p>
        <button type="button" className="btn lg" onClick={() => setOpen(true)}>Read my plan</button>
      </div>
      {open && (
        <Sheet title="Your care plan" onClose={() => setOpen(false)}>
          <div className="cp-plan stack" style={gap("16px")}>
            {plan.planInWords(state).map((g) => (
              <div key={g.title}>
                <h3 className="cp-plan-h">{g.title}</h3>
                <ul>{g.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              </div>
            ))}
            <div className="stack" style={gap("10px")}>
              <button type="button" className="btn lg block" onClick={() => { actions.agreeToPlan(); setOpen(false); toast("Thank you. We saved that you agreed"); }}><Check size={22} aria-hidden="true" /> This is right</button>
              {review !== "asked-change" && <button type="button" className="btn lg block secondary" onClick={() => { actions.askPlanChange(); setOpen(false); toast("Guardian will talk it through with you"); }}>I'd like a change</button>}
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-348: break-glass emergency access                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On the caregiver's Today, only while off shift: open emergency access, with a reason and a confirm step. */
export function EmergencyAccessButton() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<EmergencyReason | null>(null);
  const live = eg.minutesLeft(state, me);
  if (live) return <Link to="/app/caregiver/emergency-access" className="eg-live" role="status"><Siren size={18} aria-hidden="true" /> Emergency access is open for {live} more minutes</Link>;
  if (!eg.canBreakGlass(state, me)) return null;
  return (
    <>
      <button type="button" className="btn eg-btn" onClick={() => setOpen(true)}><MotionIcon icon={ShieldAlert} size={18} /> Emergency access</button>
      {open && (
        <Sheet title="Emergency access" onClose={() => { setOpen(false); setReason(null); }}>
          <form className="stack" style={gap("14px")} onSubmit={(e) => { e.preventDefault(); if (!reason) return; actions.openEmergencyAccess(reason); setOpen(false); nav("/app/caregiver/emergency-access"); }}>
            <p style={{ margin: 0 }}>Only for an emergency while you're off shift. You'll see Elder's emergency card and medicine list, read-only, for {eg.GRANT_MIN} minutes. Elder and Guardian are told right away.</p>
            <fieldset className="eg-reasons">
              <legend className="small"><b>Why do you need it?</b></legend>
              {eg.REASONS.map((r) => (
                <label key={r.key} className={`eg-reason ${reason === r.key ? "on" : ""}`}>
                  <input type="radio" name="eg-reason" value={r.key} checked={reason === r.key} onChange={() => setReason(r.key)} /> {r.label}
                </label>
              ))}
            </fieldset>
            <button className="btn lg block danger" disabled={!reason}>Open emergency access</button>
            <p className="tiny" style={{ margin: 0 }}>Who opened it, when and why are kept in the activity log.</p>
          </form>
        </Sheet>
      )}
    </>
  );
}

/** The read-only emergency card and medicine list while access is open. When it ends, the page closes itself. */
export function EmergencyAccessPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const left = eg.minutesLeft(state, me);
  const meds = can(state, me, "read", "meds") ? state.meds.filter((m) => !m.paused) : [];
  const card = state.settings.emergencyCard;
  if (!left) {
    return (
      <div className="page narrow stack" style={gap("16px")}>
        <button className="btn ghost notes-back" onClick={() => nav("/app/caregiver")}><ArrowLeft /> Back</button>
        <section className="panel stack" style={gap("8px")}>
          <ShieldAlert size={26} color="var(--muted)" aria-hidden="true" />
          <b>Emergency access isn't open</b>
          <p className="muted small" style={{ margin: 0 }}>It lasts {eg.GRANT_MIN} minutes and closes by itself. If there's still an emergency, call 911 first.</p>
        </section>
      </div>
    );
  }
  return (
    <div className="page narrow stack" style={gap("16px")}>
      <div className="eg-banner" role="status"><Siren size={20} aria-hidden="true" /><span className="grow">Emergency access, read-only. Closes in {left} minutes.</span>
        <button type="button" className="btn sm secondary" onClick={() => { actions.endEmergencyAccess(); nav("/app/caregiver"); }}>End now</button></div>
      <div className="page-head"><div><p className="page-kicker">Emergency</p><h1>Elder's emergency information</h1></div></div>
      <section className="panel stack" style={gap("8px")} aria-labelledby="eg-card-h">
        <h2 id="eg-card-h" className="notes-h" style={{ margin: 0 }}>Emergency card</h2>
        <dl className="eg-dl">
          <dt>Allergies</dt><dd>{card.allergies || "None listed"}</dd>
          <dt>Conditions</dt><dd>{card.conditions || "None listed"}</dd>
          <dt>Wishes</dt><dd>{card.directives || "None listed"}</dd>
          <dt>Blood type</dt><dd>{card.bloodType || "Not listed"}</dd>
        </dl>
      </section>
      <section className="panel stack" style={gap("8px")} aria-labelledby="eg-meds-h">
        <h2 id="eg-meds-h" className="notes-h" style={{ margin: 0 }}>Medicines</h2>
        {meds.length ? (
          <ul className="eg-meds">{meds.map((m) => <li key={m.id}><Pill size={16} aria-hidden="true" /><span><b>{m.name} {m.strength}</b><span className="small muted" style={{ display: "block" }}>{m.dose}{m.times.length ? `, ${m.times.map((t) => fmtTime(t)).join(", ")}` : ", as needed"}</span></span></li>)}</ul>
        ) : <p className="muted small" style={{ margin: 0 }}>No medicines listed.</p>}
      </section>
    </div>
  );
}

/** For Elder and Guardian, in the Privacy Center: every use of emergency access. */
export function EmergencyAccessLog() {
  const { state } = useStore();
  const me = meId(state.persona);
  const list = eg.emergencyLog(state, me);
  if (!can(state, me, "read", "emergencyAccess")) return null;
  return (
    <section className="panel stack" style={gap("10px")} aria-labelledby="eg-log-h">
      <h2 id="eg-log-h" className="notes-h" style={{ margin: 0 }}><MotionIcon icon={ShieldAlert} size={18} /> Emergency access</h2>
      {list.length ? (
        <ul className="eg-log">
          {list.map((g) => (
            <li key={g.id}><b>{nameOf(state, g.by)}</b> <span className="small muted">{fmtShortDay(g.at)}, {fmtTime(g.at)}</span>
              <span className="small" style={{ display: "block" }}>{eg.reasonLabel(g.reason)}. {g.endedHow === "ended" ? "Ended early." : g.endedHow === "expired" ? "Closed after 60 minutes." : "Open now."}</span></li>
          ))}
        </ul>
      ) : <p className="muted small" style={{ margin: 0 }}>No one has used emergency access. A caregiver who's off shift can open the emergency card and medicine list for 60 minutes in an emergency, and you're told at once.</p>}
    </section>
  );
}

/** Which persona's catch-up links to use on a home. */
export const catchUpPersona = (p: Persona | null): "guardian" | "caregiver" | "family" | null => (p === "guardian" || p === "caregiver" || p === "family" ? p : null);
