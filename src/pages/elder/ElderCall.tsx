import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Phone } from "lucide-react";
import { useStore } from "../../data/store";
import { Avatar } from "../../components/ui";
import { activeAway } from "../../data/away";
import { DIDNT_CATCH, callList, telOf } from "../../data/elderCalls";
import "./elder.css";
import "../../components/sprint41.css"; // Sprint 41, CC-137: the "I didn't catch that" line

/**
 * CC-69: one-tap call to up to three favorite people.
 * Sprint 41: `?first=` puts that person first, from a weekly call on her home (CC-141 AC5), and `?heard=unknown` says
 * her voice call didn't match anyone, so she taps who to call (CC-137 AC4).
 */
export default function ElderCall() {
  const { state } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  // CC-231: while Guardian is away, the person covering comes first.
  const cover = activeAway(state)?.backupId;
  const favs = callList(state, params.get("first"));
  const missed = params.get("heard") === "unknown";
  return (
    <div className="page stack" style={{ "--gap": "18px" } as React.CSSProperties}>
      <button className="btn ghost" style={{ alignSelf: "flex-start", fontSize: "inherit", paddingLeft: 0 }} onClick={() => nav("/app/elder")}><ArrowLeft /> Home</button>
      {missed && <p className="vc-heard" role="status">{DIDNT_CATCH}</p>}
      <h1 style={{ fontSize: "1.8em" }}>Who would you like to call?</h1>
      <div className="call-grid">
        {favs.map((m) => {
          const rel = m.id === cover ? "Covering for Guardian" : m.relation.split(" · ")[0];
          return (
            <a key={m.id} href={telOf(m)} className="call-card" aria-label={`Call ${m.short}, ${rel}`}>
              <Avatar m={m} size={88} quiet />
              <span><span style={{ display: "block" }}>{m.short}</span>{" "}<span className="muted" style={{ fontSize: "0.6em", fontWeight: 500 }}>{rel}</span></span>
              <span className="call-btn"><Phone size={30} /></span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
