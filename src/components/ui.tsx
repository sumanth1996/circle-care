import { createContext, useCallback, useContext, useEffect, useState, type ReactNode, type CSSProperties } from "react";
import { X, Coffee, Droplets, Footprints, Utensils, GlassWater, Phone, Pill, Heart, Check, type LucideIcon } from "lucide-react";
import { photos, type PhotoKey } from "../data/images";
import type { Member, Medication } from "../data/types";
import { RingArcs } from "./ring";
import { AVATAR_TINT, ROLE_TONE, TILE_TINT, initialsOf, tileInk } from "./tones";
import { Link } from "react-router-dom";
import { motionFor } from "./iconMotion";
import { ADD_MY_OWN, EXAMPLE_TAG, SEE_EXAMPLE, type ExampleSet } from "../data/examples";
import "./icon-motion.css";
import { speak as speakText } from "../lib/readAloud";

export const taskIcons: Record<string, LucideIcon> = { coffee: Coffee, droplets: Droplets, footprints: Footprints, utensils: Utensils, "glass-water": GlassWater, phone: Phone, pill: Pill, heart: Heart };

export function Photo({ k, w = 1200, className, style, eager }: { k: PhotoKey; w?: number; className?: string; style?: CSSProperties; eager?: boolean }) {
  const p = photos[k];
  const [failed, setFailed] = useState(false);
  if (failed) return <div className={className} style={{ ...style, background: "linear-gradient(135deg,#fff4e5,#efeffd)" }} role="img" aria-label={p.alt} />;
  return <img className={className} style={style} src={p.src(w)} alt={p.alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setFailed(true)} />;
}

/** The design's type scale in px (tests/e2e/type-scale.json). */
const TYPE_SCALE = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 48, 64, 80, 96];

/**
 * CC-341 (Sprint 46): the text size for initials inside a circle `size` px wide: `ratio` of the circle, never under the
 * 12px floor, snapped to the nearest size on the type scale.
 */
export function initialsSize(size: number, ratio = 0.4): number {
  const want = Math.max(12, size * ratio);
  return TYPE_SCALE.reduce((best, px) => (Math.abs(px - want) < Math.abs(best - want) ? px : best), TYPE_SCALE[0]);
}

/**
 * CC-338 (Sprint 42): one avatar style. Initials only, never a photo, on a light tint of the person's role colour with
 * the initials in that colour (Elder orange, Caregiver teal, Guardian purple, Family member blue). The tint is light
 * enough for the initials to keep 4.5:1. Same size API as before.
 */
/** `quiet` draws the initials with CSS so they stay out of a labelled link's visible text (axe-core label-in-name rule). */
export function Avatar({ m, size = 40, quiet = false }: { m?: Member; size?: number; quiet?: boolean }) {
  if (!m) return <div className="avatar" style={{ width: size, height: size }} aria-hidden="true" />;
  const tone = ROLE_TONE[m.role] ?? "var(--muted)";
  return (
    <div className="avatar" data-role={m.role} style={{ width: size, height: size, fontSize: initialsSize(size, 0.4), color: tone, background: `color-mix(in srgb, ${tone} ${AVATAR_TINT}%, var(--paper))` }} aria-hidden="true" data-initials={quiet ? initialsOf(m.name) : undefined}>
      {quiet ? null : initialsOf(m.name)}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      <span className="knob" />
    </span>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Sheet({ title, onClose, children, actions }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grabber" />
        <div className="sheet-head">
          <h2 className="t-md">{title}</h2>
          <div className="row" style={{ "--gap": "8px" } as CSSProperties}>
            {actions}
            <button className="btn plain sm" style={{ width: 34, padding: 0 }} onClick={onClose} aria-label="Close"><X size={18} /></button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * CC-338 (Sprint 42): a calm line icon on a very light tint of its colour, with the icon drawn in that colour at
 * Lucide's default stroke. It replaces the solid coloured square with a white icon. A light colour is darkened just
 * enough for the icon to keep 3:1 on its tint (see tileInk).
 */
export function IconTile({ icon: Icon, color, size = 36 }: { icon: LucideIcon; color: string; size?: number }) {
  return (
    <span className="icon-tile" data-motion={motionFor(Icon)} style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), color: tileInk(color), background: `color-mix(in srgb, ${color} ${TILE_TINT}%, var(--paper))`, ["--ic" as string]: color } as CSSProperties} aria-hidden="true">
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}

/** CC-340: a bare line icon (no tile) that plays its own motion and glows softly, for tile headers and labels. */
export function MotionIcon({ icon: Icon, size = 16, color }: { icon: LucideIcon; size?: number; color?: string }) {
  return <Icon size={size} className="ic-motion" data-motion={motionFor(Icon)} color={color} aria-hidden="true" />;
}

/** A single progress ring. CC-328: drawn by the shared closing ring, so it has the same round caps and look.
    Give `label` (a sentence such as "5 of 6 doses given") when the ring is the only place the number shows. */
export function Ring({ value, size = 64, stroke = 8, color = "var(--green)", track = "var(--ring-track)", label, glow = false, children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; label?: string; glow?: boolean; children?: ReactNode }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="cr" style={{ width: size, height: size }} {...(label ? { role: "img", "aria-label": label } : {})}>
      <RingArcs total={1} done={v >= 1 ? 1 : 0} partial={v} size={size} stroke={stroke} colors={[color]} track={track} glow={glow} className="dr cr-svg" />
      <div className="cr-center">{children}</div>
    </div>
  );
}

