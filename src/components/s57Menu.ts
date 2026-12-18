// Sprint 57: the new pages and which personas get each. Kept apart from sprint57.tsx so the menus don't load the screens.
import { S57_FOR, type S57Persona } from "./s57Paths";
import { FolderLock, Glasses, History, type LucideIcon } from "lucide-react";

export const S57_PAGES: readonly { path: string; label: string; icon: LucideIcon; hint: string; words: string }[] = [
  { path: "aids", label: "Everyday aids", icon: Glasses, hint: "Glasses, hearing aids and where they're kept", words: "aids glasses hearing aid cane walker where kept reminder" },
  { path: "papers", label: "Where papers are kept", icon: FolderLock, hint: "Where important papers are, never the papers", words: "papers documents where kept insurance will passport folder" },
  { path: "recaps", label: "Past recaps", icon: History, hint: "Evening recaps from the last 30 days", words: "recap past history evening summary day" },
];

export const s57Pages = (p: S57Persona) => S57_PAGES.filter((x) => (S57_FOR[p] as readonly string[]).includes(x.path));

/** Menu items for a persona's side menu (Elder gets links on her home instead). */
export const s57Items = (p: S57Persona) => s57Pages(p).map((x) => ({ to: `/app/${p}/${x.path}`, label: x.label, icon: x.icon }));

export { S57_FOR, type S57Persona };
