import type { LucideIcon } from "lucide-react";

/* Sprint 42 (CC-340): icons that move on their own and glow softly in their colour.
   Each icon plays a short motion of its own kind when it appears, and again when the row or button it sits in is
   hovered or focused: a bell swings, a heart beats, a pill tips, a sun turns, a calendar drops into place. Icons that
   mean something urgent (SOS, a warning) keep a slow, gentle pulse. Nothing moves when the phone asks for reduced
   motion; the glow stays. The kinds are plain CSS keyframes in icon-motion.css. */

export type IconMotion = "swing" | "beat" | "tip" | "turn" | "hop" | "pop" | "bob" | "drop" | "pulse" | "rise";

const KINDS: Record<Exclude<IconMotion, "rise">, string[]> = {
  swing: ["Bell", "BellRing", "BellDot", "Phone", "PhoneCall", "PhoneIncoming", "PhoneOutgoing", "Megaphone", "Smartphone"],
  beat: ["Heart", "HeartPulse", "HeartHandshake", "HandHeart", "MessageSquareHeart", "MessageCircleHeart", "CalendarHeart", "Activity"],
  tip: ["Pill", "Syringe", "Stethoscope", "KeyRound", "Key", "Wrench", "Hammer", "Utensils", "Droplets", "Droplet"],
  // Sprint 41, CC-326: Compass turns on the page for a link that doesn't exist.
  turn: ["Sun", "Sunset", "Sunrise", "Moon", "Settings", "Settings2", "RotateCcw", "RefreshCw", "Clock", "Clock3", "Clock4", "Hourglass", "Timer", "FastForward", "Compass"],
  hop: ["Package", "PackageOpen", "ShoppingBag", "ShoppingCart", "Gift", "Home", "House", "MapPin", "UserPlus", "UserRound", "User", "Users", "UsersRound", "Car", "Footprints"],
  pop: ["Check", "CheckCircle2", "CircleCheck", "CircleCheckBig", "ClipboardList", "ClipboardCheck", "ListChecks", "ShieldCheck", "Shield", "BadgeCheck", "Star", "Sparkles", "Eye"],
  bob: ["MessageCircle", "MessageSquare", "MessagesSquare", "Mail", "Send", "Inbox", "StickyNote", "FileText", "NotebookPen", "BookOpen", "MessageSquareText", "ScrollText"],
  drop: ["Calendar", "CalendarDays", "CalendarRange", "CalendarCheck", "CalendarX2", "CalendarClock", "CalendarPlus", "IdCard", "FileCheck2"],
  pulse: ["Siren", "AlertTriangle", "TriangleAlert", "CircleAlert", "AlertCircle", "ShieldAlert", "CloudLightning", "Zap", "PlugZap"],
};

const BY_NAME = new Map<string, IconMotion>(Object.entries(KINDS).flatMap(([kind, names]) => names.map((n) => [n, kind as IconMotion] as const)));

/** The motion an icon plays, from its Lucide name. Icons with no kind of their own rise gently into place. */
export function motionFor(icon: LucideIcon | { displayName?: string }): IconMotion {
  const name = (icon as { displayName?: string }).displayName ?? "";
  return BY_NAME.get(name) ?? "rise";
}

/** Icons that keep a slow pulse while they show, because they mean something urgent. */
export const LOOPS: IconMotion[] = ["pulse"];
