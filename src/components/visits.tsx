import { useState, type CSSProperties } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarHeart, Gift, HandHeart, Moon, Users } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, todayOf } from "../data/selectors";
import type { FamilyVisit } from "../data/types";
import {
  ELDER_CARD_TITLE, ELDER_EMPTY, LABEL_MAX, NO_ONE_YET, PLAN_WEEKS, QUIET_BUTTON, QUIET_SHOWN,
  canPlanVisits, elderDayName, elderWeek, freeDayNear, lonelyHolidays, overlaps, planDays, planEnd, visitProblem, visitWhen,
  type PlanDay, type VisitInput,
} from "../data/visits";
import { can, roleOf } from "../data/policy";
import { fmtShortDay, fmtTime, addDays, ymd } from "../lib/time";
import { Avatar, EmptyState, MotionIcon, Sheet, useToast } from "./ui";
import "./sprint46.css";
import { TrendCards } from "./s54Widgets"; // Sprint 54, CC-366
import { TimeFor } from "./sprint49"; // Sprint 49, CC-442
import { HeldVisitNotes, VisitChecks, VisitChips, VisitMessageEditor, needsAnyway } from "./s55Widgets"; // Sprint 55
import { ReminderAsk, useNewItem } from "./s62Widgets"; // Sprint 62, CC-577
import { HolidayInviteCard, HolidayPlanHead } from "./s58Widgets"; // Sprint 58, CC-555, CC-556

const names = (who: string[], nameOf: (id: string) => string) => who.map(nameOf).join(" and ");

/* ---------------- CC-359: Elder's week ---------------- */

/**
 * Elder's home: who is coming this week, at her text size, by name and day only. She can keep a day free of visits
 * ("I'd like a quiet day"), and undo it. The people planned that day get one kind note offering another day.
 */
