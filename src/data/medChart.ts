import type { MedChartAsk, Medication, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { clock, nameOf, todayOf } from "./selectors";
import { addDays, uid, ymd } from "../lib/time";

// Sprint 52: a printable medicine chart for the fridge (CC-495) and asking Elder first (CC-496).
// CC-495: one page, this week, a row for each medicine time and a tick box for each day. A4 or Letter. The footer is a
// placeholder until the wording is cleared (legal pause): "Follow the label; this is not advice."
// CC-496: Elder prints it whenever she likes. Anyone else asks her first; she answers Allow or Not now once for the
// week (Monday to Sunday in her time zone). Every ask, answer and print is in the log.

export const FOOTER = "Follow the label; this is not advice."; // placeholder: wording paused with legal
export const PAPER = ["a4", "letter"] as const;
export type Paper = (typeof PAPER)[number];
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The Monday of this week, YYYY-MM-DD. */
export function weekOf(s: State) {
  const d = new Date(`${todayOf(s)}T12:00:00`);
  return ymd(addDays(d, -((d.getDay() + 6) % 7)));
}

export const weekDays = (s: State) => Array.from({ length: 7 }, (_, i) => ymd(addDays(new Date(`${weekOf(s)}T12:00:00`), i)));

/** Rows: one per medicine and time, in time order. Paused, stopped and as-needed medicines are left off. */
export function chartRows(s: State): { med: Medication; time: string }[] {
  return s.meds
    .filter((m) => !m.paused && !m.stopped && !m.prn)
    .flatMap((med) => med.times.map((time) => ({ med, time })))
    .sort((a, b) => a.time.localeCompare(b.time) || a.med.name.localeCompare(b.med.name));
}

const asks = (s: State) => (s.medChartAsks ?? []).filter((a) => a.week === weekOf(s));

/** This week's ask by this person, if any. */
export const myAsk = (s: State, viewer: string) => asks(s).find((a) => a.by === viewer);

/** Elder prints any time. Others only after she says Allow this week. */
export function mayPrint(s: State, viewer: string) {
  if (!can(s, viewer, "export", "medChart")) return false;
  return roleOf(s, viewer) === "elder" || myAsk(s, viewer)?.answer === "allow";
}

export function askToPrint(s: State, by: string): MedChartAsk | null {
  if (roleOf(s, by) === "elder" || !allowed(s, by, "export", "medChart") || myAsk(s, by)) return null;
  const a: MedChartAsk = { id: uid("mca"), week: weekOf(s), by, at: clock(s).toISOString() };
  (s.medChartAsks ??= []).push(a);
  audit(s, by, "created", "a request to print the medicine chart");
  pushAlert(s, { key: `med-chart-${a.id}`, to: ["elder"], severity: "info", title: `${nameOf(s, by)} would like to print your medicine chart`, detail: "You can allow it for this week, or say not now.", link: "/app/elder/med-chart" });
  return a;
}

export const openAsks = (s: State, viewer: string) => (roleOf(s, viewer) === "elder" ? asks(s).filter((a) => !a.answer) : []);

/** CC-496: Elder answers once for the week. */
export function answerAsk(s: State, by: string, id: string, answer: "allow" | "notnow") {
  const a = asks(s).find((x) => x.id === id && !x.answer);
  if (!a || !allowed(s, by, "respond", "medChart")) return false;
  a.answer = answer; a.answeredAt = clock(s).toISOString();
  audit(s, by, answer === "allow" ? "approved" : "declined", `${nameOf(s, a.by)}'s request to print the medicine chart`);
  return true;
}

export function recordPrint(s: State, by: string) {
  if (!mayPrint(s, by)) return false;
  audit(s, by, "exported", "the medicine chart");
  return true;
}
