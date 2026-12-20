// Sprint 61: the new pages and which personas get each. Kept apart from sprint61.tsx so the menus don't load the screens.
import { S61_FOR, type S61Persona } from "./s61Paths";
import { BookOpen, NotebookPen, type LucideIcon } from "lucide-react";

export const S61_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "care-words", label: "Care words", icon: BookOpen, hint: "Plain meanings of words in care notes, A to Z", words: "care words glossary meaning abbreviation prn" },
  { path: "my-notes", label: "My notes", icon: NotebookPen, hint: "Notes only you can see", words: "my notes private jot personal" },
];

export const s61Pages = (p: S61Persona) => S61_PAGES.filter((x) => (S61_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu. */
export const s61Items = (p: S61Persona) => s61Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S61_FOR, type S61Persona };
