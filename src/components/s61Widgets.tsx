// Sprint 61: small pieces that sit on existing screens. Care words underlined in a note, with a small popover for each
// meaning (CC-489); Copy link on a Help board task or an appointment (CC-563); and the small card a pasted link shows in
// the family chat (CC-563 AC2). Every rule lives in the data modules; these only show what they allow and call the actions.

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, HandHeart, Link2 } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import { ASK_CARE_TEAM, splitCareWords, type CareWord } from "../data/careWords";
import { COPIED, COPY_FAILED, KIND_LABEL, linkCards, resolveItem } from "../data/itemLinks";
import { itemPath, type ItemKind } from "../lib/itemLink";
import { MotionIcon, useToast } from "./ui";

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-489: care words in a note                                                                                     */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * Text with each listed care word as a button that shows its plain meaning. The words themselves are unchanged: the
 * text reads exactly as written, with or without the buttons, and nothing is saved or sent. Text with no listed word
 * renders as the plain text it is.
 */
export function CareText({ text }: { text: string }) {
  const pieces = splitCareWords(text);
  if (!pieces.some((p) => p.word)) return <>{text}</>;
  return <CareWords pieces={pieces} />;
}

function CareWords({ pieces }: { pieces: ReturnType<typeof splitCareWords> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  const [shift, setShift] = useState(0);
  const root = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const base = useId();

  const close = (focus: boolean) => {
    const at = open;
    setOpen(null);
    setSaid("");
    setShift(0);
    if (focus && at !== null) buttons.current.get(at)?.focus();
  };
  const toggle = (i: number, w: CareWord) => {
    if (open === i) { close(false); return; }
    setShift(0);
    setOpen(i);
    // AC4: the meaning is announced, once, by the polite live region below.
    setSaid(`${w.term}: ${w.meaning} ${ASK_CARE_TEAM}`);
  };

  // AC1: Escape or a tap outside closes the meaning; Escape puts focus back on the word.
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(true); } };
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  });

  // The popover stays on screen on a narrow phone: it moves left when the word sits near the right edge.
  useLayoutEffect(() => {
    if (open === null || !pop.current || typeof window === "undefined") return;
    const r = pop.current.getBoundingClientRect();
    const over = r.right - (window.innerWidth - 8);
    if (over > 0) setShift(-Math.min(over, Math.max(0, r.left - 8)));
  }, [open]);

  return (
    <span ref={root} className="cw-text">
      {pieces.map((p, i) => {
        const w = p.word;
        if (!w) return <Fragment key={i}>{p.text}</Fragment>;
        const isOpen = open === i;
        const id = `${base}-${i}`;
        return (
          <span key={i} className="cw-wrap">
            <button type="button" className="cw-word" aria-expanded={isOpen} aria-controls={isOpen ? id : undefined}
              ref={(el) => { if (el) buttons.current.set(i, el); else buttons.current.delete(i); }} onClick={() => toggle(i, w)}>{p.text}</button>
            {isOpen && (
              <span id={id} ref={pop} className="cw-pop" role="note" style={{ "--cw-shift": `${shift}px` } as CSSProperties}>
                <b className="cw-term">{w.term}</b> <span className="cw-mean">{w.meaning}</span> <span className="cw-ask">{ASK_CARE_TEAM}</span>
              </span>
            )}
          </span>
        );
      })}
      <span className="sr-only" aria-live="polite">{said}</span>
    </span>
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* CC-563: Copy link, and the card a pasted link shows in the chat                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

/** The address a person can paste anywhere; it opens this app at the item. */
export const fullLink = (path: string) => (typeof window === "undefined" ? path : `${window.location.origin}${window.location.pathname}#${path}`);
const origin = () => (typeof window === "undefined" ? undefined : window.location.origin);

/** AC1: on a task or an appointment the person can see. A refused copy keeps the link on screen to copy by hand. */
export function CopyItemLink({ kind, id }: { kind: ItemKind; id: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [failed, setFailed] = useState("");
  const me = meId(state.persona);
  if (!resolveItem(state, me, kind, id)) return null;
  const copy = async () => {
    const link = fullLink(itemPath(kind, id));
    actions.copyItemLink(kind, id);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("No clipboard here");
      await navigator.clipboard.writeText(link);
      setFailed("");
      toast(COPIED);
    } catch {
      setFailed(link);
    }
  };
  return (
    <div className="s61-copy">
      <button type="button" className="btn sm plain s61-copy-btn" onClick={() => void copy()}><MotionIcon icon={Link2} size={16} /> Copy link</button>
      {failed && <p className="s61-copy-fail" role="status"><span>{COPY_FAILED}</span> <span className="s61-link-text">{failed}</span></p>}
    </div>
  );
}

/** AC2: in a chat message, each link to an item this reader may see shows as a small card with its title only. */
export function ItemLinkCards({ text }: { text: string }) {
  const { state } = useStore();
  const p = state.persona ?? "guardian";
  const cards = linkCards(state, meId(state.persona), text, origin());
  if (!cards.length) return null;
  return (
    <span className="s61-cards">
      {cards.map((c) => (
        <Link key={`${c.kind}-${c.id}`} className="s61-card" to={`/app/${p}/item/${c.kind}/${c.id}`}>
          <MotionIcon icon={c.kind === "task" ? HandHeart : CalendarClock} size={18} />
          <span className="s61-card-text"><span className="s61-card-kind">{KIND_LABEL[c.kind]}</span> <span className="s61-card-title">{c.title}</span></span>
        </Link>
      ))}
    </span>
  );
}
