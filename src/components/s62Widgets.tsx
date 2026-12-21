// Sprint 62: small pieces that sit on existing screens. "Want a reminder for this?" right where a medicine, Help board
// task or visit was just saved (CC-577), the "Ask about reminders" switch in a person's own settings (CC-578), and the
// link that opens today's hand-off ready to print (CC-579). Every rule lives in src/data/itemReminders.ts and
// src/data/handoffPrint.ts.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BellRing, Printer } from "lucide-react";
import { useStore } from "../data/store";
import { meId, member } from "../data/selectors";
import * as rem from "../data/itemReminders";
import { mayPrint } from "../data/handoffPrint";
import { setupShows } from "../data/setup";
import type { ReminderItemKind } from "../data/types";
import { MotionIcon, Toggle, useToast } from "./ui";
// sprint62.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;

/**
 * CC-577: watches a list of item ids on the screen where they are added. Ids already there when the screen opened are
 * never asked about; a new one this person may be asked about opens the card, right by the save. Nothing is kept here:
 * the answer is kept on the item itself.
 */
export function useNewItem(kind: ReminderItemKind, ids: readonly string[]) {
  const { state } = useStore();
  const known = useRef<Set<string> | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const key = ids.join("|");
  const me = meId(state.persona);
  useEffect(() => {
    const list = key ? key.split("|") : [];
    if (!known.current) { known.current = new Set(list); return; }
    const fresh = list.filter((id) => !known.current!.has(id));
    for (const id of fresh) known.current.add(id);
    const ask = fresh.find((id) => rem.canAsk(state, me, kind, id));
    if (ask) setItemId(ask);
    // Only a change in the list of ids matters; the state is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { itemId, done: () => setItemId(null) };
}

/** CC-577: one calm card with the alert style already picked. Shown only while the item can still be asked about. */
export function ReminderAsk({ kind, itemId, onDone }: { kind: ReminderItemKind; itemId: string | null; onDone: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = meId(state.persona);
  if (!itemId || !rem.canAsk(state, me, kind, itemId)) return null;
  const h = `s62-rem-h-${kind}`;
  return (
    <section className="panel s62-rem" aria-labelledby={h} data-testid="reminder-ask">
      <span className="icon-tile s62-rem-icon" data-motion="pop" aria-hidden="true"><MotionIcon icon={BellRing} size={20} color="var(--guard)" /></span>
      <div className="stack s62-rem-body" style={gap("8px")}>
        <h2 id={h} className="s62-rem-q">{rem.REMINDER_ASK}</h2>
        <p className="small s62-rem-line">{rem.styleLine(state, me)}</p>
        <div className="row wrap" style={gap("8px")}>
          <button type="button" className="btn sm" onClick={() => { actions.setItemReminder(kind, itemId); toast("Reminder set"); onDone(); }}>{rem.REMINDER_YES}</button>
          <button type="button" className="btn sm secondary" onClick={() => { actions.declineItemReminder(kind, itemId); onDone(); }}>{rem.REMINDER_NO}</button>
        </div>
      </div>
    </section>
  );
}

/** CC-578: the switch, in the person's existing notification settings. */
export function AskRemindersToggle() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = member(state, meId(state.persona));
  if (!me || me.role === "elder") return null;
  const on = me.askReminders !== false;
  return (
    <section className="panel stack" style={gap("6px")} aria-labelledby="s62-ask-h">
      <h2 id="s62-ask-h" className="ct-h"><MotionIcon icon={BellRing} size={20} /> Reminders for new items</h2>
      <label className="list-row s62-row">
        <span className="grow">{rem.ASK_SWITCH}<span className="list-sub" style={{ display: "block" }}>{on ? rem.ASK_SWITCH_ON : rem.ASK_SWITCH_OFF}</span></span>
        <Toggle checked={on} onChange={(v) => { actions.setAskReminders(v); toast(v ? "We'll ask about reminders" : "We won't ask about reminders"); }} label={rem.ASK_SWITCH} />
      </label>
    </section>
  );
}

/** CC-579: opens today's hand-off, ready to print, for the people who read hand-offs. */
export function PrintHandoffLink({ className = "btn secondary" }: { className?: string }) {
  const { state } = useStore();
  const p = state.persona;
  if (!p || !mayPrint(state, meId(p))) return null;
  return <Link to={`/app/${p}/handoff-print`} className={`${className} s62-print-link`}><Printer size={18} aria-hidden="true" /> Print today's hand-off</Link>;
}

/**
 * CC-574: "See it" on the homepage's Start a circle card lands on Guardian's home with ?see=setup. Her setup checklist
 * shows only on a new account, so this loads the demo's New Account scenario (the same as the presenter control, with
 * dummy profiles only; Reset demo brings the full demo back), then shows the list. Nothing is drawn here.
 */
export function SeeSetup() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const asked = params.get("see") === "setup";
  useEffect(() => {
    if (!asked) return;
    if (!setupShows(state)) { actions.loadNewAccount(); toast("New account loaded: only Guardian has joined so far (dummy profiles)"); }
    setParams({}, { replace: true });
    // Once the list has drawn, bring it into view. Not cleared when the address loses ?see=setup a moment later.
    setTimeout(() => document.getElementById("setup-h")?.scrollIntoView?.({ block: "center" }), 150);
    // Runs once for the ?see=setup it was opened with.
  }, [asked]);
  return null;
}
