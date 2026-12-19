// Sprint 58: small pieces that sit on existing screens. The calm offline banner and save-error block (CC-551, CC-552),
// "On call tonight" on the homes (CC-537), tasks while visiting (CC-543, CC-544), whose turn on a new task and
// "Include me in suggestions" (CC-547, CC-548), how loud alerts are and a test alert (CC-553, CC-539, CC-540), and the
// holiday invite card and the holiday plan's open days (CC-555, CC-556). Every rule lives in the data modules; these
// only show what they allow and call the actions.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BellRing, CalendarHeart, Check, ClipboardCheck, CloudOff, Copy, Gift, Moon, RotateCw, Users } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member } from "../data/selectors";
import { GUARDIAN } from "../data/demo";
import type { AlertLevel } from "../data/types";
import * as oc from "../data/onCall";
import * as vt from "../data/visitTasks";
import * as fair from "../data/fairShare";
import * as levels from "../data/alertLevels";
import * as hi from "../data/holidayInvite";
import { OFFLINE_HINT, OFFLINE_TEXT, SAVED_TEXT, TRY_AGAIN, attemptProblem, failText, isOffline, makeRef } from "../lib/calmSave";
import { REF_LABEL } from "./screenError";
import { fmtShortDay } from "../lib/time";
import { MotionIcon, Sheet, Toggle, useToast } from "./ui";
import { VisitTimes } from "./s60Widgets"; // Sprint 60, CC-557, CC-561

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-551, CC-552: calm saves                                                                                       */
/* ---------------------------------------------------------------------------------------------------------------- */

/** CC-551: shows on every screen while the browser is offline, and closes on its own once it's back. */
export function OfflineBanner() {
  const [off, setOff] = useState(isOffline);
  useEffect(() => {
    const on = () => setOff(false);
    const offNow = () => setOff(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", offNow);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", offNow); };
  }, []);
  return (
    <div className="s58-offline-slot" role="status">
      {off && <p className="s58-offline"><MotionIcon icon={CloudOff} size={20} /> <span><b>{OFFLINE_TEXT}</b> {OFFLINE_HINT}</span></p>}
    </div>
  );
}

type Fail = { why: "offline" | "failed"; count: number; ref?: string };

/**
 * CC-552: run a save, or keep it to try again. Try again sends the same request (the same closure, with the text as it
 * was when Save was pressed). A second failure in a row shows a reference code. A press while one is being handled is
 * ignored, and a request that went through is dropped, so a double tap can't save twice.
 */
export function useCalmSave() {
  const [fail, setFail] = useState<Fail | null>(null);
  const [saved, setSaved] = useState(false);
  const last = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const save = useCallback((fn: () => void) => {
    if (busy.current) return false;
    busy.current = true;
    // Free again once this press is handled. A request that went through is forgotten, so a second tap of Try again
    // can't send it twice.
    void Promise.resolve().then(() => { busy.current = false; });
    last.current = fn;
    const why = attemptProblem();
    if (why) {
      setSaved(false);
      setFail((f) => { const count = (f?.count ?? 0) + 1; return { why, count, ...(count >= 2 ? { ref: f?.ref ?? makeRef() } : {}) }; });
      return false;
    }
    fn();
    last.current = null;
    setFail(null);
    setSaved(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 8000);
    return true;
  }, []);
  const retry = useCallback(() => (last.current ? save(last.current) : false), [save]);
  const reset = useCallback(() => { setFail(null); last.current = null; }, []);
  return { fail, saved, save, retry, reset };
}

/** CC-552: what didn't save, Try again, and from the second failure the reference code. */
export function SaveError({ what, fail, onRetry }: { what: string; fail: Fail | null; onRetry: () => void }) {
  if (!fail) return null;
  return (
    <div className="s58-save-err" role="alert">
      <p className="s58-save-why">{failText(what, fail.why)}</p>
      <button type="button" className="btn secondary sm" onClick={onRetry}><RotateCw size={16} aria-hidden="true" /> {TRY_AGAIN}</button>
      {fail.ref && <p className="s58-ref">{REF_LABEL}: <b className="s58-ref-code">{fail.ref}</b><span className="tiny"> Quote this if you tell us about it.</span></p>}
    </div>
  );
}

