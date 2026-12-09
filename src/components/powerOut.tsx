import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, BatteryCharging, CheckCircle2, CloudLightning, IdCard, Phone, Plug, Snowflake, Trash2, Volume2, Zap } from "lucide-react";
import { useStore } from "../data/store";
import { clock, meId, nameOf } from "../data/selectors";
import { can, roleOf } from "../data/policy";
import { ELDER } from "../data/demo";
import {
  ASK_SUPPLIER, EMERGENCY_LINE, HELP_BUTTON, ITEM_MAX, KIND_LABEL, LINE_KINDS, LINE_MAX, NAMES_HEADING, NEEDS_LINE, OK_BUTTON, WEATHER_BUTTON, WEATHER_QUESTION,
  backupFor, backupOwners, canSeeNames, cardLine, cardProposal, cardShowsPower, elderWeatherCard, equipmentFor, equipmentNamesPeople, itemsOf, lastWeatherCheck,
  nameCandidates, openWeatherCheck, unownedLines, weatherStatus,
} from "../data/powerOut";
import { scamGuardians } from "../data/scams";
import type { BackupLine, PowerItem } from "../data/types";
import { fmtShortDay, fmtTime } from "../lib/time";
import { Avatar, Sheet, Toggle, useSpeech, useToast } from "./ui";
import "./sprint39.css";

// Sprint 39: Safe Word & Power-Out, the power half (CC-319 – CC-321). Item names are health information: only Elder
// and the people she picks under "Home equipment names" see them. Circle Care gives no medical advice.

const blankItem = { name: "", kind: "power" as PowerItem["kind"] };
const blankLine = (): { kind: BackupLine["kind"]; text: string; owner: string; itemId: string } => ({ kind: "battery", text: "", owner: "", itemId: "" });

/** CC-319: the list of what needs power or cold, with names only for the people Elder picked. */
function Equipment() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const view = equipmentFor(state, me);
  const canWrite = can(state, me, "write", "power");
  const [form, setForm] = useState(blankItem);
  const [added, setAdded] = useState(false);
  if (!view) return null;
  const name = form.name.trim();
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="What needs power or cold">
      <h2 className="section-title" style={{ margin: 0 }}><Plug size={20} aria-hidden="true" /> What needs power or cold</h2>
      {view.names ? (
        <>
          {view.items.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing listed yet.</p>}
          <div className="list">
            {view.items.map((i) => (
              <div key={i.id} className="list-row">
                {i.kind === "cold" ? <Snowflake size={22} color="var(--blue)" aria-hidden="true" /> : <Zap size={22} color="var(--warn-ink-2)" aria-hidden="true" />}
                <span className="grow"><b>{i.name}</b><span className="list-sub" style={{ display: "block" }}>{KIND_LABEL[i.kind]} · added by {nameOf(state, i.by)}</span></span>
                {canWrite && <button className="btn plain" onClick={() => { actions.removePowerItem(i.id); toast("Removed"); }} aria-label={`Remove ${i.name}`}><Trash2 size={18} /></button>}
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="pw-needs">{view.needs ? NEEDS_LINE : "Nothing listed yet."}</p>
      )}
      {(view.names ? view.items.length > 0 : view.needs) && <p className="pw-ask" role="note">{ASK_SUPPLIER}.</p>}
      {canWrite && (
        <form className="stack pw-form" style={{ "--gap": "10px" } as CSSProperties} aria-label="Add something" onSubmit={(e) => {
          e.preventDefault();
          if (!name || name.length > ITEM_MAX) return;
          actions.addPowerItem({ name, kind: form.kind });
          setForm(blankItem); setAdded(true);
          toast("Added");
        }}>
          <label className="field"><span>Equipment or medicine</span>
            <input className="input" value={form.name} maxLength={ITEM_MAX} onChange={(e) => { setForm({ ...form, name: e.target.value }); setAdded(false); }} placeholder="Oxygen concentrator" />
          </label>
          <fieldset className="pw-kind" aria-label="What it needs">
            <label className="row" style={{ "--gap": "8px" } as CSSProperties}><input type="radio" name="pw-kind" checked={form.kind === "power"} onChange={() => setForm({ ...form, kind: "power" })} /> {KIND_LABEL.power}</label>
            <label className="row" style={{ "--gap": "8px" } as CSSProperties}><input type="radio" name="pw-kind" checked={form.kind === "cold"} onChange={() => setForm({ ...form, kind: "cold" })} /> {KIND_LABEL.cold}</label>
          </fieldset>
          <button className="btn secondary" type="submit" disabled={!name}>Add</button>
          {added && <p className="small pw-ask" role="status">Saved. {ASK_SUPPLIER}.</p>}
          <p className="tiny" style={{ margin: 0 }}>Names are kept private: only Elder and the people she picks under "{NAMES_HEADING}" see them. Everyone else sees "{NEEDS_LINE}". Names never go in a notification.</p>
        </form>
      )}
    </section>
  );
}

/** CC-319 criterion 3: Guardian proposes the emergency card line; it changes only when Elder approves. */
function CardLineGuardian() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  if (!can(state, me, "propose", "emergencyCard") || !itemsOf(state).length) return null;
  const prop = cardProposal(state);
  return (
    <section className="panel stack" style={{ "--gap": "10px" } as CSSProperties} aria-label="Emergency card">
      <h2 className="section-title" style={{ margin: 0 }}><IdCard size={20} aria-hidden="true" /> Emergency card</h2>
      <p className="pw-card-line">"{cardLine(state)}"</p>
      {cardShowsPower(state) ? <p className="small" style={{ margin: 0 }}><CheckCircle2 size={16} color="var(--green)" style={{ verticalAlign: "-3px" }} /> On Elder's card. She approved it.</p>
        : prop ? <p className="small muted" style={{ margin: 0 }}>Sent to Elder {fmtShortDay(new Date(prop.at))}. The card doesn't change until she approves.</p>
        : (
          <>
            <p className="small muted" style={{ margin: 0 }}>Only this line goes on the card, never the item names. Elder decides.</p>
            <button className="btn secondary" onClick={() => { actions.proposeCardPower(); toast("Sent to Elder to approve"); }}>Ask Elder to add it</button>
          </>
        )}
    </section>
  );
}

