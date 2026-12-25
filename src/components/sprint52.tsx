// Sprint 52: the Christmas privacy stories. Leaving or being removed from the circle (CC-437, CC-438), Elder's vaccine
// record (CC-439, CC-440), her usual day (CC-443, CC-444), meals, drinks and sleep (CC-479, CC-480, CC-517, CC-518),
// a second check on dose changes (CC-483), voice notes (CC-491, CC-492), a printable medicine chart (CC-495, CC-496),
// a hospital stay (CC-501, CC-502), a fall log (CC-503, CC-504), spare keys (CC-507, CC-508), pasting an appointment
// (CC-509, CC-510), asking someone to take a visit (CC-513, CC-514) and errand runs (CC-515, CC-516).
// Every rule lives in the data modules; these screens show what the rules allow and call the actions.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft, BedDouble, CalendarPlus, Footprints, Check, ClipboardPaste, DoorOpen, Hospital, KeyRound, LogOut, Mic, Pause, Play, Printer,
  Repeat2, ShieldCheck, ShoppingBag, Square, Syringe, Trash2, Utensils,
} from "lucide-react";
import { useStore } from "../data/store";
import { clock, meId, nameOf, todayOf } from "../data/selectors";
import { can, roleOf } from "../data/policy";
import type { ErrandPlace, Meal, MealAmount, SleepQuality } from "../data/types";
import * as exits from "../data/circleExit";
import * as vac from "../data/vaccines";
import * as usual from "../data/usualDay";
import * as ms from "../data/mealsSleep";
import * as second from "../data/secondCheck";
import * as voice from "../data/voiceNotes";
import * as chart from "../data/medChart";
import * as stay from "../data/hospitalStay";
import * as falls from "../data/fallLog";
import * as keys from "../data/spareKeys";
import * as paste from "../data/pasteAppointment";
import * as swaps from "../data/visitSwaps";
import * as errands from "../data/errandRuns";
import { visitWhen } from "../data/visits";
import { cryptoAvailable, deleteFile, getFile, putFile } from "../lib/secureStorage";
import { fmtShortDay, fmtTime, hm, relative, uid } from "../lib/time";
import { MotionIcon, Sheet, useToast } from "./ui";
import { ErrandFoodNotes } from "./s65Widgets"; // Sprint 65, CC-588
// sprint52.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function Back() {
  const nav = useNavigate();
  return <button type="button" className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>;
}

function Head({ kicker, title, icon }: { kicker: string; title: string; icon: typeof Syringe }) {
  return (
    <div className="page-head s52-head">
      <span className="s52-badge" aria-hidden="true"><MotionIcon icon={icon} size={22} /></span>
      <div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div>
    </div>
  );
}

function useMe() {
  const { state } = useStore();
  return meId(state.persona);
}

