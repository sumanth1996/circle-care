import { useState } from "react";
import { useStore } from "../../data/store";
import { Toggle, Sheet, useToast } from "../../components/ui";
import { member, nameOf } from "../../data/selectors";
import { fmtShortDay } from "../../lib/time";
import { GuardianHomeLayout } from "../../components/homeTiles";
import { MyTimeAndUpdates } from "../../components/sprint49"; // Sprint 49, CC-411, CC-442
import { DisplaySection, ReachMePanel } from "../../components/sprint51"; // Sprint 51, CC-497, CC-499
import { S53Settings } from "../../components/s53Widgets"; // Sprint 53, CC-511, CC-435
import { AlertLevelSettings, IncludeMeToggle } from "../../components/s58Widgets"; // Sprint 58, CC-553, CC-539, CC-540, CC-548
import { AskRemindersToggle } from "../../components/s62Widgets"; // Sprint 62, CC-578

/** CC-191 evening recap · CC-63 alert channels & quiet hours (CC-208 morning summary) · CC-207 reminder repeats · CC-52 check-in window · CC-42 dose escalation timers · CC-14 session lock · CC-50 critical alerts. */
export default function GuardianSettings() {
  const { state, actions } = useStore();
  const s = state.settings;
  const row = { minHeight: 60 };
  const toast = useToast();
  const [behalf, setBehalf] = useState(false);
  const [why, setWhy] = useState("");
  const verified = member(state, state.members.find((m) => m.role === "guardian")?.id ?? "")?.verification === "verified";
  return (
    <div className="page narrow stack" style={{ "--gap": "22px" } as React.CSSProperties}>
      <div className="page-head"><div><p className="page-kicker">Guardian</p><h1>Settings</h1></div></div>
      {/* Sprint 49: her time zone, for both clocks (CC-442), and when non-urgent updates arrive (CC-411). */}
      <MyTimeAndUpdates />
      <DisplaySection />
      <ReachMePanel />
      {/* Sprint 53: what the circle calls her (CC-511) and keyboard shortcuts (CC-435). */}
      <S53Settings />
      {/* Sprint 58: how loud alerts are and a test alert (CC-553, CC-539, CC-540), and taking turns (CC-548). */}
      <AlertLevelSettings />
      <IncludeMeToggle />
      {/* Sprint 62, CC-578: whether to ask about a reminder after adding something. */}
      <AskRemindersToggle />

      <section className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">How we reach you</h2>
        <div className="list">
          {(["push", "sms", "email"] as const).map((c) => (
            <label key={c} className="list-row" style={row}><span className="grow">{{ push: "Push notifications", sms: "Text messages", email: "Email" }[c]}</span><Toggle checked={s.channels[c]} onChange={(v) => actions.settings({ channels: { ...s.channels, [c]: v } })} label={c} /></label>
          ))}
          <label className="list-row" style={row}><span className="grow">Quiet hours<span className="list-sub" style={{ display: "block" }}>Non-urgent alerts wait for one summary in the morning. SOS, falls and high-priority medicines still come at once.</span></span><Toggle checked={s.quietHours.on} onChange={(v) => actions.settings({ quietHours: { ...s.quietHours, on: v } })} label="Quiet hours" /></label>
          {s.quietHours.on && (
            <div className="list-row" style={row}>
              <span className="grow">From</span><input type="time" className="input" style={{ width: 130 }} value={s.quietHours.start} onChange={(e) => actions.settings({ quietHours: { ...s.quietHours, start: e.target.value } })} aria-label="Quiet hours start" />
              <span>to</span><input type="time" className="input" style={{ width: 130 }} value={s.quietHours.end} onChange={(e) => actions.settings({ quietHours: { ...s.quietHours, end: e.target.value } })} aria-label="Quiet hours end" />
            </div>
          )}
          <label className="list-row" style={row}>
            <span className="grow">Reminder repeats<span className="list-sub" style={{ display: "block" }}>Reminders Elder gets for one dose, 10 minutes apart. Your missed-dose alerts keep their own timing.</span></span>
            <select className="input" style={{ width: 90 }} value={s.reminderRepeats ?? 3} onChange={(e) => actions.settings({ reminderRepeats: Number(e.target.value) })} aria-label="Reminder repeats">
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="list-row" style={row}><span className="grow">Emergencies break through silent mode<span className="list-sub" style={{ display: "block" }}>SOS and missed high-priority doses always alert you</span></span><Toggle checked={s.criticalBypass} onChange={(v) => actions.settings({ criticalBypass: v })} label="Critical alerts" /></label>
        </div>
      </section>

      <section id="recap" className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">Evening recap</h2>
        <div className="list">
          <label className="list-row" style={row}><span className="grow">Update at 7 PM<span className="list-sub" style={{ display: "block" }}>One notification with no health details</span></span><Toggle checked={s.recapNotify !== false} onChange={(v) => actions.settings({ recapNotify: v })} label="Evening recap update" /></label>
        </div>
        <p className="tiny">The recap card shows on Home from 6 PM either way. During quiet hours the update is skipped.</p>
      </section>

      <section className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">Elder's daily check-in</h2>
        <div className="list">
          <div className="list-row" style={row}>
            <span className="grow">Window</span>
            <input type="time" className="input" style={{ width: 130 }} value={s.checkinWindow.start} onChange={(e) => actions.settings({ checkinWindow: { ...s.checkinWindow, start: e.target.value } })} aria-label="Check-in window start" />
            <span>to</span>
            <input type="time" className="input" style={{ width: 130 }} value={s.checkinWindow.end} onChange={(e) => actions.settings({ checkinWindow: { ...s.checkinWindow, end: e.target.value } })} aria-label="Check-in window end" />
          </div>
        </div>
        <p className="tiny">If Elder hasn't checked in by the end of the window, you'll get an alert.</p>
      </section>

      <section className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">When a dose isn't confirmed</h2>
        <div className="list">
          <label className="list-row" style={row}><span className="grow">Alert the caregiver after</span><select className="input" style={{ width: 140 }} value={s.doseEscalation.caregiverMin} onChange={(e) => actions.settings({ doseEscalation: { ...s.doseEscalation, caregiverMin: +e.target.value } })}>{[15, 30, 45].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
          <label className="list-row" style={row}><span className="grow">Tell me at the same time as the caregiver<span className="list-sub" style={{ display: "block" }}>For when you're far away. Off: the caregiver gets first chance to fix it.</span></span><Toggle checked={!!s.doseEscalation.withCaregiver} onChange={(v) => actions.settings({ doseEscalation: { ...s.doseEscalation, withCaregiver: v } })} label="Tell me at the same time as the caregiver" /></label>
          {!s.doseEscalation.withCaregiver && <label className="list-row" style={row}><span className="grow">Alert you after</span><select className="input" style={{ width: 140 }} value={s.doseEscalation.guardianMin} onChange={(e) => actions.settings({ doseEscalation: { ...s.doseEscalation, guardianMin: +e.target.value } })}>{[45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>}
          <label className="list-row" style={row}><span className="grow">SOS: next person after</span><select className="input" style={{ width: 140 }} value={s.escalationDelayMin} onChange={(e) => actions.settings({ escalationDelayMin: +e.target.value })}>{[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n} minute{n > 1 ? "s" : ""}</option>)}</select></label>
        </div>
        <p className="tiny">High-priority medicines escalate twice as fast.</p>
      </section>

      <section id="health" className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">Health readings</h2>
        <div className="list">
          <label className="list-row" style={row}><span className="grow">New reading every<span className="list-sub" style={{ display: "block" }}>From Elder's watch</span></span><select className="input" style={{ width: 140 }} value={s.vitals.intervalMin} onChange={(e) => actions.settings({ vitals: { ...s.vitals, intervalMin: +e.target.value } })}>{[15, 30, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
          <label className="list-row" style={row}><span className="grow">Alert if heart rate is above</span><select className="input" style={{ width: 140 }} value={s.vitals.thresholds.hrHigh} onChange={(e) => actions.settings({ vitals: { ...s.vitals, thresholds: { ...s.vitals.thresholds, hrHigh: +e.target.value } } })}>{[100, 110, 120, 130].map((n) => <option key={n} value={n}>{n} bpm</option>)}</select></label>
          <label className="list-row" style={row}><span className="grow">…or below (while awake)</span><select className="input" style={{ width: 140 }} value={s.vitals.thresholds.hrLow} onChange={(e) => actions.settings({ vitals: { ...s.vitals, thresholds: { ...s.vitals.thresholds, hrLow: +e.target.value } } })}>{[40, 45, 50, 55].map((n) => <option key={n} value={n}>{n} bpm</option>)}</select></label>
          <label className="list-row" style={row}><span className="grow">Sudden heart-rate change<span className="list-sub" style={{ display: "block" }}>Between two readings</span></span><select className="input" style={{ width: 140 }} value={s.vitals.thresholds.hrJump} onChange={(e) => actions.settings({ vitals: { ...s.vitals, thresholds: { ...s.vitals.thresholds, hrJump: +e.target.value } } })}>{[15, 20, 25, 30, 40].map((n) => <option key={n} value={n}>{n}+ bpm</option>)}</select></label>
          <label className="list-row" style={row}><span className="grow">Alert if blood oxygen is below</span><select className="input" style={{ width: 140 }} value={s.vitals.thresholds.spo2Low} onChange={(e) => actions.settings({ vitals: { ...s.vitals, thresholds: { ...s.vitals.thresholds, spo2Low: +e.target.value } } })}>{[88, 90, 92, 94].map((n) => <option key={n} value={n}>{n}%</option>)}</select></label>
          <label className="list-row" style={row}><span className="grow">Sudden oxygen drop</span><select className="input" style={{ width: 140 }} value={s.vitals.thresholds.spo2Drop} onChange={(e) => actions.settings({ vitals: { ...s.vitals, thresholds: { ...s.vitals.thresholds, spo2Drop: +e.target.value } } })}>{[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}+ points</option>)}</select></label>
        </div>
        <p className="tiny">Ask Elder's doctor what range is right for her. Elder decides whether readings are shared with you — {s.vitals.shareWithGuardian ? "she's sharing them now" : "she has turned sharing off"}.</p>
      </section>

      {/* CC-272: Guardian can suggest a layout for Elder's home; she accepts it or not. */}
      <GuardianHomeLayout />

      <section className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">Security</h2>
        <div className="list">
          <label className="list-row" style={row}><span className="grow">Lock the app after</span><select className="input" style={{ width: 140 }} value={s.sessionLockMin} onChange={(e) => actions.settings({ sessionLockMin: +e.target.value })}>{[1, 5, 15].map((n) => <option key={n} value={n}>{n} minute{n > 1 ? "s" : ""}</option>)}</select></label>
          <div className="list-row" style={row}><span className="grow">Two-step sign-in</span><span className="badge green">Always on</span></div>
        </div>
      </section>
      <section className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h2 className="section-title">Elder's agreement</h2>
        <div className="panel flat small">
          {s.consent ? <p>Version {s.consent.version} agreed {fmtShortDay(s.consent.at)} by {nameOf(state, s.consent.by)}{s.consent.onBehalfReason ? ` on Elder's behalf — “${s.consent.onBehalfReason}”` : ""}.</p> : <p>Elder hasn't agreed to how her information is shared yet.</p>}
          <p className="muted" style={{ marginTop: 6 }}>If Elder can't review the agreement herself, you can accept it for her as her verified legal guardian. Your reason is recorded and Elder can see it.</p>
        </div>
        <button className="btn secondary" style={{ alignSelf: "flex-start" }} disabled={!verified} onClick={() => setBehalf(true)}>Agree on Elder's behalf</button>
        {!verified && <p className="tiny">Available once your legal authority is verified.</p>}
      </section>
      {behalf && (
        <Sheet title="Agree on Elder's behalf" onClose={() => setBehalf(false)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); if (why.trim().length < 10) return; actions.acceptConsent(why.trim()); setBehalf(false); setWhy(""); toast("Recorded"); }}>
            <p>Only do this if Elder can't take part herself. She'll still be able to read the agreement, see who agreed and change her privacy choices.</p>
            <label className="field"><span>Why is Elder unable to agree herself?</span><textarea className="input" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="At least 10 characters" /></label>
            <button className="btn lg block" disabled={why.trim().length < 10}>Agree as her guardian</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
