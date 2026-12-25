// Sprint 65: the new pages and which personas get each. Kept apart from sprint65.tsx so the menus don't load the screens.
import { S65_FOR, type S65Persona } from "./s65Paths";
import { Armchair, Eye, Footprints, Link2, ListPlus, Soup, type LucideIcon } from "lucide-react";

export const S65_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "food-notes", label: "Food notes", icon: Soup, hint: "Elder's allergies, likes and dislikes, shared by her", words: "food allergy allergies likes dislikes texture eat" },
  { path: "moving-notes", label: "How to help me move", icon: Footprints, hint: "How Elder likes to be helped to stand, walk and use steps", words: "moving stand walk steps car mobility help" },
  { path: "rest-check", label: "My rest check", icon: Armchair, hint: "A weekly one-tap check only you can see", words: "rest tired week private cover" },
  { path: "circle-starters", label: "Circle starters", icon: ListPlus, hint: "Ready lists of tasks and standing jobs to start from", words: "starter setup list surgery memory far away tasks" },
  { path: "sitter-link", label: "Sitter link", icon: Link2, hint: "A read-only week for a sitter, with Elder's yes", words: "sitter link week share read only" },
  { path: "who-looked", label: "Who looked this week", icon: Eye, hint: "Who opened your medicines, notes or contacts", words: "who looked opened privacy views" },
];

export const s65Pages = (p: S65Persona) => S65_PAGES.filter((x) => (S65_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu. */
export const s65Items = (p: S65Persona) => s65Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S65_FOR, type S65Persona };
