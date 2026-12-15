import type { Medication, PillColour, PillLook, PillLookShape, State } from "./types";
import { audit } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { ref } from "./phiRefs";

// Sprint 50, CC-459 and CC-460: what each medicine looks like.
// A caregiver (or Elder, or Guardian) notes the pill's colour, shape and the marking printed on it. Every field is
// optional and the form says it's for recognition only: check the label. It's saved on the medicine, so it reaches
// only the people who may see that medicine. Each change is logged by reference (CC-350). Elder's dose reminder then
// shows a small coloured shape beside the name, always with the words, so colour is never the only clue, and Read
// aloud says it too.

export const LOOK_HINT = "For recognition only, check the label.";
export const MARKING_MAX = 20;

/** Names and swatches. Each swatch carries a darker outline so a pale pill still shows on a pale card. */
export const COLOURS: { key: PillColour; label: string; fill: string; edge: string }[] = [
  { key: "white", label: "White", fill: "#FFFFFF", edge: "#6E6E73" },
  { key: "cream", label: "Cream", fill: "#F5E9C8", edge: "#7A6A3A" },
  { key: "yellow", label: "Yellow", fill: "#FFD60A", edge: "#8A6D00" },
  { key: "orange", label: "Orange", fill: "#FF9F0A", edge: "#8A4B00" },
  { key: "pink", label: "Pink", fill: "#FF9EBB", edge: "#9C2C55" },
  { key: "red", label: "Red", fill: "#E5483D", edge: "#7E1A13" },
  { key: "purple", label: "Purple", fill: "#AF7AF0", edge: "#4E2690" },
  { key: "blue", label: "Blue", fill: "#4A9DF8", edge: "#0B4A97" },
  { key: "green", label: "Green", fill: "#4CC26B", edge: "#145C27" },
  { key: "brown", label: "Brown", fill: "#9A6B47", edge: "#4A2E18" },
  { key: "grey", label: "Grey", fill: "#B8B8BD", edge: "#4A4A4F" },
];
export const SHAPES: { key: PillLookShape; label: string }[] = [
  { key: "round", label: "Round" }, { key: "oval", label: "Oval" }, { key: "capsule", label: "Capsule" },
  { key: "oblong", label: "Oblong" }, { key: "square", label: "Square" }, { key: "triangle", label: "Triangle" },
];

export type LookInput = { colour?: PillColour; shape?: PillLookShape; marking?: string };

/** Who may record a look: whoever may change the medicine list (Guardian), or a caregiver who may suggest a change. */
export const canRecordLook = (s: State, by: string) => can(s, by, "write", "meds") || (roleOf(s, by) === "pro" && can(s, by, "propose", "meds"));

/** CC-459 AC3: the look, only for someone who may see this medicine. */
export function lookFor(s: State, viewerId: string, med: Pick<Medication, "look">): PillLook | undefined {
  return can(s, viewerId, "read", "meds") ? med.look : undefined;
}

/** A tidy marking: trimmed, single spaces, at most 20 characters. */
export const cleanMarking = (m?: string) => (m ?? "").replace(/\s+/g, " ").trim().slice(0, MARKING_MAX);

export const hasLook = (l?: Pick<PillLook, "colour" | "shape" | "marking">) => !!(l && (l.colour || l.shape || l.marking));

/** "white round pill, marked L 5". Words for the chip's text alternative and for Read aloud. */
export function lookWords(l?: Pick<PillLook, "colour" | "shape" | "marking">) {
  if (!hasLook(l)) return "";
  const colour = l!.colour ? COLOURS.find((c) => c.key === l!.colour)?.label.toLowerCase() : "";
  const shape = l!.shape ? SHAPES.find((x) => x.key === l!.shape)?.label.toLowerCase() : "";
  const body = colour || shape ? [colour, shape, shape === "capsule" ? "" : "pill"].filter(Boolean).join(" ") : "a pill";
  return [body, l!.marking ? `marked ${l!.marking}` : ""].filter(Boolean).join(", ");
}

/** CC-459: save (or clear, with every field empty) a medicine's look. */
export function setLook(s: State, by: string, medId: string, input: LookInput) {
  const med = s.meds.find((m) => m.id === medId);
  if (!med || !canRecordLook(s, by)) { audit(s, by, "denied", `change how ${ref("med", medId)} looks`); return false; }
  const colour = input.colour && COLOURS.some((c) => c.key === input.colour) ? input.colour : undefined;
  const shape = input.shape && SHAPES.some((x) => x.key === input.shape) ? input.shape : undefined;
  const marking = cleanMarking(input.marking) || undefined;
  if (!colour && !shape && !marking) {
    if (!med.look) return true;
    delete med.look;
    audit(s, by, "removed", `how ${ref("med", medId)} looks`);
    return true;
  }
  med.look = { ...(colour ? { colour } : {}), ...(shape ? { shape } : {}), ...(marking ? { marking } : {}), by, at: clock(s).toISOString() };
  audit(s, by, "updated", `how ${ref("med", medId)} looks`);
  return true;
}
