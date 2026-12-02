import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { LayoutGrid } from "lucide-react";
import { useStore } from "../data/store";
import { HOME_TILES, hiddenTiles, isLocked, shownCount, suggestionChanges, tileName } from "../data/homeTiles";
import type { HomeTileId } from "../data/types";
import { Sheet, Toggle, useToast } from "./ui";

// Sprint 30: Easier for Elder. CC-272: the parts of "My home" that live outside Elder's own page: the prompt on her
// home when Guardian has suggested a layout, and the section in Guardian's settings where the suggestion is made.

/** A list of tile names in plain words: "Call my person, My day and Family chat". */
export function namesLine(ids: HomeTileId[]) {
  const names = ids.map(tileName);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** On Elder's home: Guardian has suggested a layout. Nothing changes unless she says yes on "My home". */
export function ElderLayoutPrompt() {
  const { state } = useStore();
  if (!suggestionChanges(state)) return null;
  return (
    <section className="panel elder-layout-prompt" aria-label="A new layout from Guardian">
      <LayoutGrid size={36} aria-hidden="true" style={{ flex: "none" }} />
      <div className="grow">
        <b style={{ display: "block" }}>Guardian suggested a new layout for your home</b>
        <span className="muted" style={{ display: "block", fontSize: "0.85em" }}>Nothing changes unless you say yes.</span>
      </div>
      <Link className="btn lg" to="/app/elder/my-home">Look at it</Link>
    </section>
  );
}

/** In Guardian's settings: what Elder's home shows, and a layout Guardian can suggest for her to accept. */
export function GuardianHomeLayout() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState<HomeTileId[]>([]);
  const sug = state.settings.elderTileSuggestion;
  const shown = HOME_TILES.filter((t) => !hiddenTiles(state).includes(t.id)).map((t) => t.id);
  const start = () => { setHidden(hiddenTiles(state)); setOpen(true); };
  const flip = (id: HomeTileId, show: boolean) => setHidden((h) => (show ? h.filter((x) => x !== id) : [...h, id]));
  const count = HOME_TILES.filter((t) => !hidden.includes(t.id)).length;
  return (
    <section id="elder-home" className="stack" style={{ "--gap": "8px" } as CSSProperties} aria-labelledby="elder-home-h">
      <h2 className="section-title" id="elder-home-h">Elder's home screen</h2>
      <div className="panel flat small stack" style={{ "--gap": "6px" } as CSSProperties}>
        <p>Elder's home shows {shownCount(state)} tiles: {namesLine(shown)}.</p>
        <p className="muted">Elder chooses what's on her home. You can suggest a layout, and nothing changes until she accepts it. Her medicines and SOS always stay.</p>
      </div>
      {sug ? (
        <div className="panel flat small row wrap" style={{ "--gap": "10px" } as CSSProperties} role="status">
          <span className="grow">Waiting for Elder to look at your suggestion: {HOME_TILES.length - sug.hidden.length} tiles.</span>
          <button className="btn secondary" onClick={() => { actions.withdrawHomeLayout(); toast("Suggestion taken back"); }}>Take it back</button>
        </div>
      ) : (
        <button className="btn secondary" style={{ alignSelf: "flex-start" }} onClick={start}>Suggest a layout</button>
      )}
      {open && (
        <Sheet title="Suggest a layout for Elder's home" onClose={() => setOpen(false)}>
          <form className="stack" style={{ "--gap": "12px" } as CSSProperties} onSubmit={(e) => { e.preventDefault(); actions.suggestHomeLayout(hidden); setOpen(false); toast("Sent to Elder. Nothing changes until she accepts it."); }}>
            <p>Pick the tiles you think would help Elder most. She sees your suggestion and decides.</p>
            <div className="list flat">
              {HOME_TILES.filter((t) => !isLocked(t.id)).map((t) => (
                <label key={t.id} className="list-row" style={{ minHeight: 56 }}>
                  <span className="grow">{t.name}</span>
                  <Toggle checked={!hidden.includes(t.id)} onChange={(v) => flip(t.id, v)} label={t.name} />
                </label>
              ))}
            </div>
            <p className="muted small">Always shown: My medicines and SOS. Her home would show {count} tiles.</p>
            <button className="btn lg block">Send to Elder</button>
          </form>
        </Sheet>
      )}
    </section>
  );
}
