import { useEffect, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Ban, CheckCircle2, ClipboardList, FileText, MessageSquareText, Phone, Plus, Siren, Smartphone, Trash2, TriangleAlert, UserPlus } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member, nameOf, todayOf } from "../data/selectors";
import { activePlan } from "../data/comingHome";
import {
  ASK_LINE, DISCHARGE_MAX, LINE_LABEL, NOT_ON_LIST_HINT, TAG, canSeeDischarge, changedAfterHospital, compareLists, type DischargeInput,
} from "../data/medChanges";
import {
  CALL_OFFICE, EMERGENCY, NOTICE, SIGNS_MAX, SIGN_MAX, YES_THANKS, answersOn, asking, canSeeSigns, elderSigns, lastAskDay,
} from "../data/warningSigns";
import {
  HAS_LABEL, NAME_MAX as AC_NAME_MAX, NOT_STORED, WHERE_MAX, advanceCareFor, cardLine as advanceLine, cardProposal as advanceProposal, cardShows as advanceShows, needsConfirm,
} from "../data/advanceCare";
import {
  NAME_MAX as TM_NAME_MAX, REPLIES, RELATIONS, inviteFor, invitesForElder, textMembers, threadFor,
} from "../data/textMembers";
import type { AdvanceCare, ComingHome, Medication, Member, State } from "../data/types";
import { fmtShortDay, fmtTime } from "../lib/time";
import { IconTile, MotionIcon, Segmented, Sheet, Toggle, useToast } from "./ui";
import { PasteMedList } from "./s65Widgets"; // Sprint 65, CC-609
import "./sprint45.css";

/* Sprint 45, "Nothing Left Behind" (CC-215, CC-216, CC-220, CC-223 – CC-225). The screens for the hospital
   medicine list, the warning signs after a stay, where Elder's advance-care papers are, and family members who
   get Circle Care only by text. The rules are in src/data; these components only show them. */

const telOf = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;
const stamp = (iso: string) => `${fmtShortDay(iso)}, ${fmtTime(new Date(iso))}`;

/* ---------------- CC-215: the hospital medicine list ---------------- */

const blankMed = (): DischargeInput => ({ name: "", strength: "", dose: "", times: ["08:00"], status: "take" });

/**
 * CC-215: Guardian (or Elder) types the hospital's medicine list, sees it next to Elder's, and confirms the changes
 * one by one. Nothing changes on Elder's list until someone presses "Confirm these changes".
 */
