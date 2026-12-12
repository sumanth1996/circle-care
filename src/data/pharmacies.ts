import type { PharmacyLink, State } from "./types";
import { audit, allowed } from "./store";
import { clock } from "./selectors";

// Sprint 47, CC-107: pick the pharmacy a medicine comes from. Search a small demo directory by name or street; when
// nothing matches, type a name and phone. The pharmacy shows on the medicine card. Every entry here is made up for
// the demo: no real pharmacy, address or number.

export interface DirectoryPharmacy { id: string; name: string; address: string; phone: string }

export const PHARMACY_DIRECTORY: DirectoryPharmacy[] = [
  { id: "ph-fogcity", name: "Fog City Pharmacy", address: "120 Larkin Street", phone: "(555) 010-2001" },
  { id: "ph-harbor", name: "Harbor Lane Drugstore", address: "48 Harbor Lane", phone: "(555) 010-2002" },
  { id: "ph-maple", name: "Maple Row Pharmacy", address: "905 Maple Row", phone: "(555) 010-2003" },
  { id: "ph-sunset", name: "Sunset Corner Pharmacy", address: "2210 Irving Street", phone: "(555) 010-2004" },
  { id: "ph-oak", name: "Oakview Community Pharmacy", address: "77 Oakview Avenue", phone: "(555) 010-2005" },
  { id: "ph-mission", name: "Mission Hill Apothecary", address: "3301 Valencia Street", phone: "(555) 010-2006" },
  { id: "ph-bayside", name: "Bayside Family Pharmacy", address: "16 Bayside Drive", phone: "(555) 010-2007" },
  { id: "ph-lark", name: "Larkspur Pharmacy", address: "540 Larkin Street", phone: "(555) 010-2008" },
];

export const NAME_MAX = 60;
export const SEARCH_MIN = 2;

/** Directory entries whose name or street matches every word typed, best match first. */
export function searchPharmacies(query: string): DirectoryPharmacy[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.join("").length < SEARCH_MIN) return [];
  const hay = (p: DirectoryPharmacy) => `${p.name} ${p.address}`.toLowerCase();
  return PHARMACY_DIRECTORY.filter((p) => words.every((w) => hay(p).includes(w))).sort(
    (a, b) => Number(!a.name.toLowerCase().startsWith(words[0])) - Number(!b.name.toLowerCase().startsWith(words[0])) || a.name.localeCompare(b.name),
  );
}

const phoneOk = (p: string) => p.replace(/\D/g, "").length >= 7 && p.replace(/\D/g, "").length <= 15 && /^[\d\s()+.-]+$/.test(p.trim());

/** Why a typed-in pharmacy can't be saved, or null. */
export function manualProblem(name: string, phone: string): string | null {
  if (!name.trim()) return "Type the pharmacy's name.";
  if (name.trim().length > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
  if (!phoneOk(phone)) return "Type a phone number, like (555) 010-1234.";
  return null;
}

/** CC-107: save the pharmacy for a medicine, from the directory (id) or typed in (name and phone). */
export function setPharmacy(s: State, by: string, medId: string, input: { id: string } | { name: string; phone: string }): boolean {
  if (!allowed(s, by, "write", "meds")) return false;
  const med = s.meds.find((m) => m.id === medId);
  if (!med) return false;
  let link: PharmacyLink;
  const stamp = { by, at: clock(s).toISOString() };
  if ("id" in input) {
    const p = PHARMACY_DIRECTORY.find((x) => x.id === input.id);
    if (!p) return false;
    link = { id: p.id, name: p.name, address: p.address, phone: p.phone, ...stamp };
  } else {
    if (manualProblem(input.name, input.phone)) return false;
    link = { name: input.name.trim(), phone: input.phone.trim(), ...stamp };
  }
  med.pharmacyLink = link;
  // Refill reminders name the same pharmacy.
  if (med.supply) med.supply.pharmacy = link.name;
  audit(s, by, "updated", "a medicine's pharmacy");
  return true;
}

/** Take the pharmacy off a medicine. */
export function clearPharmacy(s: State, by: string, medId: string): boolean {
  if (!allowed(s, by, "write", "meds")) return false;
  const med = s.meds.find((m) => m.id === medId);
  if (!med?.pharmacyLink) return false;
  delete med.pharmacyLink;
  audit(s, by, "updated", "a medicine's pharmacy");
  return true;
}

/** A tel: link for a phone number. */
export const telOf = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
