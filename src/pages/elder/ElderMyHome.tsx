import { useEffect, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, LayoutGrid } from "lucide-react";
import { useStore } from "../../data/store";
import { Toggle, useToast } from "../../components/ui";
import { useElderProblem } from "../../components/elderSay";
import { namesLine } from "../../components/homeTiles";
import { HOME_TILES, isLocked, savedLine, showsTile, shownCount, suggestionChanges } from "../../data/homeTiles";
import { nameOf } from "../../data/selectors";
import type { HomeTileId } from "../../data/types";
import "./elder.css";

/** CC-272: Elder picks the tiles on her home. Each change saves at once and is confirmed, out loud with Read aloud on. */
export default function ElderMyHome() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const problem = useElderProblem();
  const n = shownCount(state);
  const sug = suggestionChanges(state);

  useEffect(() => { actions.logView("her home screen choices"); }, [actions]);

  const flip = (id: HomeTileId, show: boolean) => {
    if (isLocked(id)) { problem({ what: "That tile can't be hidden", todo: "Your medicines and SOS always stay on your home" }); return; }
    actions.setHomeTile(id, show);
    toast(savedLine(n + (show ? 1 : -1)));
  };

  return (
    <div className="page stack" style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder")}><ArrowLeft /> Home</button>
      <div>
        <h1 style={{ fontSize: "1.8em" }}>My home</h1>
        <p className="muted" style={{ fontSize: "0.85em" }}>Pick what you see on your home. Each change saves right away.</p>
      </div>
      <p className="elder-count"><LayoutGrid size={24} aria-hidden="true" /> Your home shows {n} tiles.</p>

      {sug && (
        <section className="panel stack elder-layout-offer" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="layout-offer-h">
          <h2 id="layout-offer-h" style={{ fontSize: "1.2em" }}>{nameOf(state, sug.by)} suggested a new layout</h2>
          {sug.hides.length > 0 && <p style={{ margin: 0 }}><b>It would hide:</b> {namesLine(sug.hides)}.</p>}
          {sug.shows.length > 0 && <p style={{ margin: 0 }}><b>It would show again:</b> {namesLine(sug.shows)}.</p>}
          <p style={{ margin: 0 }}>Your home would show {sug.count} tiles. Nothing changes unless you say yes.</p>
          <div className="row wrap" style={{ "--gap": "10px" } as CSSProperties}>
            <button className="btn lg" onClick={() => { actions.acceptHomeLayout(); toast(savedLine(sug.count)); }}>Use this layout</button>
            <button className="btn secondary lg" onClick={() => { actions.declineHomeLayout(); toast("Kept your home as it is"); }}>Keep mine</button>
          </div>
        </section>
      )}

      <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="always-h">
        <h2 id="always-h" style={{ fontSize: "1.3em" }}>Always on your home</h2>
        <ul className="list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {HOME_TILES.filter((t) => isLocked(t.id)).map((t) => (
            <li key={t.id} className="list-row" style={{ minHeight: 72 }}>
              <Lock size={24} aria-hidden="true" style={{ flex: "none" }} />
              <span className="grow"><span style={{ fontWeight: 600, display: "block" }}>{t.name}</span><span className="muted" style={{ fontSize: "0.8em", display: "block" }}>{t.why}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack" style={{ "--gap": "10px" } as CSSProperties} aria-labelledby="choose-h">
        <h2 id="choose-h" style={{ fontSize: "1.3em" }}>You choose</h2>
        <div className="list">
          {HOME_TILES.filter((t) => !isLocked(t.id)).map((t) => (
            <label key={t.id} className="list-row" style={{ minHeight: 72 }}>
              <span className="grow" style={{ fontWeight: 600 }}>{t.name}</span>
              <Toggle checked={showsTile(state, t.id)} onChange={(v) => flip(t.id, v)} label={t.name} />
            </label>
          ))}
        </div>
        <p className="muted" style={{ fontSize: "0.8em" }}>Things that need you today, like your check-in or Undo, still show when they're due.</p>
      </section>
    </div>
  );
}
