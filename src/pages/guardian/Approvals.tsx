import { useEffect, useState } from "react";
import { Check, X, Pill, UserPlus, Repeat, MessageCircleQuestion, CircleCheck } from "lucide-react";
import { useStore } from "../../data/store";
import { member, nameOf, clock } from "../../data/selectors";
import { Avatar, EmptyState, IconTile, useToast } from "../../components/ui";
import { emptyCopy } from "../../components/emptyCopy";
import { relative, fmtShortDay } from "../../lib/time";
import type { Approval } from "../../data/types";
import { shiftBlock } from "../../data/credentials"; // Sprint 41, CC-171
import "../../components/sprint41-guardian.css";
import { HoursFromCaregiver } from "../../components/hours"; // Sprint 41, CC-152

const icons = { "med-change": Pill, member: UserPlus, "shift-swap": Repeat };

/** CC-64 approve or decline change requests; the elder is notified of every decision. */
export default function Approvals() {
  const { state, actions } = useStore();
  const pending = state.approvals.filter((a) => a.status === "pending").sort((a, b) => b.at.localeCompare(a.at));
  const done = state.approvals.filter((a) => a.status !== "pending").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
  const questions = state.approvals.filter((a) => a.elderQuestion);

  useEffect(() => { actions.logView("approval requests"); }, [actions]);

  return (
    <div className="page narrow stack">
      <div className="page-head"><div><p className="page-kicker">Decisions</p><h1>Approvals</h1></div></div>

      {questions.length > 0 && (
        <section className="panel stack" style={{ "--gap": "8px", background: "var(--elder-soft)", boxShadow: "none" } as React.CSSProperties}>
          <div className="row"><MessageCircleQuestion color="var(--elder)" aria-hidden="true" /><b>Elder has a question</b></div>
          {questions.map((a) => <p key={a.id}><b>About “{a.title}”:</b> {a.elderQuestion}</p>)}
          <a className="btn sm" style={{ alignSelf: "flex-start", background: "var(--elder)" }} href={`tel:${member(state, state.elderId)?.phone.replace(/[^+\d]/g, "")}`}>Call Elder</a>
        </section>
      )}

      <section className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
        <h2 className="section-title">Waiting for you</h2>
        {/* CC-336: requests come from Caregiver and Family member, so the empty state has no button, only who sends them. */}
        {pending.length === 0 && <EmptyState icon={CircleCheck} {...emptyCopy("approvals", false)} />}
        {pending.map((a) => <Pending key={a.id} a={a} />)}
      </section>

      {/* Sprint 41, CC-152: weeks of hours caregivers sent, read only. Nothing to approve here (that's CC-153). */}
      <HoursFromCaregiver />

      {done.length > 0 && <section className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
        <h2 className="section-title">Decided</h2>
        <div className="list">
          {done.map((a) => {
            const I = icons[a.kind];
            return (
              <div key={a.id} className="list-row" style={{ alignItems: "flex-start" }}>
                <I size={20} color="var(--muted)" style={{ marginTop: 3, flex: "none" }} aria-hidden="true" />
                <span className="grow">
                  <span className="list-title" style={{ display: "block" }}>{a.title}</span>
                  <span className="list-sub">{a.status === "approved" ? "Approved" : "Declined"} {a.decidedAt && fmtShortDay(a.decidedAt)}{a.note ? ` · “${a.note}”` : ""}</span>
                </span>
                <span className={`badge ${a.status === "approved" ? "green" : ""}`}>{a.elderSeen ? "Elder saw it" : "Elder notified"}</span>
              </div>
            );
          })}
        </div>
      </section>}
    </div>
  );
}

function Pending({ a }: { a: Approval }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [note, setNote] = useState("");
  const I = icons[a.kind];
  // Sprint 41, CC-171: a swap to someone with an expired credential can't be approved until it's renewed.
  const blocked = a.kind === "shift-swap" ? shiftBlock(state, a.payload?.to as string | undefined) : null;
  return (
    <article className="panel stack" style={{ "--gap": "12px" } as React.CSSProperties}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <IconTile icon={I} color="var(--guard)" size={40} />
        <div className="grow">
          <h3 className="t-sm">{a.title}</h3>
          <div className="row muted small" style={{ "--gap": "6px", marginTop: 4 } as React.CSSProperties}><Avatar m={member(state, a.requestedBy)} size={20} /> Requested by {nameOf(state, a.requestedBy)} · {relative(a.at, clock(state))}</div>
        </div>
      </div>
      <p>{a.detail}</p>
      {blocked && <p className="small cred-block" role="note">{blocked}</p>}
      <input className="input" placeholder="Add a note (optional) — Elder and the requester will see it" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
      <div className="row">
        <button className="btn" disabled={!!blocked} onClick={() => { actions.decide(a.id, true, note || undefined); toast("Approved — Elder has been told"); }}><Check size={18} /> Approve</button>
        <button className="btn plain" onClick={() => { actions.decide(a.id, false, note || undefined); toast("Declined"); }}><X size={18} /> Decline</button>
      </div>
    </article>
  );
}