/** CC-552 AC2: the calm "Saved" note after a save goes through. */
export function SavedNote({ show }: { show: boolean }) {
  return <p className="s58-saved" role="status">{show && <><Check size={16} aria-hidden="true" /> {SAVED_TEXT}</>}</p>;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-537: On call tonight                                                                                          */
/* ---------------------------------------------------------------------------------------------------------------- */

/** CC-537 AC1, AC4: on the circle's homes and Elder's. Role name only, and the one plain line. */
export function OnCallTonight({ big = false }: { big?: boolean }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const st = oc.tonightFor(state, me);
  if (!st) return null;
  const p = state.persona;
  return (
    <section className={`panel s58-tonight${big ? " big" : ""}`} aria-labelledby="s58-tonight-h">
      <h2 id="s58-tonight-h" className="s58-tonight-h"><MotionIcon icon={Moon} size={big ? 28 : 20} /> On call tonight</h2>
      <p className="s58-tonight-who">{st.kind === "set" ? (st.memberId === me ? "You" : st.role) : oc.nightWords(st)}</p>
      <p className="s58-not-emergency">{oc.NOT_EMERGENCY}</p>
      {p && p !== "elder" && <Link className="btn plain sm" to={`/app/${p}/on-call`}>See the on-call rota</Link>}
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-543, CC-544: while you're there                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

function CheckIn({ visit }: { visit: vt.MyVisit }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const mine = vt.bundled(state, me, visit.key);
  const [ticked, setTicked] = useState<string[]>([]);
  if (!mine.length || !vt.checkInOpen(state, visit)) return null;
  const save = () => {
    const done = ticked.filter((id) => mine.some((r) => r.id === id));
    actions.checkInVisitTasks(visit.key, done);
    const back = mine.length - done.length;
    toast(back ? `Saved. ${back} back on the board for someone else.` : "Saved. Thank you.");
    setTicked([]);
  };
  return (
    <form className="s58-checkin stack" style={gap("8px")} onSubmit={(e) => { e.preventDefault(); save(); }} aria-label={`Check in: ${visit.label}`}>
      <p className="s58-sub">Check in: tick what you did</p>
      <ul className="s58-ticks">
        {mine.map((r) => (
          <li key={r.id}>
            <label className="s58-tick"><input type="checkbox" checked={ticked.includes(r.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, r.id] : ticked.filter((x) => x !== r.id))} /> <span>{vt.dayTasks(state, me, visit).find((t) => t.r.id === r.id)?.title ?? "Task"}</span></label>
          </li>
        ))}
      </ul>
      <p className="tiny muted">Anything you don't tick goes back on the board for someone else.</p>
      <button type="submit" className="btn" style={{ alignSelf: "flex-start" }}>Save check-in</button>
    </form>
  );
}

/** CC-543: one visit with the tasks open that day. */
function VisitBlock({ visit }: { visit: vt.MyVisit }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const tasks = vt.dayTasks(state, me, visit);
  const adding = useRef<string | null>(null);
  useEffect(() => {
    const id = adding.current;
    if (!id) return;
    adding.current = null;
    const r = (state.help ?? []).find((x) => x.id === id);
    if (r?.status === "claimed" && r.claimedBy === me) toast("Added to your visit");
    else if (r?.status === "claimed") toast(`${oc.roleName(state, r.claimedBy)} already has this`);
  }, [state, me, toast]);
  return (
    <li className="panel s58-visit">
      <p className="s58-visit-h"><MotionIcon icon={CalendarHeart} size={20} /> {visit.label}</p>
      {/* Sprint 60, CC-557, CC-561: running late, how long I can stay, and arrived and left. */}
      <VisitTimes visit={visit} />
      <h3 className="s58-sub">{vt.WHILE_THERE}</h3>
      {vt.nothingOpen(tasks) && <p className="s58-calm" role="status">{vt.NOTHING_ELSE}</p>}
      {tasks.length > 0 && (
        <ul className="s58-tasks" aria-label={`${vt.WHILE_THERE}, ${fmtShortDay(visit.date)}`}>
          {tasks.map((t) => (
            <li key={t.r.id} className={`s58-task ${t.kind}`}>
              <span className="s58-task-title">{t.title}</span>
              {t.kind === "open" && <button type="button" className="btn sm" onClick={() => { adding.current = t.r.id; actions.addTaskToVisit(visit.key, t.r.id, t.r.rev); }}>Add to my visit</button>}
              {t.kind === "mine" && <span className="s58-tag">On your visit</span>}
              {t.kind === "taken" && <span className="s58-tag quiet">Taken by {t.byRole}</span>}
            </li>
          ))}
        </ul>
      )}
      <CheckIn visit={visit} />
    </li>
  );
}

/** CC-543, CC-544: every visit I have, with "While you're there". Nothing when I have no visits coming. */
export function WhileThere({ empty = false }: { empty?: boolean }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const visits = vt.myVisits(state, me);
  if (!visits.length) return empty ? <p className="panel s58-calm">No visits coming up. When you plan a visit or take one from the Help board, it shows here with the tasks that day.</p> : null;
  return (
    <section className="stack" style={gap("10px")} aria-labelledby="s58-there-h">
      <h2 id="s58-there-h" className="help-h"><MotionIcon icon={ClipboardCheck} size={20} /> Your visits</h2>
      <ul className="s58-list">{visits.map((v) => <VisitBlock key={v.key} visit={v} />)}</ul>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-547, CC-548: whose turn                                                                                       */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * CC-547: chips for whose turn it is, with the suggestion picked first. A pick Guardian makes is kept (CC-548), even
 * when the people who can see the task change, as long as the pick can still see it. `pick` is undefined until she
 * chooses, and null for "No one in particular".
 */
export function TurnPicker({ audience, pick: chosen, onPick }: { audience: string[]; pick: string | null | undefined; onPick: (id: string | null) => void }) {
  const { state } = useStore();
  const people = fair.turnPeopleFor(state, audience);
  const suggested = fair.suggestTurn(state, people.map((m) => m.id));
  const value = fair.effectiveTurn(state, audience, chosen);
  const pick = (id: string | null) => onPick(id);
  return (
    <fieldset className="s58-turn">
      <legend className="help-legend">Whose turn?</legend>
      <div className="s58-chips">
        {people.map((m) => (
          <label key={m.id} className={`s58-chip${value === m.id ? " on" : ""}`}>
            <input type="radio" name="s58-turn" checked={value === m.id} onChange={() => pick(m.id)} /> {m.id === GUARDIAN ? "Guardian (you)" : oc.ROLE_NAME[m.role]}
          </label>
        ))}
        <label className={`s58-chip${!value ? " on" : ""}`}><input type="radio" name="s58-turn" checked={!value} onChange={() => pick(null)} /> {fair.NO_ONE}</label>
      </div>
      <p className="tiny muted">{suggested ? fair.WHY : "Nobody to suggest right now."} You can pick someone else.</p>
    </fieldset>
  );
}

/** CC-547: on a request, who Guardian asked first. Only Guardian and the person picked see it. */
export function TurnLine({ turnOf }: { turnOf?: string }) {
  const { state } = useStore();
  const me = meId(state.persona);
  if (!fair.seesPick(state, me, turnOf)) return null;
  return <p className="tiny s58-turn-line">{turnOf === me && me !== GUARDIAN ? "Guardian thought it might be your turn. Anyone can still take it." : `Asked of ${turnOf === GUARDIAN ? "you" : oc.roleName(state, turnOf)} first. Anyone can still take it.`}</p>;
}

/** CC-548 AC2: in My settings. On unless the member turns it off. */
export function IncludeMeToggle() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = member(state, meId(state.persona));
  if (!me || me.role === "elder") return null;
  const on = !me.noSuggest;
  return (
    <section className="panel stack" style={gap("6px")} aria-labelledby="s58-incl-h">
      <h2 id="s58-incl-h" className="ct-h"><MotionIcon icon={Users} size={20} /> Taking turns</h2>
      <label className="list-row s58-row">
        <span className="grow">{fair.INCLUDE_ME}<span className="list-sub" style={{ display: "block" }}>When Guardian adds a task, you may be suggested if it looks like your turn. Nobody sees how many tasks anyone has done.</span></span>
        <Toggle checked={on} onChange={(v) => { actions.setIncludeInSuggestions(v); toast(v ? "You may be suggested for tasks" : "You won't be suggested for tasks"); }} label={fair.INCLUDE_ME} />
      </label>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-553: how loud alerts are                                                                                      */
/* ---------------------------------------------------------------------------------------------------------------- */

/** CC-553 AC1: the three choices, each with its one plain line. Used in the setup checklist and in Settings. */
export function AlertLevelChoices({ name, value, onPick }: { name: string; value: AlertLevel | null; onPick: (l: AlertLevel) => void }) {
  return (
    <div className="s58-levels" role="radiogroup" aria-label="How loud alerts are">
      {levels.LEVELS.map((l) => (
        <label key={l.key} className={`s58-level${value === l.key ? " on" : ""}`}>
          <input type="radio" name={name} checked={value === l.key} onChange={() => onPick(l.key)} />
          <span><b>{l.label}</b><span className="s58-level-line">{l.line}</span></span>
        </label>
      ))}
    </div>
  );
}

/** CC-553: the setup step itself, inside the checklist. Skipping picks Calm (AC3). */
export function AlertLevelStep() {
  const { actions } = useStore();
  const toast = useToast();
  return (
    <div className="s58-level-step stack" style={gap("8px")}>
      <AlertLevelChoices name="s58-setup-level" value={null} onPick={(l) => { actions.setAlertLevel(l); toast(`Alerts: ${levels.levelLabel(l)}`); }} />
      <p className="tiny muted">{levels.URGENT_LINE}</p>
      <button type="button" className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => { actions.skipAlertLevel(); toast("Skipped. Alerts are set to Calm."); }}>Skip for now</button>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-553, CC-539, CC-540: in Guardian's Settings                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

type Shown = null | "quiet" | "banner" | "device";

/** CC-539, CC-540: "Send me a test", on this device only. */
function TestAlert() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [shown, setShown] = useState<Shown>(null);
  // CC-539 AC2: worked out when Settings opens, so it shows on coming back after a test that wasn't seen.
  const [list, setList] = useState(() => levels.needsChecklist(state, me));
  const quiet = levels.quietNote(state);
  const send = () => {
    const N = typeof window !== "undefined" ? (window as Window & { Notification?: typeof Notification }).Notification : undefined;
    if (N && N.permission === "granted") {
      try {
        const n = new N(levels.TEST_TITLE, { body: levels.TEST_TEXT, tag: "circle-care-test" });
        n.onclick = () => actions.sawTestAlert();
        actions.sendTestAlert("device");
        setShown("device");
        return;
      } catch { /* some browsers only notify from a service worker: fall back to the banner */ }
    }
    actions.sendTestAlert("banner");
    setShown("banner");
  };
  const press = () => { if (quiet) setShown("quiet"); else send(); };
  return (
    <div className="s58-test stack" style={gap("8px")}>
      {list && (
        <div className="s58-checklist" role="status">
          <p><b>The test didn't show?</b> A few things to check:</p>
          <ul>{levels.CHECKLIST.map((c) => <li key={c}>{c}</li>)}</ul>
          <button type="button" className="btn plain sm" onClick={() => { actions.clearTestAlert(); setList(false); }}>Done checking</button>
        </div>
      )}
      {shown === "quiet" && quiet && (
        <div className="s58-quiet-note" role="status">
          <p>{quiet}</p>
          <div className="s58-row">
            <button type="button" className="btn sm" onClick={send}>Send anyway</button>
            <button type="button" className="btn plain sm" onClick={() => setShown(null)}>Not now</button>
          </div>
        </div>
      )}
      {shown === "banner" && (
        <div className="s58-test-banner" role="alert">
          <span className="s58-tag">{levels.TEST_TAG}</span>
          <p><b>{levels.TEST_TITLE}</b> {levels.TEST_TEXT}</p>
          <button type="button" className="btn sm secondary" onClick={() => { actions.sawTestAlert(); setShown(null); }}>I can see it</button>
        </div>
      )}
      {shown === "device" && (
        <div className="s58-quiet-note" role="status">
          <p>A test is on its way to this device, marked Test. Did it show?</p>
          <button type="button" className="btn sm secondary" onClick={() => { actions.sawTestAlert(); setShown(null); }}>Yes, I saw it</button>
        </div>
      )}
      {shown !== "quiet" && (
        <button type="button" className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={press}><BellRing size={18} aria-hidden="true" /> Send me a test</button>
      )}
      <p className="tiny muted">Only this device gets it. Nobody else in the circle is told.</p>
    </div>
  );
}

/** CC-553 AC2, CC-539, CC-540: "How loud alerts are" and the test, beside How we reach you. */
export function AlertLevelSettings() {
  const { state, actions } = useStore();
  const toast = useToast();
  const now = levels.levelNow(state);
  return (
    <section id="alert-level" className="panel stack" style={gap("10px")} aria-labelledby="s58-level-h">
      <h2 id="s58-level-h" className="ct-h"><MotionIcon icon={BellRing} size={20} /> How loud alerts are</h2>
      <AlertLevelChoices name="s58-settings-level" value={now} onPick={(l) => { actions.setAlertLevel(l); toast(`Alerts: ${levels.levelLabel(l)}`); }} />
      {!now && <p className="tiny muted">Your updates and quiet hours are set your own way below.</p>}
      <p className="tiny muted">{levels.URGENT_LINE}</p>
      <TestAlert />
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-555, CC-556: holiday invite card and the holiday plan                                                         */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The full address of an in-app path, for copying. The app runs under a hash, as everywhere in the demo. */
const fullLink = (path: string) => (typeof window === "undefined" ? path : `${window.location.origin}${window.location.pathname}#${path}`);

/** CC-555: "Make an invite card" on Guardian's visit plan. */
export function HolidayInviteCard() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [open, setOpen] = useState(false);
  const people = hi.inviteePeople(state).filter((m) => hi.inviteStatus(state, m.id) !== "expired");
  const [to, setTo] = useState(people[0]?.id ?? "");
  const [copied, setCopied] = useState("");
  if (me !== GUARDIAN) return null;
  const days = hi.cardDays(state, me);
  const openDays = days.filter((d) => d.open);
  const copy = async () => {
    if (!to) return;
    const link = fullLink(hi.invitePath(to));
    actions.copyHolidayLink(to);
    try { await navigator.clipboard?.writeText(link); } catch { /* the link shows below to copy by hand */ }
    setCopied(link);
    toast("Link copied. Share it yourself.");
  };
  return (
    <>
      <button type="button" className="btn secondary" onClick={() => setOpen(true)}><Gift size={18} aria-hidden="true" /> Make an invite card</button>
      {open && (
        <Sheet title="Holiday invite card" onClose={() => { setOpen(false); setCopied(""); }}>
          <div className="stack" style={gap("12px")}>
            <article className="s58-card" aria-label="Invite card">
              <p className="s58-card-h"><MotionIcon icon={Gift} size={22} /> Holidays with Elder</p>
              {openDays.length ? (
                <ul className="s58-card-days" aria-label="Open holiday days">
                  {openDays.map((d) => <li key={d.date}><b>{fmtShortDay(d.date)}</b> <span>{d.name}</span> <span className="s58-tag">Open</span></li>)}
                </ul>
              ) : <p className="s58-calm">{hi.NO_OPEN_DAYS}</p>}
              {days.some((d) => !d.open) && (
                <ul className="s58-card-days" aria-label="Holiday days with someone">
                  {days.filter((d) => !d.open).map((d) => <li key={d.date}><b>{fmtShortDay(d.date)}</b> <span>{d.name}</span> <span className="s58-tag quiet">{d.roles.join(" and ")} visiting</span></li>)}
                </ul>
              )}
            </article>
            {people.length ? (
              <label className="field"><span>Who is the link for?</span>
                <select className="input" value={to} onChange={(e) => { setTo(e.target.value); setCopied(""); }}>
                  {people.map((m) => <option key={m.id} value={m.id}>{oc.ROLE_NAME[m.role]}{m.status === "pending" ? " (invited)" : ""}</option>)}
                </select>
              </label>
            ) : <p className="small muted">Invite a family member from Circle first. Their invite link can then open this plan.</p>}
            <button type="button" className="btn" style={{ alignSelf: "flex-start" }} disabled={!to} onClick={copy}><Copy size={18} aria-hidden="true" /> Copy link</button>
            {copied && <p className="s58-link" role="status"><span className="tiny muted">Copied:</span> <span className="s58-link-text">{copied}</span></p>}
            <p className="tiny muted">{hi.NOTHING_SENT} The link uses their circle invite, so it stops working if the invite expires or is reset.</p>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** CC-556 AC1: opened from a holiday invite link, the plan starts with the open days marked. */
export function HolidayPlanHead() {
  const { state } = useStore();
  const [params] = useSearchParams();
  const me = meId(state.persona);
  if (params.get("plan") !== "holiday") return null;
  const days = hi.openDays(state, me);
  return (
    <section className="panel s58-holiday" aria-labelledby="s58-holiday-h">
      <h2 id="s58-holiday-h" className="s58-sub"><MotionIcon icon={Gift} size={20} /> Holiday visit plan</h2>
      {days.length ? (
        <ul className="s58-card-days" aria-label="Open holiday days">
          {days.map((d) => <li key={d.date}><b>{fmtShortDay(d.date)}</b> <span>{d.name}</span> <span className="s58-tag">Open</span></li>)}
        </ul>
      ) : <p className="s58-calm">{hi.NO_OPEN_DAYS}</p>}
      <p className="tiny muted">Open means nobody is with Elder that day yet. Plan a visit below if one suits you.</p>
    </section>
  );
}
