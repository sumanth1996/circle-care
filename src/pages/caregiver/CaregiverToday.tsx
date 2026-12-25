import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MapPin, LogIn, LogOut, Check, X, BadgeCheck, Sun, AlertTriangle, ClipboardCheck, Pencil, Lock, MessageSquarePlus, BookOpen, Phone, Undo2, ChevronDown, CircleCheck } from "lucide-react";
import { useStore } from "../../data/store";
import { clock, todayOf, dosesFor, lastNightDoses, tasksFor, todayVisit, member, nameOf, checkinToday, isOpen, type DoseSlot } from "../../data/selectors";
import { Avatar, PillArt, Sheet, IconTile, taskIcons, useToast, Segmented } from "../../components/ui";
import { ClosingRing } from "../../components/ring";
import { fmtDay, fmtTime, toMin, minutesOfDay } from "../../lib/time";
import type { DoseStatus, Medication } from "../../data/types";
import { GUARDIAN } from "../../data/demo";
import { SupplyRow } from "../../components/guardianEveryday";
import { lowSupply } from "../../data/everyday";
import { undoable, undoLeft } from "../../data/saferDoses";
import "./caregiver.css";
import "./sprint42-caregiver.css";
import { MyNextSteps } from "../../components/visitNotes";
import { CatchUpCard, EmergencyAccessButton } from "../../components/sprint48";
import { WellbeingCard } from "../../components/sprint49"; // Sprint 49, CC-148
import { ShiftAboutMe } from "../../components/aboutMe";
import { DoseMarked, DuplicateNote } from "../../components/saferDoses";
import { MedHistoryLinks, PrnList } from "../../components/asNeeded";
import { HandoffChange, MyChangeNotes } from "../../components/changes";
// Sprint 41, CC-149: ask the circle to cover a task on today's list.
import { AskTaskButton, CoveredTasks, TaskAskLine } from "../../components/askCircle";
import { taskHolder } from "../../data/help";
import { planToday, shiftRingLabel, shiftLeftLine, lateWords, listWords, doneSummary, pillsSummary, type PlanItem } from "./todayPlan";
import { StayBanner } from "../../components/sprint52"; // Sprint 52, CC-502
import { StartersCard } from "../../components/s55Widgets"; // Sprint 55, CC-372
import { OnCallTonight } from "../../components/s58Widgets"; // Sprint 58, CC-537
import { NextShiftCard } from "../../components/s59Widgets"; // Sprint 59, CC-237
import { HomeScreenCard } from "../../components/s60Widgets"; // Sprint 60, CC-570
import { MorningCard, RestCheckCard, VisitFoodNotes, VisitMoveNotes } from "../../components/s65Widgets"; // Sprint 65

/* Badges on a dose row that has no buttons. Late and overdue are orange: red is kept for emergencies (Sprint 42).
   An upcoming dose shows no badge; its time is on the row. */
const stateBadge: Record<DoseSlot["state"], [string, string]> = {
  taken: ["green", "Given"], skipped: ["yellow", "Skipped"], refused: ["yellow", "Declined"],
  upcoming: ["", ""], due: ["blue", "Due now"], late: ["orange", "Late"], escalated: ["orange", "Overdue"],
};

/** What a Caregiver calls each mark in the "Just marked" note. */
const markedWord: Record<DoseStatus, string> = { taken: "given", skipped: "skipped", refused: "declined" };

type TaskEntry = ReturnType<typeof tasksFor>[number];
/** One thing on today's plan: a dose (today's or last night's) or a care task. */
type Entry = { kind: "dose"; slot: DoseSlot } | { kind: "task"; t: TaskEntry };

/**
 * Caregiver "Today": CC-38 today's schedule · CC-41 verified doses · CC-45 tasks · CC-56 check-in · CC-59 acknowledge hand-off.
 * CC-332 (Sprint 42): a sticky shift bar with the shift's closing ring, Call Guardian and End shift and hand off; the
 * one thing due now on its own with its main action; the next 3 under Next and the rest folded under Later; Done
 * today and Pills on hand as one-line summaries that open to the full lists. Nothing the page showed is lost.
 */
