import type { State, DischargeMed, HelpRequest, Member, TextInvite, TextMessage } from "./types";
import { audit } from "./store";
import { clock } from "./selectors";
import { activePlan, startPlan } from "./comingHome";
import { welcomeText } from "./textMembers";
import { addDays, ymd } from "../lib/time";
import { GUARDIAN } from "./demo";

// Sprint 45 "Nothing Left Behind": the presenter's demo, on labelled dummy profiles. Elder came home from hospital two
// days ago. Guardian has typed in the hospital's medicine list (one new, one changed, one to stop, and one of Elder's
// that isn't on it) and three warning signs from the papers. The advance-care record is just over a year old, so
// Guardian is asked whether it's still right. A made-up neighbor, Sam Rivera, joined by text and has a ride request
// waiting; a second made-up person, Jordan Lee, waits for Elder's approval. Every phone number is a 555-01xx number.

const PREFIX = "demo45-";

export function loadNothingLeftBehindDemo(s: State) {
  const now = clock(s);
  const ago = (days: number, mins = 0) => new Date(now.getTime() - days * 86400000 - mins * 60000).toISOString();

  // The coming-home plan: two days ago.
  const plan = startPlan(s, GUARDIAN, ymd(addDays(now, -2))) ?? activePlan(s);
  if (!plan) return false;
  const med = (id: string, name: string, strength: string, dose: string, times: string[], status: DischargeMed["status"] = "take"): DischargeMed =>
    ({ id: `${PREFIX}${id}`, name, strength, dose, times, status });
  plan.discharge = {
    by: GUARDIAN, at: ago(2, 60),
    meds: [
      med("lis", "Lisinopril", "10 mg", "1 tablet", ["08:00"]),
      med("met", "Metformin", "500 mg", "1 tablet", ["08:00"]),
      med("fur", "Furosemide", "20 mg", "1 tablet", ["08:00"]),
      med("ator", "Atorvastatin", "", "", [], "stop"),
    ],
  };
  plan.signs = {
    items: [
      { id: `${PREFIX}s1`, text: "Fever over 100.4 F (demo sign)" },
      { id: `${PREFIX}s2`, text: "New swelling in your legs or feet (demo sign)" },
      { id: `${PREFIX}s3`, text: "Harder to breathe than yesterday (demo sign)" },
    ],
    officeName: "Primary care office (demo)", officePhone: "+1 (415) 555-0130", by: GUARDIAN, at: ago(2, 50), answers: [], nudged: [],
  };
  for (const m of s.meds) if (m.afterHospital && m.id.startsWith("med-")) delete m.afterHospital;

  // CC-220: a record from just over a year ago, so Guardian is asked once whether it's still right.
  s.advanceCare = {
    hasPapers: "yes", where: "Blue folder in the hall desk (demo)", agentName: "Legal guardian", agentPhone: "+1 (415) 555-0177",
    by: GUARDIAN, at: ago(370), demo: true,
  };
  s.settings = { ...s.settings, emergencyCard: { ...s.settings.emergencyCard, advanceCare: false } };

  // CC-223 – CC-225: two made-up people by text.
  s.members = s.members.filter((m) => !m.id.startsWith(PREFIX));
  s.help = (s.help ?? []).filter((r) => !r.id.startsWith(PREFIX));
  s.textInvites = (s.textInvites ?? []).filter((i) => !i.id.startsWith(PREFIX));
  s.texts = (s.texts ?? []).filter((t) => !t.memberId.startsWith(PREFIX));
  const sam: Member = { id: `${PREFIX}sam`, name: "Sam Rivera", short: "Sam", role: "family", relation: "Neighbor · By text", phone: "+1 (415) 555-0163", color: "#30B0C7", status: "active", invitedAt: ago(3), textOnly: true, demo: true };
  const jordan: Member = { id: `${PREFIX}jordan`, name: "Jordan Lee", short: "Jordan", role: "family", relation: "Friend · By text", phone: "+1 (415) 555-0158", color: "#AF52DE", status: "pending", invitedAt: ago(0, 20), textOnly: true, demo: true };
  s.members.push(sam, jordan);
  const invites: TextInvite[] = [
    { id: `${PREFIX}inv-sam`, memberId: sam.id, by: GUARDIAN, at: ago(3), approvedAt: ago(3, -5), sentAt: ago(3, -5), joinedAt: ago(3, -20) },
    { id: `${PREFIX}inv-jordan`, memberId: jordan.id, by: GUARDIAN, at: ago(0, 20) },
  ];
  s.textInvites = [...(s.textInvites ?? []), ...invites];
  const txt = (id: string, dir: TextMessage["dir"], kind: TextMessage["kind"], body: string, at: string): TextMessage => ({ id: `${PREFIX}${id}`, memberId: sam.id, dir, kind, body, at });
  s.texts = [
    ...(s.texts ?? []),
    txt("t1", "out", "welcome", welcomeText(s), ago(3, -5)),
    txt("t2", "in", "unknown", "YES", ago(3, -20)),
    txt("t3", "out", "joined", "Circle Care: you're in. We'll text you when someone needs a hand. Reply STOP any time to stop.", ago(3, -20)),
  ];
  const ride: HelpRequest = {
    id: `${PREFIX}ride`, kind: "ride", note: "", date: ymd(addDays(now, 1)), time: "10:30", audience: [sam.id], by: GUARDIAN, at: ago(0, 5),
    status: "open", rev: 1, history: [{ at: ago(0, 5), by: GUARDIAN, change: "Posted" }],
  };
  s.help = [...(s.help ?? []), ride];
  s.demoScenario = "nothing-left-behind";
  audit(s, GUARDIAN, "created", "the Nothing Left Behind demo scenario (dummy profiles)");
  return true;
}