export function PillArt({ med, size = 44 }: { med: Pick<Medication, "pill">; size?: number }) {
  const { color, shape } = med.pill;
  const w = shape === "round" ? size * 0.62 : size * 0.86;
  const h = shape === "round" ? size * 0.62 : size * 0.44;
  return (
    <div style={{ width: size, height: size, display: "grid", placeItems: "center", background: "var(--mist)", borderRadius: size * 0.3, flex: "none" }} aria-hidden="true">
      {shape === "capsule" ? (
        <div className="pill-art" style={{ width: w, height: h, borderRadius: h, background: `linear-gradient(90deg, ${color} 50%, #fff 50%)` }} />
      ) : (
        <div className="pill-art" style={{ width: w, height: h, borderRadius: shape === "round" ? "50%" : h, background: color }} />
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** CC-336 (Sprint 42): one empty state for every list. An icon, one sentence and one action.
    When the person can't add items, there is no button and the note says who can.
    The words for each list live in emptyCopy.ts: `<EmptyState icon={Pill} {...emptyCopy("meds", canAdd)} onAction={add} />`. */
export function EmptyState({ icon: Icon, text, action, onAction, to, whoCanAdd, tone = "var(--blue)", className, examples }: {
  icon: LucideIcon;
  /** One sentence: what goes here. */
  text: string;
  /** The button's words, such as "Add a medicine". Leave out when this person can't add. */
  action?: string;
  onAction?: () => void;
  /** Where the action goes, instead of onAction. */
  to?: string;
  /** Shown instead of a button, such as "Guardian adds medicines." */
  whoCanAdd?: string;
  tone?: string;
  /** Extra classes, such as "flat" inside a panel that already has a surface. */
  className?: string;
  /** Sprint 57, CC-536: a purpose line and examples marked "Example". Shown, never saved; "Add my own" closes them. */
  examples?: ExampleSet;
}) {
  const canAct = !!action && (!!onAction || !!to);
  const [showing, setShowing] = useState(false);
  return (
    <div className={`empty-state${className ? ` ${className}` : ""}`} role="status">
      <span className="empty-state-icon" data-motion={motionFor(Icon)} style={{ color: tileInk(tone), background: `color-mix(in srgb, ${tone} ${TILE_TINT}%, var(--paper))`, ["--ic" as string]: tone } as CSSProperties} aria-hidden="true"><Icon size={26} /></span>
      <p className="empty-state-text">{text}</p>
      {examples && <p className="s57-purpose">{examples.purpose}</p>}
      {examples && showing && (
        <ul className="s57-examples" aria-label="Examples">
          {examples.items.map((x) => <li key={x.title} className="s57-example"><strong>{x.title}<span className="s57-tag">{EXAMPLE_TAG}</span></strong><span className="tiny muted">{x.detail}</span></li>)}
        </ul>
      )}
      {examples && canAct && showing ? (
        to ? <Link className="btn" to={to} onClick={() => setShowing(false)}>{ADD_MY_OWN}</Link> : <button type="button" className="btn" onClick={() => { setShowing(false); onAction?.(); }}>{ADD_MY_OWN}</button>
      ) : canAct ? (
        to ? <Link className="btn" to={to}>{action}</Link> : <button type="button" className="btn" onClick={onAction}>{action}</button>
      ) : whoCanAdd ? (
        <p className="empty-state-who">{whoCanAdd}</p>
      ) : null}
      {examples && !showing && <button type="button" className="btn ghost" onClick={() => setShowing(true)}>{SEE_EXAMPLE}</button>}
    </div>
  );
}

/* ---------- Toasts ---------- */
export const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <ToastCtx.Provider value={setMsg}>
      {children}
      {msg && <div className="toast" role="status"><Check size={18} /> {msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Speech (on-device read-aloud, CC-72; one helper since CC-447) ---------- */
export function useSpeech() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const speak = useCallback((text: string) => {
    if (!supported) return;
    speakText(text);
  }, [supported]);
  return { supported, speak };
}

export function download(filename: string, data: string, type = "application/json") {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