/** CC-320: Guardian's manual trigger, with the latest answer. */
function WeatherTrigger() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const [confirm, setConfirm] = useState(false);
  if (!can(state, me, "write", "weatherCheck")) return null;
  const last = lastWeatherCheck(state);
  const open = openWeatherCheck(state);
  const waiting = !!open && !open.missedAt;
  const st = last ? weatherStatus(last) : null;
  return (
    <section className="panel stack pw-weather" style={{ "--gap": "12px" } as CSSProperties} aria-label="Weather or power check-in">
      <h2 className="section-title" style={{ margin: 0 }}><CloudLightning size={20} aria-hidden="true" /> Weather or power check-in</h2>
      <p className="small muted" style={{ margin: 0 }}>Storm or outage? Send Elder a large "{OK_BUTTON}" or "{HELP_BUTTON}" check-in. You start it: Circle Care doesn't watch the weather.</p>
      {st && <p className={`pw-status ${st.tone}`} role="status">{st.text}</p>}
      <button className="btn" disabled={waiting} onClick={() => setConfirm(true)}><CloudLightning size={18} /> {WEATHER_BUTTON}</button>
      {confirm && (
        <Sheet title="Send Elder a check-in?" onClose={() => setConfirm(false)}>
          <div className="stack">
            <p>Elder gets "{WEATHER_QUESTION}" with two large buttons, read aloud. It comes through even in her quiet hours. If she doesn't answer in 30 minutes, you'll be told.</p>
            <button className="btn lg block" onClick={() => { actions.startWeatherCheck(); setConfirm(false); toast("Sent to Elder"); }}>Send the check-in</button>
            <button className="btn lg block plain" onClick={() => setConfirm(false)}>Not now</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/** CC-321: the backup plan. Guardian adds lines and owners; each owned line is that person's care task. */
function BackupPlan() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const lines = backupFor(state, me);
  const isGuardian = roleOf(state, me) === "guardian" && can(state, me, "write", "power");
  const [form, setForm] = useState(blankLine);
  if (!lines) return null;
  const owners = backupOwners(state);
  const names = canSeeNames(state, me);
  const unowned = unownedLines(state);
  const hint = LINE_KINDS.find((k) => k.kind === form.kind)?.hint;
  const text = form.text.trim();
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-label="Backup plan for an outage">
      <h2 className="section-title" style={{ margin: 0 }}><BatteryCharging size={20} aria-hidden="true" /> Backup plan for an outage</h2>
      {isGuardian && unowned.length > 0 && <p className="pw-unowned" role="note">{unowned.length === 1 ? "1 step has" : `${unowned.length} steps have`} nobody yet. Pick who does {unowned.length === 1 ? "it" : "each one"}.</p>}
      {lines.length === 0 && <p className="muted" style={{ margin: 0 }}>No steps yet.</p>}
      <div className="list">
        {lines.map((l) => (
          <div key={l.id} className={`list-row pw-line ${l.owner === me ? "mine" : ""}`}>
            <span className="grow"><b>{l.text}</b><span className="list-sub" style={{ display: "block" }}>{LINE_KINDS.find((k) => k.kind === l.kind)?.label} · {l.owner ? (l.owner === me ? "You" : nameOf(state, l.owner)) : "Nobody yet"}{l.taskId ? " · in their care tasks" : ""}</span></span>
            {isGuardian && (
              <>
                <label className="sr-only" htmlFor={`own-${l.id}`}>Who does "{l.text}"</label>
                <select id={`own-${l.id}`} className="input pw-owner" value={l.owner ?? ""} onChange={(e) => { actions.setBackupOwner(l.id, e.target.value || undefined); toast(e.target.value ? `Added to ${nameOf(state, e.target.value)}'s care tasks` : "Nobody has this step now"); }}>
                  <option value="">Nobody yet</option>
                  {owners.map((m) => <option key={m.id} value={m.id}>{m.short}</option>)}
                </select>
                <button className="btn plain" onClick={() => { actions.removeBackupLine(l.id); toast("Step removed"); }} aria-label={`Remove the step "${l.text}"`}><Trash2 size={18} /></button>
              </>
            )}
          </div>
        ))}
      </div>
      {isGuardian && (
        <form className="stack pw-form" style={{ "--gap": "10px" } as CSSProperties} aria-label="Add a step" onSubmit={(e) => {
          e.preventDefault();
          if (!text || text.length > LINE_MAX) return;
          actions.addBackupLine({ kind: form.kind, text, owner: form.owner || undefined, itemId: form.itemId || undefined });
          setForm(blankLine());
          toast(form.owner ? `Added to ${nameOf(state, form.owner)}'s care tasks` : "Added. Pick who does it");
        }}>
          <label className="field"><span>Kind of step</span>
            <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as BackupLine["kind"] })}>
              {LINE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
            </select>
          </label>
          <label className="field"><span>The step</span>
            <input className="input" value={form.text} maxLength={LINE_MAX} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder={hint} />
          </label>
          {names && itemsOf(state).length > 0 && (
            <label className="field"><span>About equipment (optional)</span>
              <select className="input" value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })}>
                <option value="">No</option>
                {itemsOf(state).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </label>
          )}
          <label className="field"><span>Who does it</span>
            <select className="input" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })}>
              <option value="">Decide later</option>
              {owners.map((m) => <option key={m.id} value={m.id}>{m.short} ({m.relation.split(" · ")[0]})</option>)}
            </select>
          </label>
          <p className="tiny" style={{ margin: 0 }}>A step with someone picked becomes their care task. A step about equipment shows as "Check the backup power" to anyone who can't see the names.</p>
          <button className="btn secondary" type="submit" disabled={!text}>Add the step</button>
        </form>
      )}
    </section>
  );
}

