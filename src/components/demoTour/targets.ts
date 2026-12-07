// CC-333: finding the one control a tour step asks for on the screen that is showing, by the roles and words
// the screens already use (no hooks in other screens' code), and marking it with a highlight.

import { normalizeName, type TargetSpec } from "./model";

/** The attribute the highlight style hangs on. React never sets it, so a re-render does not wipe it. */
export const TARGET_ATTR = "data-demo-target";

const CONTROLS = "button, a[href], [role='button'], [role='link'], input[type='checkbox'], input[type='radio'], summary";
const ROWS = "a[href], button, [role='button'], li, .list-row";

function usable(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest(".dt-coach, [aria-hidden='true'], [inert]")) return false;
  if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return false;
  return el.getClientRects().length > 0;
}

/** The words a control is known by: aria-label, else its text. */
export function accessibleText(el: Element): string {
  return normalizeName(el.getAttribute("aria-label") || el.textContent);
}

/** Of the elements whose text matches, the innermost ones (no matching child), so the row and not the page wins. */
function innermost(doc: Document, re: RegExp): HTMLElement[] {
  const root = doc.querySelector("main#main, main") ?? doc.body;
  const all = Array.from(root.querySelectorAll<HTMLElement>("*:not(script):not(style):not(svg *)")).filter((el) => re.test(normalizeName(el.textContent)) && usable(el));
  return all.filter((el) => !all.some((o) => o !== el && el.contains(o)));
}

/** Keeps a control only when the nearest container that holds the `near` words holds no other matching control. */
function inRowWith(el: HTMLElement, near: RegExp, matches: HTMLElement[]): boolean {
  let node: HTMLElement | null = el.parentElement;
  for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
    if (near.test(normalizeName(node.textContent))) return matches.filter((m) => node!.contains(m)).length === 1;
  }
  return false;
}

function findOne(spec: TargetSpec, doc: Document): HTMLElement | null {
  if (spec.look && spec.text) {
    const hits = innermost(doc, spec.text).filter((el) => !spec.near || spec.near.test(normalizeName((el.closest(ROWS) ?? el).textContent)));
    const el = hits[0];
    return el ? ((el.closest(ROWS) as HTMLElement | null) ?? el) : null;
  }
  let list = Array.from(doc.querySelectorAll<HTMLElement>(spec.selector ?? CONTROLS)).filter(usable);
  if (spec.text) list = list.filter((el) => spec.text!.test(accessibleText(el)));
  if (spec.near) { const all = list; list = list.filter((el) => inRowWith(el, spec.near!, all)); }
  return list[0] ?? null;
}

/** The first spec for this path whose control is on the page, with the control. */
export function findTarget(specs: TargetSpec[], path: string, doc: Document = document): { spec: TargetSpec; el: HTMLElement } | null {
  for (const spec of specs) {
    if (!spec.route.test(path)) continue;
    const el = findOne(spec, doc);
    if (el) return { spec, el };
  }
  return null;
}

/** The say-line for this path even when the control isn't drawn yet (the first spec whose route matches). */
export function routeSpec(specs: TargetSpec[], path: string): TargetSpec | null {
  return specs.find((s) => s.route.test(path)) ?? null;
}

/** Moves the highlight to `el` (or clears it). */
export function markTarget(el: HTMLElement | null, kind: "press" | "look" = "press", doc: Document = document) {
  doc.querySelectorAll(`[${TARGET_ATTR}]`).forEach((x) => { if (x !== el) x.removeAttribute(TARGET_ATTR); });
  if (el && el.getAttribute(TARGET_ATTR) !== kind) el.setAttribute(TARGET_ATTR, kind);
}

/** Scrolls the control into the middle of the screen unless it already sits clear of the coach card. */
export function bringIntoView(el: HTMLElement, reduced: boolean, coach: HTMLElement | null) {
  const r = el.getBoundingClientRect();
  const top = 64; // under the app's top bar
  const bottom = (coach?.getBoundingClientRect().top ?? window.innerHeight) - 12;
  if (r.top >= top && r.bottom <= bottom) return;
  el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
}