export function DischargeSection({ plan }: { plan: ComingHome }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [adding, setAdding] = useState(false);
  const lines = compareLists(state, plan);
  const toConfirm = lines.filter((l) => l.key).map((l) => l.key!);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(toConfirm));
  const list = plan.discharge;
  useEffect(() => { setPicked(new Set(toConfirm)); }, [toConfirm.join("|")]);
  if (!canSeeDischarge(state, me)) return null;
  const confirmed = !!list?.confirmedAt;
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <section className="panel stack nlb-section" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="nlb-discharge">
      <div className="nlb-head">
        <IconTile icon={ClipboardList} color="var(--blue)" size={40} />
        <div className="grow">
          <h2 id="nlb-discharge" className="help-h" style={{ margin: 0 }}>Hospital medicine list</h2>
          <p className="small muted" style={{ margin: 0 }}>Type or paste the list from the hospital papers. You'll see it next to Elder's medicines before anything changes.</p>
        </div>
      </div>

      {!list?.meds.length ? (
        <p className="muted" style={{ margin: 0 }}>No hospital list yet.</p>
      ) : (
        <ul className="nlb-compare" aria-label="Hospital list compared with Elder's medicines">
          {lines.map((l, i) => (
            <li key={`${l.kind}-${l.dischargeId ?? l.medId ?? i}`} className={`nlb-line ${l.kind}`}>
              {l.key && !confirmed && (
                <input type="checkbox" className="nlb-check" checked={picked.has(l.key)} onChange={() => toggle(l.key!)} aria-label={`Confirm: ${LINE_LABEL[l.kind]}, ${l.name}`} />
              )}
              <div className="grow">
                <p className="nlb-line-top"><span className={`nlb-badge ${l.kind}`}>{LINE_LABEL[l.kind]}</span> <b>{l.name}</b></p>
                {l.before && <p className="tiny nlb-was">Elder's list: {l.before}</p>}
                {l.after && <p className="tiny nlb-now">Hospital list: {l.after}</p>}
                {l.kind === "notOnList" && <p className="tiny nlb-hint">{NOT_ON_LIST_HINT}</p>}
              </div>
              {!confirmed && l.dischargeId && (
                <button className="btn plain sm" aria-label={`Remove ${l.name} from the hospital list`} onClick={() => { actions.removeDischargeMed(plan.id, l.dischargeId!); toast("Removed from the hospital list"); }}><Trash2 size={16} /></button>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="nlb-ask small"><MotionIcon icon={Phone} size={16} /> {ASK_LINE}</p>

      {confirmed ? (
        <p className="small nlb-done" role="status"><CheckCircle2 size={18} aria-hidden="true" /> Confirmed by {nameOf(state, list!.confirmedBy!)} on {stamp(list!.confirmedAt!)}: {list!.applied?.length ? list!.applied.map((c) => `${c.name} (${LINE_LABEL[c.kind === "stopped" ? "stopped" : c.kind]})`).join(", ") : "no changes"}.</p>
      ) : (
        <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
          {(list?.meds.length ?? 0) < DISCHARGE_MAX && <button className="btn secondary" onClick={() => setAdding(true)}><Plus size={18} /> Add a medicine</button>}
          {/* Sprint 65, CC-609, CC-610: paste the whole list, then check it line by line. */}
          <PasteMedList plan={plan} />
          {toConfirm.length > 0 && (
            <button className="btn" disabled={!picked.size} onClick={() => { actions.applyDischarge(plan.id, [...picked]); toast(`${picked.size} ${picked.size === 1 ? "change" : "changes"} confirmed`); }}>
              <CheckCircle2 size={18} /> Confirm these changes
            </button>
          )}
        </div>
      )}
      {adding && <DischargeSheet onClose={() => setAdding(false)} onSave={(m) => { actions.addDischargeMed(plan.id, m); setAdding(false); toast(`${m.name} added to the hospital list`); }} />}
    </section>
  );
}

function DischargeSheet({ onClose, onSave }: { onClose: () => void; onSave: (m: DischargeInput) => void }) {
  const [m, setM] = useState<DischargeInput>(blankMed);
  const set = <K extends keyof DischargeInput>(k: K, v: DischargeInput[K]) => setM((x) => ({ ...x, [k]: v }));
  const valid = m.name.trim() && (m.status === "stop" || m.times.some(Boolean));
  return (
    <Sheet title="Add from the hospital list" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ ...m, times: m.times.filter(Boolean) }); }}>
        <div className="field"><span className="label">On the hospital list</span>
          <Segmented<DischargeInput["status"]> label="Take or stop" value={m.status} onChange={(v) => set("status", v)} options={[{ value: "take", label: "Take" }, { value: "stop", label: "Stop" }]} />
        </div>
        <label className="field"><span>Medicine name</span><input className="input" required maxLength={60} value={m.name} onChange={(e) => set("name", e.target.value)} placeholder="As written on the papers" /></label>
        {m.status === "take" && (
          <>
            <div className="grid-2">
              <label className="field"><span>Strength</span><input className="input" maxLength={30} value={m.strength} onChange={(e) => set("strength", e.target.value)} placeholder="e.g. 20 mg" /></label>
              <label className="field"><span>Dose</span><input className="input" maxLength={30} value={m.dose} onChange={(e) => set("dose", e.target.value)} placeholder="e.g. 1 tablet" /></label>
            </div>
            <fieldset className="field nlb-times"><legend>Times</legend>
              {m.times.map((t, i) => (
                <div key={i} className="row" style={{ "--gap": "8px" } as CSSProperties}>
                  <input className="input" type="time" aria-label={`Time ${i + 1}`} value={t} onChange={(e) => set("times", m.times.map((x, j) => (j === i ? e.target.value : x)))} />
                  {m.times.length > 1 && <button type="button" className="btn plain sm" aria-label={`Remove time ${i + 1}`} onClick={() => set("times", m.times.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
                </div>
              ))}
              {m.times.length < 4 && <button type="button" className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => set("times", [...m.times, ""])}><Plus size={16} /> Add a time</button>}
            </fieldset>
          </>
        )}
        <button className="btn lg block" disabled={!valid}>Add to the hospital list</button>
      </form>
    </Sheet>
  );
}

/** CC-215: "Changed after hospital" on a medicine for 14 days, shown only to Elder and Guardian. */
export function AfterHospitalTag({ med }: { med: Medication }) {
  const { state } = useStore();
  if (!changedAfterHospital(state, med) || !canSeeDischarge(state, meId(state.persona))) return null;
  return <span className="nlb-tag">{TAG}</span>;
}

/* ---------------- CC-216: warning signs to watch for ---------------- */

/** CC-216: Guardian lists up to five signs and the doctor's office, and sees Elder's answers. */
export function SignsSection({ plan }: { plan: ComingHome }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const signs = plan.signs;
  if (!canSeeSigns(state, meId(state.persona))) return null;
  const today = todayOf(state);
  const answers = answersOn(plan, today);
  const canEdit = state.persona === "guardian";

  return (
    <section className="panel stack nlb-section" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="nlb-signs">
      <div className="nlb-head">
        <IconTile icon={TriangleAlert} color="var(--orange, #ff9f0a)" size={40} />
        <div className="grow">
          <h2 id="nlb-signs" className="help-h" style={{ margin: 0 }}>Warning signs to watch for</h2>
          <p className="small muted" style={{ margin: 0 }}>Elder is asked about each one every day for 30 days. A Yes tells you straight away, with the doctor's office number.</p>
        </div>
      </div>
      {!signs ? (
        <p className="muted" style={{ margin: 0 }}>No signs yet. Copy them from the hospital papers.</p>
      ) : (
        <>
          <ul className="nlb-signs" aria-label="Today's answers">
            {signs.items.map((it) => {
              const a = answers.find((x) => x.signId === it.id);
              return (
                <li key={it.id} className={a?.answer === "yes" ? "yes" : a ? "no" : ""}>
                  <span className="grow">{it.text}</span>
                  <span className="nlb-answer">{a ? (a.answer === "yes" ? `Yes at ${fmtTime(new Date(a.at))}` : "No") : "Not answered yet"}</span>
                </li>
              );
            })}
          </ul>
          <p className="small" style={{ margin: 0 }}><Phone size={15} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {signs.officeName}: <a href={telOf(signs.officePhone)}>{signs.officePhone}</a></p>
          <p className="tiny" style={{ margin: 0 }}>{asking(state, plan) ? `Asked each day until ${fmtShortDay(lastAskDay(plan))}.` : today < plan.date ? `Asking starts ${fmtShortDay(plan.date)}.` : "The 30 days are over."}</p>
        </>
      )}
      {canEdit && <button className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(true)}>{signs ? "Change the signs" : <><Plus size={18} /> Add warning signs</>}</button>}
      {editing && (
        <SignsSheet plan={plan} onClose={() => setEditing(false)} onSave={(input) => { actions.setSigns(plan.id, input); setEditing(false); toast("Warning signs saved"); }} />
      )}
    </section>
  );
}

function SignsSheet({ plan, onClose, onSave }: { plan: ComingHome; onClose: () => void; onSave: (i: { items: string[]; officeName: string; officePhone: string }) => void }) {
  const s = plan.signs;
  const [items, setItems] = useState<string[]>(() => { const a = s?.items.map((i) => i.text) ?? []; return [...a, ...Array(Math.max(0, 3 - a.length)).fill("")].slice(0, SIGNS_MAX); });
  const [office, setOffice] = useState(s?.officeName ?? "");
  const [phone, setPhone] = useState(s?.officePhone ?? "");
  const valid = items.some((t) => t.trim()) && /\d{3}/.test(phone);
  return (
    <Sheet title="Warning signs" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ items, officeName: office, officePhone: phone }); }}>
        <p className="small muted" style={{ margin: 0 }}>Use the words on the hospital papers. Elder sees each one as "Today, have you had …?"</p>
        {items.map((t, i) => (
          <label key={i} className="field"><span>Sign {i + 1}</span><input className="input" maxLength={SIGN_MAX} value={t} onChange={(e) => setItems(items.map((x, j) => (j === i ? e.target.value : x)))} placeholder={i === 0 ? "e.g. Swollen ankles" : ""} /></label>
        ))}
        {items.length < SIGNS_MAX && <button type="button" className="btn plain sm" style={{ alignSelf: "flex-start" }} onClick={() => setItems([...items, ""])}><Plus size={16} /> Add a sign</button>}
        <label className="field"><span>Doctor's office</span><input className="input" maxLength={60} value={office} onChange={(e) => setOffice(e.target.value)} placeholder="e.g. Primary care office" /></label>
        <label className="field"><span>Office phone</span><input className="input" type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
        <button className="btn lg block" disabled={!valid}>Save</button>
      </form>
    </Sheet>
  );
}

