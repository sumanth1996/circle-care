import { useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, HandHeart, Package, PackageCheck, PackageOpen, PackagePlus, Receipt, Trash2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId, nameOf } from "../data/selectors";
import { can, roleOf } from "../data/policy";
import {
  COST_MAX_CENTS, MASKED, NAMES_HEADING, NAME_MAX, PICKUP_BUTTON, PICKUP_TITLE, SHARE_READY,
  canAddPickupCost, canAskPickup, canFlag, monthLabel, monthSpend, money, nameCandidates, openPickup, parseCost, pickupCandidates,
  spendMonths, suppliesOf, supplyNamesPeople, supplyView,
} from "../data/careSupplies";
import type { CareSupply, HelpRequest } from "../data/types";
import { fmtShortDay, fmtTime } from "../lib/time";
import { Avatar, Sheet, Toggle, useToast } from "./ui";
import "./sprint40.css";

// Sprint 40: Shared Care Supplies (CC-322 – CC-324). Separate from medicine supply (CC-121). Item names say what care
// Elder needs: only Elder and the people she picks under "Care supply names" see them; everyone else sees "Care supplies".
// Costs are Elder's and Guardian's alone. There's no Share button until cost sharing (CC-169) is built.

const when = (iso: string) => `${fmtShortDay(iso)} at ${fmtTime(new Date(iso))}`;
const pickupName = (name: string) => `Pick up ${/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name}`;

/** CC-323: Guardian picks who to ask. Each line says what that person will see. */
function PickupSheet({ item, onClose }: { item: CareSupply; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const people = pickupCandidates(state);
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <Sheet title={PICKUP_BUTTON} onClose={onClose}>
      <div className="stack" style={{ "--gap": "12px" } as CSSProperties}>
        <p style={{ margin: 0 }}>It goes on the Help board for today. The people you pick are told "{PICKUP_TITLE}", never the item.</p>
        {people.length === 0 && <p className="muted" style={{ margin: 0 }}>There's nobody to ask yet. Invite family on Care circle.</p>}
        <fieldset className="stack cs-people" style={{ "--gap": "8px" } as CSSProperties}>
          <legend className="small" style={{ fontWeight: 600 }}>Who to ask</legend>
          {people.map(({ m, seesName }) => (
            <label key={m.id} className="row cs-person">
              <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} />
              <Avatar m={m} size={30} />
              <span className="grow">{m.short}<span className="tiny" style={{ display: "block" }}>Sees "{seesName ? pickupName(item.name) : PICKUP_TITLE}"</span></span>
            </label>
          ))}
        </fieldset>
        <button className="btn lg block" disabled={!picked.length} onClick={() => { actions.askSupplyPickup(item.id, picked); onClose(); toast(`Asked ${picked.length === 1 ? nameOf(state, picked[0]) : `${picked.length} people`}`); }}>
          <HandHeart size={18} /> Send request
        </button>
        <button className="btn lg block plain" onClick={onClose}>Not now</button>
      </div>
    </Sheet>
  );
}

