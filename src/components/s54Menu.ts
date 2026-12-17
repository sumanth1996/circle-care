// Sprint 54: the new pages and which personas get each. Kept apart from sprint54.tsx so the menus don't load the screens.
import { S54_FOR, type S54Persona } from "./s54Paths";
import { BookHeart, House, Printer, Sparkles, type LucideIcon } from "lucide-react";

export const S54_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "house-notes", label: "House notes", icon: House, hint: "Where things are in Elder's home, room by room", words: "house home room kitchen where things stand-in" },
  { path: "life-story", label: "Life story", icon: BookHeart, hint: "Elder's story, shared only as she chooses", words: "life story memories history past" },
  { path: "binder", label: "Care binder", icon: Printer, hint: "A printed binder for a stand-in helper", words: "binder print paper stand-in folder" },
  { path: "welcome-note", label: "Welcome note", icon: Sparkles, hint: "The note new members see first", words: "welcome new member guide hello" },
];

export const s54Pages = (p: S54Persona) => S54_PAGES.filter((x) => (S54_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu (Elder gets links on her home instead). */
export const s54Items = (p: S54Persona) => s54Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S54_FOR, type S54Persona };