/** Tick-boxes of active circle members (not Elder). */
function MemberPicks({ label, ids, onChange, only }: { label: string; ids: string[]; onChange: (ids: string[]) => void; only?: string[] }) {
  const { state } = useStore();
  const people = state.members.filter((m) => m.status === "active" && m.role !== "elder" && (!only || only.includes(m.id)));
  return (
    <fieldset className="s52-picks">
      <legend className="small"><b>{label}</b></legend>
      {people.map((m) => (
        <label key={m.id} className="s52-pick">
          <input type="checkbox" checked={ids.includes(m.id)} onChange={(e) => onChange(e.target.checked ? [...ids, m.id] : ids.filter((x) => x !== m.id))} />
          <span>{m.name}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="muted s52-empty">{children}</p>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-437, CC-438: leaving the circle, and what changed                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

/** CC-438: in My settings, a family member or caregiver can leave the circle. Stay is the safe default. */
export function LeaveCircleSection() {
  const { state, actions } = useStore();
  const me = useMe();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (!exits.canLeave(state, me)) return null;
  return (
    <section className="panel stack s52-leave" style={gap("10px")} aria-labelledby="s52-leave-h">
      <h2 id="s52-leave-h" className="notes-h" style={{ margin: 0 }}>Leave the circle</h2>
      <p className="muted small" style={{ margin: 0 }}>If you can't help any more, you can leave. Anything you were doing goes back to Guardian.</p>
      <button type="button" className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}><LogOut size={18} aria-hidden="true" /> {exits.LEAVE}</button>
      {open && (
        <Sheet title={exits.LEAVE_TITLE} onClose={() => setOpen(false)} actions={
          <>
            <button type="button" className="btn" autoFocus onClick={() => setOpen(false)}>{exits.STAY}</button>
            <button type="button" className="btn danger" onClick={() => { actions.leaveCircle(); setOpen(false); nav("/app", { replace: true, state: { note: exits.LEFT_DONE } }); }}>{exits.LEAVE}</button>
          </>
        }>
          <p style={{ margin: 0 }}>{exits.LEAVE_BODY}</p>
        </Sheet>
      )}
    </section>
  );
}

/** CC-437, CC-438: Guardian's hand-back card and the log of who left, for Elder and Guardian. */
export function CircleChangesPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const backs = exits.handBacks(state, me);
  const log = exits.exitLog(state, me);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Your circle" title="Circle changes" icon={DoorOpen} />
      {backs.map((e) => (
        <section key={e.id} className="panel stack s52-card" style={gap("8px")} data-testid="hand-back">
          <h2 className="notes-h" style={{ margin: 0 }}>{nameOf(state, e.memberId)} {e.how === "left" ? "left the circle" : "was removed"}. These came back to you:</h2>
          <ul className="s52-list">
            {e.items.map((it) => { const l = exits.itemLine(state, it); return <li key={it.kind + it.id}><Link to={l.link}>{l.text}</Link></li>; })}
          </ul>
          <button type="button" className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={() => actions.closeHandBack(e.id)}>Got it</button>
        </section>
      ))}
      {log.length ? (
        <ul className="s52-list panel">
          {log.map((e) => (
            <li key={e.id}><b>{nameOf(state, e.memberId)}</b> {e.how === "left" ? "left the circle" : `was removed by ${nameOf(state, e.by)}`} <span className="muted small">{relative(e.at, clock(state))}</span></li>
          ))}
        </ul>
      ) : <Empty>No one has left the circle.</Empty>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-439, CC-440: vaccines                                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

export function VaccinesPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [form, setForm] = useState<{ id?: string; name: string; givenOn: string; dueOn: string; place: string } | null>(null);
  const [warn, setWarn] = useState("");
  if (!vac.canSeeVaccines(state, me)) return <div className="page narrow stack"><Back /><Head kicker="Elder's health" title="Vaccines" icon={Syringe} /><Empty>Elder keeps her vaccine record to a few people.</Empty></div>;
  const list = vac.vaccineList(state, me);
  const writer = can(state, me, "write", "vaccines");
  const isElder = roleOf(state, me) === "elder";
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const input = { id: form.id, name: form.name, givenOn: form.givenOn, dueOn: form.dueOn || undefined, place: form.place || undefined };
    const p = vac.vaccineProblem(state, input);
    if (p) { setWarn(p); return; }
    actions.saveVaccine(input);
    toast(form.id ? "Vaccine changed" : "Vaccine written down");
    setForm(null); setWarn("");
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Elder's health" title="Vaccines" icon={Syringe} />
      <p className="muted small s52-note" style={{ margin: 0 }}>{vac.NOT_ADVICE}</p>
      {writer && !form && <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setForm({ name: "", givenOn: todayOf(state), dueOn: "", place: "" })}><Syringe size={18} aria-hidden="true" /> Add a vaccine</button>}
      {form && (
        <form className="panel stack" style={gap("12px")} onSubmit={save} noValidate aria-label={form.id ? "Change vaccine" : "Add a vaccine"}>
          <div className="field"><label htmlFor="vac-name">Vaccine</label><input id="vac-name" className="input" maxLength={vac.NAME_MAX} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="vac-given">Given on</label><input id="vac-given" type="date" className="input" value={form.givenOn} max={todayOf(state)} onChange={(e) => setForm({ ...form, givenOn: e.target.value })} /></div>
          <div className="field"><label htmlFor="vac-due">Next one due (optional)</label><input id="vac-due" type="date" className="input" value={form.dueOn} onChange={(e) => setForm({ ...form, dueOn: e.target.value })} /></div>
          <div className="field"><label htmlFor="vac-place">Where (optional)</label><input id="vac-place" className="input" maxLength={vac.PLACE_MAX} value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} /></div>
          {warn && <p className="small s52-warn" role="alert" style={{ margin: 0 }}>{warn}</p>}
          <button type="submit" className="btn lg">Save</button>
          <button type="button" className="btn plain" onClick={() => { setForm(null); setWarn(""); }}>Cancel</button>
        </form>
      )}
      {list.length ? (
        <ul className="s52-rows">
          {list.map((v) => (
            <li key={v.id} className="panel s52-row" data-testid="vaccine">
              <div className="grow">
                <b>{v.name}</b>{vac.dueSoon(state, v) && <span className="s52-tag">Due soon</span>}
                <div className="small muted">{vac.vaccineWhen(v)}{v.place ? ` · ${v.place}` : ""} · written by {vac.writerName(state, v)}</div>
              </div>
              {vac.dueSoon(state, v) && !v.taskId && <button type="button" className="btn secondary sm" onClick={() => { actions.addVaccineTask(v.id); toast(`"${vac.BOOK_TASK}" added to today`); }}><CalendarPlus size={16} aria-hidden="true" /> {vac.BOOK_TASK}</button>}
              {writer && <button type="button" className="btn plain sm" onClick={() => setForm({ id: v.id, name: v.name, givenOn: v.givenOn, dueOn: v.dueOn ?? "", place: v.place ?? "" })}>Change</button>}
              {writer && <button type="button" className="btn plain sm" onClick={() => actions.removeVaccine(v.id)} aria-label={`Remove ${v.name}`}><Trash2 size={16} aria-hidden="true" /></button>}
            </li>
          ))}
        </ul>
      ) : <Empty>{vac.EMPTY}</Empty>}
      {isElder && (
        <section className="panel stack" style={gap("8px")}>
          <h2 className="notes-h" style={{ margin: 0 }}>Who sees my vaccines</h2>
          <p className="muted small" style={{ margin: 0 }}>Guardian always can. Tick anyone else.</p>
          <MemberPicks label="Also show to" ids={state.settings.vaccinesTo ?? []} onChange={(ids) => actions.setVaccinesTo(ids)} only={state.members.filter((m) => m.role !== "guardian").map((m) => m.id)} />
        </section>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-443, CC-444: my usual day                                                                                     */
/* ---------------------------------------------------------------------------------------------------------------- */

export function UsualDayPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const [time, setTime] = useState("08:00");
  const [text, setText] = useState("");
  const [warn, setWarn] = useState("");
  const isElder = roleOf(state, me) === "elder";
  if (!can(state, me, "read", "usualDay")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  if (!isElder) {
    const lines = usual.sharedDay(state, me);
    return (
      <div className="page narrow stack" style={gap("18px")}>
        <Back />
        <Head kicker="In Elder's words" title="Elder's usual day" icon={BedDouble} />
        {lines.length ? (
          <ol className="s52-rows">
            {lines.map(({ entry, inShift }) => (
              <li key={entry.id} className={`panel s52-row${inShift ? " s52-hi" : ""}`} data-testid="usual-line">
                <b className="s52-time">{fmtTime(entry.time)}</b><span className="grow">{entry.text}</span>{inShift && <span className="s52-tag">During your shift</span>}
              </li>
            ))}
          </ol>
        ) : <Empty>{usual.NOTHING_SHARED}</Empty>}
      </div>
    );
  }
  const lines = usual.myDay(state, me);
  const add = (e: FormEvent) => {
    e.preventDefault();
    const p = usual.lineProblem({ time, text });
    if (p) { setWarn(p); return; }
    actions.saveUsualLine({ time, text });
    setText(""); setWarn("");
  };
  return (
    <div className="page narrow stack big-targets" style={gap("18px")}>
      <Back />
      <Head kicker="In my own words" title="My usual day" icon={BedDouble} />
      <p className="muted" style={{ margin: 0 }}>Each line is just for you until you share it.</p>
      <form className="panel stack" style={gap("10px")} onSubmit={add} noValidate>
        <div className="field"><label htmlFor="ud-time">About when</label><input id="ud-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
        <div className="field"><label htmlFor="ud-text">What usually happens</label><input id="ud-text" className="input" maxLength={usual.TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tea in the blue mug, then the crossword" /></div>
        {warn && <p className="small s52-warn" role="alert" style={{ margin: 0 }}>{warn}</p>}
        <button type="submit" className="btn lg" disabled={lines.length >= usual.MAX_LINES}>Add this line</button>
      </form>
      <ol className="s52-rows">
        {lines.map((l) => (
          <li key={l.id} className="panel s52-row" data-testid="usual-line">
            <b className="s52-time">{fmtTime(l.time)}</b><span className="grow">{l.text}</span>
            <button type="button" className={`btn sm ${l.shared ? "" : "secondary"}`} aria-pressed={l.shared} onClick={() => actions.shareUsualLine(l.id, !l.shared)}>{l.shared ? usual.SHARED : usual.ONLY_ME}</button>
            <button type="button" className="btn plain sm" onClick={() => actions.removeUsualLine(l.id)} aria-label={`Remove ${l.text}`}><Trash2 size={16} aria-hidden="true" /></button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-479, CC-480, CC-517, CC-518: meals, drinks and sleep                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

export function MealsSleepPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [meal, setMeal] = useState<Meal>("breakfast");
  const [amount, setAmount] = useState<MealAmount>("some");
  const [cups, setCups] = useState(1);
  const [quality, setQuality] = useState<SleepQuality>("well");
  const [naps, setNaps] = useState(0);
  if (!can(state, me, "read", "mealsSleep")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const isElder = roleOf(state, me) === "elder";
  const isGuardian = roleOf(state, me) === "guardian";
  const logger = ms.canLog(state, me);
  const week = ms.mealWeek(state, me);
  const strip = ms.sleepStrip(state, me);
  const showMeals = isElder || ms.sharingOn(state, "meals") || week.some((d) => d.meals.some((m) => m.entry));
  const showSleep = isElder || ms.sharingOn(state, "sleep") || strip.some((d) => d.entry);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Everyday care" title="Meals, drinks and sleep" icon={Utensils} />
      {isElder && (
        <section className="panel stack big-targets" style={gap("8px")} aria-label="Sharing">
          <label className="s52-pick"><input type="checkbox" checked={ms.sharingOn(state, "meals")} onChange={(e) => actions.setMealSleepSharing("meals", e.target.checked)} /> <span>Share my meals and drinks with the circle</span></label>
          <label className="s52-pick"><input type="checkbox" checked={ms.sharingOn(state, "sleep")} onChange={(e) => actions.setMealSleepSharing("sleep", e.target.checked)} /> <span>Share my sleep with the circle</span></label>
          <p className="muted small" style={{ margin: 0 }}>Turning sharing on shows only what's written from now on.</p>
        </section>
      )}
      {logger && (
        <section className="panel stack" style={gap("10px")} aria-labelledby="ms-log-h">
          <h2 id="ms-log-h" className="notes-h" style={{ margin: 0 }}>Log today</h2>
          <div className="s52-seg" role="radiogroup" aria-label="Meal">
            {ms.MEALS.map((m) => <button key={m} type="button" role="radio" aria-checked={meal === m} className={`btn sm ${meal === m ? "" : "secondary"}`} onClick={() => setMeal(m)}>{ms.MEAL_LABEL[m]}</button>)}
          </div>
          <div className="s52-seg" role="radiogroup" aria-label="How much">
            {(Object.keys(ms.AMOUNT_LABEL) as MealAmount[]).map((a) => <button key={a} type="button" role="radio" aria-checked={amount === a} className={`btn sm ${amount === a ? "" : "secondary"}`} onClick={() => setAmount(a)}>{ms.AMOUNT_LABEL[a]}</button>)}
          </div>
          <div className="field"><label htmlFor="ms-cups">Cups to drink</label><input id="ms-cups" type="number" min={0} max={ms.CUPS_MAX} className="input" value={cups} onChange={(e) => setCups(Number(e.target.value))} /></div>
          <button type="button" className="btn" onClick={() => { actions.logMeal({ meal, amount, cups }); toast(`${ms.MEAL_LABEL[meal]} logged`); }}>Log {ms.MEAL_LABEL[meal].toLowerCase()}</button>
          <div className="s52-seg" role="radiogroup" aria-label="Last night">
            {(Object.keys(ms.QUALITY_LABEL) as SleepQuality[]).map((q) => <button key={q} type="button" role="radio" aria-checked={quality === q} className={`btn sm ${quality === q ? "" : "secondary"}`} onClick={() => setQuality(q)}>{ms.QUALITY_LABEL[q]}</button>)}
          </div>
          <div className="field"><label htmlFor="ms-naps">Naps</label><input id="ms-naps" type="number" min={0} max={ms.NAPS_MAX} className="input" value={naps} onChange={(e) => setNaps(Number(e.target.value))} /></div>
          <button type="button" className="btn" onClick={() => { actions.logSleep({ quality, naps }); toast("Sleep logged"); }}>Log last night</button>
        </section>
      )}
      <section className="panel stack" style={gap("8px")} aria-labelledby="ms-week-h">
        <h2 id="ms-week-h" className="notes-h" style={{ margin: 0 }}>This week's meals</h2>
        {showMeals ? (
          <div className="s52-scroll" tabIndex={0} role="region" aria-label="This week's meals, scrolls sideways">
            <table className="s52-table">
              <thead><tr><th scope="col">Day</th>{ms.MEALS.map((m) => <th key={m} scope="col">{ms.MEAL_LABEL[m]}</th>)}</tr></thead>
              <tbody>
                {week.map((d) => (
                  <tr key={d.date}><th scope="row">{fmtShortDay(d.date)}</th>
                    {d.meals.map((c) => <td key={c.meal} className={c.entry ? "" : "muted"}>{c.entry ? `${ms.AMOUNT_LABEL[c.entry.amount]}${c.entry.cups !== undefined ? `, ${c.entry.cups} cups` : ""}` : ms.NOT_LOGGED}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>{ms.SHARING_OFF}</Empty>}
      </section>
      <section className="panel stack" style={gap("8px")} aria-labelledby="ms-sleep-h">
        <h2 id="ms-sleep-h" className="notes-h" style={{ margin: 0 }}>Sleep, last two weeks</h2>
        {showSleep ? (
          <ol className="s52-strip" aria-label="Sleep by night">
            {strip.map((d) => (
              <li key={d.date} className={`s52-night q-${d.entry?.quality ?? "none"}`} title={`${fmtShortDay(d.date)}: ${d.entry ? ms.QUALITY_LABEL[d.entry.quality] : ms.NOT_LOGGED}`}>
                <span className="sr-only">{fmtShortDay(d.date)}: {d.entry ? ms.QUALITY_LABEL[d.entry.quality] : ms.NOT_LOGGED}{d.entry?.naps ? `, ${d.entry.naps} naps` : ""}</span>
              </li>
            ))}
          </ol>
        ) : <Empty>{ms.SHARING_OFF}</Empty>}
        {isGuardian && showSleep && ms.sleepSummary(state, me).logged > 0 && (
          <button type="button" className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={() => { actions.sleepToVisit(); toast("Added to the next visit's questions"); }}><CalendarPlus size={16} aria-hidden="true" /> Add to visit prep</button>
        )}
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-483: second check on dose changes                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

export function SecondCheckPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  if (!second.canOpen(state, me)) return <div className="page narrow stack"><Back /><Empty>Only Elder, Guardian and the people they pick check dose changes.</Empty></div>;
  const sets = second.roleCanCheck(state, me) && can(state, me, "write", "meds");
  const mine = second.myWaiting(state, me);
  const check = second.toCheck(state, me);
  const med = (id: string) => state.meds.find((m) => m.id === id);
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Medicines" title="Second check on dose changes" icon={ShieldCheck} />
      {sets && (
        <label className="panel s52-pick">
          <input type="checkbox" checked={second.secondCheckOn(state)} onChange={(e) => actions.setSecondCheck(e.target.checked)} />
          <span>Ask a second person to check any change to a dose or its times</span>
        </label>
      )}
      {sets && second.secondCheckOn(state) && <ConfirmerPicker />}
      <p className="muted small s52-note" style={{ margin: 0 }}>{second.CHECK_HINT}</p>
      {check.map((p) => (
        <section key={p.id} className="panel stack s52-card" style={gap("8px")} data-testid="to-check">
          <h2 className="notes-h" style={{ margin: 0 }}>{med(p.medId)?.name}: {nameOf(state, p.by)} changed it</h2>
          <p style={{ margin: 0 }}>Dose {p.beforeDose} → <b>{p.dose}</b>; times {p.beforeTimes.map(fmtTime).join(", ")} → <b>{p.times.map(fmtTime).join(", ")}</b></p>
          <div className="row" style={gap("8px")}>
            <button type="button" className="btn" onClick={() => { actions.confirmMedChange(p.id); toast("Change confirmed"); }}><Check size={16} aria-hidden="true" /> {second.CONFIRM}</button>
            <button type="button" className="btn secondary" onClick={() => { actions.flagMedChange(p.id); toast("Nothing changed. They'll hear."); }}>{second.MISMATCH}</button>
          </div>
        </section>
      ))}
      {mine.map((p) => (
        <section key={p.id} className="panel stack" style={gap("6px")} data-testid="my-waiting">
          <p style={{ margin: 0 }}><b>{med(p.medId)?.name}</b> · {second.WAITING}</p>
          <button type="button" className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => actions.withdrawMedChange(p.id)}>Withdraw</button>
        </section>
      ))}
      {!check.length && !mine.length && <Empty>Nothing waiting for a check.</Empty>}
    </div>
  );
}

/** Sprint 56, CC-484: who may confirm. With nobody picked, any other Elder or Guardian can. */
function ConfirmerPicker() {
  const { state, actions } = useStore();
  const toast = useToast();
  const chosen = second.picked(state);
  const flip = (id: string, on: boolean) => {
    actions.setSecondCheckBy(on ? [...chosen, id] : chosen.filter((x) => x !== id));
    toast(on ? `${nameOf(state, id)} can confirm` : `${nameOf(state, id)} can't confirm now`);
  };
  return (
    <fieldset className="panel stack s56-who" style={gap("8px")} data-testid="confirmers">
      <legend className="notes-h">Who can confirm</legend>
      {second.candidates(state).map((m) => (
        <label key={m.id} className="row s56-who-row" style={gap("10px")}>
          <input type="checkbox" checked={chosen.includes(m.id)} onChange={(e) => flip(m.id, e.target.checked)} />
          <span className="grow">{m.name}<span className="muted small" style={{ display: "block" }}>{m.relation}</span></span>
        </label>
      ))}
      <p className="muted small" style={{ margin: 0 }}>
        {chosen.length ? "Only the people ticked can confirm, and nobody confirms their own change." : "Nobody is ticked, so any other Elder or Guardian can confirm."}
        {chosen.length === 1 ? " Changes made by the one person ticked can't be confirmed, so tick a second person." : ""}
      </p>
    </fieldset>
  );
}

/** CC-483: on a medicine card, a tag while a change waits. */
export function SecondCheckTag({ medId }: { medId: string }) {
  const { state } = useStore();
  return second.waitingFor(state, medId) ? <span className="s52-tag" data-testid="waiting-check">{second.WAITING}</span> : null;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-491, CC-492: voice notes                                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

function Player({ id, seconds, onPlayed }: { id: string; seconds: number; onPlayed: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [playing, setPlaying] = useState(false);
  const [missing, setMissing] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const play = async () => {
    let u = url;
    if (!u) {
      const buf = cryptoAvailable() ? await getFile(id).catch(() => null) : null;
      if (!buf) { setMissing(true); return; }
      u = URL.createObjectURL(new Blob([buf], { type: "audio/webm" }));
      setUrl(u);
    }
    const a = audio.current ?? new Audio();
    audio.current = a;
    a.src = u; a.playbackRate = speed;
    a.onended = () => setPlaying(false);
    await a.play().catch(() => setMissing(true));
    setPlaying(true); onPlayed();
  };
  const stop = () => { audio.current?.pause(); setPlaying(false); };
  return (
    <div className="s52-player">
      <button type="button" className="btn sm" onClick={playing ? stop : play} aria-label={`${playing ? "Pause" : "Play"}, ${voice.fmtSeconds(seconds)}`}>{playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />} {voice.fmtSeconds(seconds)}</button>
      <div className="s52-seg" role="radiogroup" aria-label="Speed">
        {voice.SPEEDS.map((v) => <button key={v} type="button" role="radio" aria-checked={speed === v} className={`btn sm ${speed === v ? "" : "plain"}`} onClick={() => { setSpeed(v); if (audio.current) audio.current.playbackRate = v; }}>{v}x</button>)}
      </div>
      {missing && <span className="small muted">The sound is only on the phone it was recorded on.</span>}
    </div>
  );
}

function Composer({ replyTo, onDone }: { replyTo?: string; onDone?: () => void }) {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [to, setTo] = useState(voice.EVERYONE);
  const [text, setText] = useState("");
  const [rec, setRec] = useState<{ r: MediaRecorder; started: number } | null>(null);
  const [noMic, setNoMic] = useState(typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); rec?.r.stream.getTracks().forEach((t) => t.stop()); }, [rec]);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const started = Date.now();
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const seconds = Math.min(voice.MAX_SECONDS, Math.max(1, Math.round((Date.now() - started) / 1000)));
        const id = uid("vn");
        const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
        if (cryptoAvailable()) await putFile(id, bytes).catch(() => undefined);
        actions.addVoiceNote({ id, kind: "voice", to, seconds, replyTo });
        toast("Voice note sent"); setRec(null); onDone?.();
      };
      r.start();
      setRec({ r, started });
      timer.current = setTimeout(() => r.state === "recording" && r.stop(), voice.MAX_SECONDS * 1000);
    } catch { setNoMic(true); }
  };
  const sendText = (e: FormEvent) => {
    e.preventDefault();
    if (voice.noteProblem(state, { kind: "text", to, text })) return;
    actions.addVoiceNote({ id: uid("vn"), kind: "text", to, text, replyTo });
    setText(""); toast("Note sent"); onDone?.();
  };
  return (
    <div className="stack" style={gap("10px")}>
      {!replyTo && (
        <div className="field"><label htmlFor="vn-to">For</label>
          <select id="vn-to" className="input" value={to} onChange={(e) => setTo(e.target.value)}>
            <option value={voice.EVERYONE}>Everyone in the circle</option>
            {voice.recipients(state, me).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
      )}
      {!noMic && (rec
        ? <button type="button" className="btn danger" onClick={() => rec.r.stop()}><Square size={16} aria-hidden="true" /> Stop and send</button>
        : <button type="button" className="btn" onClick={start}><Mic size={18} aria-hidden="true" /> {replyTo ? "Reply with your voice" : "Record a note"} (up to {voice.MAX_SECONDS} seconds)</button>)}
      {noMic && !replyTo && <p className="small muted" style={{ margin: 0 }}>{voice.NO_MIC}</p>}
      <form className="row s52-type" style={gap("8px")} onSubmit={sendText}>
        <label className="sr-only" htmlFor={`vn-text-${replyTo ?? "new"}`}>Type a short note</label>
        <input id={`vn-text-${replyTo ?? "new"}`} className="input grow" maxLength={voice.TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder={replyTo ? "Type a reply" : "Or type a short note"} />
        <button type="submit" className="btn secondary" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}

export function VoiceNotesPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const [replying, setReplying] = useState<string | null>(null);
  if (!can(state, me, "read", "voiceNotes")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const notes = voice.notesFor(state, me);
  const isElder = roleOf(state, me) === "elder";
  const del = async (id: string) => { actions.deleteVoiceNote(id); if (cryptoAvailable()) await deleteFile(id).catch(() => undefined); };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Say it out loud" title="Voice notes" icon={Mic} />
      <section className="panel"><Composer /></section>
      {notes.length ? (
        <ul className="s52-rows">
          {notes.map((n) => (
            <li key={n.id} className={`panel stack s52-voice${n.replyTo ? " s52-reply" : ""}`} style={gap("6px")} data-testid="voice-note">
              <div className="small muted"><b>{nameOf(state, n.by)}</b>{n.to !== voice.EVERYONE ? ` to ${n.to === me ? "you" : nameOf(state, n.to)}` : ""} · {relative(n.at, clock(state))}{voice.listened(n, me) && n.by !== me ? " · Listened" : ""}</div>
              {n.deletedAt ? <p className="muted" style={{ margin: 0 }}>{voice.DELETED}</p>
                : n.kind === "text" ? <p style={{ margin: 0 }}>{n.text}</p>
                : <Player id={n.id} seconds={n.seconds ?? 0} onPlayed={() => actions.listenVoiceNote(n.id)} />}
              {!n.deletedAt && (
                <div className="row" style={gap("6px")}>
                  <button type="button" className="btn plain sm" onClick={() => setReplying(replying === n.id ? null : n.id)}>Reply</button>
                  {isElder && <button type="button" className="btn plain sm" onClick={() => del(n.id)}><Trash2 size={16} aria-hidden="true" /> Delete for everyone</button>}
                </div>
              )}
              {replying === n.id && <Composer replyTo={n.id} onDone={() => setReplying(null)} />}
            </li>
          ))}
        </ul>
      ) : <Empty>{voice.EMPTY}</Empty>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-495, CC-496: printable medicine chart                                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

export function MedChartPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [paper, setPaper] = useState<chart.Paper>("letter");
  if (!can(state, me, "read", "medChart")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const isElder = roleOf(state, me) === "elder";
  const rows = chart.chartRows(state);
  const days = chart.weekDays(state);
  const may = chart.mayPrint(state, me);
  const ask = chart.myAsk(state, me);
  const print = () => { actions.printedMedChart(); window.print(); };
  return (
    <div className="page stack s52-chart-page" style={gap("18px")} data-paper={paper}>
      <style>{`@page { size: ${paper === "a4" ? "A4" : "letter"}; margin: 12mm; }`}</style>
      <div className="no-print stack" style={gap("12px")}>
        <Back />
        <Head kicker="For the fridge" title="Medicine chart" icon={Printer} />
        {chart.openAsks(state, me).map((a) => (
          <section key={a.id} className="panel stack s52-card" style={gap("8px")} data-testid="chart-ask">
            <p style={{ margin: 0 }}><b>{nameOf(state, a.by)}</b> would like to print your medicine chart this week.</p>
            <div className="row" style={gap("8px")}>
              <button type="button" className="btn" onClick={() => actions.answerMedChart(a.id, "allow")}>Allow</button>
              <button type="button" className="btn secondary" onClick={() => actions.answerMedChart(a.id, "notnow")}>Not now</button>
            </div>
          </section>
        ))}
        <div className="s52-seg" role="radiogroup" aria-label="Paper">
          {chart.PAPER.map((p) => <button key={p} type="button" role="radio" aria-checked={paper === p} className={`btn sm ${paper === p ? "" : "secondary"}`} onClick={() => setPaper(p)}>{p === "a4" ? "A4" : "Letter"}</button>)}
        </div>
        {may ? <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={print}><Printer size={18} aria-hidden="true" /> Print this week</button>
          : !isElder && (ask ? <p className="muted" style={{ margin: 0 }}>{ask.answer === "notnow" ? "Elder said not now this week." : "Asked. Elder will answer when she's ready."}</p>
            : <button type="button" className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={() => { actions.askMedChart(); toast("Asked Elder"); }}>Ask Elder to print it</button>)}
      </div>
      {(may || isElder) && (
        <section className="s52-chart" aria-label="Medicine chart">
          <h2 className="notes-h" style={{ margin: "0 0 8px" }}>Elder's medicines, week of {fmtShortDay(days[0])}</h2>
          <div className="s52-scroll" tabIndex={0} role="region" aria-label="Medicine chart table, scrolls sideways">
          <table className="s52-table">
            <thead><tr><th scope="col">Time</th><th scope="col">Medicine</th>{days.map((d, i) => <th key={d} scope="col">{chart.DAY_NAMES[i]}</th>)}</tr></thead>
            <tbody>
              {rows.map(({ med, time }) => (
                <tr key={med.id + time}><td>{fmtTime(time)}</td><td><b>{med.name}</b> {med.strength} · {med.dose}</td>{days.map((d) => <td key={d} className="s52-box" aria-label="Tick box" />)}</tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="small s52-foot">{chart.FOOTER}</p>
        </section>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-501, CC-502: hospital stay                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/** CC-502: the calm banner, on the home pages and the stay page. */
export function StayBanner() {
  const { state } = useStore();
  const me = useMe();
  const b = stay.banner(state, me);
  if (!b) return null;
  return (
    <section className="s52-banner" role="status" data-testid="stay-banner">
      <Hospital size={20} aria-hidden="true" />
      <div>
        <b>Elder is in hospital since {fmtShortDay(b.startedOn)}.</b>
        {b.ward && <div className="small">Ward: {b.ward}</div>}
        {b.reason && <div className="small">Why: {b.reason}</div>}
        {b.visiting && <div className="small">Visiting: {b.visiting}</div>}
        <div className="small muted">Reminders are paused. {stay.SOS_NOTE}</div>
      </div>
    </section>
  );
}

export function HospitalStayPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const cur = stay.currentStay(state);
  const [f, setF] = useState({ startedOn: cur?.startedOn ?? todayOf(state), ward: cur?.ward ?? "", reason: cur?.reason ?? "", visiting: cur?.visiting ?? "" });
  const [warn, setWarn] = useState("");
  const [ending, setEnding] = useState(false);
  if (!can(state, me, "read", "hospitalStay")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const writer = can(state, me, "write", "hospitalStay");
  const isElder = roleOf(state, me) === "elder";
  const save = (e: FormEvent) => {
    e.preventDefault();
    const p = stay.stayProblem(f, todayOf(state));
    if (p) { setWarn(p); return; }
    actions.startStay(f); setWarn(""); toast(cur ? "Stay updated" : "Stay started. Reminders are paused.");
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="When Elder is away" title="Hospital stay" icon={Hospital} />
      <StayBanner />
      {!cur && !writer && <Empty>Elder isn't in hospital.</Empty>}
      {writer && (
        <form className="panel stack" style={gap("12px")} onSubmit={save} noValidate aria-label="Hospital stay">
          <p className="muted small" style={{ margin: 0 }}>While the stay runs, dose reminders, check-in nudges and visit tasks pause. {stay.SOS_NOTE}</p>
          <div className="field"><label htmlFor="hs-start">She went in on</label><input id="hs-start" type="date" className="input" max={todayOf(state)} value={f.startedOn} onChange={(e) => setF({ ...f, startedOn: e.target.value })} /></div>
          <div className="field"><label htmlFor="hs-ward">Ward (only Elder and the people she allows see this)</label><input id="hs-ward" className="input" maxLength={stay.WARD_MAX} value={f.ward} onChange={(e) => setF({ ...f, ward: e.target.value })} /></div>
          <div className="field"><label htmlFor="hs-reason">Reason (same people)</label><input id="hs-reason" className="input" maxLength={stay.REASON_MAX} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
          <div className="field"><label htmlFor="hs-visit">Visiting hours and what to bring (everyone sees this)</label><input id="hs-visit" className="input" maxLength={stay.VISITING_MAX} value={f.visiting} onChange={(e) => setF({ ...f, visiting: e.target.value })} /></div>
          {warn && <p className="small s52-warn" role="alert" style={{ margin: 0 }}>{warn}</p>}
          <button type="submit" className="btn lg">{cur ? "Update the stay" : "Start the stay"}</button>
          {cur && <button type="button" className="btn secondary" onClick={() => setEnding(true)}>She's home</button>}
        </form>
      )}
      {isElder && cur && (
        <section className="panel stack" style={gap("8px")}>
          <h2 className="notes-h" style={{ margin: 0 }}>Who sees the ward and reason</h2>
          <MemberPicks label="Also show to" ids={state.settings.stayDetailsTo ?? []} onChange={(ids) => actions.setStayDetailsTo(ids)} />
        </section>
      )}
      {ending && (
        <Sheet title="Welcome her home" onClose={() => setEnding(false)} actions={
          <>
            <button type="button" className="btn" onClick={() => { actions.endStay(true); setEnding(false); toast("Stay ended. Coming Home plan started."); }}>End the stay and start a Coming Home plan</button>
            <button type="button" className="btn secondary" onClick={() => { actions.endStay(false); setEnding(false); toast("Stay ended. Reminders start again."); }}>Just end the stay</button>
          </>
        }>
          <p style={{ margin: 0 }}>Reminders start again from now. Nothing from the stay comes back as late.</p>
        </Sheet>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-503, CC-504: falls                                                                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

export function FallsPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [f, setF] = useState({ date: todayOf(state), time: hm(clock(state)), place: "", told: "" });
  const [warn, setWarn] = useState("");
  if (!can(state, me, "write", "falls") && !can(state, me, "read", "falls")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const list = falls.fallList(state, me);
  const reader = can(state, me, "read", "falls");
  const isGuardian = roleOf(state, me) === "guardian";
  const save = (e: FormEvent) => {
    e.preventDefault();
    const p = falls.fallProblem(state, f);
    if (p) { setWarn(p); return; }
    actions.recordFall(f); setWarn(""); setF({ ...f, place: "", told: "" }); toast(falls.SAVED);
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Keep a record" title="Falls" icon={Footprints} />
      <p className="s52-urgent" role="note"><b>{falls.HURT}</b></p>
      <form className="panel stack" style={gap("12px")} onSubmit={save} noValidate aria-label="Write down a fall">
        <div className="row" style={gap("8px")}>
          <div className="field grow"><label htmlFor="fl-date">Day</label><input id="fl-date" type="date" className="input" max={todayOf(state)} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="field grow"><label htmlFor="fl-time">About when</label><input id="fl-time" type="time" className="input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="fl-place">Where</label><input id="fl-place" className="input" maxLength={falls.PLACE_MAX} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="Bathroom" /></div>
        <div className="field"><label htmlFor="fl-told">Who was told</label><input id="fl-told" className="input" maxLength={falls.TOLD_MAX} value={f.told} onChange={(e) => setF({ ...f, told: e.target.value })} /></div>
        {warn && <p className="small s52-warn" role="alert" style={{ margin: 0 }}>{warn}</p>}
        <button type="submit" className="btn lg">Write it down</button>
        <p className="muted small" style={{ margin: 0 }}>This keeps a record. It doesn't alert anyone.</p>
      </form>
      {reader && (list.length ? (
        <ul className="s52-rows">
          {list.map((x) => (
            <li key={x.id} className="panel s52-row" data-testid="fall">
              <div className="grow"><b>{fmtShortDay(x.date)}, {fmtTime(x.time)}</b> · {x.place}<div className="small muted">{x.told ? `Told: ${x.told} · ` : ""}written by {nameOf(state, x.by)}</div></div>
              {isGuardian && (x.askedAt ? <span className="s52-tag">On visit prep</span> : <button type="button" className="btn secondary sm" onClick={() => { actions.fallToVisit(x.id); toast("Added to the next visit's questions"); }}>Add to visit prep</button>)}
              <button type="button" className="btn plain sm" onClick={() => actions.removeFall(x.id)} aria-label="Remove this record"><Trash2 size={16} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      ) : <Empty>{falls.NOTHING}</Empty>)}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-507, CC-508: spare keys                                                                                       */
/* ---------------------------------------------------------------------------------------------------------------- */

export function SpareKeysPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const view = keys.keysFor(state, me);
  const isElder = roleOf(state, me) === "elder";
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Elder's home" title="Spare keys" icon={KeyRound} />
      <p className="muted small s52-note" style={{ margin: 0 }}>{keys.NO_CODES}</p>
      {!view && <Empty>Elder keeps this list to a few people.</Empty>}
      {view && "mine" in view && <section className="panel" data-testid="my-key"><p style={{ margin: 0 }}>You hold a spare key to Elder's home.</p></section>}
      {view && "holders" in view && (isElder ? (
        <section className="panel stack big-targets" style={gap("10px")}>
          <MemberPicks label="Who has a spare key" ids={view.holders} onChange={(ids) => actions.setKeyHolders(ids)} />
          {view.updatedAt && <p className="small muted" style={{ margin: 0 }}>Last changed {fmtShortDay(view.updatedAt.slice(0, 10))}</p>}
          <MemberPicks label="Who can see this list (Guardian always can)" ids={state.settings.keysTo ?? []} onChange={(ids) => actions.setKeysTo(ids)} only={state.members.filter((m) => m.role !== "guardian").map((m) => m.id)} />
        </section>
      ) : (
        <section className="panel stack" style={gap("6px")} data-testid="key-list">
          {view.holders.length ? <ul className="s52-list">{view.holders.map((id) => <li key={id}>{nameOf(state, id)}</li>)}</ul> : <Empty>{keys.NOBODY}</Empty>}
          {view.updatedAt && <p className="small muted" style={{ margin: 0 }}>Last changed {fmtShortDay(view.updatedAt.slice(0, 10))}</p>}
        </section>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-509, CC-510: paste an appointment                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Used inside the appointment form: reads a pasted confirmation and fills what it can. The text is never kept. */
export function PasteAppointment({ onRead }: { onRead: (p: paste.Parsed) => void }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<paste.Parsed | null>(null);
  const read = () => {
    const p = paste.parseAppointment(text, todayOf(state));
    setResult(p);
    setText(""); // never kept
    if (!paste.readNothing(p)) onRead(p);
  };
  if (!open) return <button type="button" className="btn secondary sm" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}><ClipboardPaste size={16} aria-hidden="true" /> Paste a confirmation</button>;
  const line = (label: string, f?: { value: string; confidence: paste.Confidence }) => (
    <li>{label}: {f ? <><b>{f.value}</b>{f.confidence === "check" && <span className="s52-tag">{paste.PLEASE_CHECK}</span>}</> : <span className="s52-tag">{paste.PLEASE_CHECK}</span>}</li>
  );
  return (
    <div className="panel stack s52-paste" style={gap("8px")}>
      <label htmlFor="pa-text" className="small">{paste.PASTE_HINT}</label>
      <textarea id="pa-text" className="input" rows={4} maxLength={paste.PASTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} disabled={!text.trim()} onClick={read}>Read it</button>
      {result && (paste.readNothing(result) ? <p className="small muted" role="status" style={{ margin: 0 }}>{paste.NOTHING_READ}</p> : (
        <div role="status" data-testid="paste-result">
          <ul className="s52-list small">
            {line("Day", result.date && { ...result.date, value: fmtShortDay(result.date.value) })}{line("Time", result.time && { ...result.time, value: fmtTime(result.time.value) })}{line("With", result.provider)}{line("Where", result.location)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-513, CC-514: ask someone to take a visit                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

export function VisitSwapsPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [asking, setAsking] = useState<string | null>(null);
  const [to, setTo] = useState(swaps.ANYONE);
  if (!can(state, me, "write", "visits")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const incoming = swaps.asksFor(state, me);
  const mineOpen = swaps.myOpenAsks(state, me);
  const myVisits = (state.familyVisits ?? []).filter((v) => !v.removedAt && v.by === me && v.date >= todayOf(state) && !swaps.openSwapFor(state, v.id));
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Visits to Elder" title="Swap a visit" icon={Repeat2} />
      {incoming.map(({ swap, visit }) => (
        <section key={swap.id} className="panel stack s52-card" style={gap("8px")} data-testid="swap-ask">
          <p style={{ margin: 0 }}><b>{nameOf(state, swap.by)}</b> asked {swap.askedTo === swaps.ANYONE ? "if anyone" : "if you"} can take their visit: {visitWhen(visit)}</p>
          <div className="row" style={gap("8px")}>
            <button type="button" className="btn" onClick={() => { actions.acceptVisitSwap(swap.id); toast("It's your visit now"); }}>{swaps.TAKE}</button>
            {swap.askedTo === me && <button type="button" className="btn secondary" onClick={() => actions.declineVisitSwap(swap.id)}>{swaps.DECLINE}</button>}
          </div>
        </section>
      ))}
      {mineOpen.map(({ swap, visit }) => (
        <section key={swap.id} className="panel row" style={gap("8px")}>
          <span className="grow">{visitWhen(visit)} · {swaps.WAITING}{swap.askedTo !== swaps.ANYONE ? ` (asked ${nameOf(state, swap.askedTo)})` : ""}</span>
          <button type="button" className="btn plain sm" onClick={() => actions.withdrawVisitSwap(swap.id)}>Withdraw</button>
        </section>
      ))}
      <h2 className="notes-h" style={{ margin: 0 }}>Your planned visits</h2>
      {myVisits.length ? (
        <ul className="s52-rows">
          {myVisits.map((v) => (
            <li key={v.id} className="panel stack" style={gap("8px")}>
              <div className="row" style={gap("8px")}><span className="grow">{visitWhen(v)}</span>
                <button type="button" className="btn secondary sm" onClick={() => setAsking(asking === v.id ? null : v.id)}>{swaps.ASK}</button>
              </div>
              {asking === v.id && (
                <div className="row" style={gap("8px")}>
                  <label className="sr-only" htmlFor={`sw-${v.id}`}>Who to ask</label>
                  <select id={`sw-${v.id}`} className="input grow" value={to} onChange={(e) => setTo(e.target.value)}>
                    <option value={swaps.ANYONE}>Anyone in the circle</option>
                    {swaps.swapCandidates(state, me).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <button type="button" className="btn sm" onClick={() => { actions.askVisitSwap(v.id, to); setAsking(null); toast("Asked"); }}>Ask</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <Empty>No visits of yours coming up.</Empty>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-515, CC-516: errand runs                                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

export function ErrandsPage() {
  const { state, actions } = useStore();
  const me = useMe();
  const toast = useToast();
  const [place, setPlace] = useState<ErrandPlace>("pharmacy");
  const [until, setUntil] = useState(() => hm(new Date(clock(state).getTime() + 60 * 60000)));
  const [item, setItem] = useState<Record<string, string>>({});
  const [warn, setWarn] = useState<Record<string, string>>({});
  const runs = errands.runsFor(state, me);
  const supplies = useMemo(() => errands.supplyChoices(state, me), [state, me]);
  if (!can(state, me, "read", "errands")) return <div className="page narrow stack"><Back /><Empty>This isn't available to you right now.</Empty></div>;
  const mineOpen = runs.some((r) => r.by === me && errands.isOpen(state, r));
  const add = (runId: string, input: { text?: string; supplyId?: string }) => {
    if (input.text !== undefined) { const p = errands.itemProblem(input.text); if (p) { setWarn({ ...warn, [runId]: p }); return; } }
    actions.addErrandItem(runId, input); setItem({ ...item, [runId]: "" }); setWarn({ ...warn, [runId]: "" });
  };
  return (
    <div className="page narrow stack" style={gap("18px")}>
      <Back />
      <Head kicker="Going out?" title="Errand runs" icon={ShoppingBag} />
      {!mineOpen && (
        <section className="panel stack" style={gap("10px")} aria-label="Start a run">
          <div className="field"><label htmlFor="er-place">I'm going to</label>
            <select id="er-place" className="input" value={place} onChange={(e) => setPlace(e.target.value as ErrandPlace)}>
              {(Object.keys(errands.PLACE_LABEL) as ErrandPlace[]).map((p) => <option key={p} value={p}>{errands.PLACE_LABEL[p]}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="er-until">Taking requests until</label><input id="er-until" type="time" className="input" value={until} onChange={(e) => setUntil(e.target.value)} /></div>
          <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { actions.startErrand(place, until); toast("The circle can add things now"); }}>Tell the circle</button>
        </section>
      )}
      {runs.length ? runs.map((r) => {
        const open = errands.isOpen(state, r);
        const runner = r.by === me;
        return (
          <section key={r.id} className={`panel stack${open ? "" : " s52-closed"}`} style={gap("8px")} data-testid="errand-run">
            <h2 className="notes-h" style={{ margin: 0 }}>{nameOf(state, r.by)}: {errands.PLACE_LABEL[r.place]} {open ? `· until ${fmtTime(r.until)}` : `· ${errands.CLOSED}`}</h2>
            {/* Sprint 65, CC-588: on her own grocery run, the allergies Elder shared with her. */}
            <ErrandFoodNotes run={r} />
            <ul className="s52-list">
              {r.items.map((it) => (
                <li key={it.id} className="s52-item">
                  {runner ? <label className="s52-pick"><input type="checkbox" checked={!!it.pickedAt} onChange={() => actions.toggleErrandItem(r.id, it.id)} /> <span>{errands.itemText(state, me, it)}</span></label>
                    : <span>{errands.itemText(state, me, it)}{it.pickedAt ? " · Picked up" : ""}</span>}
                </li>
              ))}
            </ul>
            {open && (
              <>
                <form className="row" style={gap("8px")} onSubmit={(e) => { e.preventDefault(); add(r.id, { text: item[r.id] ?? "" }); }}>
                  <label className="sr-only" htmlFor={`er-i-${r.id}`}>Something to pick up</label>
                  <input id={`er-i-${r.id}`} className="input grow" maxLength={errands.ITEM_MAX} value={item[r.id] ?? ""} onChange={(e) => setItem({ ...item, [r.id]: e.target.value })} placeholder="In a few words" />
                  <button type="submit" className="btn secondary sm">Add</button>
                </form>
                {supplies.length > 0 && (
                  <div className="row s52-chips" style={gap("6px")}>
                    {supplies.slice(0, 8).map((x) => <button key={x.id} type="button" className="btn plain sm" onClick={() => add(r.id, { supplyId: x.id })}>+ {x.name}</button>)}
                  </div>
                )}
                {warn[r.id] && <p className="small s52-warn" role="alert" style={{ margin: 0 }}>{warn[r.id]}</p>}
                {runner && <button type="button" className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => actions.closeErrand(r.id)}>Close the list</button>}
              </>
            )}
          </section>
        );
      }) : <Empty>{errands.NONE}</Empty>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Menu links for every persona                                                                                     */
/* ---------------------------------------------------------------------------------------------------------------- */

export type S52Path = "vaccines" | "usual-day" | "meals-sleep" | "voice-notes" | "med-chart" | "hospital" | "falls" | "spare-keys" | "visit-swaps" | "errands" | "second-check" | "circle-changes";

export function S52Page({ path }: { path: S52Path }) {
  switch (path) {
    case "vaccines": return <VaccinesPage />;
    case "usual-day": return <UsualDayPage />;
    case "meals-sleep": return <MealsSleepPage />;
    case "voice-notes": return <VoiceNotesPage />;
    case "med-chart": return <MedChartPage />;
    case "hospital": return <HospitalStayPage />;
    case "falls": return <FallsPage />;
    case "spare-keys": return <SpareKeysPage />;
    case "visit-swaps": return <VisitSwapsPage />;
    case "errands": return <ErrandsPage />;
    case "second-check": return <SecondCheckPage />;
    case "circle-changes": return <CircleChangesPage />;
  }
}