/** CC-319 – CC-321: the power and weather page, for each person. */
export function PowerPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const isElder = me === ELDER;
  if (!can(state, me, "read", "power")) {
    return (
      <div className="page narrow stack" style={{ "--gap": "16px" } as CSSProperties}>
        <button className="btn ghost notes-back" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
        <h1>Power plan</h1>
        <p className="muted">You can see Elder's power plan while you're on shift.</p>
      </div>
    );
  }
  return (
    <div className={`page ${isElder ? "" : "narrow"} stack pw-page`} style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" style={isElder ? { fontSize: "inherit" } : undefined} onClick={() => nav(isElder ? "/app/elder" : state.persona === "family" ? "/app/family" : `/app/${state.persona}`)}><ArrowLeft /> {isElder ? "Home" : "Back"}</button>
      <div className="page-head"><div><p className="page-kicker">Storms and outages</p><h1>{isElder ? "If the power goes out" : "Power & weather"}</h1></div></div>
      <p className="muted small">Circle Care gives no medical advice. {ASK_SUPPLIER}.</p>
      {isElder && <ElderCardLinePrompt />}
      <WeatherTrigger />
      <Equipment />
      <CardLineGuardian />
      <BackupPlan />
      {isElder && <p className="small muted pw-privacy-note">You choose who sees the names of what you list, in <Link to="/app/elder/privacy">My privacy</Link>.</p>}
    </div>
  );
}

