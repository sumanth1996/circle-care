import { useEffect, useId, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Clock, Lock, PencilLine, Printer, Send } from "lucide-react";
import { useStore } from "../../data/store";
import { fmtHours, HOURS_REASONS, cantSend, hoursWeek, hoursWeekStarts, planCorrection, weekLabel, weekRange, type HoursRow } from "../../data/hours";
import type { HoursReason } from "../../data/types";
import { IconTile, Segmented, Sheet, useToast } from "../../components/ui";
import { HoursTable, WeekStrip, usePrintOnly } from "../../components/hours";
import { fmtShortDay, fmtTime, hm } from "../../lib/time";

// Sprint 41, CC-152 "Timesheet from check-in and check-out". Caregiver's own hours, a week at a time, worked out from
// her check-in and check-out. She can correct a time with a reason, then send the week to Guardian once it's over.
// Hours only: no pay, rates or money, and nothing here approves or disputes a week.

type Field = "checkIn" | "checkOut";
type Fix = { visitId: string; field: Field };

const FIELD_LABEL: Record<Field, string> = { checkIn: "Check-in", checkOut: "Check-out" };

/** AC3: correct one time, with a reason. The problem, if any, shows as she types, and Save waits until there's none. */
function CorrectSheet({ rows, start, onClose }: { rows: HoursRow[]; start: Fix; onClose: () => void }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const ids = { visit: useId(), time: useId() };
  const [visitId, setVisitId] = useState(start.visitId);
  const [field, setField] = useState<Field>(start.field);
  const [reason, setReason] = useState<HoursReason | "">("");
  const prefill = (id: string, f: Field) => {
    const row = rows.find((r) => r.visit.id === id);
    const t = f === "checkIn" ? row?.checkIn : row?.checkOut;
    if (t) return hm(new Date(t));
    const shift = state.shifts.find((x) => x.id === row?.visit.shiftId);
    return (f === "checkIn" ? shift?.start : shift?.end) ?? "";
  };
  const [time, setTime] = useState(() => prefill(start.visitId, start.field));
  const pick = (id: string, f: Field) => { setVisitId(id); setField(f); setTime(prefill(id, f)); };
  const plan = time ? planCorrection(state, me, visitId, field, time) : { problem: "Enter a time." };
  const problem = "problem" in plan ? plan.problem : null;
  const inAt = rows.find((r) => r.visit.id === visitId)?.checkIn;
  const nextDay = field === "checkOut" && "to" in plan && !!inAt && plan.to.toDateString() !== new Date(inAt).toDateString();
  const ready = !problem && !!reason;
  const save = () => {
    if (!ready || !reason) return;
    actions.correctHours(visitId, field, time, reason);
    toast(`${FIELD_LABEL[field]} corrected`);
    onClose();
  };

  return (
    <Sheet title="Correct a time" onClose={onClose}>
      <form className="stack" style={{ "--gap": "14px" } as CSSProperties} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="field">
          <label htmlFor={ids.visit}>Visit</label>
          <select id={ids.visit} className="input" value={visitId} onChange={(e) => pick(e.target.value, field)}>
            {rows.map((r) => (
              <option key={r.visit.id} value={r.visit.id}>
                {fmtShortDay(r.date)}, {fmtTime(r.checkIn)} to {r.checkOut ? fmtTime(r.checkOut) : "check-out missing"}
              </option>
            ))}
          </select>
        </div>
        <Segmented<Field> label="Which time" value={field} onChange={(f) => pick(visitId, f)} options={[{ value: "checkIn", label: "Check-in" }, { value: "checkOut", label: "Check-out" }]} />
        <div className="field">
          <label htmlFor={ids.time}>{FIELD_LABEL[field]} time</label>
          <input id={ids.time} className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-describedby={problem && time ? `${ids.time}-p` : undefined} />
          {problem && time && <p className="hrs-problem" id={`${ids.time}-p`}>{problem}</p>}
          {nextDay && <p className="tiny">That's the next morning. The hours still count on the day of the visit.</p>}
        </div>
        <fieldset className="hrs-reasons">
          <legend>Reason</legend>
          {HOURS_REASONS.map((r) => (
            <label key={r.key} className="hrs-reason">
              <input type="radio" name="hrs-reason" value={r.key} checked={reason === r.key} onChange={() => setReason(r.key)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <button className="btn lg block" disabled={!ready}>Save correction</button>
        <p className="tiny center">The time before stays in the activity log. Guardian sees “Corrected” beside it.</p>
      </form>
    </Sheet>
  );
}

/** AC1 – AC6: My hours. */
export default function CaregiverHours() {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const starts = hoursWeekStarts(state);
  const [i, setI] = useState(0);
  const [fix, setFix] = useState<Fix | null>(null);
  const { ref, print } = usePrintOnly<HTMLDivElement>();
  useEffect(() => { actions.logView("my hours"); }, [actions]);

  const weekStart = starts[Math.min(i, starts.length - 1)];
  const week = hoursWeek(state, me, me, weekStart);
  if (!week) {
    return (
      <div className="page narrow stack">
        <div className="page-head"><div><p className="page-kicker">Timesheet</p><h1>My hours</h1></div></div>
        <p className="panel muted">Hours are for caregivers. Switch to Caregiver to see them.</p>
      </div>
    );
  }

  const label = i === 0 ? "This week" : i === 1 ? "Last week" : `Week of ${weekLabel(weekStart)}`;
  const blocked = cantSend(state, me, week);
  const fixable = week.rows.filter((r) => r.state !== "open");
  const missing = week.rows.filter((r) => r.state === "missing");
  const send = () => {
    actions.sendHours(weekStart);
    toast("Sent to Guardian. This week is now locked.");
  };

  return (
    <div className="page narrow stack">
      <div className="page-head"><div><p className="page-kicker">Timesheet</p><h1>My hours</h1></div></div>

      <nav className="hrs-nav" aria-label="Weeks">
        <button type="button" className="btn sm plain" onClick={() => setI(i + 1)} disabled={i >= starts.length - 1}><ChevronLeft size={16} aria-hidden="true" /> Earlier week</button>
        <p className="hrs-nav-week" aria-live="polite">{label}<span className="tiny">{weekRange(weekStart)}</span></p>
        <button type="button" className="btn sm plain" onClick={() => setI(i - 1)} disabled={i === 0}>Later week <ChevronRight size={16} aria-hidden="true" /></button>
      </nav>

      <div ref={ref} className="panel stack" style={{ "--gap": "16px" } as CSSProperties}>
        <div className="hrs-head">
          <IconTile icon={Clock} color="var(--care)" size={44} />
          <div className="grow">
            <h2 className="t-sm">{weekRange(weekStart)}</h2>
            <p className="muted small">{week.rows.length ? `${week.rows.length} ${week.rows.length === 1 ? "visit" : "visits"}, from your check-in and check-out` : "No visits this week"}</p>
          </div>
          <p className="hrs-sum"><span className="hrs-sum-label">Week total</span>{fmtHours(week.totalMin)}</p>
        </div>

        <WeekStrip week={week} />

        {missing.map((r) => (
          <div key={r.visit.id} className="hrs-flag no-print">
            <span className="grow"><b>{fmtShortDay(r.date)}:</b> check-out missing. Checked in at {fmtTime(r.checkIn)}, so this day counts 0 h until you add it.</span>
            {!week.sent && <button type="button" className="btn sm" onClick={() => setFix({ visitId: r.visit.id, field: "checkOut" })}><PencilLine size={15} aria-hidden="true" /> Add check-out</button>}
          </div>
        ))}

        <HoursTable week={week} label={`Hours, ${weekRange(weekStart)}`} />

        <div className="row wrap between no-print" style={{ "--gap": "8px" } as CSSProperties}>
          {!week.sent && fixable.length > 0
            ? <button type="button" className="btn sm plain" onClick={() => setFix({ visitId: (missing[0] ?? fixable[0]).visit.id, field: missing[0] ? "checkOut" : "checkIn" })}><PencilLine size={15} aria-hidden="true" /> Correct a time</button>
            : <span />}
          <button type="button" className="btn sm plain" onClick={print}><Printer size={15} aria-hidden="true" /> Print this week</button>
        </div>
      </div>

      <section className="panel hrs-send" aria-labelledby="hrs-send-h">
        <h2 className="t-sm" id="hrs-send-h">Send to Guardian</h2>
        {week.sent ? (
          <p className="hrs-locked"><Lock size={18} aria-hidden="true" /> Sent {fmtShortDay(week.sent.sentAt)} at {fmtTime(week.sent.sentAt)}. A sent week is locked, so its times can't be changed.</p>
        ) : (
          <>
            <p className="small muted">Guardian sees this week's table, read only, under Approvals.</p>
            {blocked && <p className="small" id="hrs-why">{blocked}</p>}
            <button type="button" className="btn lg block" disabled={!!blocked} aria-describedby={blocked ? "hrs-why" : undefined} onClick={send}><Send size={18} aria-hidden="true" /> Send to Guardian</button>
          </>
        )}
      </section>

      <p className="tiny center">Only you and Guardian see your hours.</p>

      {fix && fixable.length > 0 && <CorrectSheet rows={fixable} start={fix} onClose={() => setFix(null)} />}
    </div>
  );
}