/** One item, for someone who sees the names. */
function SupplyRow({ it, onAsk }: { it: CareSupply; onAsk: (it: CareSupply) => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const flag = canFlag(state, me);
  const canWrite = can(state, me, "write", "careSupplies");
  const pickup = openPickup(state, it);
  const Icon = it.low ? PackageOpen : PackageCheck;
  return (
    <li className={`list-row cs-row ${it.low ? "low" : ""}`}>
      <Icon size={24} className="cs-icon" aria-hidden="true" />
      <span className="grow">
        <b className="cs-name">{it.name}</b>
        {it.low && <span className="badge orange cs-badge">Running low</span>}
        <span className="list-sub" style={{ display: "block" }}>
          {it.low && it.lowBy && it.lowAt ? `Flagged by ${it.lowBy === me ? "you" : nameOf(state, it.lowBy)}, ${when(it.lowAt)}`
            : it.restockedAt && it.restockedBy ? `Restocked by ${it.restockedBy === me ? "you" : nameOf(state, it.restockedBy)}, ${fmtShortDay(it.restockedAt)}` : "Stocked"}
        </span>
        {pickup && <span className="list-sub cs-pickup" style={{ display: "block" }}>{pickup.status === "claimed" && pickup.claimedBy ? `${nameOf(state, pickup.claimedBy)} is picking it up` : "Pick-up asked, waiting for someone"}</span>}
      </span>
      <span className="row wrap cs-actions" style={{ "--gap": "6px" } as CSSProperties}>
        {flag && !it.low && <button className="btn secondary sm" onClick={() => { actions.flagSupplyLow(it.id); toast("Flagged as running low"); }}>Running low</button>}
        {flag && it.low && <button className="btn secondary sm" onClick={() => { actions.markSupplyRestocked(it.id); toast("Marked restocked"); }}>Restocked</button>}
        {it.low && !pickup && canAskPickup(state, me) && <button className="btn sm" onClick={() => onAsk(it)}>{PICKUP_BUTTON}</button>}
        {canWrite && <button className="btn plain sm" onClick={() => { actions.removeCareSupply(it.id); toast("Taken off the list"); }} aria-label={`Remove ${it.name}`}><Trash2 size={18} /></button>}
      </span>
    </li>
  );
}

/** CC-322: the shared list. Names only for Elder and the people she picked; low items first. */
function SupplyList() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const isElder = state.persona === "elder";
  const view = supplyView(state, me);
  const canWrite = can(state, me, "write", "careSupplies");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [asking, setAsking] = useState<CareSupply | null>(null);
  if (!view) return null;
  const add = () => {
    const n = name.trim().replace(/\s+/g, " ");
    if (!n) return;
    if (suppliesOf(state).some((x) => x.name.toLowerCase() === n.toLowerCase())) { setErr("That's already on the list."); return; }
    actions.addCareSupply(n);
    setName(""); setErr("");
    toast("Added to the list");
  };
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="cs-list-h">
      <h2 id="cs-list-h" className="section-title" style={{ margin: 0 }}><Package size={20} aria-hidden="true" /> {isElder ? "My care supplies" : "Care supplies"}</h2>
      {view.names ? (
        view.items.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing on the list yet.</p> : (
          <ul className="list cs-list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {view.items.map((it) => <SupplyRow key={it.id} it={it} onAsk={setAsking} />)}
          </ul>
        )
      ) : (
        <div className="cs-masked" role="status">
          <b>{MASKED}</b>
          <span>{view.total === 0 ? "Nothing on the list yet." : view.low === 0 ? "Nothing is running low." : `${view.low} running low.`}</span>
        </div>
      )}
      {!view.names && <p className="tiny" style={{ margin: 0 }}>Elder chooses who sees what's on the list.</p>}
      {canWrite && view.names && (
        <form className="stack cs-form" style={{ "--gap": "10px" } as CSSProperties} aria-label="Add a care supply" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="field"><span>Add a care supply</span>
            <input className="input" value={name} maxLength={NAME_MAX} placeholder="Pads" onChange={(e) => { setName(e.target.value); setErr(""); }} />
          </label>
          {err && <p className="small cs-error" role="alert">{err}</p>}
          <button className="btn secondary" type="submit" disabled={!name.trim()}><PackagePlus size={18} /> Add</button>
        </form>
      )}
      {view.names && (
        <p className="tiny" style={{ margin: 0 }}>
          Only {isElder ? "you" : "Elder"} and the people {isElder ? "you pick" : "she picks"} under "{NAMES_HEADING}" see these names. Everyone else sees "{MASKED}". A notification never names an item.
        </p>
      )}
      {asking && <PickupSheet item={asking} onClose={() => setAsking(null)} />}
    </section>
  );
}