export default function CaregiverToday() {
  const { state, actions, me } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const now = clock(state);
  const today = todayOf(state);
  const nowMin = minutesOfDay(now);
  const visit = todayVisit(state, me);
  const shift = state.shifts.find((s) => s.id === visit?.shiftId) ?? state.shifts.find((s) => s.caregiverId === me && s.days.includes(now.getDay()));
  const onShift = !!visit?.checkIn && !visit.checkOut;
  const done = !!visit?.checkOut;
  const prevHandoff = [...state.handoffs].filter((h) => h.visitId !== visit?.id).sort((a, b) => b.at.localeCompare(a.at))[0];
  const needsAck = prevHandoff && !prevHandoff.acknowledgedBy && !prevHandoff.skippedReason;
  const doses = dosesFor(state);
  // CC-199: last night's doses still open after midnight, so they can be marked and their alerts settle.
  const lastNight = lastNightDoses(state);
  // Sprint 41, CC-149: a task someone in the circle took from her leaves her plan (it shows under Covered by the circle)
  // and comes back under Done once they finish it.
  const tasks = tasksFor(state).filter((t) => t.task.assignee === "caregiver" || t.task.assignee === me).filter((t) => !!t.log || !taskHolder(state, t.task.id));
  const [checkInSheet, setCheckInSheet] = useState(false);
  const [notGiven, setNotGiven] = useState<DoseSlot | null>(null);
  const [change, setChange] = useState<Medication | null>(null);
  const [noteFor, setNoteFor] = useState<{ id: string; title: string } | null>(null);
  const [taskNote, setTaskNote] = useState("");
  const ci = checkinToday(state);

  // The shift's own work, for the ring: doses from an hour before the shift to its end, and Caregiver's tasks.
  const shiftDoses = shift ? doses.filter((d) => toMin(d.time) >= toMin(shift.start) - 60 && toMin(d.time) <= toMin(shift.end)) : doses;
  const shiftTotal = shiftDoses.length + tasks.length;
  const shiftDone = shiftDoses.filter((d) => d.log).length + tasks.filter((t) => t.log).length;
  const shiftEnd = shift ? fmtTime(shift.end) : null;
  const endPassed = !!shift && nowMin >= toMin(shift.end);

  // CC-332: one plan for the day, doses and tasks together.
  const items: PlanItem<Entry>[] = [
    ...[...lastNight, ...doses].map((d): PlanItem<Entry> => ({
      id: `dose:${d.date}:${d.key}`, kind: "dose", title: `${d.med.name} ${d.med.strength}`,
      dueMin: toMin(d.time) - (d.date === today ? 0 : 1440), done: !!d.log,
      overdue: d.state === "late" || d.state === "escalated", due: isOpen(d), critical: d.med.critical,
      ref: { kind: "dose", slot: d },
    })),
    ...tasks.map((t): PlanItem<Entry> => ({
      id: `task:${t.task.id}`, kind: "task", title: t.task.title, dueMin: toMin(t.task.time), done: !!t.log, overdue: t.overdue,
      ref: { kind: "task", t },
    })),
  ];
  const plan = planToday(items, nowMin);
  const notGivenCount = plan.done.filter((i) => i.ref.kind === "dose" && i.ref.slot.log?.status !== "taken").length;
  const timeOf = (i: PlanItem<Entry>) => (i.ref.kind === "dose" ? i.ref.slot.time : i.ref.t.task.time);

  const pillMeds = [...state.meds].filter((m) => !m.paused);
  const low = lowSupply(state);
  const isLow = (id: string) => low.some((l) => l.med.id === id);

  // CC-244: the dose Caregiver just marked, with its Undo, stays in sight after it leaves Now.
  const recent = onShift ? undoable(state, me) : undefined;
  const recentMed = recent && state.meds.find((m) => m.id === recent.medId);

  const guardian = member(state, GUARDIAN);
  const callHref = guardian?.phone ? `tel:${guardian.phone.replace(/[^+\d]/g, "")}` : "#/app/caregiver/card";

  useEffect(() => { if (onShift) actions.logView("today's care plan"); }, [actions, onShift]);

  const giveDose = (d: DoseSlot) => { actions.recordDose(d.med.id, d.time, "taken", undefined, d.date); toast(`${d.med.name} marked as given`); };
  const finishTask = (id: string, title: string) => { actions.completeTask(id); toast(`${title} done`); };
  const openNote = (t: TaskEntry) => { setTaskNote(t.log?.note ?? ""); setNoteFor({ id: t.task.id, title: t.task.title }); };

  /** One dose row. `d.date` is the day it was due, so one from last night settles its own alerts (CC-199). */
  const doseRow = (d: DoseSlot) => {
    const [tone, label] = stateBadge[d.state];
    const open = isOpen(d);
    const lastNightDose = d.date !== today;
    return (
      <div key={`${d.date}-${d.key}`} className={`list-row dose-row ${open ? "open" : ""}`}>
        <PillArt med={d.med} size={44} />
        <div className="grow">
          <div className="row wrap" style={{ "--gap": "6px" } as CSSProperties}>
            <span className="list-title">{d.med.name} {d.med.strength}</span>
            {d.med.critical && <span className="badge orange">High priority</span>}
          </div>
          <p className="list-sub">{lastNightDose ? `Last night, ${fmtTime(d.time)}` : fmtTime(d.time)} · {d.med.dose} · {d.med.instructions}</p>
          {/* CC-243, CC-244: who marked it and when, Undo for 10 minutes, then "Correct this". */}
          {d.log && <>
            <DoseMarked log={d.log} label={`${d.med.name} at ${fmtTime(d.time)}`} />
            {d.log.verified && <p className="tiny"><BadgeCheck size={13} color="var(--care)" style={{ verticalAlign: "-2px" }} /> Verified on shift</p>}
            <DuplicateNote d={d} />
          </>}
        </div>
        <div className="dose-actions">
          {open ? (
            <>
              <button className="btn sm" style={{ background: "var(--green)" }} onClick={() => giveDose(d)}><Check size={16} /> Mark given</button>
              <button className="btn sm plain" onClick={() => setNotGiven(d)}>Not given</button>
            </>
          ) : d.log?.status === "taken" && !d.log.verified ? (
            <button className="btn sm secondary" onClick={() => { actions.verifyDose(d.med.id, d.time); toast("Verified"); }}><BadgeCheck size={16} /> Verify</button>
          ) : label ? (
            <span className={`badge ${tone}`}>{label}</span>
          ) : null}
          <button className="btn sm ghost" aria-label={`Request a change to ${d.med.name}`} onClick={() => setChange(d.med)}><Pencil size={15} /></button>
        </div>
      </div>
    );
  };

  /** One care task row: the box to tick, its steps (CC-282, CC-283) and a note. */
  const taskRow = (t: TaskEntry) => {
    const { task, log, overdue } = t;
    return (
    // The row's label points at its note button, as before Sprint 41: without it a tap on the row would press the
    // first button inside, which is now Ask the circle, or Take it back once she has asked (CC-149).
    <label key={task.id} className="list-row has-icon" style={{ cursor: "pointer" }} htmlFor={`cg-note-${task.id}`}>
      <IconTile icon={taskIcons[task.icon]} color={log ? "var(--green)" : "var(--care)"} />
      <span className="grow">
        <span className="list-title" style={{ display: "block", textDecoration: log ? "line-through" : undefined, color: log ? "var(--muted)" : undefined }}>{task.title}</span>
        <span className="list-sub">{fmtTime(task.time)}{log ? ` · done by ${nameOf(state, log.by)} at ${fmtTime(log.at)}` : overdue ? " · overdue" : ""}</span>
        {log?.note && <span className="small" style={{ display: "block", marginTop: 2 }}>“{log.note}”</span>}
        <TaskAskLine taskId={task.id} />
      </span>
      <AskTaskButton taskId={task.id} title={task.title} time={task.time} />
      <Link className="btn sm ghost" to={`/app/caregiver/tasks/${task.id}`} aria-label={`How to do ${task.title}`}><BookOpen size={16} /></Link>
      <button type="button" id={`cg-note-${task.id}`} className="btn sm ghost" aria-label={`Add a note to ${task.title}`} onClick={(e) => { e.preventDefault(); openNote(t); }}><MessageSquarePlus size={16} /></button>
      <input type="checkbox" className="check" checked={!!log} onChange={(e) => { if (e.target.checked) finishTask(task.id, task.title); else actions.undoTask(task.id); }} aria-label={`${task.title} done`} />
    </label>
    );
  };

  const row = (i: PlanItem<Entry>) => (i.ref.kind === "dose" ? doseRow(i.ref.slot) : taskRow(i.ref.t));

  /** AC2, AC5: the one thing due now, alone, with its main action near the top of the screen. */
  const nowCard = () => {
    const item = plan.now;
    if (!item) {
      const first = plan.next[0];
      return (
        <section className="cg-now calm" aria-labelledby="cg-now-h">
          <div className="cg-now-top"><h2 id="cg-now-h" className="cg-now-label" tabIndex={-1}>Now</h2></div>
          <div className="cg-now-body">
            <span className="cg-now-icon" aria-hidden="true"><CircleCheck size={26} /></span>
            <div className="grow">
              <h3 className="cg-now-title">{first ? "Nothing due right now" : "Everything's done for today"}</h3>
              <p className="cg-now-sub">{first ? `Next at ${fmtTime(timeOf(first))}: ${first.title}.` : shiftEnd && !endPassed ? `Hand off when your shift ends at ${shiftEnd}.` : "Hand off when you're ready to leave."}</p>
            </div>
          </div>
        </section>
      );
    }
    const late = item.overdue;
    if (item.ref.kind === "dose") {
      const d = item.ref.slot;
      const fromLastNight = d.date !== today;
      const when = `${fromLastNight ? "Due last night at" : "Due at"} ${fmtTime(d.time)}${late ? ` · ${lateWords(d.minutesLate)}` : ""}`;
      return (
        <section className={`cg-now ${late ? "late" : ""}`} aria-labelledby="cg-now-h">
          <div className="cg-now-top"><h2 id="cg-now-h" className="cg-now-label" tabIndex={-1}>Now</h2><span className="cg-now-when">{when}</span></div>
          <div className="cg-now-body">
            <PillArt med={d.med} size={52} />
            <div className="grow">
              <h3 className="cg-now-title">{d.med.name} {d.med.strength}</h3>
              {d.med.critical && <span className="badge orange cg-now-badge">High priority</span>}
              <p className="cg-now-sub">{d.med.dose} · {d.med.instructions}</p>
              {fromLastNight && <p className="cg-now-note">From last night, not confirmed yet. Marking it lets Guardian know.</p>}
            </div>
          </div>
          <div className="cg-now-actions">
            <button type="button" className="btn cg-now-main" onClick={() => giveDose(d)}><Check size={20} /> Mark given</button>
            <button type="button" className="btn plain" onClick={() => setNotGiven(d)}>Not given, add a reason</button>
          </div>
          <div className="cg-now-more">
            <button type="button" className="link cg-now-link" aria-label={`Request a change to ${d.med.name}`} onClick={() => setChange(d.med)}><Pencil size={15} aria-hidden="true" /> Request a change</button>
          </div>
        </section>
      );
    }
    const t = item.ref.t;
    const when = `Due at ${fmtTime(t.task.time)}${late ? ` · ${lateWords(nowMin - toMin(t.task.time))}` : ""}`;
    return (
      <section className={`cg-now ${late ? "late" : ""}`} aria-labelledby="cg-now-h">
        <div className="cg-now-top"><h2 id="cg-now-h" className="cg-now-label" tabIndex={-1}>Now</h2><span className="cg-now-when">{when}</span></div>
        <div className="cg-now-body">
          <IconTile icon={taskIcons[t.task.icon]} color="var(--care)" size={52} />
          <div className="grow">
            <h3 className="cg-now-title">{t.task.title}</h3>
            <p className="cg-now-sub">Care task for your shift.</p>
            <TaskAskLine taskId={t.task.id} />
          </div>
        </div>
        <div className="cg-now-actions">
          <button type="button" className="btn cg-now-main" onClick={() => finishTask(t.task.id, t.task.title)}><Check size={20} /> Mark done</button>
          <button type="button" className="btn plain" aria-label={`Add a note to ${t.task.title}`} onClick={() => openNote(t)}><MessageSquarePlus size={18} aria-hidden="true" /> Add a note</button>
        </div>
        <div className="cg-now-more">
          <Link className="link cg-now-link" to={`/app/caregiver/tasks/${t.task.id}`}><BookOpen size={15} aria-hidden="true" /> How to do {t.task.title}</Link>
          <AskTaskButton taskId={t.task.id} title={t.task.title} time={t.task.time} look="link" />
        </div>
      </section>
    );
  };

  return (
    <div className="page stack cg-today">
      <div className="page-head">
        <div><p className="page-kicker">{fmtDay(now)}</p><h1>Today with Elder</h1></div>
        <Avatar m={member(state, state.elderId)} size={56} />
      </div>
      {/* Sprint 52, CC-502: a calm note while Elder is in hospital. */}
      <StayBanner />

      {/* AC1: the shift bar stays at the top while the page scrolls. */}
      <section className={`cg-bar ${onShift ? "on" : ""}`} aria-label="Your shift">
        {onShift && (
          <ClosingRing className="cg-bar-ring" total={shiftTotal} done={shiftDone} size={52} stroke={6} glow label={shiftRingLabel(shiftDone, shiftTotal)}>
            <span className="cr-count cg-bar-count">{shiftDone}/{shiftTotal}</span>
          </ClosingRing>
        )}
        <div className="cg-bar-text">
          {onShift ? (
            <>
              <p className="cg-bar-title">On shift since {fmtTime(visit!.checkIn!)}</p>
              <p className="cg-bar-sub">{shiftLeftLine(shiftDone, shiftTotal, shiftEnd, endPassed)}</p>
            </>
          ) : (
            <>
              <p className="cg-bar-title">{shift ? `Your shift · ${fmtTime(shift.start)}–${fmtTime(shift.end)}` : "No shift scheduled today"}</p>
              <p className="cg-bar-sub">{done ? `Checked out at ${fmtTime(visit!.checkOut!)}` : "Not checked in"}</p>
            </>
          )}
        </div>
        {!onShift && !done && shift && (
          <div className="cg-bar-actions">
            <button type="button" className="btn cg-bar-main" onClick={() => setCheckInSheet(true)}><LogIn size={18} /> Check in</button>
          </div>
        )}
        {onShift && (
          <div className="cg-bar-actions">
            <a className="btn cg-bar-call" href={callHref}><Phone size={17} aria-hidden="true" /> Call Guardian</a>
            <button type="button" className="btn cg-bar-main" onClick={() => nav("/app/caregiver/handoff")}><LogOut size={17} aria-hidden="true" /> End shift and hand off</button>
          </div>
        )}
      </section>

      {/* CC-418: what's new since the last visit. */}
      <CatchUpCard persona="caregiver" />
      {/* CC-148: her own Friday-evening check-in. Only she sees her answers. */}
      <WellbeingCard />
      {/* Sprint 65, CC-593: her own weekly rest check, only when she turned it on. */}
      <RestCheckCard />

      {!onShift ? (
        <>
          {/* Sprint 65, CC-591, CC-592: off shift the morning card has visits only. */}
          <MorningCard to="/app/caregiver/week-ahead" />
          <MyNextSteps />
          {/* Sprint 55, CC-372: things to talk about today, from life-story sections shared with her. */}
          <StartersCard />
          {/* Sprint 58, CC-537: who is on call tonight, by role. */}
          <OnCallTonight />
          {/* Sprint 59, CC-237: from 5 PM the evening before a shift, tomorrow's tasks are one tap away. */}
          <NextShiftCard />
          {/* CC-348: off shift, emergency access to the card and medicines, for 60 minutes, with Elder and Guardian told. */}
          <EmergencyAccessButton />
          <div className="panel center stack" style={{ "--gap": "8px", padding: 36 } as CSSProperties}>
            <Lock size={36} color="var(--muted)" style={{ margin: "0 auto" }} />
            <h2 className="t-sm">{done ? "Thanks, Caregiver — your shift is complete" : "Check in to see today's care plan"}</h2>
            <p className="muted small balance" style={{ maxWidth: 420, margin: "0 auto" }}>To protect Elder's privacy, caregivers see medicines and tasks only during their shifts.</p>
            <Link to="/app/caregiver/schedule" className="link" style={{ marginTop: 6 }}>See your schedule</Link>
          </div>
          {/* Sprint 60, CC-570: after the first sign-in on a phone, at the end of her page. */}
          <HomeScreenCard />
        </>
      ) : (
        <div className="cg-layout">
          <div className="cg-col cg-main">
            {nowCard()}

            {/* Sprint 65, CC-591: under Now, so Now stays in view on a phone (Sprint 42). Open Today goes back up to it. */}
            <MorningCard onOpen={() => { const h = document.getElementById("cg-now-h"); h?.scrollIntoView({ block: "center" }); h?.focus({ preventScroll: true }); }} />

            {recent && recentMed && (
              <section className="cg-just" aria-label="Just marked">
                <Check size={18} color="var(--green)" aria-hidden="true" />
                <p className="grow">{recentMed.name} at {fmtTime(recent.time)} marked as {markedWord[recent.status]}.</p>
                <button type="button" className="btn sm secondary" onClick={() => { actions.undoDose(recent.id); toast(`${recentMed.name} at ${fmtTime(recent.time)} mark undone`); }}>
                  <Undo2 size={15} aria-hidden="true" /> Undo <span className="muted">({undoLeft(state, recent)} min)</span>
                </button>
              </section>
            )}

            {needsAck && (
              <section className="panel stack" style={{ "--gap": "10px", boxShadow: "0 0 0 2px var(--care), var(--shadow-soft)" } as CSSProperties}>
                <div className="row"><ClipboardCheck color="var(--care)" /><b className="grow">Last hand-off from {nameOf(state, prevHandoff.by)}</b><span className="tiny">{fmtDay(prevHandoff.at)}</span></div>
                {/* CC-257: the change noticed at that hand-off, at the top. */}
                <HandoffChange handoffId={prevHandoff.id} visitId={prevHandoff.visitId} />
                <p><b>Mood:</b> {prevHandoff.mood} · <b>Meals:</b> {prevHandoff.meals}</p>
                {prevHandoff.concerns && prevHandoff.concerns !== "None" && <p style={{ color: "var(--warn-ink)" }}><AlertTriangle size={16} style={{ verticalAlign: "-3px" }} /> {prevHandoff.concerns}</p>}
                <p className="muted">{prevHandoff.notes}</p>
                <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { actions.acknowledgeHandoff(prevHandoff.id); toast("Hand-off acknowledged"); }}><Check size={18} /> I've read this</button>
              </section>
            )}

            {/* AC3: the next 3, then the rest folded under Later. */}
            {(plan.next.length > 0 || plan.now) && (
              <section className="cg-card" aria-labelledby="cg-next-h">
                <div className="cg-card-head"><h2 id="cg-next-h" className="cg-h">Next</h2></div>
                {plan.next.length > 0
                  ? <div className="cg-card-body"><div className="list">{plan.next.map(row)}</div></div>
                  : <p className="cg-card-empty">Nothing after this today.</p>}
              </section>
            )}

            {plan.later.length > 0 && (
              <Folded title="Later" what="later today" count={plan.later.length}
                summary={`${plan.later.length} more today, until ${fmtTime(timeOf(plan.later[plan.later.length - 1]))}`}
                detail={listWords(plan.later.map((i) => i.title))}>
                <div className="list">{plan.later.map(row)}</div>
              </Folded>
            )}

            {/* Sprint 41, CC-149: tasks someone in the circle took, and who has each. */}
            <CoveredTasks />
          </div>

          <div className="cg-col cg-side">
            <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
              <span className={`badge ${ci ? "green" : "yellow"}`}><Sun size={14} /> {ci ? `Elder checked in at ${fmtTime(ci.at)}` : "Elder hasn't checked in yet"}</span>
            </div>

            {/* AC4: Done today and Pills on hand as one-line summaries; Show all opens the full lists. */}
            <Folded title="Done today" what="done today" count={plan.done.length}
              summary={doneSummary(plan.done.length - notGivenCount, notGivenCount)}
              detail={listWords(plan.done.map((i) => i.title))}>
              <div className="list">{plan.done.map(row)}</div>
            </Folded>

            {/* CC-120: count pills when a new bottle arrives; low ones first. */}
            <Folded title="Pills on hand" what="pills on hand" count={pillMeds.length}
              summary={pillsSummary(low.map((l) => l.med.name), pillMeds.length)}>
              <div className="grid-2 cg-pills">
                {pillMeds.sort((a, b) => Number(isLow(b.id)) - Number(isLow(a.id))).map((m) => (
                  <div key={m.id} className="panel stack" style={{ "--gap": "8px", padding: 16 } as CSSProperties}>
                    <div className="row"><PillArt med={m} size={32} /><b className="grow">{m.name} {m.strength}</b></div>
                    <SupplyRow med={m} state={state} />
                  </div>
                ))}
              </div>
            </Folded>

            <MyNextSteps />
            {/* Sprint 65, CC-598, CC-588: how Elder likes to be helped to move, and her food notes, as she shares them. */}
            <VisitMoveNotes />
            <VisitFoodNotes />
            {/* CC-219: what Elder shares with Caregiver, only while she's on shift. */}
            <ShiftAboutMe />
            {/* Sprint 55, CC-372: kept in the side column so the Now card stays in view on a phone (Sprint 42). */}
            <StartersCard />
            {/* Sprint 58, CC-537: in the side column so the Now card stays in view on a phone (Sprint 42). */}
            <OnCallTonight />
            {/* Sprint 59, CC-237: the evening before the next shift, in the side column too (Sprint 42). */}
            <NextShiftCard />
            {/* Sprint 60, CC-570: in the side column, so the Now card stays in view on a phone (Sprint 42). */}
            <HomeScreenCard />
            {/* CC-261: Caregiver's own change notes, with Settled, during her shift. */}
            <MyChangeNotes />
            {/* CC-241, CC-242: as-needed medicines with the label limits (Caregiver can't change them). CC-245: history. */}
            <PrnList />
            <MedHistoryLinks />
          </div>
        </div>
      )}

      {checkInSheet && (
        <CheckInSheet onClose={() => setCheckInSheet(false)} onDone={(reason) => { actions.visitCheckIn(reason); setCheckInSheet(false); toast("Checked in — Guardian can see you're here"); }} />
      )}
      {notGiven && (
        <NotGivenSheet slot={notGiven} onClose={() => setNotGiven(null)} onDone={(status, reason) => { actions.recordDose(notGiven.med.id, notGiven.time, status, reason, notGiven.date); setNotGiven(null); toast("Recorded"); }} />
      )}
      {noteFor && (
        <Sheet title={noteFor.title} onClose={() => setNoteFor(null)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.completeTask(noteFor.id, taskNote.trim() || undefined); setNoteFor(null); toast("Done, with your note"); }}>
            <label className="field"><span>Note (optional)</span><textarea className="input" value={taskNote} onChange={(e) => setTaskNote(e.target.value)} placeholder="For example: walked 15 minutes, a bit tired" autoFocus /></label>
            <button className="btn lg block"><Check size={20} /> Mark done</button>
            <p className="tiny">Guardian and Elder can see task notes.</p>
          </form>
        </Sheet>
      )}
      {change && <ChangeSheet med={change} onClose={() => setChange(null)} onDone={(m, reason) => { actions.requestMedChange(m, reason); setChange(null); toast("Sent to Guardian for approval"); }} />}
    </div>
  );
}

