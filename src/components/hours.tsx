import { useEffect, useRef, type CSSProperties } from "react";
import { Clock, Printer } from "lucide-react";
import { useStore } from "../data/store";
import { clock, member, nameOf, todayOf } from "../data/selectors";
import { fmtHours, reasonLabel, sentHours, weekLabel, weekRange, type HoursRow, type HoursWeekView } from "../data/hours";
import { fmtShortDay, fmtTime, toMin, hm } from "../lib/time";
import { IconTile } from "./ui";
import "./hours.css";

// Sprint 41, CC-152 "Timesheet from check-in and check-out". The week's table, drawn the same way on Caregiver's My
// hours and on Guardian's Approvals (AC4). Hours only: no pay, rates or money anywhere.

const DAY_LETTER = ["S", "M", "T", "W", "T", "F", "S"];
/** The strip runs from 5 AM to 11 PM; a visit outside that is drawn at the edge. */
const STRIP_FROM = 5 * 60, STRIP_TO = 23 * 60;
const pct = (min: number) => `${Math.min(100, Math.max(0, ((min - STRIP_FROM) / (STRIP_TO - STRIP_FROM)) * 100))}%`;
const minOf = (iso: string) => toMin(hm(new Date(iso)));

/**
 * The week at a glance: one column a day, with a bar from check-in to check-out. A missing check-out is a dashed stub;
 * a shift still going runs to now. Only a picture of the table below, so screen readers skip it.
 */
export function WeekStrip({ week }: { week: HoursWeekView }) {
  const { state } = useStore();
  const today = todayOf(state);
  const nowMin = toMin(hm(clock(state)));
  return (
    <div className="hrs-strip" aria-hidden="true">
      {week.days.map((d) => {
        const day = new Date(`${d.date}T12:00:00`).getDay();
        return (
          <div key={d.date} className={`hrs-col ${d.date === today ? "today" : ""}`}>
            <div className="hrs-track">
              {d.rows.map((r) => {
                const a = minOf(r.checkIn);
                // A visit that runs past midnight is drawn to the end of its own day.
                const b = r.checkOut ? (new Date(r.checkOut).toDateString() === new Date(r.checkIn).toDateString() ? minOf(r.checkOut) : STRIP_TO) : r.state === "open" ? Math.max(a + 15, nowMin) : a + 45;
                return <span key={r.visit.id} className={`hrs-bar ${r.state}`} style={{ top: pct(a), height: `calc(${pct(b)} - ${pct(a)})` } as CSSProperties} />;
              })}
            </div>
            <span className="hrs-col-day">{DAY_LETTER[day]}</span>
            <span className="hrs-col-h">{d.minutes ? `${Math.round(d.minutes / 6) / 10}h` : d.rows.some((r) => r.state === "missing") ? "?" : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

function TimeCell({ r, field }: { r: HoursRow; field: "checkIn" | "checkOut" }) {
  const t = r[field];
  const fix = r.corrected.find((c) => c.field === field);
  if (field === "checkOut" && r.state === "missing") return <span className="badge yellow">Check-out missing</span>;
  if (field === "checkOut" && r.state === "open") return <span className="badge teal">On shift</span>;
  return (
    <>
      <span className="hrs-time">{t ? fmtTime(t) : "—"}</span>
      {field === "checkOut" && t && new Date(t).toDateString() !== new Date(r.checkIn).toDateString() && <span className="tiny hrs-note">next day</span>}
      {fix && <span className="tiny hrs-note"><span className="badge hrs-fixed">Corrected</span> {reasonLabel(fix.reason)}</span>}
      {field === "checkIn" && r.manual && <span className="tiny hrs-note">Checked in by hand</span>}
    </>
  );
}

/** AC1: each day's check-in, check-out, hours and tasks finished, and the week's total. Every day of the week shows. */
export function HoursTable({ week, label }: { week: HoursWeekView; label: string }) {
  const tasks = week.days.reduce((n, d) => n + d.tasksDone, 0);
  return (
    <div className="hrs-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="hrs-table">
        <thead>
          <tr><th scope="col">Day</th><th scope="col">Check-in</th><th scope="col">Check-out</th><th scope="col">Hours</th><th scope="col">Tasks done</th></tr>
        </thead>
        <tbody>
          {week.days.flatMap((d) => d.rows.length
            ? d.rows.map((r, i) => (
              <tr key={r.visit.id} className={r.state === "missing" ? "flag" : ""}>
                <th scope="row">{i === 0 ? fmtShortDay(d.date) : ""}</th>
                <td><TimeCell r={r} field="checkIn" /></td>
                <td><TimeCell r={r} field="checkOut" /></td>
                <td className="num">{r.state === "done" ? fmtHours(r.minutes) : "—"}</td>
                <td className="num">{i === 0 ? d.tasksDone : ""}</td>
              </tr>
            ))
            : [(
              <tr key={d.date} className="off">
                <th scope="row">{fmtShortDay(d.date)}</th>
                <td colSpan={3}>No visit</td>
                <td className="num">{d.tasksDone || "—"}</td>
              </tr>
            )])}
        </tbody>
        <tfoot>
          <tr><th scope="row">Week total</th><td colSpan={2} /><td className="num">{fmtHours(week.totalMin)}</td><td className="num">{tasks}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Prints only this week: everything else on the page is hidden while the print dialog is open. */
export function usePrintOnly<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => () => { document.body.classList.remove("hrs-printing"); }, []);
  const print = () => {
    const el = ref.current;
    if (el) {
      document.body.classList.add("hrs-printing");
      el.classList.add("hrs-print-me");
      const done = () => { document.body.classList.remove("hrs-printing"); el.classList.remove("hrs-print-me"); window.removeEventListener("afterprint", done); };
      window.addEventListener("afterprint", done);
    }
    window.print();
  };
  return { ref, print };
}

function SentWeek({ item }: { item: ReturnType<typeof sentHours>[number] }) {
  const { state } = useStore();
  const { ref, print } = usePrintOnly<HTMLElement>();
  const who = member(state, item.sent.caregiverId)?.short ?? nameOf(state, item.sent.caregiverId);
  const title = `Hours from ${who}, week of ${weekLabel(item.sent.weekStart)}`;
  return (
    <article ref={ref} className="panel stack hrs-sent" style={{ "--gap": "12px" } as CSSProperties} aria-label={title}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <IconTile icon={Clock} color="var(--care)" size={40} />
        <div className="grow">
          <h3 className="t-sm">{title}</h3>
          <p className="muted small">{weekRange(item.sent.weekStart)}. Sent {fmtShortDay(item.sent.sentAt)} at {fmtTime(item.sent.sentAt)}.</p>
        </div>
        <span className="hrs-sum"><span className="hrs-sum-label">Week total</span>{fmtHours(item.week.totalMin)}</span>
      </div>
      <HoursTable week={item.week} label={title} />
      <div className="row wrap between no-print">
        <p className="tiny">Read only. A sent week can't be changed.</p>
        <button type="button" className="btn sm plain" onClick={print}><Printer size={16} aria-hidden="true" /> Print this week</button>
      </div>
    </article>
  );
}

/** AC4, AC5: Guardian's Approvals lists the weeks caregivers sent, read only. Nothing shows until one is sent. */
export function HoursFromCaregiver() {
  const { state, me } = useStore();
  const list = sentHours(state, me);
  if (!list.length) return null;
  return (
    <section className="stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="hrs-sent-h">
      <h2 className="section-title" id="hrs-sent-h">Hours from caregivers</h2>
      {list.map((item) => <SentWeek key={item.sent.id} item={item} />)}
    </section>
  );
}