/** CC-324: Elder's and Guardian's month view: the total and each item's cost. No Share button yet (CC-169). */
function MonthSpend() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  const months = spendMonths(state);
  const [i, setI] = useState(0);
  const [form, setForm] = useState({ supplyId: "", amount: "" });
  const [err, setErr] = useState("");
  const month = months[Math.min(i, months.length - 1)];
  const spend = monthSpend(state, me, month);
  if (!spend) return null;
  const items = suppliesOf(state);
  const other = roleOf(state, me) === "elder" ? "Guardian" : "Elder";
  const add = () => {
    const cents = parseCost(form.amount);
    if (!form.supplyId) { setErr("Pick an item."); return; }
    if (cents === null) { setErr(`Enter an amount like 12.50, up to ${money(COST_MAX_CENTS)}.`); return; }
    actions.addSupplyCost(form.supplyId, cents);
    setForm({ supplyId: "", amount: "" }); setErr(""); setI(0);
    toast("Cost added");
  };
  return (
    <section className="panel stack cs-spend" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="cs-spend-h">
      <h2 id="cs-spend-h" className="section-title" style={{ margin: 0 }}><Receipt size={20} aria-hidden="true" /> Spent on care supplies</h2>
      <div className="row between cs-month" role="group" aria-label="Month">
        <button className="btn plain sm" disabled={i >= months.length - 1} onClick={() => setI(i + 1)} aria-label="Earlier month"><ChevronLeft size={20} /></button>
        <b aria-live="polite">{monthLabel(month)}</b>
        <button className="btn plain sm" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Later month"><ChevronRight size={20} /></button>
      </div>
      <p className="cs-total"><span className="tiny" style={{ display: "block" }}>Total for {monthLabel(month)}</span><b>{money(spend.total)}</b></p>
      {spend.items.length === 0 ? <p className="muted small" style={{ margin: 0 }}>Nothing spent on care supplies this month.</p> : (
        <ul className="list" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-label={`Cost of each item in ${monthLabel(month)}`}>
          {spend.items.map((x) => (
            <li key={x.supplyId || "all"} className="list-row cs-cost-row"><span className="grow">{x.name}</span><b>{money(x.cents)}</b></li>
          ))}
        </ul>
      )}
      {/* CC-324 criterion 3: Share stays hidden until cost sharing (CC-169) is built. */}
      {SHARE_READY && <button className="btn secondary">Share</button>}
      {items.length > 0 && (
        <form className="stack cs-form" style={{ "--gap": "10px" } as CSSProperties} aria-label="Add a cost" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <div className="cs-cost-fields">
            <label className="field"><span>Item</span>
              <select className="input" value={form.supplyId} onChange={(e) => { setForm({ ...form, supplyId: e.target.value }); setErr(""); }}>
                <option value="">Pick one</option>
                {items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Amount ($)</span>
              <input className="input" inputMode="decimal" value={form.amount} placeholder="12.50" onChange={(e) => { setForm({ ...form, amount: e.target.value }); setErr(""); }} />
            </label>
          </div>
          {err && <p className="small cs-error" role="alert">{err}</p>}
          <button className="btn secondary" type="submit">Add a cost for this month</button>
        </form>
      )}
      <p className="tiny" style={{ margin: 0 }}>Only you and {other} see costs. Family and caregivers never do.</p>
    </section>
  );
}

/** CC-322 – CC-324: the care supplies page, for each person. */
export function CareSuppliesPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const isElder = state.persona === "elder";
  const home = isElder ? "/app/elder" : state.persona === "family" ? "/app/family" : `/app/${state.persona}`;
  const readable = can(state, me, "read", "careSupplies");
  return (
    <div className={`page ${isElder ? "" : "narrow"} stack cs-page`} style={{ "--gap": "18px" } as CSSProperties}>
      <button className="btn ghost notes-back" style={isElder ? { fontSize: "inherit" } : undefined} onClick={() => nav(home)}><ArrowLeft /> {isElder ? "Home" : "Back"}</button>
      <div className="page-head"><div><p className="page-kicker">Shared list</p><h1>{isElder ? "My care supplies" : "Care supplies"}</h1></div></div>
      {!readable ? (
        <p className="muted">{roleOf(state, me) === "pro" ? "You can see the care supplies list while you're on shift." : "The care supplies list isn't shared with you right now."}</p>
      ) : (
        <>
          {/* No example items here: an example like "pads" would tell someone who can't see the names too much. */}
          <p className="muted small" style={{ margin: 0 }}>Everyday things {isElder ? "you use for your" : "Elder uses for her"} care. Medicines are tracked on their own.</p>
          <SupplyList />
          <MonthSpend />
          {isElder && <p className="small muted cs-privacy-note">You choose who sees the names on your list, in <Link to="/app/elder/privacy">My privacy</Link>.</p>}
        </>
      )}
    </div>
  );
}

