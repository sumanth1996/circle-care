// Sprint 53: the new pages and which personas get each. Kept apart from sprint53.tsx so the menus don't load the screens.
import { S53_FOR, type S53Persona } from "./s53Paths";
import { Megaphone, Target, type LucideIcon } from "lucide-react";

export const S53_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "notices", label: "Announcements", icon: Megaphone, hint: "House rules and plans for the whole circle", words: "notice board rules plans announcement" },
  { path: "weekly-goal", label: "Weekly goal", icon: Target, hint: "Elder's one small goal for the week", words: "goal week cheer aim" },
];

export const s53Pages = (p: S53Persona) => S53_PAGES.filter((x) => (S53_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu (Elder gets links on her home instead). */
export const s53Items = (p: S53Persona) => s53Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S53_FOR, type S53Persona };