/** CC-216: Elder's daily questions, in her home's "For you" card. Only she answers. */
export function ElderSignsCard() {
  const { state, actions } = useStore();
  const v = elderSigns(state);
  if (!v || state.persona !== "elder") return null;
  if (!v.noticeSeen) {
    return (
      <section className="panel stack nlb-elder" style={{ "--gap": "14px" } as CSSProperties} aria-label="Questions about how you feel">
        <p className="nlb-elder-q"><MotionIcon icon={TriangleAlert} size={30} /> A few questions each day</p>
        <p style={{ margin: 0 }}>For the next weeks, Circle Care asks you about a few signs from your hospital papers.</p>
        <p className="nlb-notice">{NOTICE}</p>
        <button className="btn lg" onClick={() => actions.seeSignsNotice()}>Got it</button>
      </section>
    );
  }
  const next = v.open[0];
  if (!next) return null;
  return (
    <section className="panel stack nlb-elder" style={{ "--gap": "14px" } as CSSProperties} aria-label="Questions about how you feel">
      <p className="tiny" style={{ margin: 0 }}>{v.signs.items.length - v.open.length + 1} of {v.signs.items.length} today</p>
      <p className="nlb-elder-q">Today, have you had: {next.text}?</p>
      <div className="nlb-elder-buttons">
        <button className="btn lg danger" onClick={() => actions.answerSign(next.id, "yes")}>Yes</button>
        <button className="btn lg secondary" onClick={() => actions.answerSign(next.id, "no")}>No</button>
      </div>
      <p className="tiny muted" style={{ margin: 0 }}>{NOTICE}</p>
    </section>
  );
}

