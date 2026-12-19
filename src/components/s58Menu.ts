// Sprint 58: the new pages and which personas get each. Kept apart from sprint58.tsx so the menus don't load the screens.
import { S58_FOR, type S58Persona } from "./s58Paths";
import { CalendarRange, ClipboardCheck, Moon, type LucideIcon } from "lucide-react";

export const S58_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "on-call", label: "On call", icon: Moon, hint: "Who is on call each evening, and swaps", words: "on call evening rota night swap tonight" },
  { path: "month-recap", label: "Month recap", icon: CalendarRange, hint: "Visits, tasks and help posts last month, by role", words: "month recap monthly summary counts print" },
  { path: "visit-tasks", label: "While you're there", icon: ClipboardCheck, hint: "Tasks to do on your visit, and ticking them off", words: "visit tasks while there check-in bundle" },
];

export const s58Pages = (p: S58Persona) => S58_PAGES.filter((x) => (S58_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu. */
export const s58Items = (p: S58Persona) => s58Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S58_FOR, type S58Persona };
