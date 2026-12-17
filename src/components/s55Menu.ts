// Sprint 55: the new pages and which personas get each. Kept apart from sprint55.tsx so the menus don't load the screens.
import { S55_FOR, type S55Persona } from "./s55Paths";
import { CalendarHeart, Gift, Images, Sparkles, type LucideIcon } from "lucide-react";

export const S55_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "wishes", label: "Wish list", icon: Gift, hint: "What Elder would like, and what she'd rather not", words: "wish list gift present holiday christmas wishes" },
  { path: "year", label: "Our year together", icon: Sparkles, hint: "The circle's year in a few counts", words: "year recap together december look back" },
  { path: "photos", label: "Photo of the day", icon: Images, hint: "Share a photo for Elder's home today", words: "photo picture image share day" },
  { path: "dates", label: "Dates to remember", icon: CalendarHeart, hint: "Birthdays and anniversaries, day and month only", words: "dates birthday anniversary remember" },
];

export const s55Pages = (p: S55Persona) => S55_PAGES.filter((x) => (S55_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu (Elder gets links on her home instead). */
export const s55Items = (p: S55Persona) => s55Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S55_FOR, type S55Persona };
