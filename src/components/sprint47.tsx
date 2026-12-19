// Sprint 47: Thanks, Previews and a Steadier Site. The screens for say thanks (CC-386), My thanks (CC-387), visit
// check-ins (CC-364, CC-365), help profiles (CC-391), coordination time (CC-367), the disclosure log (CC-352), the
// pharmacy picker (CC-107), the two-step offer (CC-379) and "See what they see" (CC-383, CC-385). Every rule lives in
// the data modules; these screens only show what the rules allow and call the store's actions.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Check, ClipboardCheck, Clock, Eye, EyeOff, Gift, HandHeart, Heart, KeyRound, Lock, Phone, Pill, Printer,
  Search, Share2, ShieldCheck, Undo2, Users, X,
} from "lucide-react";
import { useStore } from "../data/store";
import { member, meId, nameOf, todayOf } from "../data/selectors";
import { can, roleOf, type Resource } from "../data/policy";
import type { CheckinItem, CheckinItemKey, CoordKind, DisclosureKind, DisclosureRecipient, HelpSkill, Medication, Member, VisitCheckin } from "../data/types";
import * as thanks from "../data/thanks";
import * as vc from "../data/visitCheckins";
import * as hp from "../data/helpProfile";
import * as coord from "../data/coordinationTime";
import * as disc from "../data/disclosures";
import * as ph from "../data/pharmacies";
import * as twoStep from "../data/twoStepOffer";
import { phiHint } from "../data/everyday";
import { HELP_KINDS } from "../data/help";
import { PREVIEW_ONLY } from "../lib/previewFlag";
import { fmtShortDay, fmtTime } from "../lib/time";
import { Avatar, EmptyState, IconTile, MotionIcon, Sheet, Toggle, useToast } from "./ui";

const ROLE_LABEL: Record<Member["role"], string> = { elder: "Elder", guardian: "Guardian", family: "Family member", pro: "Caregiver" };
import { TrendCards } from "./s54Widgets"; // Sprint 54, CC-366
import { StopSharingButton, StoppedList } from "./sprint49"; // Sprint 49, CC-384
import { CorrectionMarks } from "./s59Widgets"; // Sprint 59, CC-351

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