/** CC-216: after a Yes today, Elder keeps the way to the doctor's office and to 911 on her home. */
export function ElderSignsHelp() {
  const { state } = useStore();
  const p = activePlan(state);
  if (state.persona !== "elder" || !p?.signs || !asking(state, p)) return null;
  const yes = answersOn(p, todayOf(state)).some((a) => a.answer === "yes");
  if (!yes) return null;
  return (
    <section className="panel stack nlb-elder-help" style={{ "--gap": "12px" } as CSSProperties} aria-label="You answered Yes today">
      <p className="nlb-elder-q"><CheckCircle2 size={28} aria-hidden="true" /> {YES_THANKS}</p>
      <a className="btn lg block" href={telOf(p.signs.officePhone)}><Phone size={22} aria-hidden="true" /> {CALL_OFFICE}</a>
      <a className="btn lg block danger" href="tel:911"><Siren size={22} aria-hidden="true" /> {EMERGENCY}</a>
    </section>
  );
}

/** CC-216: in the Privacy Center, who sees Elder's answers. */
export function PrivacySignAnswers() {
  const { state } = useStore();
  const p = activePlan(state);
  if (!p?.signs || !canSeeSigns(state, meId(state.persona))) return null;
  const n = p.signs.answers.length;
  return (
    <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="nlb-priv-signs">
      <h2 id="nlb-priv-signs" className="t-sm" style={{ margin: 0 }}>Answers about warning signs</h2>
      <p className="small" style={{ margin: 0 }}>Only Elder and Guardian see these answers. Caregivers and family see none of them, and the alert on a lock screen never names a sign.</p>
      <p className="tiny" style={{ margin: 0 }}>{n} {n === 1 ? "answer" : "answers"} kept with the coming-home plan.</p>
    </section>
  );
}

