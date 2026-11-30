// Sprint 29 "Noticed a Change" screens (CC-257 – CC-263): the hand-off step, Family member's note after his own visit, the
// last hand-off's change at the top for the next caregiver, Guardian's plain counts on Health, "Ask at the visit",
// Settled, Elder's choice of who sees them in her Privacy Center, and her own "Notes about me" page.

import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, NotebookPen, Volume2 } from "lucide-react";
import { useStore } from "../data/store";
import { can } from "../data/policy";
import { meId, nameOf } from "../data/selectors";
import { phiHint } from "../data/everyday";
import {
  CHANGE_AREAS, FOOTER, NOTE_MAX, NOT_SHARING, WHY_MAX, alreadyAsked, areaLabel, canSeeChanges, canSettle, changeCandidates,
  changeCounts, changeLine, changePeople, changeNotesFor, changeProblem, changeTag, emptyLine, handoffChange, myChangeNotes,
  names, rangeOf, settledFor, settledLine, visitsToNote, type ChangeInput, type ChangeRange,
} from "../data/changeNotes";
import { canSeeQuestions } from "../data/visitQuestions";
import { ELDER, GUARDIAN } from "../data/demo";
import type { ChangeArea, ChangeNote, HelpRequest, State } from "../data/types";
import { Avatar, Segmented, Toggle, useSpeech, useToast } from "./ui";
import { HealthHint } from "./chat";
import { fmtShortDay, fmtTime } from "../lib/time";
import "./sprint29.css";

/** CC-258: "Guardian, Family member and Caregiver during shifts": who reads a change note right now, besides Elder. */
export function whoSeesChanges(s: State) {
  return names(changePeople(s).map((id) => {
    const m = s.members.find((x) => x.id === id);
    return m?.role === "pro" ? `${m.short} during shifts` : nameOf(s, id);
  }));
}

/** What a hand-off or a family visit records: Nothing new, or a change with its areas and a short note. */
export type ChangeDraft = { mode: "nothing" | "change"; areas: ChangeArea[]; note: string };
export const emptyDraft = (): ChangeDraft => ({ mode: "nothing", areas: [], note: "" });
export const toInput = (d: ChangeDraft): ChangeInput => (d.mode === "nothing" ? { nothingNew: true, areas: [] } : { areas: d.areas, note: d.note });

/**
 * CC-257: "Nothing new" or "Noticed a change", then the areas and a short note. The areas are everyday words, never a
 * diagnosis (criterion 5). Used at the hand-off and after Family member's own visit, so both note a change the same way.
 */