/* ---------------- Elder's home ---------------- */

/** CC-320: the check-in on Elder's home, with two large buttons, read aloud once. */
export function ElderWeatherCard() {
  const { state, actions } = useStore();
  const { speak, supported } = useSpeech();
  const c = elderWeatherCard(state);
  const readAloud = state.settings.readAloud && supported;
  const g = scamGuardians(state)[0];
  useEffect(() => {
    if (!c || c.answer || c.spokenAt) return;
    if (readAloud) speak(WEATHER_QUESTION);
    actions.spokeWeatherCheck(c.id);
  }, [c?.id, readAloud]);
  if (!c) return null;
  if (!c.answer) {
    return (
      <section className="panel stack pw-elder" style={{ "--gap": "14px" } as CSSProperties} aria-label="Weather or power check-in">
        <p className="pw-elder-q"><CloudLightning size={30} aria-hidden="true" /> {WEATHER_QUESTION}</p>
        <p className="muted" style={{ margin: 0 }}>{nameOf(state, c.by)} asked at {fmtTime(new Date(c.at))}.</p>
        <div className="pw-elder-buttons">
          <button className="btn lg pw-ok" onClick={() => actions.answerWeatherCheck(c.id, "ok")}>{OK_BUTTON}</button>
          <button className="btn lg danger pw-help" onClick={() => actions.answerWeatherCheck(c.id, "help")}>{HELP_BUTTON}</button>
        </div>
        {readAloud && <button className="btn secondary lg" onClick={() => speak(WEATHER_QUESTION)}><Volume2 size={22} /> Read again</button>}
      </section>
    );
  }
  return (
    <section className={`panel stack pw-elder ${c.answer === "help" ? "help" : "ok"}`} style={{ "--gap": "14px" } as CSSProperties} aria-label="Weather or power check-in" role="status">
      {c.answer === "ok"
        ? <p className="pw-elder-q"><CheckCircle2 size={30} aria-hidden="true" /> Thank you. {g?.short ?? "Your family"} will see you're OK.</p>
        : (
          <>
            <p className="pw-elder-q">Your family has been asked to help.{g ? ` ${g.short} has been told.` : ""}</p>
            <a className="btn lg block danger pw-911" href="tel:911"><Phone size={24} /> {EMERGENCY_LINE}</a>
          </>
        )}
      <button className="btn lg" onClick={() => actions.seeWeatherCheck(c.id)}>OK</button>
    </section>
  );
}

/** CC-319 criterion 3: Guardian asked to add the power line to Elder's card. Only Elder says yes. */
export function ElderCardLinePrompt() {
  const { state, actions } = useStore();
  const toast = useToast();
  const prop = cardProposal(state);
  if (!prop || state.persona !== "elder") return null;
  return (
    <section className="panel stack pw-card-prompt" style={{ "--gap": "12px" } as CSSProperties} aria-label="A change to your emergency card">
      <p style={{ margin: 0 }}><b>{nameOf(state, prop.by)} asked to add a line to your emergency card</b></p>
      <p className="pw-card-line">"{cardLine(state)}"</p>
      <p className="small muted" style={{ margin: 0 }}>It doesn't name any equipment. Nothing changes until you approve.</p>
      <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
        <button className="btn lg" onClick={() => { actions.approveCardPower(); toast("Added to your emergency card"); }}>Approve</button>
        <button className="btn secondary lg" onClick={() => { actions.declineCardPower(); toast("Your card didn't change"); }}>No thanks</button>
      </div>
    </section>
  );
}