/**
 * CC-332: a section that shows one line and opens to its full list. The list stays in the page, hidden until
 * Show all, so everything Today showed before is still one tap away.
 */
function Folded({ title, summary, detail, count, what, children }: { title: string; summary: string; detail?: string; count: number; what: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="cg-card cg-fold" aria-labelledby={`${id}-h`}>
      <div className="cg-card-head">
        <div className="grow">
          <h2 id={`${id}-h`} className="cg-h">{title}</h2>
          <p className="cg-sum">{summary}</p>
          {detail && !open && <p className="cg-detail">{detail}</p>}
        </div>
        {count > 0 && (
          <button type="button" className="btn sm plain cg-fold-btn" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen((o) => !o)}>
            {open ? "Show less" : `Show all ${count}`}<span className="sr-only">, {what}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {count > 0 && <div id={`${id}-list`} className="cg-card-body" hidden={!open}>{children}</div>}
    </section>
  );
}

function CheckInSheet({ onClose, onDone }: { onClose: () => void; onDone: (manualReason?: string) => void }) {
  const [mode, setMode] = useState<"gps" | "manual">("gps");
  const [checking, setChecking] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <Sheet title="Check in" onClose={onClose}>
      <div className="stack">
        {mode === "gps" ? (
          <>
            <div className="panel flat row"><MapPin color="var(--care)" /><div className="grow"><b>Elder's home</b><p className="small muted">We check your location once, only at check-in and check-out.</p></div></div>
            <button className="btn lg block" disabled={checking} onClick={() => { setChecking(true); setTimeout(() => onDone(), 900); }}>{checking ? "Confirming location…" : "Check in — I'm here"}</button>
            <button className="link" onClick={() => setMode("manual")}>Location not working? Check in manually</button>
          </>
        ) : (
          <>
            <div className="field"><label htmlFor="ci-reason">Why are you checking in manually?</label><input id="ci-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Phone location is off" /></div>
            <button className="btn lg block" disabled={!reason.trim()} onClick={() => onDone(reason.trim())}>Check in manually</button>
            <p className="hint">Guardian will see that this check-in was manual.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

function NotGivenSheet({ slot, onClose, onDone }: { slot: DoseSlot; onClose: () => void; onDone: (s: "skipped" | "refused", reason?: string) => void }) {
  const [status, setStatus] = useState<"skipped" | "refused">("refused");
  const [reason, setReason] = useState("");
  return (
    <Sheet title={`${slot.med.name} not given`} onClose={onClose}>
      <div className="stack">
        <Segmented label="What happened" value={status} onChange={setStatus} options={[{ value: "refused", label: "Elder declined" }, { value: "skipped", label: "Skipped" }]} />
        <div className="field"><label htmlFor="ng-r">Reason</label><input id="ng-r" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Said it upsets her stomach" /></div>
        <p className="hint">Elder's choice is respected. Guardian will see this in the activity feed.</p>
        <button className="btn lg block" onClick={() => onDone(status, reason.trim() || undefined)}>Save</button>
        <button className="btn lg block plain" onClick={onClose}><X size={18} /> Cancel</button>
      </div>
    </Sheet>
  );
}

function ChangeSheet({ med, onClose, onDone }: { med: Medication; onClose: () => void; onDone: (m: Medication, reason: string) => void }) {
  const [times, setTimes] = useState(med.times.join(", "));
  const [dose, setDose] = useState(med.dose);
  const [paused, setPaused] = useState(med.paused);
  const [reason, setReason] = useState("");
  const parsed = times.split(",").map((t) => t.trim()).filter((t) => /^\d{2}:\d{2}$/.test(t));
  return (
    <Sheet title={`Request a change to ${med.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onDone({ ...med, times: parsed, dose, paused }, reason); }}>
        <div className="field"><label htmlFor="cs-t">Times (24-hour, comma separated)</label><input id="cs-t" className="input" value={times} onChange={(e) => setTimes(e.target.value)} /></div>
        <div className="field"><label htmlFor="cs-d">Dose</label><input id="cs-d" className="input" value={dose} onChange={(e) => setDose(e.target.value)} /></div>
        <label className="row"><input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} style={{ width: 20, height: 20 }} /> Pause this medicine</label>
        <div className="field"><label htmlFor="cs-r">Why?</label><textarea id="cs-r" className="input" value={reason} onChange={(e) => setReason(e.target.value)} required /></div>
        <p className="hint">Nothing changes until Guardian approves. Elder will see the decision.</p>
        <button className="btn lg block" disabled={!parsed.length || !reason.trim()}>Send for approval</button>
      </form>
    </Sheet>
  );
}
