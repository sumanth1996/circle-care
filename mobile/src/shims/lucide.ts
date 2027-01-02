// The shared rules name a few icons from lucide-react, which draws for the web. On the iPhone the same names are Apple's
// own symbols. Metro, Jest and TypeScript all read "lucide-react" from here (shared-paths.js, tsconfig.json), so a new
// icon in a shared file fails the type check until it has a symbol.
import type { SFSymbol } from "sf-symbols-typescript";

export type LucideIcon = { sf: SFSymbol };
const sf = (name: SFSymbol): LucideIcon => ({ sf: name });

export const CalendarX2 = sf("calendar.badge.exclamationmark");
export const ClipboardList = sf("list.clipboard");
export const Clock3 = sf("clock");
export const MessageCircle = sf("message");
export const PackageOpen = sf("shippingbox");
export const Pill = sf("pills");
export const Siren = sf("light.beacon.max");
export const Sun = sf("sun.max");
