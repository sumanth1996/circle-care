import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, LayoutGrid } from "lucide-react";
import { useStore } from "../../data/store";
import { Toggle, useToast } from "../../components/ui";
import { nameOf } from "../../data/selectors";
import type { Settings } from "../../data/types";
import { ElderAidSettings } from "../../components/confident";
import { useElderProblem } from "../../components/elderSay";
import { DisplaySection, ReachMePanel } from "../../components/sprint51"; // Sprint 51, CC-497, CC-499
import { S53Settings } from "../../components/s53Widgets"; // Sprint 53, CC-511, CC-464
import { ElderQuietWeekday, ElderVoiceSettings } from "../../components/s55Widgets"; // Sprint 55, CC-448, CC-450
import "./elder.css";

const sizes: { v: Settings["textSize"]; label: string; px: number }[] = [
  { v: "large", label: "Large", px: 19 },
  { v: "xl", label: "Larger", px: 22 },
  { v: "xxl", label: "Largest", px: 26 },
];

/** CC-70: large text, high contrast, big touch targets — chosen by the elder. */
export default function ElderSettings() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const s = state.settings;
  const toast = useToast();
  const [suggest, setSuggest] = useState("");
  const problem = useElderProblem();
  // CC-274: every change is confirmed, out loud with Read aloud on.
  const save = (patch: Partial<Settings>) => { actions.settings(patch); toast("Saved"); };
  return (
    <div className="page stack" style={{ "--gap": "18px" } as React.CSSProperties}>
      <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder")}><ArrowLeft /> Home</button>
      <h1 style={{ fontSize: "1.8em" }}>Make it easier to see</h1>
      <div className="stack" role="radiogroup" aria-label="Text size" style={{ "--gap": "10px" } as React.CSSProperties}>
        {sizes.map((x) => (
          <button key={x.v} role="radio" aria-checked={s.textSize === x.v} className="list-row" onClick={() => save({ textSize: x.v })}
            style={{ background: "var(--paper)", borderRadius: 20, boxShadow: s.textSize === x.v ? "0 0 0 3px var(--blue)" : "var(--shadow-soft)", fontSize: x.px, fontWeight: 600, minHeight: 72 }}>
            <span className="grow">{x.label} text</span>
            {s.textSize === x.v && <span className="badge blue">Selected</span>}
          </button>
        ))}
      </div>
      <div className="list">
        <label className="list-row" style={{ minHeight: 72 }}><span className="grow" style={{ fontWeight: 600 }}>High contrast</span><Toggle checked={s.highContrast} onChange={(v) => save({ highContrast: v })} label="High contrast" /></label>
        <label className="list-row" style={{ minHeight: 72 }}><span className="grow" style={{ fontWeight: 600 }}>Read things aloud</span><Toggle checked={s.readAloud} onChange={(v) => save({ readAloud: v })} label="Read things aloud" /></label>
        <label className="list-row" style={{ minHeight: 72 }}><span className="grow"><span style={{ fontWeight: 600, display: "block" }}>Show chat on my home</span><span className="muted" style={{ fontSize: "0.8em", display: "block" }}>Hide it any time. The chat stays under Family.</span></span><Toggle checked={s.elderChatOnHome} onChange={(v) => save({ elderChatOnHome: v })} label="Show chat on my home" /></label>
      </div>
      <p className="muted" style={{ fontSize: "0.8em" }}>Circle Care also follows the text size you set on your phone.</p>
      {/* Sprint 51: how much things move and glow (CC-497), and the best way to reach me (CC-499). */}
      <DisplaySection large />
      <ReachMePanel />
      {/* Sprint 53: what the circle calls her (CC-511) and her day clock (CC-464). */}
      <S53Settings large />
      {/* Sprint 55: her reading speed and voice (CC-448), and a quiet day each week (CC-450). */}
      <ElderVoiceSettings />
      <ElderQuietWeekday />
      {/* CC-272: the rest of the home tiles. */}
      <Link to="/app/elder/my-home" className="btn secondary lg" style={{ alignSelf: "flex-start" }}><LayoutGrid size={22} /> Choose what's on my home</Link>

      {/* CC-254: how much the family chat reads aloud. Names only keeps the words private if others are nearby. */}
      <h2 style={{ fontSize: "1.4em", marginTop: 8 }}>Reading the family chat aloud</h2>
      <div className="stack" role="radiogroup" aria-label="Reading the family chat aloud" style={{ "--gap": "10px" } as React.CSSProperties}>
        {([{ v: "full", label: "Read the whole message", sub: "Who sent it, then what they wrote." }, { v: "names", label: "Names only", sub: "Just who wrote, if other people might hear." }] as const).map((o) => {
          const on = (s.elderChatReading ?? "full") === o.v;
          return (
            <button key={o.v} role="radio" aria-checked={on} className="list-row" onClick={() => save({ elderChatReading: o.v })}
              style={{ background: "var(--paper)", borderRadius: 20, boxShadow: on ? "0 0 0 3px var(--blue)" : "var(--shadow-soft)", minHeight: 72, textAlign: "left" }}>
              <span className="grow"><span style={{ fontWeight: 600, display: "block" }}>{o.label}</span><span className="muted" style={{ fontSize: "0.8em", display: "block" }}>{o.sub}</span></span>
              {on && <span className="badge blue">Selected</span>}
            </button>
          );
        })}
      </div>

      <h2 style={{ fontSize: "1.4em", marginTop: 8 }}>Lock Circle Care</h2>
      <p className="muted" style={{ fontSize: "0.85em", marginTop: -8 }}>If other people use your phone, Circle Care can lock itself when you're not using it.</p>
      <div className="stack" role="radiogroup" aria-label="Lock Circle Care" style={{ "--gap": "10px" } as React.CSSProperties}>
        {[{ v: 0, label: "Never lock" }, { v: 5, label: "After 5 minutes" }, { v: 15, label: "After 15 minutes" }].map((o) => (
          <button key={o.v} role="radio" aria-checked={s.elderLockMin === o.v} className="list-row" onClick={() => save({ elderLockMin: o.v })}
            style={{ background: "var(--paper)", borderRadius: 20, boxShadow: s.elderLockMin === o.v ? "0 0 0 3px var(--blue)" : "var(--shadow-soft)", fontWeight: 600, minHeight: 72 }}>
            <span className="grow">{o.label}</span>
            {s.elderLockMin === o.v && <span className="badge blue">Selected</span>}
          </button>
        ))}
      </div>

      <h2 style={{ fontSize: "1.4em", marginTop: 8 }}>Who we call when you press SOS</h2>
      <ol className="list" style={{ paddingLeft: 0, listStyle: "none" }}>
        {s.escalation.map((id, i) => <li key={id} className="list-row" style={{ minHeight: 64 }}><b style={{ flex: "none", minWidth: 28 }}>{i + 1}.</b><span className="grow">{nameOf(state, id)}</span></li>)}
      </ol>
      <form className="stack" style={{ "--gap": "10px" } as React.CSSProperties} onSubmit={(e) => { e.preventDefault(); if (!suggest.trim()) { problem({ what: "Nothing was sent", todo: "Type your idea in the box, then tap Send suggestion" }); return; } actions.elderSuggest(suggest.trim()); setSuggest(""); toast("Sent to Guardian"); }}>
        <label htmlFor="suggest" style={{ fontWeight: 600 }}>Want a change? Tell Guardian.</label>
        <textarea id="suggest" className="input" style={{ fontSize: "inherit" }} placeholder="For example: call Respite caregiver before Family member" value={suggest} onChange={(e) => setSuggest(e.target.value)} />
        <button className="btn lg block">Send suggestion</button>
      </form>
      {/* CC-138: Elder can turn any note off. */}
      <ElderAidSettings />
    </div>
  );
}