/* ---------------- CC-220: advance-care papers ---------------- */

/** CC-220: where Elder's advance-care papers are and who to call. Circle Care keeps no copy. */
export function AdvanceCarePage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const me = meId(state.persona);
  const rec = advanceCareFor(state, me);
  const [editing, setEditing] = useState(false);
  const isElder = state.persona === "elder";
  useEffect(() => { if (rec !== undefined) actions.logView("the advance-care record"); }, [actions, rec !== undefined]);

  if (rec === undefined) {
    return <div className="page narrow stack"><h1>Advance-care papers</h1><p className="muted">Only Elder and Guardian can see this.</p></div>;
  }
  const shows = advanceShows(state);
  const prop = advanceProposal(state);
  return (
    <div className="page narrow stack nlb-ac" style={{ "--gap": "18px" } as CSSProperties}>
      {isElder && <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder")}><ArrowLeft /> Home</button>}
      <div className="page-head">
        <div><p className="page-kicker">{isElder ? "My plans" : "Elder's plans"}</p><h1>Advance-care papers</h1></div>
        {rec && <button className="btn secondary" onClick={() => setEditing(true)}>Edit</button>}
      </div>
      <p className="nlb-note small"><MotionIcon icon={FileText} size={16} /> {NOT_STORED}</p>

      {!rec ? (
        <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties}>
          <IconTile icon={FileText} color="var(--guard)" size={48} />
          <b>{isElder ? "Do you have advance-care papers?" : "Does Elder have advance-care papers?"}</b>
          <p className="muted small" style={{ margin: 0 }}>Note whether they exist, where they're kept and who to call, so the family can find them when it matters.</p>
          <button className="btn lg" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(true)}>Add the details</button>
        </section>
      ) : (
        <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="The record">
          <dl className="nlb-dl">
            <div><dt>Papers</dt><dd>{HAS_LABEL[rec.hasPapers]}</dd></div>
            {rec.hasPapers === "yes" && <div><dt>Where they are</dt><dd>{rec.where || "Not noted"}</dd></div>}
            <div><dt>Who to call</dt><dd>{rec.agentName ? <>{rec.agentName}{rec.agentPhone && <> · <a href={telOf(rec.agentPhone)}>{rec.agentPhone}</a></>}</> : "Not noted"}</dd></div>
          </dl>
          <p className="tiny" style={{ margin: 0 }}>Last checked by {nameOf(state, rec.by)} on {fmtShortDay(rec.at)}.</p>
          {needsConfirm(state) && <p className="nlb-due small" role="status">It's been a year. Is this still right?</p>}
          <button className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={() => { actions.confirmAdvanceCare(); toast("Marked as still right"); }}><CheckCircle2 size={18} /> Still right</button>
        </section>
      )}

      {rec?.hasPapers === "yes" && (
        <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="nlb-ac-card">
          <h2 id="nlb-ac-card" className="t-sm" style={{ margin: 0 }}>On the emergency card</h2>
          <p className="nlb-card-line">"{advanceLine(state)}"</p>
          {isElder ? (
            <>
              <ElderAdvanceLinePrompt />
              <label className="row between"><span>Show this line on my emergency card</span><Toggle label="Show the advance-care line on my emergency card" checked={shows} onChange={(on) => { actions.setAdvanceLine(on); toast(on ? "Added to your card" : "Removed from your card"); }} /></label>
            </>
          ) : shows ? (
            <p className="small" style={{ margin: 0 }}><CheckCircle2 size={16} color="var(--green)" style={{ verticalAlign: "-3px" }} /> Elder approved it. It's on her card.</p>
          ) : prop ? (
            <p className="small" style={{ margin: 0 }}>Waiting for Elder to approve.</p>
          ) : (
            <button className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={() => { actions.proposeAdvanceLine(); toast("Sent to Elder to approve"); }}>Ask Elder to add it</button>
          )}
          <p className="tiny" style={{ margin: 0 }}>The card says only that papers exist and who to call. Only Elder can add or remove the line.</p>
        </section>
      )}
      {editing && <AdvanceSheet rec={rec} onClose={() => setEditing(false)} onSave={(i) => { actions.saveAdvanceCare(i); setEditing(false); toast("Saved"); }} />}
    </div>
  );
}