/* ---------------- On the Help board (CC-323) ---------------- */

/** CC-323 criterion 2: after a pick-up is done, the person who did it can add what it cost. Only Elder and Guardian see it. */
export function PickupCost({ r }: { r: HelpRequest }) {
  const { state, actions } = useStore();
  const me = meId(state.persona);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <p className="small cs-saved" role="status">Saved. Only Elder and Guardian see what it cost.</p>;
  if (!canAddPickupCost(state, me, r)) return null;
  return (
    <form className="row wrap cs-pickup-cost" style={{ "--gap": "8px" } as CSSProperties} aria-label="What it cost" onSubmit={(e) => {
      e.preventDefault();
      const cents = parseCost(text);
      if (cents === null) { setErr(`Enter an amount like 12.50, up to ${money(COST_MAX_CENTS)}.`); return; }
      actions.addPickupCost(r.id, cents);
      setSaved(true);
    }}>
      <label className="field grow"><span>What did it cost? (optional)</span>
        <input className="input" inputMode="decimal" value={text} placeholder="12.50" onChange={(e) => { setText(e.target.value); setErr(""); }} />
      </label>
      <button className="btn secondary sm" type="submit" disabled={!text.trim()}>Save</button>
      {err && <p className="small cs-error" role="alert" style={{ flexBasis: "100%" }}>{err}</p>}
      <p className="tiny" style={{ margin: 0, flexBasis: "100%" }}>Only Elder and Guardian see costs.</p>
    </form>
  );
}

/* ---------------- Privacy Center (CC-322) ---------------- */

/** CC-322 criterion 2: "Care supply names". Only Elder chooses; until she does, only Guardian sees them. */
export function PrivacyCareSupplyNames() {
  const { state, actions } = useStore();
  const toast = useToast();
  const isElder = state.persona === "elder";
  if (!isElder && state.persona !== "guardian") return null;
  const picked = supplyNamesPeople(state);
  return (
    <section className="panel stack" style={{ "--gap": "12px" } as CSSProperties} aria-labelledby="pc-supplies">
      <div className="row">
        <Package size={30} color="var(--blue)" style={{ flex: "none" }} aria-hidden="true" />
        <div className="grow"><b id="pc-supplies">{NAMES_HEADING}</b><p className="muted small">{isElder ? "Your" : "Elder's"} care supplies, like pads or gloves, can say a lot about {isElder ? "your" : "her"} care. Only {isElder ? "you" : "Elder"} and the people {isElder ? "you pick" : "she picks"} see the names. Everyone else sees "{MASKED}". {state.settings.careSupplyNamesTo ? "" : `Until ${isElder ? "you choose" : "she chooses"}, only Guardian sees them.`}</p></div>
        {isElder && <Link className="btn sm secondary" to="/app/elder/supplies">Open</Link>}
      </div>
      <div className="stack" style={{ "--gap": "8px" } as CSSProperties} role="group" aria-labelledby="pc-supplies">
        {nameCandidates(state).map((m) => {
          const on = picked.includes(m.id);
          return (
            <div key={m.id} className="row">
              <Avatar m={m} size={30} />
              <span className="grow">{m.short} <span className="tiny">{m.relation}</span></span>
              {isElder
                ? <Toggle checked={on} onChange={(v) => { actions.setSupplyNamesTo(v ? [...picked, m.id] : picked.filter((x) => x !== m.id)); toast(v ? `${m.short} will see the names` : `${m.short} won't see the names`); }} label={`${m.short} sees the names of my care supplies`} />
                : <span className={`badge ${on ? "green" : ""}`}>{on ? "Sees names" : "Doesn't"}</span>}
            </div>
          );
        })}
      </div>
      {!isElder && <p className="tiny" style={{ margin: 0 }}>Only Elder can change this.</p>}
    </section>
  );
}