export function ChangeStep({ value, onChange, id }: { value: ChangeDraft; onChange: (d: ChangeDraft) => void; id: string }) {
  const { state } = useStore();
  const toggle = (a: ChangeArea) => onChange({ ...value, areas: value.areas.includes(a) ? value.areas.filter((x) => x !== a) : [...value.areas, a] });
  return (
    <div className="stack change-step" style={{ "--gap": "10px" } as CSSProperties}>
      <Segmented label="Did you notice a change in Elder?" value={value.mode} onChange={(mode) => onChange({ ...value, mode })} options={[{ value: "nothing", label: "Nothing new" }, { value: "change", label: "Noticed a change" }]} />
      {value.mode === "change" && (
        <>
          <div className="change-areas" role="group" aria-labelledby={`${id}-areas`}>
            <span id={`${id}-areas`} className="label">What did you notice?</span>
            <div className="row wrap" style={{ "--gap": "8px" } as CSSProperties}>
              {CHANGE_AREAS.map((a) => (
                <button key={a.key} type="button" className="change-area" aria-pressed={value.areas.includes(a.key)} onClick={() => toggle(a.key)}>{a.label}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor={`${id}-note`}>A short note {value.areas.includes("other") ? "" : "(optional)"}</label>
            <textarea id={`${id}-note`} className="input" maxLength={NOTE_MAX} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} placeholder="What you saw, in a sentence. Leave out medicines and conditions." />
            <span className="tiny">{value.note.trim().length} of {NOTE_MAX}</span>
          </div>
        </>
      )}
      <p className="tiny">Elder chooses who sees these. Right now: {whoSeesChanges(state) || "only Elder"}. Nobody gets an alert.</p>
    </div>
  );
}

/** CC-257 criterion 4: the health-detail hint before saving a note that names a medicine or condition. */
export function useChangeHint() {
  const { state } = useStore();
  const [hint, setHint] = useState<{ text: string; spotted: string[]; go: () => void } | null>(null);
  /** Runs `go` now, or after the hint when the note looks like a health detail. */
  const check = (d: ChangeDraft, go: () => void) => {
    const text = d.mode === "change" ? d.note.trim() : "";
    const spotted = text ? phiHint(state, text) : [];
    if (spotted.length) setHint({ text, spotted, go });
    else go();
  };
  const sheet = hint && (
    <HealthHint text={hint.text} spotted={hint.spotted} canNote={false} onNote={() => undefined} onSend={() => { const g = hint.go; setHint(null); g(); }} onEdit={() => setHint(null)}
      sendLabel="Save anyway" intro="Change notes are read by the people Elder picks. A medicine or condition is safer on Elder's record, where her sharing choices decide who sees it." noNoteText="Edit the note to leave the health detail out, or save it anyway." />
  );
  return { check, sheet };
}

/** CC-257 criterion 3: the change from the last hand-off, at the top, for a caregiver who may read it. */
export function HandoffChange({ handoffId, visitId }: { handoffId: string; visitId?: string }) {
  const { state, me } = useStore();
  const n = handoffChange(state, me, handoffId, visitId);
  if (!n) return null;
  return (
    <div className={`change-top ${n.nothingNew ? "calm" : ""}`} role="note" aria-label="Noticed at this hand-off">
      <Eye size={18} aria-hidden="true" style={{ flex: "none" }} />
      <span className="grow">
        <b>{changeLine(n)}</b>
        {n.note && <span style={{ display: "block" }}>“{n.note}”</span>}
        {changeTag(n) && <span className="tiny" style={{ display: "block" }}>{changeTag(n)}</span>}
      </span>
    </div>
  );
}

/** CC-257 criterion 6: Family member, after his own visit, says Nothing new or notes a change, the same way as at a hand-off. */
export function FamilyVisitChanges() {
  const { state, me } = useStore();
  const visits = visitsToNote(state, me);
  if (!visits.length) return null;
  return <>{visits.map((r) => <VisitChange key={r.id} r={r} />)}</>;
}

function VisitChange({ r }: { r: HelpRequest }) {
  const { actions } = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState<ChangeDraft>(emptyDraft());
  const [error, setError] = useState("");
  const { check, sheet } = useChangeHint();
  const day = fmtShortDay(r.date);
  const save = () => {
    const input = toInput(draft);
    const problem = changeProblem(input);
    if (problem) { setError(problem); return; }
    check(draft, () => { actions.noteChangeAfterVisit(r.id, input); toast(draft.mode === "nothing" ? "Saved: nothing new" : "Change noted"); });
  };
  const id = `vc-${r.id}`;
  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby={`${id}-h`}>
      <div className="row"><NotebookPen size={22} color="var(--blue)" style={{ flex: "none" }} /><h2 id={`${id}-h`} className="t-sm grow" style={{ margin: 0 }}>After your visit on {day}</h2></div>
      <p className="small muted" style={{ margin: 0 }}>Did you notice a change in Elder? It helps Guardian see small changes early.</p>
      <ChangeStep id={id} value={draft} onChange={(d) => { setDraft(d); setError(""); }} />
      {error && <p className="small help-warn" role="alert">{error}</p>}
      <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={save}>Save</button>
      {sheet}
    </section>
  );
}

/** A person's own notes from the last 2 weeks, with Settled (CC-261: only Guardian or the writer). */
export function MyChangeNotes() {
  const { state, me } = useStore();
  const { from } = rangeOf(state, 14);
  const mine = myChangeNotes(state, me).filter((n) => !n.nothingNew && n.date >= from);
  if (!canSeeChanges(state, me) || !mine.length) return null;
  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="my-changes-h">
      <h2 id="my-changes-h" className="t-sm" style={{ margin: 0 }}>Your change notes</h2>
      <ul className="change-notes">{mine.map((n) => <NoteRow key={n.id} n={n} />)}</ul>
      <p className="tiny">Mark one settled when it's no longer a change. Elder chooses who sees these: {whoSeesChanges(state) || "only Elder"}.</p>
    </section>
  );
}

