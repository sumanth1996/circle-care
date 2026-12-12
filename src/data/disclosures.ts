import type { Disclosure, DisclosureKind, DisclosureRecipient, State } from "./types";
import { audit, allowed } from "./store";
import { can, roleOf } from "./policy";
import { clock } from "./selectors";
import { uid } from "../lib/time";

// Sprint 47, CC-352: a record each time a copy of Elder's information leaves Circle Care: an encrypted download of the
// circle's data, or her emergency card printed or shared. Who did it, when, what kind and who it was for. Never the
// content. Only Elder reads the list, and it goes into Download my data.

export const RECIPIENTS: { key: DisclosureRecipient; label: string }[] = [
  { key: "self", label: "For me" },
  { key: "doctor", label: "A doctor or care team" },
  { key: "responders", label: "Emergency responders" },
  { key: "family", label: "Family" },
  { key: "other", label: "Someone else" },
];
export const KIND_LABEL: Record<DisclosureKind, string> = {
  download: "Downloaded an encrypted copy of the data",
  "card-print": "Printed the emergency card",
  "card-share": "Shared the emergency card",
};
export const LOG_TITLE = "Copies that left Circle Care";
export const LOG_EMPTY = "Nothing has left Circle Care yet. Downloads and printed or shared emergency cards show here.";

/** CC-352: record that a copy left. The act itself must be one the person may do. */
export function recordDisclosure(s: State, by: string, kind: DisclosureKind, recipient: DisclosureRecipient): Disclosure | null {
  const act = kind === "download" ? can(s, by, "export", "data") : can(s, by, "read", "emergencyCard");
  if (!act || !RECIPIENTS.some((r) => r.key === recipient)) {
    audit(s, by, "denied", "record a copy that left Circle Care");
    return null;
  }
  const d: Disclosure = { id: uid("dc"), at: clock(s).toISOString(), kind, recipient, by, reason: KIND_LABEL[kind] };
  (s.disclosures ??= []).push(d);
  audit(s, by, kind === "download" ? "exported" : "created", kind === "download" ? "a full copy of the circle's data" : KIND_LABEL[kind].toLowerCase());
  return d;
}

/** CC-352: the list, newest first. Elder's alone; anyone else gets nothing and the refusal is logged. */
export function disclosureLog(s: State, who: string): Disclosure[] {
  if (!allowed(s, who, "read", "disclosures") || roleOf(s, who) !== "elder") return [];
  return [...(s.disclosures ?? [])].sort((a, b) => b.at.localeCompare(a.at));
}

export const recipientLabel = (r: DisclosureRecipient) => RECIPIENTS.find((x) => x.key === r)?.label ?? "Someone else";