export function ElderVisitsCard() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  if (!can(state, meId("elder"), "read", "visits")) return null;
  const week = elderWeek(state);
  const coming = week.filter((d) => d.visitors.length || d.quiet);
  return (
    <section className="elder-tile vp-elder" aria-labelledby="vp-elder-title">
      <h2 id="vp-elder-title" className="vp-elder-title"><MotionIcon icon={CalendarHeart} size={34} /> {ELDER_CARD_TITLE}</h2>
      {coming.length === 0 ? (
        <p className="vp-elder-empty">{ELDER_EMPTY}</p>
      ) : (
        <ul className="vp-elder-days">
          {coming.map((d) => (
            <li key={d.date} className={d.quiet ? "quiet" : ""}>
              <b>{elderDayName(state, d.date)}</b>
              {d.quiet ? (
                <span className="vp-elder-quiet">
                  <span>{QUIET_SHOWN}</span>
                  <button className="btn plain vp-undo" onClick={() => { actions.undoVisitQuietDay(d.date); toast("Visits are welcome that day again"); }}>Undo</button>
                </span>
              ) : (
                <span>{d.visitors.map((v) => v.name).join(" and ")}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <button className="btn secondary lg block vp-quiet-btn" onClick={() => setPicking(true)}><MotionIcon icon={Moon} size={24} /> {QUIET_BUTTON}</button>
      {picking && (
        <Sheet title="Which day would you like quiet?" onClose={() => setPicking(false)}>
          <div className="stack vp-quiet-pick" style={{ "--gap": "10px" } as CSSProperties}>
            <p>No one will visit that day. You don't need to give a reason.</p>
            {week.filter((d) => !d.quiet).map((d) => (
              <button key={d.date} className="btn lg block secondary" onClick={() => { actions.setVisitQuietDay(d.date); setPicking(false); toast(`${elderDayName(state, d.date)} is a quiet day`); }}>
                {elderDayName(state, d.date)}{d.visitors.length ? `: ${d.visitors.map((v) => v.name).join(" and ")}` : ""}
              </button>
            ))}
            <button className="btn lg block plain" onClick={() => setPicking(false)}>Not now</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/* ---------------- CC-357, CC-358: the shared visit plan ---------------- */

/** Guardian's and Family member's visit plan: the next four weeks, with holidays and Elder's quiet days. */
export function VisitsPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const me = meId(state.persona);
  const nameOf = (id: string) => member(state, id)?.short ?? "Someone";
  const guardian = roleOf(state, me) === "guardian";
  const mayPlan = canPlanVisits(state, me);
  // Sprint 59, CC-542: "I can help" on Week ahead opens the plan with that day's Plan a visit ready.
  const [params] = useSearchParams();
  const asked = params.get("day");
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked >= todayOf(state) && asked <= planEnd(state) ? asked : undefined;
  const [editing, setEditing] = useState<FamilyVisit | "new" | null>(() => (day && mayPlan ? "new" : null));
  const [marking, setMarking] = useState(false);
  const days = planDays(state, me);
  const lonely = lonelyHolidays(state);
  // Sprint 62, CC-577: "Want a reminder for this?" for a visit just planned here.
  const fresh = useNewItem("visit", (state.familyVisits ?? []).map((v) => v.id));

  return (
    <div className="page narrow stack vp-page" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      <div className="page-head">
        <div><p className="page-kicker">Visits</p><h1>Who's visiting Elder</h1></div>
        {mayPlan && <button className="btn" onClick={() => setEditing("new")}>Plan a visit</button>}
      </div>
      <ReminderAsk kind="visit" itemId={fresh.itemId} onDone={fresh.done} />
      <p className="muted small">The next {PLAN_WEEKS} weeks. Everyone in the family sees the same plan, so visits spread out. Elder sees who's coming this week, by name and day.</p>
      {/* Sprint 58, CC-556: opened from a holiday invite link, the open holiday days come first, marked Open. */}
      <HolidayPlanHead />
      {/* Sprint 54, CC-366: something visitors noticed a few times lately. */}
      <TrendCards />
      {/* Sprint 55, CC-523: Elder would like a quiet day: your visit is held, with Send a message and Call. */}
      <HeldVisitNotes />

      {guardian && lonely.length > 0 && (
        <p className="panel flat vp-lonely" role="status"><MotionIcon icon={Gift} size={20} /> {lonely.length === 1 ? `${fmtShortDay(lonely[0].date)} is a holiday with no one with Elder yet.` : `${lonely.length} holidays have no one with Elder yet.`}</p>
      )}

      {!mayPlan && !days.length ? (
        <EmptyState icon={Users} text="Elder has paused sharing, so the visit plan is off for now. It comes back when she shares again." />
      ) : days.length === 0 ? (
        <EmptyState icon={CalendarHeart} text="No visits planned in the next four weeks." action={mayPlan ? "Plan a visit" : undefined} onAction={() => setEditing("new")} />
      ) : (
        <ol className="vp-days" aria-label="Visit plan">
          {days.map((d) => <PlanRow key={d.date} d={d} me={me} guardian={guardian} nameOf={nameOf} onEdit={setEditing}
            onAsk={(id) => { actions.askForHoliday(id); toast("Asked the circle"); }}
            onUnmark={(id) => { actions.unmarkHoliday(id); toast("Holiday taken off the plan"); }} />)}
        </ol>
      )}

      {guardian && (
        <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
          <button className="btn secondary" onClick={() => setMarking(true)}><Gift size={18} aria-hidden="true" /> Mark a holiday</button>
          {/* Sprint 58, CC-555: a card with the open holiday days and a link Guardian copies and shares herself. */}
          <HolidayInviteCard />
        </div>
      )}

      {editing && <VisitSheet visit={editing === "new" ? undefined : editing} day={editing === "new" ? day : undefined} onClose={() => setEditing(null)} />}
      {marking && <HolidaySheet onClose={() => setMarking(false)} />}
    </div>
  );
}

function PlanRow({ d, me, guardian, nameOf, onEdit, onAsk, onUnmark }: {
  d: PlanDay; me: string; guardian: boolean; nameOf: (id: string) => string;
  onEdit: (v: FamilyVisit) => void; onAsk: (id: string) => void; onUnmark: (id: string) => void;
}) {
  const { state } = useStore();
  const hs = d.holidayState;
  return (
    <li className={`panel flat vp-day${d.holiday ? " holiday" : ""}${d.quiet ? " quiet" : ""}`}>
      <div className="vp-day-head">
        <b>{fmtShortDay(d.date)}</b>
        {d.holiday && <span className="vp-chip holiday"><Gift size={14} aria-hidden="true" /> {d.holiday.label || "Holiday"}</span>}
        {d.quiet && <span className="vp-chip quiet"><Moon size={14} aria-hidden="true" /> Elder would like a quiet day</span>}
      </div>
      {d.visits.map((v) => (
        <div key={v.id} className="row vp-visit">
          <Avatar m={member(state, v.by)} size={30} />
          <span className="grow"><b>{nameOf(v.by)}</b> <span className="muted"><TimeFor date={d.date} time={v.start} /> to {fmtTime(v.end)}</span> <VisitChips visit={v} /></span>
          {(v.by === me || guardian) && <button className="btn ghost sm" onClick={() => onEdit(v)}>Change</button>}
          {/* Sprint 55, CC-472: a short message for Elder's countdown, on your own visit. */}
          <VisitMessageEditor visit={v} />
        </div>
      ))}
      {d.holiday && hs && (
        <div className="row wrap vp-holiday-state">
          {hs.kind === "covered" && <span className="vp-state ok">With Elder: {names(hs.who, nameOf)}</span>}
          {hs.kind === "asked" && <span className="vp-state asked">Asked</span>}
          {hs.kind === "none" && <span className="vp-state none">{NO_ONE_YET}</span>}
          {guardian && hs.kind === "none" && <button className="btn secondary sm" onClick={() => onAsk(d.holiday!.id)}><HandHeart size={16} aria-hidden="true" /> Ask the circle</button>}
          {guardian && <button className="btn ghost sm" onClick={() => onUnmark(d.holiday!.id)}>Not a holiday</button>}
        </div>
      )}
    </li>
  );
}

/** Add, move or remove a visit. An overlap never stops the save; it's a gentle note with a free day near it. */
function VisitSheet({ visit, day, onClose }: { visit?: FamilyVisit; day?: string; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const today = todayOf(state);
  const [input, setInput] = useState<VisitInput>({ date: visit?.date ?? day ?? ymd(addDays(new Date(`${today}T12:00:00`), 1)), start: visit?.start ?? "14:00", end: visit?.end ?? "16:00" });
  const [error, setError] = useState("");
  const clash = overlaps(state, input, visit?.id);
  const free = clash.length ? freeDayNear(state, input.date, visit?.id) : null;
  const who = [...new Set(clash.map((v) => member(state, v.by)?.short ?? "Someone"))].join(" and ");
  const save = () => {
    const problem = visitProblem(state, input);
    if (problem) { setError(problem); return; }
    if (visit) actions.moveVisit(visit.id, input); else actions.addVisit(input);
    toast(visit ? `Visit moved to ${visitWhen(input)}` : `Visit planned for ${visitWhen(input)}`);
    onClose();
  };
  return (
    <Sheet title={visit ? "Change your visit" : "Plan a visit"} onClose={onClose}>
      <form className="stack" style={{ "--gap": "12px" } as CSSProperties} aria-label={visit ? "Change visit" : "Plan a visit"} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field"><span>Day</span>
          <input className="input" type="date" min={today} max={planEnd(state)} value={input.date} onChange={(e) => setInput({ ...input, date: e.target.value })} required />
        </label>
        <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
          <label className="field grow"><span>From</span><input className="input" type="time" value={input.start} onChange={(e) => setInput({ ...input, start: e.target.value })} required /></label>
          <label className="field grow"><span>To</span><input className="input" type="time" value={input.end} onChange={(e) => setInput({ ...input, end: e.target.value })} required /></label>
        </div>
        {clash.length > 0 && (
          <p className="small vp-overlap" role="status">{who} {clash.length > 1 || who.includes(" and ") ? "are" : "is"} also visiting then.{free ? ` ${fmtShortDay(free)} is free, if that suits you better.` : ""} You can still save it.</p>
        )}
        {/* Sprint 55, CC-449, CC-450: a calm warning for a clash with Elder's appointment, and her quiet day. */}
        <VisitChecks input={input} onPick={(date) => setInput({ ...input, date })} />
        {error && <p className="small wc-warn" role="alert">{error}</p>}
        <button className="btn lg block">{needsAnyway(state, meId(state.persona), input) ? "Save anyway" : visit ? "Save changes" : "Save visit"}</button>
        {visit && <button type="button" className="btn lg block plain" onClick={() => { actions.removeVisit(visit.id); toast("Visit removed"); onClose(); }}>Remove this visit</button>}
      </form>
    </Sheet>
  );
}

/** CC-358 AC1: Guardian marks a holiday on the plan, with an optional short name. */
function HolidaySheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const today = todayOf(state);
  const [date, setDate] = useState(today);
  const [label, setLabel] = useState("");
  return (
    <Sheet title="Mark a holiday" onClose={onClose}>
      <form className="stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Mark a holiday" onSubmit={(e) => { e.preventDefault(); actions.markHoliday(date, label.trim()); toast(`${fmtShortDay(date)} marked as a holiday`); onClose(); }}>
        <label className="field"><span>Day</span><input className="input" type="date" min={today} max={planEnd(state)} value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label className="field"><span>Name (optional)</span><input className="input" maxLength={LABEL_MAX} value={label} placeholder="Christmas Day" onChange={(e) => setLabel(e.target.value)} /></label>
        <p className="tiny">If no one is with Elder that day, the plan shows "{NO_ONE_YET}", and you can ask the circle.</p>
        <button className="btn lg block">Mark holiday</button>
      </form>
    </Sheet>
  );
}
