// Sprint 59: the new pages and which personas get each. Kept apart from sprint59.tsx so the menus don't load the screens.
import { S59_FOR, type S59Persona } from "./s59Paths";
import { CalendarDays, FilePen, Sunset, type LucideIcon } from "lucide-react";

export const S59_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "week-ahead", label: "Week ahead", icon: CalendarDays, hint: "Visits, appointments and open tasks for the next 7 days", words: "week ahead seven days plan needs someone" },
  { path: "corrections", label: "Corrections", icon: FilePen, hint: "Asking for a correction to a record, and the answers", words: "correction fix record wrong statement" },
  { path: "next-shift", label: "Next shift", icon: Sunset, hint: "Tomorrow's tasks, from 5 PM the evening before", words: "next shift preview tomorrow evening tasks" },
];

export const s59Pages = (p: S59Persona) => S59_PAGES.filter((x) => (S59_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu. */
export const s59Items = (p: S59Persona) => s59Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S59_FOR, type S59Persona };