/** The emergency card's own line, once Elder approved it. */
export function CardPowerLine() {
  const { state, actions } = useStore();
  const toast = useToast();
  if (!cardShowsPower(state)) return null;
  return (
    <div className="row between">
      <div><p className="tiny">Power</p><p style={{ fontWeight: 600 }}>{cardLine(state)}</p></div>
      {state.persona === "elder" && <button className="btn plain sm" onClick={() => { actions.removeCardPower(); toast("Removed from your card"); }}>Remove</button>}
    </div>
  );
}

/* ---------------- Guardian's home and the Privacy Center ---------------- */

/** Guardian's home: the latest weather check-in from today, and backup steps that need someone. */
export function GuardianPowerCard() {
  const { state } = useStore();
  const last = lastWeatherCheck(state);
  // The latest check-in, while it waits and for a day after it was answered or missed.
  const fresh = !!last && clock(state).getTime() - Date.parse(last.answeredAt ?? last.missedAt ?? last.at) < 86400000;
  const unowned = unownedLines(state).length;
  if (!fresh && !unowned) return null;
  const st = last && fresh ? weatherStatus(last) : null;
  return (
    <Link to="/app/guardian/power" className="panel pw-home" aria-label="Power & weather">
      <CloudLightning size={28} aria-hidden="true" />
      <span className="grow">
        <b style={{ display: "block" }}>Power & weather</b>
        {st && <span className={`pw-status ${st.tone}`} style={{ display: "block" }}>Check-in: {st.text}</span>}
        {unowned > 0 && <span className="muted small" style={{ display: "block" }}>{unowned === 1 ? "1 backup step has" : `${unowned} backup steps have`} nobody yet</span>}
      </span>
    </Link>
  );
}

/** CC-319 criterion 2: "Home equipment names" in the Privacy Center. Only Elder chooses; Guardian by default. */
export function PrivacyEquipmentNames() {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  const picked = equipmentNamesPeople(state);
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-equip">
      <div className="row">
        <Plug size={30} color="var(--blue)" style={{ flex: "none" }} />
        <div className="grow"><b id="pc-equip">{NAMES_HEADING}</b><p className="muted small">The equipment and medicines on {isElder ? "your" : "Elder's"} power plan can say a lot about {isElder ? "your" : "her"} health. Only {isElder ? "you" : "Elder"} and the people {isElder ? "you pick" : "she picks"} see the names. Everyone else sees "{NEEDS_LINE}". {state.settings.equipmentNamesTo ? "" : `Until ${isElder ? "you choose" : "she chooses"}, only Guardian sees them.`}</p></div>
        {isElder && <Link className="btn sm secondary" to="/app/elder/power">Open</Link>}
      </div>
      <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-labelledby="pc-equip">
        {nameCandidates(state).map((m) => {
          const on = picked.includes(m.id);
          return (
            <div key={m.id} className="row">
              <Avatar m={m} size={30} />
              <span className="grow">{m.short} <span className="tiny">{m.relation}</span></span>
              {isElder
                ? <Toggle checked={on} onChange={(v) => { actions.setEquipmentNamesTo(v ? [...picked, m.id] : picked.filter((x) => x !== m.id)); toast(v ? `${m.short} will see the names` : `${m.short} won't see the names`); }} label={`${m.short} sees the names of my home equipment`} />
                : <span className={`badge ${on ? "green" : ""}`}>{on ? "Sees names" : "Doesn't"}</span>}
            </div>
          );
        })}
      </div>
      {!isElder && <p className="tiny" style={{ margin: 0 }}>Only Elder can change this.</p>}
    </section>
  );
}