function AdvanceSheet({ rec, onClose, onSave }: { rec: AdvanceCare | null; onClose: () => void; onSave: (i: { hasPapers: AdvanceCare["hasPapers"]; where: string; agentName: string; agentPhone: string }) => void }) {
  const [has, setHas] = useState<AdvanceCare["hasPapers"]>(rec?.hasPapers ?? "unsure");
  const [where, setWhere] = useState(rec?.where ?? "");
  const [name, setName] = useState(rec?.agentName ?? "");
  const [phone, setPhone] = useState(rec?.agentPhone ?? "");
  return (
    <Sheet title="Advance-care papers" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ hasPapers: has, where, agentName: name, agentPhone: phone }); }}>
        <div className="field"><span className="label">Are there papers?</span>
          <Segmented<AdvanceCare["hasPapers"]> label="Are there papers?" value={has} onChange={setHas} options={(["yes", "no", "unsure"] as const).map((v) => ({ value: v, label: HAS_LABEL[v] }))} />
        </div>
        {has === "yes" && <label className="field"><span>Where they are kept</span><input className="input" maxLength={WHERE_MAX} value={where} onChange={(e) => setWhere(e.target.value)} placeholder="e.g. Blue folder, top desk drawer" /></label>}
        <label className="field"><span>Who to call about them</span><input className="input" maxLength={AC_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" /></label>
        <label className="field"><span>Their phone</span><input className="input" type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <p className="tiny" style={{ margin: 0 }}>{NOT_STORED}</p>
        <button className="btn lg block">Save</button>
      </form>
    </Sheet>
  );
}

/** CC-220: the line on Elder's emergency card, once she has approved it. Only Elder removes it. */
export function CardAdvanceLine() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (!advanceShows(state)) return null;
  return (
    <div className="row between">
      <div><p className="tiny">Advance care</p><p style={{ fontWeight: 600 }}>{advanceLine(state)}</p></div>
      {state.persona === "elder" && <button className="btn plain sm" onClick={() => { actions.setAdvanceLine(false); toast("Removed from your card"); }}>Remove</button>}
    </div>
  );
}

