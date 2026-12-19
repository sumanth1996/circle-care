// Sprint 59: small pieces that sit on existing screens. "Gone quiet" and a friendly hello on the care circle (CC-545,
// CC-546), the caregiver's next-shift preview switch there and the card on Today (CC-237), and a record's Corrected
// mark, Elder's statement and "Ask for a correction" (CC-351). Every rule lives in the data modules; these only show
// what they allow and call the actions.

import { Link } from "react-router-dom";
import { FilePen, HandHeart, Sunset } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member } from "../data/selectors";
import { can } from "../data/policy";
import * as q from "../data/quietMembers";
import * as sp from "../data/shiftPreview";
import * as cr from "../data/corrections";
import type { CorrectionKind } from "../data/types";
import { MotionIcon, Toggle, useToast } from "./ui";

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-545, CC-546: gone quiet, and a friendly hello                                                                 */
/* ---------------------------------------------------------------------------------------------------------------- */

/** On Guardian's care circle, under a member who has gone quiet. Nothing for anyone else, and no detail of activity. */
export function QuietMark({ memberId }: { memberId: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  if (!q.isGoneQuiet(state, me, memberId)) return null;
  const again = q.helloAgainDay(state, memberId);
  const ok = q.canHello(state, me, memberId);
  const name = member(state, memberId)?.short ?? "them";
  return (
    <div className="s59-quiet" role="group" aria-label={`${q.GONE_QUIET}: ${name}`}>
      <span className="s59-tag quiet">{q.GONE_QUIET}</span>
      <p className="small s59-quiet-line">{q.QUIET_LINE}</p>
      <button type="button" className="btn sm secondary" disabled={!ok} onClick={() => { actions.sendHello(memberId); toast("Hello sent. Only they see it, in the app."); }}>
        <HandHeart size={16} aria-hidden="true" /> {q.SEND_HELLO}
      </button>
      {again && <p className="tiny muted">Hello sent. You can send another on {again}.</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-237: the next-shift preview                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

/** In a caregiver's access settings on the care circle. Guardian only; on unless she turns it off. */
export function PreviewSwitch({ memberId }: { memberId: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const m = member(state, memberId);
  if (!m || m.role !== "pro" || m.status !== "active" || !can(state, me, "write", "shiftPreview")) return null;
  const on = sp.previewOn(state, memberId);
  return (
    <div className="s59-access" role="group" aria-label={`Access settings: ${m.short}`}>
      <label className="list-row s59-row">
        <span className="grow">Next-shift preview<span className="list-sub" style={{ display: "block" }}>From 5 PM the evening before, tomorrow's task names and times. Nothing else.</span></span>
        <Toggle checked={on} onChange={(v) => { actions.setShiftPreview(memberId, v); toast(v ? "Next-shift preview is on" : "Next-shift preview is off"); }} label="Next-shift preview" />
      </label>
    </div>
  );
}

/** CC-237 AC1: on the caregiver's Today, from 5 PM the evening before a shift. Counts only; the list is one tap away. */
export function NextShiftCard() {
  const { state } = useStore();
  const me = meId(state.persona);
  const p = sp.previewFor(state, me);
  if (!p) return null;
  const n = p.tasks.length;
  return (
    <section className="panel s59-next" aria-labelledby="s59-next-h">
      <h2 id="s59-next-h" className="s59-next-h"><MotionIcon icon={Sunset} size={20} /> {sp.PREVIEW_TITLE}</h2>
      <p className="s59-next-line">{sp.previewSpan(p)} · {n} {n === 1 ? "task" : "tasks"}</p>
      <Link className="btn plain sm" to="/app/caregiver/next-shift">See tomorrow's tasks</Link>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-351: a record's corrections                                                                                   */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * CC-351 AC2, AC3: on a record, each correction with who and when, the original words kept visible, and Elder's own
 * statement. With `ask`, Elder (or Guardian with her) also gets "Ask for a correction". `only` shows one request.
 */
export function CorrectionMarks({ kind, itemId, ask = false, only }: { kind: CorrectionKind; itemId: string; ask?: boolean; only?: string }) {
  const { state } = useStore();
  const me = meId(state.persona);
  const marks = cr.marksOn(state, me, kind, itemId).filter((r) => !only || r.id === only);
  const mayAsk = ask && cr.canAsk(state, me, kind, itemId);
  const p = state.persona;
  if (!marks.length && !mayAsk) return null;
  return (
    <div className="s59-marks">
      {marks.map((r) => (
        <div key={r.id} className="s59-mark">
          {r.status === "accepted" && (
            <>
              <p className="s59-mark-h"><span className="s59-tag">{cr.CORRECTED}</span> <span className="small">{cr.correctedLine(state, me, r).replace(`${cr.CORRECTED} `, "")}</span></p>
              <p className="small s59-original"><b>Original:</b> <span className="s59-was">{r.before || "Nothing written"}</span></p>
            </>
          )}
          {r.statement && <p className="small s59-statement"><b>{r.statement.by === me ? "Your statement" : "Elder's statement"}:</b> {r.statement.text}</p>}
        </div>
      ))}
      {mayAsk && p && <Link className="btn plain sm s59-ask" to={`/app/${p}/corrections?ask=${kind}:${itemId}`}><FilePen size={16} aria-hidden="true" /> {cr.ASK}</Link>}
    </div>
  );
}
