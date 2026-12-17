// Sprint 52: the new pages and which personas get each. Kept apart from sprint52.tsx so the menus don't load the screens.
import { S52_FOR, type S52Persona } from "./s52Paths";
import { BedDouble, DoorOpen, Footprints, Hospital, KeyRound, Mic, Printer, Repeat2, ShieldCheck, ShoppingBag, Syringe, Utensils, type LucideIcon } from "lucide-react";

export const S52_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "vaccines", label: "Vaccines", icon: Syringe, hint: "Elder's own vaccine record, with a note when one is due", words: "vaccine shot flu immunization" },
  { path: "usual-day", label: "Elder's usual day", icon: BedDouble, hint: "Elder's day in her own words, as much as she shares", words: "routine habits morning evening" },
  { path: "meals-sleep", label: "Meals and sleep", icon: Utensils, hint: "What Elder ate and drank, and how she slept", words: "food water drinks nap sleep eating" },
  { path: "voice-notes", label: "Voice notes", icon: Mic, hint: "Short voice notes for the circle", words: "record audio message listen" },
  { path: "med-chart", label: "Medicine chart", icon: Printer, hint: "A printable chart of this week's medicines", words: "print fridge tick paper" },
  { path: "hospital", label: "Hospital stay", icon: Hospital, hint: "Pause reminders while Elder is in hospital", words: "hospital ward admitted pause" },
  { path: "falls", label: "Falls", icon: Footprints, hint: "A record of any falls", words: "fall trip slip" },
  { path: "spare-keys", label: "Spare keys", icon: KeyRound, hint: "Who holds a spare key to Elder's home", words: "key door home lockout" },
  { path: "visit-swaps", label: "Swap a visit", icon: Repeat2, hint: "Ask someone to take your visit", words: "swap cover visit trade" },
  { path: "errands", label: "Errand runs", icon: ShoppingBag, hint: "Going out? Pick things up for Elder", words: "shop pharmacy grocery pick up" },
  { path: "second-check", label: "Second check", icon: ShieldCheck, hint: "A second person checks dose changes", words: "dose check confirm verify" },
  { path: "circle-changes", label: "Circle changes", icon: DoorOpen, hint: "Who left the circle, and what came back to you", words: "left removed leave" },
];

export const s52Pages = (p: S52Persona) => S52_PAGES.filter((x) => (S52_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu (Elder gets links on her home instead). */
export const s52Items = (p: S52Persona) => s52Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S52_FOR, type S52Persona };