/** One note: when, who, what, the note, and Settled for Guardian or the writer. */
function NoteRow({ n }: { n: ChangeNote }) {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("");
  const settle = canSettle(state, me, n);
  return (
    <li className="change-note">
      <span className="list-sub">{fmtShortDay(n.date)} · {n.by === me ? "You" : nameOf(state, n.by)}{changeTag(n) ? ` · ${changeTag(n)}` : ""}</span>
      <b>{n.areas.map(areaLabel).join(", ") || "Nothing new"}</b>
      {n.note && <span>“{n.note}”</span>}
      {n.settledAt && <span className="small muted">{settledLine(state, n)}</span>}
      {settle && !open && <button type="button" className="btn sm secondary" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>Settled</button>}
      {settle && open && (
        <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-label="Mark settled">
          <div className="field">
            <label htmlFor={`why-${n.id}`}>Why it's settled (optional)</label>
            <input id={`why-${n.id}`} className="input" maxLength={WHY_MAX} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Back to her usual self" />
          </div>
          <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
            <button type="button" className="btn sm" onClick={() => { actions.settleChange(n.id, why); setOpen(false); toast("Marked settled"); }}>Mark settled</button>
            <button type="button" className="btn sm plain" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * CC-259 – CC-261: "Changes noticed" on Guardian's Health page. Plain counts per area and who noted them, this week or
 * the last 2 weeks. No scores, trend words, arrows or alarm colours, and nothing here alerts anyone. Guardian can take a
 * count to the next visit and mark notes settled.
 */
export function ChangesNoticed() {
  const { state, actions, me } = useStore();
  const toast = useToast();
  const [days, setDays] = useState<ChangeRange>(7);
  const counts = changeCounts(state, me, days);
  const isGuardian = me === GUARDIAN;
  if (!counts) {
    // Criterion 4. Anyone else Elder hasn't added sees nothing at all (CC-258 criterion 2).
    if (!isGuardian) return null;
    return (
      <section className="panel stack changes-noticed" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="changes-h">
        <h2 id="changes-h" className="section-title" style={{ margin: 0 }}>Changes noticed</h2>
        <p className="muted" style={{ margin: 0 }}>{NOT_SHARING}</p>
      </section>
    );
  }
  const { from } = rangeOf(state, days);
  const notes = changeNotesFor(state, me).filter((n) => !n.nothingNew && !n.settledAt && n.date >= from);
  const settled = settledFor(state, me);
  const canAsk = canSeeQuestions(state, me) && can(state, me, "write", "questions");
  return (
    <section className="panel stack changes-noticed" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="changes-h">
      <div className="row between wrap">
        <h2 id="changes-h" className="section-title" style={{ margin: 0 }}>Changes noticed</h2>
        <Segmented label="Changes noticed: how far back" value={String(days) as "7" | "14"} onChange={(v) => setDays(Number(v) as ChangeRange)} options={[{ value: "7", label: "This week" }, { value: "14", label: "Last 2 weeks" }]} />
      </div>
      {counts.length === 0 ? <p className="muted" style={{ margin: 0 }}>{emptyLine(days)}</p> : (
        <ul className="change-counts">
          {counts.map((c) => {
            const asked = alreadyAsked(state, me, c);
            return (
              <li key={c.area}>
                <span className="grow">
                  <b style={{ display: "block" }}>{c.line}</b>
                  <span className="small muted">{c.byLine}</span>
                </span>
                {canAsk && (asked
                  ? <span className="small muted">On the visit list</span>
                  : <button type="button" className="btn sm secondary" aria-label={`Ask at the visit about ${c.label.toLowerCase()}`} onClick={() => { actions.askChangeAtVisit(c.area, days); toast("Added to the questions for the next visit"); }}>Ask at the visit</button>)}
              </li>
            );
          })}
        </ul>
      )}
      {canAsk && counts.length > 0 && <p className="tiny" style={{ margin: 0 }}>Ask at the visit puts the count on the shared question list. Everyone who sees Elder's visit questions sees it, and Elder can hide it.</p>}
      {notes.length > 0 && (
        <details className="change-details">
          <summary>See the notes ({notes.length})</summary>
          <ul className="change-notes">{notes.map((n) => <NoteRow key={n.id} n={n} />)}</ul>
        </details>
      )}
      {settled.length > 0 && (
        <details className="change-details">
          <summary>Settled ({settled.length})</summary>
          <ul className="change-notes">{settled.map((n) => <NoteRow key={n.id} n={n} />)}</ul>
          <p className="tiny">Settled notes leave the counts, and are removed 90 days after they were settled.</p>
        </details>
      )}
      <p className="tiny" style={{ margin: 0 }}>{FOOTER}</p>
    </section>
  );
}

/** CC-258: Elder picks who sees change notes about her, in her Privacy Center. Everyone else sees who she picked. */
export function PrivacyChanges() {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  const people = changePeople(state);
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-changes">
      <div className="row">
        <Eye size={30} color="var(--blue)" style={{ flex: "none" }} />
        <div className="grow">
          <b id="pc-changes">{isElder ? "Changes people notice about me" : "Changes people notice about Elder"}</b>
          <p className="muted small">When a caregiver or family member notices a change in {isElder ? "your" : "her"} eating, sleep, getting around, mood or memory. Only the people {isElder ? "you pick" : "Elder picks"} see them, and caregivers only during their shifts. Pausing sharing pauses these too, for Guardian as well.</p>
        </div>
      </div>
      <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-labelledby="pc-changes-who">
        <b id="pc-changes-who" className="small">Who sees change notes</b>
        {changeCandidates(state).map((m) => {
          const on = people.includes(m.id);
          return (
            <div key={m.id} className="row">
              <Avatar m={m} size={30} />
              <span className="grow">{m.short} <span className="tiny">{m.role === "pro" ? "Paid caregiver, during shifts" : m.relation}</span></span>
              {isElder
                ? <Toggle checked={on} onChange={(v) => { actions.setChangeNotesTo(v ? [...people, m.id] : people.filter((x) => x !== m.id)); toast(v ? `${m.short} will see change notes` : `${m.short} won't see change notes`); }} label={`${m.short} sees change notes`} />
                : <span className={`badge ${on ? "green" : ""}`}>{on ? "Sees them" : "Doesn't"}</span>}
            </div>
          );
        })}
        <p className="tiny">{isElder ? "Guardian is told when you change this." : "Only Elder can change this. You're told when she does."}</p>
      </div>
      {isElder && <Link to="/app/elder/change-notes" className="btn secondary" style={{ alignSelf: "flex-start" }}>Notes about me</Link>}
    </section>
  );
}

/** CC-258 criterion 3: Elder reads every note about her, in large text, and can have it read aloud. */
export function ElderChangeNotesPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const { supported, speak } = useSpeech();
  const me = meId(state.persona);
  const notes = me === ELDER ? changeNotesFor(state, ELDER) : [];
  useEffect(() => { actions.logView("change notes about her"); }, [actions]);
  const say = (n: ChangeNote) => `${nameOf(state, n.by)}, ${fmtShortDay(n.date)}. ${changeLine(n)}.${n.note ? ` ${n.note}` : ""}${n.settledAt ? ` ${settledLine(state, n)}.` : ""}`;
  return (
    <div className="page stack elder-changes" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder")}><ArrowLeft /> Home</button>
      <h1 style={{ fontSize: "1.8em" }}>Notes about me</h1>
      <p className="muted">What your caregivers and family noticed, and when. You choose who sees these in <Link to="/app/elder/privacy">My privacy</Link>. Right now: {whoSeesChanges(state) || "nobody but you"}.</p>
      {supported && notes.length > 0 && <button className="btn lg secondary" style={{ alignSelf: "flex-start" }} onClick={() => speak(notes.map(say).join(" "))}><Volume2 size={24} /> Read them all to me</button>}
      {notes.length === 0 && <section className="panel"><p style={{ margin: 0 }}>Nobody has noted a change yet.</p></section>}
      {notes.map((n) => (
        <article key={n.id} className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby={`en-${n.id}`}>
          <div className="row">
            <h2 id={`en-${n.id}`} className="grow" style={{ fontSize: "1.1em", margin: 0 }}>{nameOf(state, n.by)} · {fmtShortDay(n.date)}</h2>
            {supported && <button className="btn secondary" style={{ width: 48, height: 48, padding: 0 }} aria-label="Read this to me" onClick={() => speak(say(n))}><Volume2 size={24} /></button>}
          </div>
          <p className="elder-change-line">{changeLine(n)}</p>
          {n.note && <p style={{ margin: 0 }}>“{n.note}”</p>}
          {n.settledAt && <p className="muted" style={{ margin: 0 }}>{settledLine(state, n)}</p>}
          {changeTag(n) && <p className="tiny" style={{ margin: 0 }}>{changeTag(n)} · {fmtTime(n.at)}</p>}
        </article>
      ))}
    </div>
  );
}
