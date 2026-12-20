// Sprint 62: the new page and which personas get it. Kept apart from sprint62.tsx so the menus don't load the screen.
import { S62_FOR, type S62Persona } from "./s62Paths";
import { Printer, type LucideIcon } from "lucide-react";

export const S62_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "handoff-print", label: "Print today's hand-off", icon: Printer, hint: "Who is next, open tasks and what to know, on one page", words: "print hand-off handoff shift paper today" },
];

export const s62Pages = (p: S62Persona) => S62_PAGES.filter((x) => (S62_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu. */
export const s62Items = (p: S62Persona) => s62Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S62_FOR, type S62Persona };