/** CC-220: Guardian asked to add the advance-care line. Nothing changes until Elder approves. */
export function ElderAdvanceLinePrompt() {
  const { state, actions } = useStore();
  const toast = useToast();
  const prop = advanceProposal(state);
  if (!prop || state.persona !== "elder") return null;
  return (
    <section className="panel stack pw-card-prompt" style={{ "--gap": "12px" } as CSSProperties} aria-label="A line about your advance-care papers">
      <p style={{ margin: 0 }}><b>{nameOf(state, prop.by)} asked to add a line to your emergency card</b></p>
      <p className="pw-card-line">"{advanceLine(state)}"</p>
      <p className="small muted" style={{ margin: 0 }}>It says only that you have papers and who to call. Nothing changes until you approve.</p>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <button className="btn lg" onClick={() => { actions.approveAdvanceLine(); toast("Added to your emergency card"); }}>Approve</button>
        <button className="btn secondary lg" onClick={() => { actions.declineAdvanceLine(); toast("Your card didn't change"); }}>No thanks</button>
      </div>
    </section>
  );
}

/* ---------------- CC-223 – CC-225: family by text ---------------- */

/** Where a text member stands, in Guardian's words. */
export function textStatus(s: State, m: Member): { label: string; tone: "wait" | "ok" | "off" } {
  const inv = inviteFor(s, m.id);
  if (m.status === "active") return { label: `Joined${inv?.joinedAt ? ` ${fmtShortDay(inv.joinedAt)}` : ""}`, tone: "ok" };
  if (inv?.declinedAt) return { label: "Elder said no. Nothing was sent.", tone: "off" };
  if (inv?.stoppedAt) return { label: "Replied STOP. No more texts.", tone: "off" };
  if (inv?.lapsedAt) return { label: "No reply in 7 days. The invite lapsed.", tone: "off" };
  if (m.status === "revoked") return { label: "Removed. No more texts.", tone: "off" };
  if (inv?.approvedAt) return { label: "Welcome text sent. Waiting for YES.", tone: "wait" };
  return { label: "Waiting for Elder to approve", tone: "wait" };
}