function PageHead({ kicker, title, back }: { kicker: string; title: string; back?: boolean }) {
  const nav = useNavigate();
  return (
    <>
      {back && <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>}
      <div className="page-head"><div><p className="page-kicker">{kicker}</p><h1>{title}</h1></div></div>
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-386: Say thanks                                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * The Say thanks button on a finished help request or care task. Elder and Guardian see it; once they've sent a note
 * it reads Thanked and can't send again. Everyone else sees only a small Thanked mark, never the note.
 */
export function SayThanks({ kind, refId }: { kind: thanks.ThanksKind; refId: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [open, setOpen] = useState(false);
  const helper = thanks.helperOf(state, kind, refId);
  const role = roleOf(state, me);
  const sender = role === "elder" || role === "guardian";
  const mine = (state.thanks ?? []).some((t) => t.kind === kind && t.ref === refId && t.from === me);
  const thanked = thanks.isThanked(state, kind, refId);
  if (!helper) return null;
  if (sender && helper !== me) {
    if (mine) return <button type="button" className="btn sm secondary ty-done" disabled aria-label={`${thanks.THANKED}. You already sent a note`}><Check size={15} aria-hidden="true" /> {thanks.THANKED}</button>;
    return (
      <>
        <button type="button" className="btn sm ty-btn" onClick={() => setOpen(true)}><MotionIcon icon={HandHeart} size={16} /> Say thanks</button>
        {open && (
          <ThanksSheet helper={nameOf(state, helper)} onClose={() => setOpen(false)} onSend={(note) => {
            actions.sendThanks(kind, refId, note);
            setOpen(false);
            toast(`Thanks sent. Only ${nameOf(state, helper)} sees your note`);
          }} />
        )}
      </>
    );
  }
  return thanked ? <span className="badge green ty-mark"><Heart size={12} aria-hidden="true" /> {thanks.THANKED}</span> : null;
}

function ThanksSheet({ helper, onClose, onSend }: { helper: string; onClose: () => void; onSend: (note: string) => void }) {
  const { state } = useStore();
  const [pick, setPick] = useState<number | null>(0);
  const [own, setOwn] = useState("");
  const note = pick === null ? own : thanks.READY_NOTES[pick];
  const problem = thanks.thanksProblem(note);
  const spotted = pick === null ? phiHint(state, own) : [];
  return (
    <Sheet title={`Say thanks to ${helper}`} onClose={onClose}>
      <form className="stack ty-sheet" style={gap("14px")} onSubmit={(e) => { e.preventDefault(); if (!problem) onSend(note); }}>
        <fieldset className="ty-notes">
          <legend className="small muted">Pick a note or write your own. Only {helper} sees it.</legend>
          {thanks.READY_NOTES.map((n, i) => (
            <label key={n} className={`ty-note${pick === i ? " on" : ""}`}>
              <input type="radio" name="ty-note" checked={pick === i} onChange={() => setPick(i)} />
              <span>{n}</span>
            </label>
          ))}
          <label className={`ty-note${pick === null ? " on" : ""}`}>
            <input type="radio" name="ty-note" checked={pick === null} onChange={() => setPick(null)} />
            <span>My own words</span>
          </label>
        </fieldset>
        {pick === null && (
          <div className="field">
            <label htmlFor="ty-own">Your note</label>
            <textarea id="ty-own" className="input" rows={3} maxLength={thanks.THANKS_MAX} value={own} onChange={(e) => setOwn(e.target.value)} aria-describedby="ty-count" autoFocus />
            <span id="ty-count" className="tiny" aria-live="polite">{own.length} of {thanks.THANKS_MAX} characters</span>
          </div>
        )}
        {spotted.length > 0 && <p className="small ty-hint" role="note">This mentions {spotted.join(", ")}. A thank-you note is best kept to thanks, since health details belong on Elder's record.</p>}
        <button className="btn lg block" disabled={!!problem}><Gift size={18} aria-hidden="true" /> Send thanks</button>
      </form>
    </Sheet>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-387: My thanks                                                                                                */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The helper's private shelf. Only the notes sent to whoever is signed in; nobody else ever sees it. */
export function MyThanksPage() {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const list = thanks.myThanks(state, me);
  const unseen = list.some((t) => !t.seenAt);
  useEffect(() => { if (unseen) actions.seeThanks(); }, [unseen, actions]);
  return (
    <div className="page narrow stack ty-page" style={gap("18px")}>
      <PageHead kicker="Just for you" title={thanks.MY_THANKS_TITLE} />
      {list.length === 0 ? (
        <EmptyState icon={Gift} text={thanks.MY_THANKS_EMPTY} tone="var(--pink, #FF6482)" />
      ) : (
        <ol className="ty-shelf" aria-label="Thank-you notes, newest first">
          {list.map((t) => (
            <li key={t.id} className="panel ty-card">
              <IconTile icon={Heart} color="var(--pink, #FF6482)" size={40} />
              <div className="grow">
                <p className="ty-quote">{t.note}</p>
                <p className="tiny">From {nameOf(state, t.from)} · {fmtShortDay(t.at)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="tiny center"><Lock size={12} aria-hidden="true" /> Only you can see this shelf. It isn't on your profile.</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-364, CC-365: Visit check-ins                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

const visitOf = (s: ReturnType<typeof useStore>["state"], id: string) => (s.familyVisits ?? []).find((v) => v.id === id);

/** /visit-checkins for every role. Visitors fill a check-in after a visit; Elder decides who else sees each one. */
export function VisitCheckinsPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const isElder = state.persona === "elder";
  const writes = can(state, me, "write", "visitCheckins");
  const toFill = writes ? vc.visitsToCheckIn(state, me) : [];
  const readable = vc.checkinsFor(state, me);
  const waiting = isElder ? readable.filter((c) => !c.decision) : [];
  const rest = isElder ? readable.filter((c) => !!c.decision) : readable;
  return (
    <div className={`page narrow stack vc-page${isElder ? " vc-elder" : ""}`} style={gap("20px")}>
      {isElder && <Link to="/app/elder" className="btn ghost notes-back"><ArrowLeft /> Home</Link>}
      <PageHead kicker="After a visit" title={isElder ? "Notes from visits" : "Visit check-ins"} />
      {!isElder && <p className="muted vc-lede">What you noticed at Elder's home, in a few taps. Only Elder sees it until she decides who else does.</p>}
      {/* Sprint 54, CC-366: something visitors noticed a few times lately. */}
      {!isElder && <TrendCards />}

      {toFill.length > 0 && (
        <section className="stack" style={gap("12px")} aria-labelledby="vc-fill">
          <h2 id="vc-fill" className="section-title">Check in after your visit</h2>
          {toFill.map((v) => <CheckinForm key={v.id} visitId={v.id} label={`${fmtShortDay(v.date)}, ${fmtTime(v.start)} to ${fmtTime(v.end)}`} />)}
        </section>
      )}

      {isElder && (
        <section className="stack" style={gap("14px")} aria-labelledby="vc-decide">
          <h2 id="vc-decide" className="section-title">Waiting for your choice</h2>
          {waiting.length === 0 ? <p className="vc-none">Nothing waiting. New visit notes show here first, just for you.</p> : waiting.map((c) => <CheckinCard key={c.id} c={c} />)}
        </section>
      )}

      <section className="stack" style={gap("12px")} aria-labelledby="vc-read">
        <h2 id="vc-read" className="section-title">{isElder ? "Already decided" : "Notes you can read"}</h2>
        {rest.length === 0
          ? <EmptyState icon={ClipboardCheck} text={isElder ? "Notes you've shared or kept private show here." : "Your check-ins, and any Elder shares with you, show here."} className="flat" />
          : rest.map((c) => <CheckinCard key={c.id} c={c} />)}
      </section>

      {isElder && (
        <p className="tiny"><ShieldCheck size={13} aria-hidden="true" /> If you don't choose within {vc.DECIDE_DAYS} days, a note stays private and you get one reminder.</p>
      )}
    </div>
  );
}

function CheckinForm({ visitId, label }: { visitId: string; label: string }) {
  const { state, actions } = useStore();
  const last = vc.lastAnswers(state, meId(state.persona)); // Sprint 53, CC-474
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Partial<Record<CheckinItemKey, CheckinItem>>>({});
  const problem = vc.checkinProblem(items);
  const set = (k: CheckinItemKey, patch: Partial<CheckinItem>) => setItems((cur) => ({ ...cur, [k]: { status: "fine", ...cur[k], ...patch } }));
  if (!open) {
    return (
      <div className="panel vc-due">
        <IconTile icon={ClipboardCheck} color="var(--green)" size={40} />
        <span className="grow"><b>Your visit</b><span className="list-sub" style={{ display: "block" }}>{label}</span></span>
        <button type="button" className="btn sm" onClick={() => setOpen(true)}>Check in</button>
      </div>
    );
  }
  return (
    <form className="panel stack vc-form" style={gap("14px")} onSubmit={(e) => { e.preventDefault(); if (!problem) { actions.addCheckin(visitId, items); toast("Saved. Only Elder sees it until she decides"); } }} aria-label={`Check-in for your visit, ${label}`}>
      <p className="small muted">Every item is optional. Answer what you noticed.</p>
      {/* Sprint 53, CC-474: copy the answers from your last check-in. Notes stay empty, and you can change each one. */}
      {last && <button type="button" className="btn plain sm vc-same" onClick={() => { setItems(last); toast("Filled in from your last visit. Notes start empty"); }}>Same as last visit</button>}
      {vc.CHECKIN_ITEMS.map(({ key, label: l, hint }) => {
        const cur = items[key];
        return (
          <fieldset key={key} className="vc-item">
            <legend><b>{l}</b> <span className="tiny">{hint}</span></legend>
            <div className="vc-choice" role="group" aria-label={l}>
              <button type="button" aria-pressed={cur?.status === "fine"} onClick={() => set(key, { status: "fine" })}><Check size={16} aria-hidden="true" /> {vc.FINE}</button>
              <button type="button" aria-pressed={cur?.status === "noticed"} onClick={() => set(key, { status: "noticed" })}><Eye size={16} aria-hidden="true" /> {vc.NOTICED}</button>
              {cur && <button type="button" className="vc-clear" onClick={() => setItems((c) => { const n = { ...c }; delete n[key]; return n; })} aria-label={`Clear ${l}`}><X size={14} aria-hidden="true" /></button>}
            </div>
            {cur && (
              <label className="field vc-note"><span className="tiny">A note (optional)</span>
                <input className="input" maxLength={vc.NOTE_MAX} value={cur.note ?? ""} onChange={(e) => set(key, { note: e.target.value })} />
              </label>
            )}
          </fieldset>
        );
      })}
      {problem && Object.keys(items).length > 0 && <p className="small" role="alert">{problem}</p>}
      <div className="row wrap" style={gap("8px")}>
        <button className="btn" disabled={!!problem}><Lock size={16} aria-hidden="true" /> Save for Elder</button>
        <button type="button" className="btn plain" onClick={() => { setOpen(false); setItems({}); }}>Not now</button>
      </div>
      <p className="tiny">{vc.NOT_SHARED_YET}.</p>
    </form>
  );
}

function CheckinCard({ c }: { c: VisitCheckin }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  const [pickPeople, setPickPeople] = useState(false);
  const v = visitOf(state, c.visitId);
  useEffect(() => { actions.viewCheckin(c.id); }, [actions, c.id]);
  const items = vc.CHECKIN_ITEMS.filter(({ key }) => c.items[key]);
  const noticed = items.filter(({ key }) => c.items[key]?.status === "noticed").length;
  const decide = (d: "guardian" | "people" | "private", people?: string[]) => {
    actions.decideCheckin(c.id, d, people);
    toast(d === "private" ? "Kept private" : d === "guardian" ? "Shared with Guardian" : "Shared");
  };
  const lastViews = c.views.slice(-3).reverse();
  return (
    <article className={`panel stack vc-card${!c.decision ? " is-new" : ""}`} style={gap("12px")} aria-label={`Visit note from ${nameOf(state, c.by)}`}>
      <div className="row" style={gap("12px")}>
        <Avatar m={member(state, c.by)} size={isElder ? 52 : 40} />
        <div className="grow">
          <b className="vc-who">{nameOf(state, c.by)}'s visit</b>
          <span className="list-sub" style={{ display: "block" }}>{v ? fmtShortDay(v.date) : fmtShortDay(c.at)} · {noticed ? `${noticed} thing${noticed === 1 ? "" : "s"} noticed` : "All fine"}</span>
        </div>
        {!isElder && <span className={`badge ${c.decision && c.decision !== "private" ? "green" : ""}`}>{vc.sharedLabel(state, c)}</span>}
      </div>
      <ul className="vc-items">
        {items.map(({ key, label }) => {
          const it = c.items[key]!;
          return (
            <li key={key} className={it.status}>
              <span className="vc-dot" aria-hidden="true">{it.status === "fine" ? <Check size={14} /> : <Eye size={14} />}</span>
              <span><b>{label}</b>: {it.status === "fine" ? vc.FINE : vc.NOTICED}{it.note ? <span className="vc-it-note">. {it.note}</span> : null}</span>
            </li>
          );
        })}
      </ul>
      {/* Sprint 59, CC-351: a correction keeps the original visible, with who and when; Elder can ask for one. */}
      <CorrectionMarks kind="checkin" itemId={c.id} ask />
      {isElder && (
        <>
          {c.decision && <p className="vc-state">{vc.sharedLabel(state, c)}</p>}
          <div className="vc-decide" role="group" aria-label="Who else sees this note">
            <button type="button" className="btn lg" onClick={() => decide("guardian")}><ShieldCheck size={20} aria-hidden="true" /> {vc.SHARE_GUARDIAN}</button>
            <button type="button" className="btn lg secondary" onClick={() => setPickPeople(true)}><Users size={20} aria-hidden="true" /> {vc.SHARE_PEOPLE}</button>
            <button type="button" className="btn lg plain" onClick={() => decide("private")}><Lock size={20} aria-hidden="true" /> {vc.KEEP_PRIVATE}</button>
          </div>
          {lastViews.length > 0 && <p className="tiny">Seen by {lastViews.map((x) => `${nameOf(state, x.by)} at ${fmtTime(new Date(x.at))}`).join(", ")}.</p>}
        </>
      )}
      {pickPeople && <PeoplePicker exclude={c.by} onClose={() => setPickPeople(false)} onPick={(ids) => { setPickPeople(false); decide("people", ids); }} />}
    </article>
  );
}

function PeoplePicker({ exclude, onClose, onPick }: { exclude: string; onClose: () => void; onPick: (ids: string[]) => void }) {
  const { state } = useStore();
  const people = state.members.filter((m) => m.status === "active" && m.role !== "elder" && m.id !== exclude && !m.textOnly);
  const [on, setOn] = useState<string[]>([]);
  return (
    <Sheet title="Share this note with…" onClose={onClose}>
      <div className="stack big-targets" style={gap("10px")}>
        {people.map((m) => (
          <label key={m.id} className="list-row vc-person">
            <Avatar m={m} size={40} />
            <span className="grow">{m.short} <span className="tiny">{m.relation.split(" · ")[0]}</span></span>
            <input type="checkbox" checked={on.includes(m.id)} onChange={(e) => setOn((cur) => e.target.checked ? [...cur, m.id] : cur.filter((x) => x !== m.id))} />
          </label>
        ))}
        <button type="button" className="btn lg block" disabled={!on.length} onClick={() => onPick(on)}>Share with {on.length || "no one yet"}</button>
      </div>
    </Sheet>
  );
}

/** A card on Elder's home while a visit note waits for her. */
export function ElderCheckinsCard() {
  const { state } = useStore();
  const n = vc.checkinsToDecide(state).length;
  if (!n) return null;
  return (
    <Link to="/app/elder/visit-checkins" className="panel vc-home">
      <IconTile icon={ClipboardCheck} color="var(--elder)" size={48} />
      <span className="grow"><b>{n === 1 ? "A note from a visit" : `${n} notes from visits`}</b><span style={{ display: "block" }}>Only you can see {n === 1 ? "it" : "them"}. Choose who else does.</span></span>
    </Link>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-391: What I can help with                                                                                     */
/* ---------------------------------------------------------------------------------------------------------------- */

/** One member's skills and usual free times, for the circle list and profiles. */
export function HelpProfileLine({ memberId }: { memberId: string }) {
  const { state } = useStore();
  const p = hp.profileOf(state, memberId);
  return (
    <p className="small hp-line">
      <b>Can help with:</b> {hp.skillsLabel(p)}{p?.free.length ? <> · <b>Usually free:</b> {hp.freeLabel(p)}</> : null}
    </p>
  );
}

/** /profile: my own help profile, and everyone else's. The thanks shelf is never shown here. */
export function HelpProfilePage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const canEdit = can(state, me, "write", "helpProfile");
  const saved = hp.profileOf(state, me);
  const [skills, setSkills] = useState<HelpSkill[]>(saved?.skills ?? []);
  const [free, setFree] = useState<string[]>(saved?.free ?? []);
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const others = state.members.filter((m) => m.status === "active" && m.id !== me && m.role !== "elder");
  return (
    <div className="page narrow stack hp-page" style={gap("20px")}>
      {state.persona === "elder" && <Link to="/app/elder" className="btn ghost notes-back"><ArrowLeft /> Home</Link>}
      <PageHead kicker="The circle" title={canEdit ? "My profile" : "Who can help with what"} />
      {canEdit && (
        <form className="panel stack" style={gap("16px")} onSubmit={(e) => { e.preventDefault(); actions.saveHelpProfile(skills, free); toast(skills.length || free.length ? "Saved. The circle can see it" : `Cleared. It shows ${hp.NOT_SET}`); }} aria-labelledby="hp-mine">
          <div className="row" style={gap("12px")}><Avatar m={member(state, me)} size={44} /><div><b id="hp-mine">What I can help with</b><p className="tiny" style={{ margin: 0 }}>Now: {hp.skillsLabel(saved)}</p></div></div>
          <fieldset className="hp-skills">
            <legend className="small muted">Tick what you can do</legend>
            {hp.SKILLS.map((x) => (
              <label key={x.key} className={`hp-chip${skills.includes(x.key) ? " on" : ""}`}>
                <input type="checkbox" checked={skills.includes(x.key)} onChange={() => setSkills(flip(skills, x.key))} />{x.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="hp-free">
            <legend className="small muted">When you're usually free</legend>
            <table className="hp-grid">
              <thead><tr><th scope="col"><span className="sr-only">Day</span></th>{hp.PARTS.map((p) => <th key={p.key} scope="col">{p.label}</th>)}</tr></thead>
              <tbody>
                {hp.DAYS.map((d) => (
                  <tr key={d.key}>
                    <th scope="row">{d.short}</th>
                    {hp.PARTS.map((p) => {
                      const k = `${d.key}-${p.key}`;
                      return <td key={k}><input type="checkbox" aria-label={`${d.label} ${p.label.toLowerCase()}`} checked={free.includes(k)} onChange={() => setFree(flip(free, k))} /></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </fieldset>
          <div className="row wrap" style={gap("8px")}>
            <button className="btn">Save</button>
            {(skills.length > 0 || free.length > 0) && <button type="button" className="btn plain" onClick={() => { setSkills([]); setFree([]); }}>Clear my choices</button>}
          </div>
          <p className="tiny">Saving tells no one. People in the circle see it when they look.</p>
        </form>
      )}
      <section className="stack" style={gap("10px")} aria-labelledby="hp-circle">
        <h2 id="hp-circle" className="section-title">In the circle</h2>
        <div className="list">
          {others.map((m) => (
            <div key={m.id} className="list-row" style={{ alignItems: "flex-start" }}>
              <Avatar m={m} size={40} />
              <div className="grow"><span className="list-title">{m.short}</span><span className="tiny"> {ROLE_LABEL[m.role]}</span><HelpProfileLine memberId={m.id} /></div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-367: I spent time on this, and My week                                                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

/** One tap to note time spent on a care task or a call, with Undo for 10 seconds. Guardian and family only. */
export function SpentTime({ source }: { source: { kind: "task" | "call"; id: string } }) {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CoordKind>(source.kind === "call" ? "calls" : "other");
  const [undo, setUndo] = useState<{ minutes: number; since: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!can(state, me, "write", "coordTime")) return null;
  const log = (minutes: number) => {
    actions.logTime(minutes, kind, source);
    setOpen(false);
    setUndo({ minutes, since: Date.now() });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setUndo(null), coord.UNDO_MS);
  };
  const doUndo = () => {
    const mine = coord.myWeek(state, me).filter((e) => e.source.id === source.id).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (mine) actions.undoTime(mine.id);
    window.clearTimeout(timer.current);
    setUndo(null);
  };
  if (undo) {
    return (
      <div className="ct-undo" role="status">
        <span>Noted {coord.minutesLabel(undo.minutes)}.</span>
        <button type="button" className="btn sm secondary" onClick={doUndo}><Undo2 size={15} aria-hidden="true" /> Undo</button>
      </div>
    );
  }
  if (!open) return <button type="button" className="btn sm plain ct-btn" onClick={() => setOpen(true)}><MotionIcon icon={Clock} size={15} /> {coord.SPENT_BUTTON}</button>;
  return (
    <div className="ct-pick panel flat stack" style={gap("10px")} role="group" aria-label={coord.SPENT_BUTTON}>
      <div className="vc-choice" role="group" aria-label="Kind of work">
        {coord.KINDS.map((k) => <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>{k.label}</button>)}
      </div>
      <div className="row wrap" style={gap("8px")}>
        {coord.MINUTES.map((m) => <button key={m} type="button" className="btn sm secondary" onClick={() => log(m)}>{coord.minutesLabel(m)}</button>)}
        <button type="button" className="btn sm plain" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

/** /my-week: my own minutes this week, by kind of work. Nobody else's. */
export function MyWeekPage() {
  const { state } = useStore();
  const me = meId(state.persona);
  const { byKind, total } = coord.myWeekTotals(state, me);
  const max = Math.max(1, ...coord.KINDS.map((k) => byKind[k.key] ?? 0));
  return (
    <div className="page narrow stack ct-page" style={gap("18px")}>
      <PageHead kicker="Since Monday" title="My week" />
      <section className="panel stack" style={gap("14px")} aria-labelledby="ct-total">
        <div className="row" style={gap("12px")}><IconTile icon={Clock} color="var(--guard)" size={44} /><div><p className="tiny" style={{ margin: 0 }}>Time on coordination</p><b id="ct-total" className="t-md">{total ? coord.minutesLabel(total) : "Nothing yet"}</b></div></div>
        {total > 0 ? (
          <ul className="ct-bars">
            {coord.KINDS.map((k) => {
              const n = byKind[k.key] ?? 0;
              return (
                <li key={k.key}>
                  <span className="ct-k">{k.label}</span>
                  <span className="ct-bar" aria-hidden="true"><span style={{ width: `${(n / max) * 100}%` }} /></span>
                  <span className="ct-n">{n ? coord.minutesLabel(n) : "None"}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted small">Tap "{coord.SPENT_BUTTON}" on a care task or a call log entry, and it adds up here.</p>
        )}
      </section>
      <p className="tiny center"><Lock size={12} aria-hidden="true" /> Only you see your entries. {roleOf(state, me) === "guardian" ? "Your weekly total shows on your load board." : "Guardian sees each person's weekly total, never single entries."}</p>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-352: Who received my information                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

/** "Who is it for?" before a copy leaves: a download, or the emergency card printed or shared. */
export function RecipientField({ value, onChange }: { value: DisclosureRecipient; onChange: (r: DisclosureRecipient) => void }) {
  return (
    <div className="field">
      <label htmlFor="dc-who">Who is it for?</label>
      <select id="dc-who" className="input" value={value} onChange={(e) => onChange(e.target.value as DisclosureRecipient)}>
        {disc.RECIPIENTS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
      </select>
      <span className="tiny">It goes in the list of copies that left Circle Care, which only Elder sees.</span>
    </div>
  );
}

/** The emergency card's Print and Share, each asking who it's for first. */
export function CardCopyButtons() {
  const { actions } = useStore();
  const toast = useToast();
  const [kind, setKind] = useState<DisclosureKind | null>(null);
  const [who, setWho] = useState<DisclosureRecipient>("responders");
  const go = () => {
    if (!kind) return;
    actions.recordDisclosure(kind, who);
    setKind(null);
    if (kind === "card-print") window.setTimeout(() => window.print(), 50);
    else toast("Card ready to share. In this demo nothing is sent");
  };
  return (
    <>
      <button className="btn secondary sm" onClick={() => setKind("card-print")}><Printer size={16} aria-hidden="true" /> Print</button>
      <button className="btn secondary sm" onClick={() => setKind("card-share")}><Share2 size={16} aria-hidden="true" /> Share</button>
      {kind && (
        <Sheet title={kind === "card-print" ? "Print the emergency card" : "Share the emergency card"} onClose={() => setKind(null)}>
          <div className="stack" style={gap("14px")}>
            <RecipientField value={who} onChange={setWho} />
            <button className="btn lg block" onClick={go}>{kind === "card-print" ? <><Printer size={18} aria-hidden="true" /> Print</> : <><Share2 size={18} aria-hidden="true" /> Share</>}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Privacy Center: See what they see, visit notes and the disclosure log                                            */
/* ---------------------------------------------------------------------------------------------------------------- */

export function PrivacySprint47() {
  const { state, actions } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const isElder = state.persona === "elder";
  const me = meId(state.persona);
  const people = state.members.filter((m) => m.status === "active" && m.role !== "elder" && !m.textOnly);
  const legal = !!state.settings.checkinsToLegalGuardian;
  const log = isElder ? disc.disclosureLog(state, me) : [];
  return (
    <>
      {/* CC-383 AC4: Elder only. */}
      {isElder && (
        <section className="panel stack pv-pick" style={gap("12px")} aria-labelledby="pc-preview">
          <div className="row"><IconTile icon={Eye} color="var(--elder)" size={40} /><div className="grow"><b id="pc-preview">See what they see</b><p className="muted small">Look at Circle Care the way one person in your circle sees it today. Nothing changes and nobody is told.</p></div></div>
          <div className="list flat">
            {people.map((m) => (
              <div key={m.id} className="list-row">
                <Avatar m={m} size={36} />
                <span className="grow">{m.short} <span className="tiny">{ROLE_LABEL[m.role]}</span></span>
                <button type="button" className="btn sm secondary" onClick={() => nav(`/app/elder/preview/${m.id}`)} aria-label={`See what they see, ${m.short}`}><Eye size={15} aria-hidden="true" /> See what they see</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CC-365: whether a legal guardian reads visit notes after Elder has seen them. */}
      <section className="panel stack" style={gap("12px")} aria-labelledby="pc-vc">
        <div className="row">
          <ClipboardCheck size={30} color="var(--green)" style={{ flex: "none" }} aria-hidden="true" />
          <div className="grow"><b id="pc-vc">Visit notes and {isElder ? "your" : "her"} legal guardian</b><p className="muted small">Notes people leave after visiting go to {isElder ? "you" : "Elder"} first. {legal ? `Guardian, as ${isElder ? "your" : "her"} legal guardian, can read them after ${isElder ? "you have" : "she has"}, unless one is kept private.` : `Guardian reads one only if ${isElder ? "you share" : "she shares"} it.`}</p></div>
          {isElder ? <Toggle checked={legal} onChange={(v) => { actions.setCheckinsToLegalGuardian(v); toast(v ? "Guardian can read visit notes after you" : "Visit notes go only where you share them"); }} label="Guardian reads visit notes after me" /> : <span className={`badge ${legal ? "green" : ""}`}>{legal ? "After Elder" : "Only if shared"}</span>}
        </div>
      </section>

      {/* CC-352: Elder only. */}
      {isElder && (
        <section className="stack" style={gap("10px")} aria-labelledby="pc-dc">
          <h2 id="pc-dc" className="section-title">Who received my information</h2>
          <p className="small muted" style={{ margin: 0 }}>{disc.LOG_TITLE}, newest first.</p>
          {log.length === 0 ? (
            <EmptyState icon={ShieldCheck} text={disc.LOG_EMPTY} className="flat" tone="var(--green)" />
          ) : (
            <ol className="list dc-log">
              {log.map((d) => (
                <li key={d.id} className="list-row">
                  <span className="grow"><b>{fmtShortDay(d.at)}</b> · {nameOf(state, d.by)} {d.reason.charAt(0).toLowerCase() + d.reason.slice(1)}, {disc.recipientLabel(d.recipient).charAt(0).toLowerCase() + disc.recipientLabel(d.recipient).slice(1)}.</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-383, CC-385: Previewing as a member                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

type S = ReturnType<typeof useStore>["state"];
interface PreviewSection { res: Resource; title: string; kind: string; action: string; items?: (s: S, who: string) => string[] }
const PREVIEW_SECTIONS: PreviewSection[] = [
  { res: "meds", title: "Medicines", kind: "medicines", action: "Mark a dose given", items: (s) => s.meds.filter((m) => !m.paused).map((m) => `${m.name} ${m.strength}`) },
  { res: "tasks", title: "Today's care tasks", kind: "care tasks", action: "Mark a task done", items: (s) => s.tasks.slice(0, 5).map((t) => `${t.title} at ${fmtTime(t.time)}`) },
  { res: "appointments", title: "Appointments", kind: "appointments", action: "Add a question", items: (s) => s.appointments.filter((a) => !a.elderPrivate && a.status === "scheduled" && a.date >= todayOf(s)).slice(0, 3).map((a) => `Appointment on ${fmtShortDay(a.date)}`) },
  { res: "notes", title: "Notes", kind: "notes", action: "Add a note", items: (s) => [`${s.notes.length} notes`] },
  { res: "chat", title: "Family chat", kind: "the family chat", action: "Send a message" },
  { res: "help", title: "Help board", kind: "help requests", action: "Take a request", items: (s) => s.help.filter((h) => h.status === "open").slice(0, 3).map((h) => `${HELP_KINDS.find((k) => k.key === h.kind)?.label ?? h.title ?? "Help"} on ${fmtShortDay(h.date)}`) },
  { res: "schedule", title: "Shift schedule", kind: "the shift schedule", action: "Swap a shift" },
  { res: "vitals", title: "Health readings", kind: "health readings", action: "Add a reading" },
  { res: "wellbeing", title: "Daily check-ins", kind: "daily check-ins", action: "Reply" },
  { res: "docs", title: "Documents", kind: "documents", action: "Upload a document" },
  { res: "calls", title: "Call log", kind: "the call log", action: "Log a call" },
  { res: "aboutMe", title: "What matters to me", kind: "what matters to me", action: "Suggest an edit" },
  { res: "visitCheckins", title: "Visit notes", kind: "visit notes", action: "Check in after a visit", items: (s, who) => vc.checkinsFor(s, who).map((c) => `Note from ${nameOf(s, c.by)}'s visit`) },
  // Sprint 49: the contacts book (CC-407) and medicine history (CC-419).
  { res: "contacts", title: "Care team contacts", kind: "care team contacts", action: "Call a contact" },
  { res: "medHistory", title: "Medicine history", kind: "medicine history", action: "Record a change" },
  { res: "emergencyCard", title: "Emergency card", kind: "the emergency card", action: "Suggest a change" },
  { res: "sos", title: "SOS alerts", kind: "SOS alerts", action: "Respond to an SOS" },
];

/** /app/elder/preview/:memberId. A read-only view of what one member sees, under a banner; every action is refused. */
export function PreviewPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const { memberId = "" } = useParams();
  const who = member(state, memberId);
  const ok = state.persona === "elder" && !!who && who.role !== "elder";
  useEffect(() => {
    if (!ok) return;
    actions.openPreview(memberId);
    return () => actions.closePreview();
  }, [ok, memberId, actions]);
  const exit = () => nav("/app/elder/privacy");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[aria-modal='true']")) nav("/app/elder/privacy"); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav]);
  const sections = useMemo(() => (ok ? PREVIEW_SECTIONS.filter((x) => can(state, memberId, "read", x.res) && (x.res !== "visitCheckins" || vc.checkinsFor(state, memberId).length > 0)) : []), [ok, state, memberId]);
  if (!ok) return <Navigate to="/app/elder/privacy" replace />;
  const notShared = PREVIEW_SECTIONS.filter((x) => !sections.includes(x)).map((x) => x.kind);
  const refuse = () => {
    // CC-385 AC1: any change goes through the store, which refuses it while previewing and logs the refusal.
    actions.denied("a change while previewing");
    toast(`${PREVIEW_ONLY} and ${who.short} wasn't notified.`);
  };
  return (
    <div className="pv-page">
      <div className="pv-banner" role="region" aria-label="Preview">
        <Eye size={20} aria-hidden="true" />
        <b className="grow">Previewing as {ROLE_LABEL[who.role]} ({who.short})</b>
        <button type="button" className="btn sm pv-exit" onClick={exit}><X size={16} aria-hidden="true" /> Exit preview</button>
      </div>
      <div className="page narrow stack" style={gap("16px")}>
        <p className="muted pv-lede">This is what {who.short} can see today. It's read only: nothing you tap here is saved or sent.</p>
        {sections.map((x) => {
          const list = x.items?.(state, memberId) ?? [];
          return (
            <section key={x.res} className="panel stack pv-sec" style={gap("8px")} aria-label={x.title}>
              <div className="row between wrap"><b>{x.title}</b><span className="row" style={gap("6px")}><StopSharingButton memberId={memberId} resource={x.res} title={x.title} /><button type="button" className="btn sm secondary" onClick={refuse}>{x.action}</button></span></div>
              {list.length > 0 && <ul className="pv-items">{list.map((l) => <li key={l}>{l}</li>)}</ul>}
            </section>
          );
        })}
        {/* CC-384: what she's stopped sharing with this person, with Share again. */}
        <StoppedList memberId={memberId} titleOf={(r) => PREVIEW_SECTIONS.find((x) => x.res === r)?.title ?? r} />
        {notShared.length > 0 && (
          <p className="panel flat pv-not"><EyeOff size={16} aria-hidden="true" /> <span><b>Not shared with {who.short}:</b> {notShared.join(", ")}.</span></p>
        )}
        <button type="button" className="btn lg block plain" onClick={exit}><ArrowLeft size={18} aria-hidden="true" /> Back to the Privacy Center</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-107: A medicine's pharmacy                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The pharmacy line on a medicine card, with Link or Change. */
export function PharmacyLine({ med, canEdit }: { med: Medication; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const p = med.pharmacyLink;
  return (
    <div className="ph-line">
      <MotionIcon icon={Pill} size={16} color="var(--blue)" />
      {p ? (
        <span className="grow small"><b>{p.name}</b>{p.address ? `, ${p.address}` : ""} · <a href={ph.telOf(p.phone)} aria-label={`Call ${p.name}, ${p.phone}`}>{p.phone}</a></span>
      ) : (
        <span className="grow small muted">No pharmacy linked</span>
      )}
      {canEdit && <button type="button" className="btn sm plain" onClick={() => setOpen(true)} aria-label={`${p ? "Change" : "Link a"} pharmacy for ${med.name}`}>{p ? "Change" : "Link a pharmacy"}</button>}
      {open && <PharmacySheet med={med} onClose={() => setOpen(false)} />}
    </div>
  );
}

function PharmacySheet({ med, onClose }: { med: Medication; onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [manual, setManual] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const results = ph.searchPharmacies(q);
  const searched = q.trim().length >= ph.SEARCH_MIN;
  const problem = ph.manualProblem(name, phone);
  return (
    <Sheet title={`Pharmacy for ${med.name}`} onClose={onClose}>
      <div className="stack" style={gap("14px")}>
        {!manual ? (
          <>
            <div className="field">
              <label htmlFor="ph-q">Search by name or street</label>
              <div className="ph-search"><Search size={16} aria-hidden="true" /><input id="ph-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Harbor or Market St" autoFocus aria-describedby="ph-count" /></div>
              <span id="ph-count" className="tiny" aria-live="polite">{searched ? `${results.length} found in the demo directory` : `Type at least ${ph.SEARCH_MIN} letters`}</span>
            </div>
            {searched && results.length > 0 && (
              <ul className="list ph-results" aria-label="Pharmacies found">
                {results.map((r) => (
                  <li key={r.id}>
                    <button type="button" className="list-row ph-result" onClick={() => { actions.setPharmacy(med.id, { id: r.id }); toast(`${r.name} linked to ${med.name}`); onClose(); }}>
                      <span className="grow"><b>{r.name}</b><span className="list-sub" style={{ display: "block" }}>{r.address} · {r.phone}</span></span>
                      <span className="btn sm secondary" aria-hidden="true">Pick</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searched && results.length === 0 && <p className="small" role="status">No pharmacy matches "{q.trim()}".</p>}
            <button type="button" className="btn plain" onClick={() => { setManual(true); setName(q.trim()); }}>Type a pharmacy by hand</button>
          </>
        ) : (
          <form className="stack" style={gap("12px")} onSubmit={(e) => { e.preventDefault(); if (!problem) { actions.setPharmacy(med.id, { name, phone }); toast(`${name.trim()} linked to ${med.name}`); onClose(); } }}>
            <div className="field"><label htmlFor="ph-n">Pharmacy name</label><input id="ph-n" className="input" maxLength={ph.NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="field"><label htmlFor="ph-p">Phone</label><input id="ph-p" className="input" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            {(name || phone) && problem && <p className="small" role="alert">{problem}</p>}
            <button className="btn lg block" disabled={!!problem}>Save pharmacy</button>
            <button type="button" className="btn plain" onClick={() => setManual(false)}>Back to search</button>
          </form>
        )}
        {med.pharmacyLink && <button type="button" className="btn plain danger-soft" onClick={() => { actions.clearPharmacy(med.id); toast("Pharmacy removed"); onClose(); }}>Remove the pharmacy</button>}
      </div>
    </Sheet>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-379: Two-step sign-in offer on Elder's home                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

export function ElderTwoStepCard() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [step, setStep] = useState<"off" | "setup" | "codes">("off");
  const [code, setCode] = useState("");
  if (!twoStep.showOffer(state) && step === "off") return null;
  return (
    <>
      {twoStep.showOffer(state) && (
        <section className="panel ts-card" aria-labelledby="ts-title">
          <IconTile icon={KeyRound} color="var(--elder)" size={52} />
          <div className="stack" style={gap("10px")}>
            <h2 id="ts-title" className="ts-title">{twoStep.OFFER_TITLE}</h2>
            <p className="ts-text">{twoStep.OFFER_TEXT}</p>
            <div className="row wrap" style={gap("10px")}>
              <button type="button" className="btn lg" onClick={() => setStep("setup")}>Turn on</button>
              <button type="button" className="btn lg plain" onClick={() => { actions.snoozeTwoStep(); toast("We'll ask again in a week"); }}>Not now</button>
            </div>
          </div>
        </section>
      )}
      {step === "setup" && (
        <Sheet title="Set up two-step sign-in" onClose={() => setStep("off")}>
          <form className="stack" style={gap("14px")} onSubmit={(e) => { e.preventDefault(); if (/^\d{6}$/.test(code)) { actions.turnOnTwoStep(); setStep("codes"); } }}>
            <p>Open your authenticator app, add an account, and type this key. This is a demo key; any six digits work below.</p>
            <p className="ts-key" aria-label={`Setup key ${twoStep.DEMO_KEY}`}>{twoStep.DEMO_KEY}</p>
            <div className="field"><label htmlFor="ts-code">The 6-digit code it shows</label><input id="ts-code" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
            <button className="btn lg block" disabled={!/^\d{6}$/.test(code)}>Turn on</button>
          </form>
        </Sheet>
      )}
      {step === "codes" && (
        <Sheet title="Your recovery codes" onClose={() => setStep("off")}>
          <div className="stack" style={gap("14px")}>
            <p>Two-step sign-in is on. Keep these codes somewhere safe. Each one gets you in once if your phone is lost.</p>
            <ul className="ts-codes">{twoStep.DEMO_CODES.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
            <button type="button" className="btn lg block" onClick={() => setStep("off")}>I've kept them safe</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** A small "Call" link for a pharmacy phone, used elsewhere. */
export function CallLink({ phone, children }: { phone: string; children: ReactNode }) {
  return <a className="btn sm secondary" href={ph.telOf(phone)}><Phone size={14} aria-hidden="true" /> {children}</a>;
}

/** Today's line on a care task's page: who did it, Say thanks (CC-386) and I spent time on this (CC-367). */
export function TaskToday({ taskId }: { taskId: string }) {
  const { state } = useStore();
  const ref = thanks.taskRef(taskId, todayOf(state));
  const by = thanks.helperOf(state, "task", ref);
  const me = meId(state.persona);
  const logs = can(state, me, "write", "coordTime");
  if (!by && !logs) return null;
  return (
    <section className="panel stack task-today" style={gap("10px")} aria-labelledby="task-today-h">
      <h2 id="task-today-h" className="notes-h" style={{ margin: 0 }}>Today</h2>
      {by ? (
        <div className="row wrap" style={gap("10px")}>
          <Check size={18} color="var(--green)" aria-hidden="true" />
          <span className="grow small">Done by {nameOf(state, by)}</span>
          <SayThanks kind="task" refId={ref} />
        </div>
      ) : <p className="muted small" style={{ margin: 0 }}>Not done yet today.</p>}
      <SpentTime source={{ kind: "task", id: taskId }} />
    </section>
  );
}

/** CC-391: on Elder's home, once anyone has said what they can help with. */
export function ElderHelpersLink() {
  const { state } = useStore();
  const any = (state.helpProfiles ?? []).some((p) => p.skills.length || p.free.length);
  if (!any) return null;
  return (
    <Link to="/app/elder/helpers" className="panel vc-home hp-home">
      <IconTile icon={Users} color="var(--elder)" size={48} />
      <span className="grow"><b>Who can help with what</b><span style={{ display: "block" }}>Rides, meals, errands and when people are free.</span></span>
    </Link>
  );
}