/** CC-223 – CC-225: Guardian's page for family who use Circle Care only by text. */
export function TextMembersPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const people = textMembers(state);
  useEffect(() => { actions.logView("family by text"); }, [actions]);
  if (state.persona !== "guardian") return <div className="page narrow stack"><h1>Family by text</h1><p className="muted">Only Guardian manages this.</p></div>;
  return (
    <div className="page narrow stack nlb-text" style={{ "--gap": "18px" } as CSSProperties}>
      <div className="page-head">
        <div><p className="page-kicker">Elder's circle</p><h1>Family by text</h1></div>
        <button className="btn" onClick={() => setAdding(true)}><UserPlus size={18} /> Add someone</button>
      </div>
      <section className="panel stack" style={{ "--gap": "8px" } as CSSProperties}>
        <p style={{ margin: 0 }}>For family who don't use the app. They get a text when someone needs a hand and can reply YES to take it.</p>
        <ul className="nlb-rules small">
          <li>Nothing is sent until Elder approves.</li>
          <li>Texts never carry a health detail, a link or a code.</li>
          <li>At most one text a day that isn't urgent, between 8 AM and 8 PM. An SOS always goes out.</li>
          <li>They can reply STOP at any time.</li>
        </ul>
        <p className="tiny nlb-sim" style={{ margin: 0 }}><MotionIcon icon={Smartphone} size={14} /> Demo: texts are simulated here. No real text is sent to anyone.</p>
      </section>

      {!people.length ? (
        <p className="muted">No one added by text yet.</p>
      ) : (
        <ul className="nlb-people" aria-label="Family by text">
          {people.map((m) => {
            const st = textStatus(state, m);
            const thread = threadFor(state, m.id);
            const isOpen = open === m.id;
            return (
              <li key={m.id} className={`panel nlb-person ${st.tone}`}>
                <div className="row" style={{ alignItems: "flex-start" }}>
                  <IconTile icon={MessageSquareText} color={m.color} size={40} />
                  <div className="grow">
                    <b>{m.name}</b> <span className="tiny">{m.relation}</span>
                    <p className="small nlb-status" style={{ margin: 0 }}>{st.label}</p>
                  </div>
                  <button className="btn plain sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.id)}>{isOpen ? "Hide texts" : `Texts (${thread.length})`}</button>
                </div>
                {isOpen && (
                  <div className="stack" style={{ "--gap": "10px" } as CSSProperties}>
                    <ol className="nlb-thread" aria-label={`Texts with ${m.short}`}>
                      {thread.length === 0 && <li className="tiny muted">No texts yet.</li>}
                      {thread.map((t) => (
                        <li key={t.id} className={`nlb-bubble ${t.dir}${t.held ? " held" : ""}`}>
                          <span>{t.held ? "Held back: it might hold a health detail, a link or a code." : t.body}</span>
                          <span className="tiny">{t.dir === "in" ? m.short : "Circle Care"} · {stamp(t.at)}</span>
                        </li>
                      ))}
                    </ol>
                    {m.status !== "revoked" && inviteFor(state, m.id)?.approvedAt && (
                      <div className="nlb-replies" role="group" aria-label={`Demo: a reply from ${m.short}'s phone`}>
                        <span className="tiny">Demo reply from {m.short}:</span>
                        {REPLIES.map((r) => <button key={r} className="btn secondary sm" onClick={() => { actions.simulateTextReply(m.id, r); toast(`${m.short} replied ${r}`); }}>{r}</button>)}
                      </div>
                    )}
                    {m.status !== "revoked" && <button className="btn plain sm danger-text" style={{ alignSelf: "flex-start" }} onClick={() => { actions.removeTextMember(m.id); toast(`${m.short} won't get more texts`); }}><Ban size={16} /> Stop texting {m.short}</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && <TextMemberSheet onClose={() => setAdding(false)} onSave={(i) => { actions.addTextMember(i); setAdding(false); toast("Sent to Elder to approve"); }} />}
    </div>
  );
}

function TextMemberSheet({ onClose, onSave }: { onClose: () => void; onSave: (i: { name: string; phone: string; relation: string }) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState(RELATIONS[0]);
  const valid = name.trim() && phone.replace(/\D/g, "").length >= 10;
  return (
    <Sheet title="Add someone by text" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ name, phone, relation }); }}>
        <label className="field"><span>Name</span><input className="input" maxLength={TM_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label className="field"><span>Mobile number</span><input className="input" type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
        <label className="field"><span>Who they are to Elder</span>
          <select className="input" value={relation} onChange={(e) => setRelation(e.target.value)}>{RELATIONS.map((r) => <option key={r}>{r}</option>)}</select>
        </label>
        <p className="tiny" style={{ margin: 0 }}>Elder approves first. Then they get one welcome text and join only if they reply YES.</p>
        <button className="btn lg block" disabled={!valid}>Send to Elder to approve</button>
      </form>
    </Sheet>
  );
}

/** CC-223: Guardian asked to add someone by text. Nothing is sent until Elder approves. */
export function ElderTextInvitePrompt() {
  const { state, actions } = useStore();
  const toast = useToast();
  const inv = invitesForElder(state)[0];
  if (!inv || state.persona !== "elder") return null;
  const m = member(state, inv.memberId);
  if (!m) return null;
  return (
    <section className="panel stack nlb-elder" style={{ "--gap": "12px" } as CSSProperties} aria-label="Someone to add by text">
      <p className="nlb-elder-q"><MotionIcon icon={MessageSquareText} size={28} /> Add {m.short} by text?</p>
      <p style={{ margin: 0 }}>{nameOf(state, inv.by)} would like to add {m.name} ({m.relation.split(" · ")[0].toLowerCase()}) to your circle. They'd get a text when someone needs a hand. Texts never say anything about your health.</p>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <button className="btn lg" onClick={() => { actions.approveTextInvite(inv.id); toast(`${m.short} gets a welcome text`); }}>Approve</button>
        <button className="btn secondary lg" onClick={() => { actions.declineTextInvite(inv.id); toast("Nothing was sent"); }}>No thanks</button>
      </div>
    </section>
  );
}
