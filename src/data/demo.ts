import type { State, CareSupply, SupplyCost, Credential, DocRenewal, DoseLog, Checkin, TaskLog, Visit, Handoff, AuditEvent, DailyLog, Feeling, Meal, ChatMessage } from "./types";
import { chain } from "./audit";
import { ymd, hm, toMin, minutesOfDay, addDays, uid, at as atTime } from "../lib/time";
import { emptyRota } from "./rota";

export const STATE_VERSION = 23;

// Fictional people. No real health information is used anywhere in Circle Care's demo.
export const ELDER = "m-elder";
export const GUARDIAN = "m-guardian";
export const CAREGIVER = "m-caregiver";
export const FAMILY = "m-family";
export const RESPITE = "m-respite";

export function seed(now = new Date()): State {
  const today = ymd(now);
  const nowMin = minutesOfDay(now);
  const iso = (date: string, time: string) => atTime(date, time).toISOString();

  // CC-120: each bottle was counted at midnight; doses taken since then come off the count.
  // Atorvastatin starts with 6 days left so the low-supply alert and Calendar refill show (CC-121).
  const counted = iso(today, "00:00");
  const meds: State["meds"] = [
    {
      id: "med-lisinopril", name: "Lisinopril", strength: "10 mg", dose: "1 tablet", times: ["08:00"],
      instructions: "Take with a full glass of water.", prescriber: "Primary care doctor", purpose: "Blood pressure",
      critical: true, paused: false, pill: { color: "#F7C6A3", shape: "round" },
      supply: { count: 12, countedAt: counted, perDose: 1, pharmacy: "Fog City Pharmacy" },
      history: [{ at: iso(ymd(addDays(now, -40)), "10:12"), by: GUARDIAN, change: "Added to schedule" }],
      // Sprint 50, CC-459: what the pill looks like, noted by the caregiver, for recognition only.
      look: { colour: "orange", shape: "round", marking: "L 10", by: CAREGIVER, at: iso(ymd(addDays(now, -3)), "09:05") },
    },
    {
      id: "med-metformin", name: "Metformin", strength: "500 mg", dose: "1 tablet", times: ["08:00", "18:00"],
      instructions: "Take with food.", prescriber: "Primary care doctor", purpose: "Blood sugar",
      critical: false, paused: false, pill: { color: "#FFFFFF", shape: "oval" },
      supply: { count: 50, countedAt: counted, perDose: 1, pharmacy: "Fog City Pharmacy" },
      history: [{ at: iso(ymd(addDays(now, -40)), "10:14"), by: GUARDIAN, change: "Added to schedule" }],
    },
    {
      id: "med-vitd", name: "Vitamin D3", strength: "1,000 IU", dose: "1 softgel", times: ["12:30"],
      instructions: "Take with lunch.", prescriber: "Primary care doctor", purpose: "Bone health",
      critical: false, paused: false, pill: { color: "#FFD966", shape: "capsule" },
      supply: { count: 57, countedAt: counted, perDose: 1, pharmacy: "Fog City Pharmacy" },
      history: [{ at: iso(ymd(addDays(now, -3)), "16:05"), by: GUARDIAN, change: "Added to schedule (approved request from Caregiver)" }],
    },
    {
      id: "med-atorvastatin", name: "Atorvastatin", strength: "20 mg", dose: "1 tablet", times: ["21:00"],
      instructions: "Take at bedtime.", prescriber: "Primary care doctor", purpose: "Cholesterol",
      critical: false, paused: false, pill: { color: "#D9E7FF", shape: "oval" },
      supply: { count: 6, countedAt: counted, perDose: 1, pharmacy: "Fog City Pharmacy" },
      history: [{ at: iso(ymd(addDays(now, -40)), "10:15"), by: GUARDIAN, change: "Added to schedule" }],
    },
  ];

  // Dose history: last 7 days mostly taken, one miss, one refusal — gives the
  // weekly digest a realistic trend. Today: everything due more than 60 min ago
  // is taken; the most recent due dose is left open to show escalation.
  const doses: DoseLog[] = [];
  for (let d = 7; d >= 0; d--) {
    const date = ymd(addDays(now, -d));
    for (const m of meds) {
      for (const t of m.times) {
        if (d === 0 && toMin(t) > nowMin - 60) continue;
        if (m.id === "med-vitd" && d > 3) continue;
        let status: DoseLog["status"] = "taken";
        if (d === 5 && t === "18:00") status = "skipped";
        if (d === 2 && m.id === "med-atorvastatin") status = "refused";
        const caregiverHours = toMin(t) >= 480 && toMin(t) < 840;
        doses.push({
          id: uid("dose"), medId: m.id, date, time: t, status,
          by: caregiverHours ? CAREGIVER : ELDER,
          at: iso(date, hm(new Date(atTime(date, t).getTime() + 6 * 60000))),
          verified: caregiverHours,
          reason: status === "skipped" ? "Out at a family dinner" : status === "refused" ? "Felt unwell, will ask doctor" : undefined,
        });
      }
    }
  }

  const checkins: Checkin[] = [];
  for (let d = 9; d >= 1; d--) {
    if (d === 4) continue; // one missed day breaks the streak earlier in the week
    checkins.push({ date: ymd(addDays(now, -d)), at: iso(ymd(addDays(now, -d)), "08:3" + (d % 10)), mood: ["😊", "🙂", "😊", "😌"][d % 4] });
  }
  if (nowMin > toMin("08:40")) checkins.push({ date: today, at: iso(today, "08:40"), mood: "😊" });

  // CC-142: a week of Elder's optional feeling, water and meal check-ins. Four days ago she logged no feeling.
  const feelings: Feeling[] = ["good", "great", "calm", "good", "okay", "uneasy", "good", "calm"];
  const dailyLogs: DailyLog[] = [];
  for (let d = 7; d >= 1; d--) {
    const date = ymd(addDays(now, -d));
    if (d === 4) { dailyLogs.push({ date, water: 3, meals: ["breakfast", "lunch", "dinner"], updatedAt: iso(date, "19:10") }); continue; }
    const meals: Meal[] = d === 3 ? ["breakfast", "dinner"] : ["breakfast", "lunch", "dinner"];
    dailyLogs.push({ date, feeling: feelings[d], feelingAt: iso(date, "08:4" + d), water: 4 + (d % 4), meals, updatedAt: iso(date, "19:3" + d) });
  }
  if (nowMin > toMin("08:45")) {
    const meals: Meal[] = (["breakfast", "lunch", "dinner"] as Meal[]).filter((_, i) => nowMin > toMin(["09:00", "13:00", "19:00"][i]));
    dailyLogs.push({ date: today, feeling: "good", feelingAt: iso(today, "08:45"), water: Math.min(5, Math.max(1, Math.floor((nowMin - 480) / 110))), meals, updatedAt: iso(today, hm(now)) });
  }

  // CC-164: the family chat. Caregiver (paid caregiver) isn't in it until Elder or Guardian adds her.
  const chatMessages: ChatMessage[] = [
    // Sprint 48, CC-425, CC-426: an important update. Elder tapped Got it; Family member already had the one reminder.
    { id: "msg-important", by: GUARDIAN, at: iso(ymd(addDays(now, -2)), "17:05"), text: "The water will be off at Elder's house on Monday from 9 to 11 AM. Please plan visits around it.", important: true, confirms: [{ by: ELDER, at: iso(ymd(addDays(now, -2)), "17:40") }], remindedTo: [FAMILY] },
    { id: "msg-1", by: FAMILY, at: iso(ymd(addDays(now, -2)), "18:10"), text: "Found the photos from Ocean Beach on Sunday. Adding them to the family album tonight." },
    { id: "msg-2", by: ELDER, at: iso(ymd(addDays(now, -2)), "18:32"), text: "Thank you Family member. The one with the kite is my favorite.", via: "voice" },
    { id: "msg-3", by: GUARDIAN, at: iso(ymd(addDays(now, -1)), "12:05"), text: "I'm bringing dinner on Saturday. Mom, would you like the noodle soup from Clement Street?" },
    { id: "msg-4", by: ELDER, at: iso(ymd(addDays(now, -1)), "12:40"), text: "Yes please. And the sesame bread.", via: "voice" },
    { id: "msg-5", by: FAMILY, at: iso(today, "07:45"), text: "The Giants have a day game at Oracle Park next Sunday. Grandma, want to come with me?" },
  ];

  const tasks: State["tasks"] = [
    { id: "t-breakfast", title: "Breakfast", icon: "coffee", time: "08:30", recurrence: "daily", assignee: "caregiver" },
    { id: "t-bath", title: "Help with shower", icon: "droplets", time: "09:30", recurrence: "weekdays", assignee: "caregiver" },
    { id: "t-walk", title: "Morning walk, 15 minutes", icon: "footprints", time: "10:30", recurrence: "daily", assignee: "caregiver" },
    { id: "t-lunch", title: "Lunch", icon: "utensils", time: "12:30", recurrence: "daily", assignee: "caregiver" },
    { id: "t-water", title: "Drink a glass of water", icon: "glass-water", time: "15:00", recurrence: "daily", assignee: "elder" },
    { id: "t-call", title: "Evening call with Guardian", icon: "phone", time: "19:00", recurrence: "daily", assignee: "elder" },
  ];
  const taskLogs: TaskLog[] = [];
  for (let d = 6; d >= 0; d--) {
    const date = ymd(addDays(now, -d));
    for (const t of tasks) {
      if (d === 0 && toMin(t.time) > nowMin - 30) continue;
      if (d === 3 && t.id === "t-walk") continue;
      taskLogs.push({ taskId: t.id, date, by: t.assignee === "elder" ? ELDER : CAREGIVER, at: iso(date, t.time) });
    }
  }

  const shifts: State["shifts"] = [
    { id: "s-caregiver", caregiverId: CAREGIVER, days: [1, 2, 3, 4, 5, 6], start: "08:00", end: "14:00", accepted: true },
    { id: "s-family", caregiverId: FAMILY, days: [0], start: "10:00", end: "16:00", accepted: true },
    { id: "s-evening", caregiverId: null, days: [1, 3, 5], start: "17:00", end: "20:00", accepted: false },
  ];

  // Visits: past week + today (checked in if the shift has started).
  const visits: Visit[] = [];
  const handoffs: Handoff[] = [];
  // Sprint 41, CC-152: Caregiver's oldest visit this past week has no check-out (she never handed off), so My hours
  // shows "Check-out missing" for that day. The latest hand-off (yesterday's) stays as it was.
  let missingOut = false;
  for (let d = 6; d >= 1; d--) {
    const date = addDays(now, -d);
    const day = date.getDay();
    const shift = shifts.find((s) => s.caregiverId && s.days.includes(day));
    if (!shift || !shift.caregiverId) continue;
    const id = uid("visit");
    if (!missingOut && d >= 2 && shift.caregiverId === CAREGIVER) {
      missingOut = true;
      visits.push({ id, shiftId: shift.id, caregiverId: shift.caregiverId, date: ymd(date), checkIn: iso(ymd(date), shift.start.replace(/:00$/, ":02")) });
      continue;
    }
    visits.push({ id, shiftId: shift.id, caregiverId: shift.caregiverId, date: ymd(date), checkIn: iso(ymd(date), shift.start.replace(/:00$/, ":02")), checkOut: iso(ymd(date), shift.end.replace(/:00$/, ":05")) });
    handoffs.push({
      id: uid("ho"), visitId: id, by: shift.caregiverId, at: iso(ymd(date), shift.end.replace(/:00$/, ":04")),
      mood: "Cheerful", meals: "Ate most of breakfast and lunch", concerns: d === 1 ? "Slightly stiff knee after the walk; kept it short." : "None",
      notes: d === 1 ? "Elder asked about Sunday's family lunch. Reminder card left on the fridge." : "Good day overall.",
      summary: "All doses given. All tasks done.",
      acknowledgedBy: d === 1 ? undefined : shift.caregiverId, acknowledgedAt: d === 1 ? undefined : iso(ymd(addDays(date, 1)), "08:03"),
    });
  }
  const todayShift = shifts.find((s) => s.caregiverId && s.days.includes(now.getDay()));
  if (todayShift && todayShift.caregiverId) {
    visits.push({
      id: "visit-today", shiftId: todayShift.id, caregiverId: todayShift.caregiverId, date: today,
      checkIn: nowMin >= toMin(todayShift.start) ? iso(today, todayShift.start.replace(/:00$/, ":02")) : undefined,
    });
  }

  const audit: AuditEvent[] = chain([
    { id: uid("a"), at: iso(ymd(addDays(now, -2)), "09:14"), actorId: GUARDIAN, action: "viewed", resource: "medications" },
    { id: uid("a"), at: iso(ymd(addDays(now, -1)), "08:05"), actorId: CAREGIVER, action: "viewed", resource: "today's schedule" },
    { id: uid("a"), at: iso(ymd(addDays(now, -1)), "14:04"), actorId: CAREGIVER, action: "created", resource: "a shift hand-off" },
    { id: uid("a"), at: iso(ymd(addDays(now, -1)), "19:20"), actorId: GUARDIAN, action: "viewed", resource: "the activity feed" },
    { id: uid("a"), at: iso(ymd(addDays(now, -1)), "20:02"), actorId: FAMILY, action: "viewed", resource: "care notes" },
  ]);

  const appointments = appointmentsSeed(now);
  return {
    version: STATE_VERSION,
    // Sprint 47, CC-380: the nightly reset replaces a copy made before the last 3:00 AM Pacific.
    seededAt: now.toISOString(),
    persona: null,
    signedIn: { elder: false, caregiver: false, guardian: false, family: false },
    clockOffsetMin: 0,
    elderId: ELDER,
    members: [
      { id: ELDER, name: "Elder", short: "Elder", role: "elder", relation: "You", phone: "+1 (415) 555-0141", color: "#FF9F0A", photo: "elder", status: "active" },
      { id: GUARDIAN, name: "Legal guardian", short: "Guardian", role: "guardian", relation: "Daughter · Healthcare power of attorney", phone: "+1 (415) 555-0177", color: "#5E5CE6", photo: "family", status: "active", verification: "verified", favorite: true },
      { id: CAREGIVER, name: "Caregiver", short: "Caregiver", role: "pro", relation: "Home care aide", phone: "+1 (415) 555-0102", color: "#30B0C7", status: "active", favorite: true },
      { id: FAMILY, name: "Family member", short: "Family member", role: "family", relation: "Grandson", phone: "+1 (415) 555-0119", color: "#34C759", status: "active", favorite: true },
      { id: RESPITE, name: "Respite caregiver", short: "Respite caregiver", role: "pro", relation: "Time-limited cover", phone: "+1 (415) 555-0188", color: "#FF6482", status: "pending", expiresOn: ymd(addDays(now, 14)), invitedAt: iso(ymd(addDays(now, -1)), "17:30") },
    ],
    meds,
    doses,
    doseHistory: [],
    prnDoses: [],
    waitingQuestions: [],
    tasks,
    taskLogs,
    shifts,
    visits,
    handoffs,
    sos: [
      { id: "sos-past", startedAt: iso(ymd(addDays(now, -6)), "16:20"), status: "resolved", step: 0, responderId: GUARDIAN, acknowledgedAt: iso(ymd(addDays(now, -6)), "16:21"), resolvedAt: iso(ymd(addDays(now, -6)), "16:40"), outcome: "Elder felt dizzy after standing up. Guardian came over; she was fine after resting.", via: "app" },
    ],
    checkins,
    dailyLogs,
    chat: { messages: chatMessages, pros: [], readAt: { [GUARDIAN]: iso(ymd(addDays(now, -1)), "13:00"), [ELDER]: iso(ymd(addDays(now, -1)), "12:41"), [FAMILY]: iso(today, "07:46") }, joinedAt: {}, scheduled: [], mutedUntil: {} },
    approvals: [
      {
        id: "ap-metformin", kind: "med-change", title: "Move evening Metformin to 6:30 PM",
        detail: "Elder has been eating dinner closer to 6:30. Metformin should be taken with food.",
        requestedBy: CAREGIVER, at: iso(today, "08:20"), status: "pending",
        payload: { medId: "med-metformin", from: "18:00", to: "18:30" },
      },
      {
        id: "ap-respite", kind: "member", title: "Add Respite caregiver for 2 weeks",
        detail: "Covers Caregiver's vacation. Access ends automatically after 14 days.",
        requestedBy: FAMILY, at: iso(ymd(addDays(now, -1)), "17:30"), status: "pending",
        payload: { memberId: RESPITE },
      },
      {
        id: "ap-vitd", kind: "med-change", title: "Add Vitamin D3 with lunch",
        detail: "Recommended at the last check-up.", requestedBy: CAREGIVER,
        at: iso(ymd(addDays(now, -3)), "11:00"), status: "approved", decidedAt: iso(ymd(addDays(now, -3)), "16:05"),
        note: "Approved after talking with Primary care doctor.", elderSeen: false,
      },
    ],
    notes: [
      { id: uid("n"), by: GUARDIAN, at: iso(ymd(addDays(now, -2)), "19:40"), text: "Mom's eye appointment is moved to next Thursday at 10 AM. I'll drive her.", visibility: "everyone" },
      { id: uid("n"), by: CAREGIVER, at: iso(ymd(addDays(now, -1)), "13:50"), text: "We tried the new walking route around Stow Lake in Golden Gate Park. Elder loved the ducks!", visibility: "everyone" },
    ],
    docs: [
      { id: uid("d"), name: "Care plan — spring update.pdf", kind: "Care plan", by: GUARDIAN, at: iso(ymd(addDays(now, -30)), "11:00"), size: "212 KB" },
      { id: uid("d"), name: "Hospital discharge summary.pdf", kind: "Discharge summary", by: GUARDIAN, at: iso(ymd(addDays(now, -55)), "15:30"), size: "488 KB" },
      { id: uid("d"), name: "Healthcare power of attorney.pdf", kind: "Legal authority", by: GUARDIAN, at: iso(ymd(addDays(now, -60)), "09:00"), size: "1.1 MB", status: "verified" },
    ],
    appointments,
    help: helpSeed(now, appointments),
    // Sprint 49, CC-406, CC-407: fictional contacts (555 numbers, example.com), each with its own visibility.
    contacts: [
      { id: "ct-doctor", name: "Primary care doctor (demo)", role: "doctor", phone: "+1 (415) 555-0130", note: "Ask for the nurse line before 4 PM.", visibility: "family", by: GUARDIAN, at: iso(ymd(addDays(now, -20)), "10:00"), demo: true },
      { id: "ct-pharmacy", name: "Fog City Pharmacy (demo)", role: "pharmacy", phone: "+1 (415) 555-0161", email: "refills@example.com", note: "Refills ready after 2 PM.", visibility: "everyone", by: GUARDIAN, at: iso(ymd(addDays(now, -20)), "10:05"), demo: true },
      { id: "ct-eye", name: "Eye clinic (demo)", role: "clinic", phone: "+1 (415) 555-0124", visibility: "guardian", by: GUARDIAN, at: iso(ymd(addDays(now, -9)), "09:30"), demo: true },
      { id: "ct-neighbour", name: "Neighbour with a spare key (demo)", role: "neighbour", phone: "+1 (415) 555-0193", note: "Home most evenings.", visibility: "family", by: ELDER, at: iso(ymd(addDays(now, -5)), "17:00"), demo: true },
    ],
    // Sprint 49, CC-411, CC-412: two recorded changes on dummy medicines.
    medRecords: [
      { id: "mc-lis-start", medId: "med-lisinopril", kind: "started", date: ymd(addDays(now, -40)), reason: "New blood pressure medicine from the primary care visit (demo).", by: GUARDIAN, at: iso(ymd(addDays(now, -40)), "10:15"), demo: true },
      { id: "mc-lis-dose", medId: "med-lisinopril", kind: "dose", date: ymd(addDays(now, -12)), from: "5 mg", to: "10 mg", reason: "Doctor raised the dose at the follow-up (demo).", by: GUARDIAN, at: iso(ymd(addDays(now, -12)), "16:30"), demo: true },
    ],
    plans: [],
    calls: callsSeed(now, tasks),
    aboutMe: aboutMeSeed(now),
    aways: [],
    rota: emptyRota(),
    // Sprint 40: three care supplies (dummy data), wipes flagged by Caregiver yesterday, and last month's and this month's costs.
    ...suppliesSeed(now),
    // Sprint 41, CC-171 and CC-157: caregiver credentials and document renewal dates (dummy data).
    ...guardianRecordsSeed(now),
    // Sprint 22: one note from Guardian that is always on Elder's home. Already read aloud once.
    quietDays: [],
    memoryAids: [{ id: "aid-keys", text: "Your keys are in the blue bowl by the door.", kind: "always", by: GUARDIAN, at: iso(ymd(addDays(now, -3)), "18:05"), spokenAt: iso(ymd(addDays(now, -3)), "18:30") }],
    scams: [],
    scamTips: { done: [], notNow: 0 },
    filesToDelete: [],
    // Sprint 41, CC-141: Family member calls Elder every Sunday at 5 PM.
    weeklyCalls: [{ id: "wc-family", by: FAMILY, day: 0, time: "17:00", at: iso(ymd(addDays(now, -21)), "18:10"), skipped: [], demo: true }],
    // Sprint 46, CC-357 – CC-363: two planned visits, a holiday with no one yet, and three standing jobs (dummy data).
    ...visitsSeed(now),
    ...sprint47Seed(now),
    ...sprint54Seed(now), // Sprint 54: house notes, life story, a key review that's due
    ...sprint55Seed(now), // Sprint 55: wish list, photo of the day, dates to remember, a visit message, quiet Saturdays
    ...sprint65Seed(now), // Sprint 65: food notes and How to help me move
    ...sprint57Seed(now), // Sprint 57: everyday aids, where papers are kept, past evening recaps
    ...sprint58Seed(now), // Sprint 58: on-call evenings and last month's circle recap
    ...sprint59Seed(now), // Sprint 59: a correction request still waiting after 30 days
    health: { heightCm: 163, birthYear: 1946, device: "Elder's watch", overrides: [] },
    audit,
    alerts: [
      { id: uid("al"), at: iso(ymd(addDays(now, -1)), "17:30"), to: ["guardian"], title: "You have a new request in Circle Care", detail: "Family member asked to add Respite caregiver for 2 weeks.", severity: "info", read: [], link: "/app/guardian/approvals" },
      { id: uid("al"), at: iso(today, "08:20"), to: ["guardian"], title: "You have a new request in Circle Care", detail: "Caregiver asked to move evening Metformin to 6:30 PM.", severity: "info", read: [], link: "/app/guardian/approvals" },
    ],
    reminders: [],
    settings: {
      checkinWindow: { start: "08:00", end: "10:00" },
      escalation: [GUARDIAN, CAREGIVER, FAMILY],
      escalationDelayMin: 2,
      doseEscalation: { caregiverMin: 30, guardianMin: 60, withCaregiver: false },
      quietHours: { on: true, start: "22:00", end: "07:00" },
      reminderRepeats: 3,
      channels: { push: true, sms: true, email: false },
      criticalBypass: true,
      textSize: "xxl", // CC-238: largest text by default; Elder can make it smaller under Text size.
      highContrast: false,
      readAloud: true,
      sharingPaused: false,
      consent: { version: "1.0", at: iso(ymd(addDays(now, -60)), "10:00"), by: ELDER },
      sessionLockMin: 15,
      elderLockMin: 0,
      toured: {},
      refillAlertDays: 7,
      dailyLog: { shareWithGuardian: true, waterGoal: 6 },
      elderChatOnHome: true,
      elderShowsRead: true,
      elderChatReading: "full",
      recapNotify: true,
      helpFrom: [FAMILY],
      adminTo: [],
      // CC-322: Elder lets Guardian and Caregiver see the names of her care supplies; Family member sees "Care supplies".
      careSupplyNamesTo: [GUARDIAN, CAREGIVER],
      vitals: { intervalMin: 30, thresholds: { hrHigh: 110, hrLow: 50, hrJump: 25, spo2Low: 92, spo2Drop: 4 }, shareWithGuardian: true },
      emergencyCard: {
        allergies: "Penicillin",
        conditions: "High blood pressure, type 2 diabetes",
        directives: "Healthcare power of attorney: Legal guardian",
        bloodType: "O+",
        approvedByElder: true,
        approvedAt: iso(ymd(addDays(now, -20)), "11:00"),
      },
    },
  };
}

/**
 * Sprint 41 (dummy data). CC-171: Caregiver's CPR expires in two weeks, so its reminder shows; Respite caregiver's CPR
 * expired three days ago, so it keeps them off new shifts once they join. CC-157: two documents in Guardian's
 * Documents list, named generically, one with its 30-day reminder due.
 */
function guardianRecordsSeed(now: Date): { credentials: Credential[]; docRenewals: DocRenewal[] } {
  const day = (n: number) => ymd(addDays(now, n));
  const entered = atTime(day(-45), "10:00").toISOString();
  const c = (id: string, memberId: string, name: Credential["name"], days: number): Credential => ({ id, memberId, name, expiresOn: day(days), by: GUARDIAN, at: entered });
  return {
    credentials: [
      c("cred-demo-1", CAREGIVER, "HCA registration", 210),
      c("cred-demo-2", CAREGIVER, "CPR", 14),
      c("cred-demo-3", CAREGIVER, "TB screening", 120),
      c("cred-demo-4", CAREGIVER, "Training hours", 300),
      c("cred-demo-5", RESPITE, "HCA registration", 160),
      c("cred-demo-6", RESPITE, "CPR", -3),
      c("cred-demo-7", RESPITE, "TB screening", 90),
    ],
    docRenewals: [
      { id: "rn-demo-1", name: "Elder's photo ID", renewOn: day(25), by: GUARDIAN, at: entered },
      { id: "rn-demo-2", name: "Home insurance card", renewOn: day(80), by: GUARDIAN, at: entered },
    ],
  };
}

/** Medication-related appointments around today, including two on the same day. */
function appointmentsSeed(now: Date): State["appointments"] {
  const d = (n: number) => ymd(addDays(now, n));
  // The care note says the eye appointment is next Thursday at 10 AM.
  const toThu = ((4 - now.getDay() + 7) % 7) || 7;
  const a = (n: number, time: string, kind: State["appointments"][number]["kind"], title: string, provider: string, location: string, medIds: string[], extra: Partial<State["appointments"][number]> = {}) => ({
    id: uid("appt"), date: d(n), time, durationMin: kind === "refill" ? 15 : kind === "lab" ? 20 : 45, kind, title, provider, location, medIds,
    status: (n < 0 ? "done" : "scheduled") as "done" | "scheduled", createdBy: GUARDIAN,
    // CC-218: the demo starts with past visits already reminded about, so loading it doesn't fire old reminders.
    ...(n < 0 ? { notesReminded: true } : {}), ...extra,
  });
  return [
    a(-12, "16:00", "refill", "Pick up Atorvastatin refill", "Fog City Pharmacy", "1840 Irving St, San Francisco, CA", ["med-atorvastatin"], { escortId: FAMILY }),
    a(-6, "10:30", "doctor", "Blood pressure check", "Primary care doctor", "Golden Gate Family Medicine, 2100 Webster St, San Francisco, CA", ["med-lisinopril"], { escortId: GUARDIAN }),
    a(-3, "09:00", "review", "Pharmacist medication review", "Fog City Pharmacy", "Phone call", ["med-lisinopril", "med-metformin", "med-vitd", "med-atorvastatin"]),
    a(0, "16:30", "refill", "Pick up Metformin refill", "Fog City Pharmacy", "1840 Irving St, San Francisco, CA", ["med-metformin"], { escortId: CAREGIVER }),
    a(2, "08:15", "lab", "A1c and kidney blood test", "Bay Area Lab", "Suite 210, 3801 Sacramento St, San Francisco, CA", ["med-metformin", "med-lisinopril"], { prep: "No food after midnight. Take morning medicines after the test.", escortId: CAREGIVER }),
    a(2, "11:00", "doctor", "Diabetes follow-up", "Primary care doctor", "Golden Gate Family Medicine, 2100 Webster St, San Francisco, CA", ["med-metformin"], { escortId: CAREGIVER, prep: "Bring the glucose log." }),
    a(toThu, "10:00", "doctor", "Eye exam (diabetes screening)", "Eye doctor", "Presidio Eye Care, 3700 California St, San Francisco, CA", ["med-metformin"], { escortId: GUARDIAN, prep: "Pupils will be dilated — bring sunglasses." }),
    a(9, "14:00", "refill", "Lisinopril 90-day refill", "Fog City Pharmacy", "Mail order", ["med-lisinopril"]),
    a(14, "09:30", "lab", "Cholesterol panel", "Bay Area Lab", "Suite 210, 3801 Sacramento St, San Francisco, CA", ["med-atorvastatin"], { prep: "Fasting for 10 hours.", ride: { needed: true } }), // Sprint 50, CC-461: nobody's driving yet.
    a(14, "13:00", "refill", "Vitamin D3 refill", "Fog City Pharmacy", "1840 Irving St, San Francisco, CA", ["med-vitd"], { escortId: FAMILY }),
    a(16, "15:00", "doctor", "Cardiology follow-up", "Heart doctor", "Bay Heart Center, 1100 Van Ness Ave, San Francisco, CA", ["med-lisinopril", "med-atorvastatin"], { escortId: GUARDIAN, prep: "Bring the heart-rate report from the Health tab." }),
    a(21, "10:00", "review", "Annual medication review", "Primary care doctor", "Golden Gate Family Medicine, 2100 Webster St, San Francisco, CA", ["med-lisinopril", "med-metformin", "med-vitd", "med-atorvastatin"], { escortId: GUARDIAN }),
    a(28, "16:00", "refill", "Metformin refill", "Fog City Pharmacy", "1840 Irving St, San Francisco, CA", ["med-metformin"]),
    a(35, "08:30", "lab", "Kidney function test", "Bay Area Lab", "Suite 210, 3801 Sacramento St, San Francisco, CA", ["med-metformin"]),
  ];
}

/** CC-209, CC-210: two open requests and one Family member finished, all fictional. */
function helpSeed(now: Date, appointments: State["appointments"]): State["help"] {
  const d = (n: number) => ymd(addDays(now, n));
  const iso = (date: string, time: string) => atTime(date, time).toISOString();
  const lab = appointments.find((a) => a.title === "Cholesterol panel");
  const toSat = ((6 - now.getDay() + 7) % 7) || 7;
  const posted = iso(d(-1), "19:10");
  return [
    {
      id: "help-ride", kind: "ride", note: "Pick Mom up at 9 and bring her home after.", date: lab?.date ?? d(14), time: "09:00", appointmentId: lab?.id,
      audience: [FAMILY, CAREGIVER], by: GUARDIAN, at: posted, status: "open", rev: 1, history: [{ at: posted, by: GUARDIAN, change: "Posted" }],
    },
    {
      id: "help-company", kind: "company", note: "Sit with Mom on Saturday afternoon while I'm at work. She'd love a card game.", date: d(toSat), time: "14:00",
      audience: [FAMILY], by: GUARDIAN, at: posted, status: "open", rev: 1, history: [{ at: posted, by: GUARDIAN, change: "Posted" }],
    },
    {
      id: "help-groceries", kind: "groceries", note: "Milk, bread, bananas and the noodle soup from Clement Street.", date: d(-2), time: "17:00",
      audience: [FAMILY, CAREGIVER], by: GUARDIAN, at: iso(d(-3), "09:00"), status: "done", claimedBy: FAMILY, claimedAt: iso(d(-3), "09:40"), doneBy: FAMILY, closedAt: iso(d(-2), "17:45"), rev: 3,
      history: [{ at: iso(d(-3), "09:00"), by: GUARDIAN, change: "Posted" }, { at: iso(d(-3), "09:40"), by: FAMILY, change: "Claimed" }, { at: iso(d(-2), "17:45"), by: FAMILY, change: "Done" }],
    },
  ];
}

/** CC-219: Elder has written two sections and Guardian one; "Things I don't want" is still empty. All fictional. */
function aboutMeSeed(now: Date): State["aboutMe"] {
  const iso = (n: number, time: string) => atTime(ymd(addDays(now, n)), time).toISOString();
  return {
    guardianCanEdit: true,
    elderSeenAt: iso(-1, "18:00"),
    sections: [
      { key: "day", text: "I wake up around 7 and like my tea before anything else. I nap after lunch, and I like the radio on in the afternoon.", by: ELDER, at: iso(-5, "10:10"), sharedWith: [GUARDIAN, CAREGIVER] },
      { key: "help", text: "Tell me what you are going to do before you do it. Let me press the buttons myself. Speak up a little, but please don't shout.", by: ELDER, at: iso(-5, "10:20"), sharedWith: [GUARDIAN, CAREGIVER] },
      { key: "food", text: "Oatmeal with banana in the morning. I love a bowl of soup at lunch. Nothing too spicy.", by: GUARDIAN, at: iso(-4, "19:00"), sharedWith: [GUARDIAN, FAMILY] },
    ],
  };
}

/** CC-226 – CC-227: three calls Guardian logged, two with Elder's (fictional) insurer, one with a next step. */
function callsSeed(now: Date, tasks: State["tasks"]): State["calls"] {
  const d = (n: number) => ymd(addDays(now, n));
  const iso = (n: number, time: string) => atTime(d(n), time).toISOString();
  const taskId = "t-call-lab-bill";
  tasks.push({ id: taskId, title: "Bayside Health Plan: Call back about the lab bill", icon: "phone", time: "10:00", recurrence: "once", date: d(12), assignee: GUARDIAN, callId: "call-3" });
  return [
    { id: "call-1", org: "Bayside Health Plan", date: d(-9), contact: "Member services", outcome: "Approved the test strips for another 90 days.", ref: "BHP44712209", by: GUARDIAN, at: iso(-9, "11:20") },
    { id: "call-2", org: "Fog City Pharmacy", date: d(-4), contact: "Pharmacist", outcome: "Lisinopril moves to mail order from next month.", by: GUARDIAN, at: iso(-4, "15:05") },
    { id: "call-3", org: "Bayside Health Plan", date: d(-2), contact: "Claims", outcome: "They will review the lab bill again. Call back if no letter comes.", ref: "CLM88120773", nextStep: { text: "Call back about the lab bill", owner: GUARDIAN, date: d(12), taskId }, by: GUARDIAN, at: iso(-2, "09:40") },
  ];
}

/**
 * Sprint 40 (CC-322 – CC-324): the demo's care supplies. Ids are opaque because the names are health information.
 * Elder has let Guardian and Caregiver see the names (settings above); costs are Elder's and Guardian's alone.
 */
function suppliesSeed(now: Date): { careSupplies: CareSupply[]; supplyCosts: SupplyCost[] } {
  const thisMonth = ymd(now).slice(0, 7);
  const lastMonthDay = ymd(addDays(atTime(`${thisMonth}-01`, "12:00"), -1));
  const lastMonth = lastMonthDay.slice(0, 7);
  const started = ymd(addDays(now, -40));
  const stamp = (date: string, time: string) => atTime(date, time).toISOString();
  return {
    careSupplies: [
      { id: "cs-demo-1", name: "Pads", by: GUARDIAN, at: stamp(started, "10:00"), low: false, restockedBy: GUARDIAN, restockedAt: stamp(`${lastMonth}-20`, "11:00") },
      { id: "cs-demo-2", name: "Disposable gloves", by: GUARDIAN, at: stamp(started, "10:01"), low: false },
      { id: "cs-demo-3", name: "Wipes", by: GUARDIAN, at: stamp(started, "10:02"), low: true, lowBy: CAREGIVER, lowAt: stamp(ymd(addDays(now, -1)), "15:10") },
    ],
    supplyCosts: [
      { id: "sc-demo-1", supplyId: "cs-demo-1", cents: 2499, month: lastMonth, by: GUARDIAN, at: stamp(`${lastMonth}-20`, "11:00") },
      { id: "sc-demo-2", supplyId: "cs-demo-2", cents: 1150, month: lastMonth, by: GUARDIAN, at: stamp(`${lastMonth}-20`, "11:02") },
      { id: "sc-demo-3", supplyId: "cs-demo-2", cents: 875, month: thisMonth, by: GUARDIAN, at: stamp(`${thisMonth}-01`, "09:00") },
    ],
  };
}

/**
 * Sprint 46 demo data (dummy profiles only). Family member visits in 2 days and Guardian in 5; Guardian marked a
 * holiday in about 9 days that no one has planned yet (never a Sunday, when Family member's weekly call would cover
 * it). Three standing jobs: one on track, one 2 days overdue, one with no owner.
 */
export function visitsSeed(now: Date): Pick<State, "familyVisits" | "holidayDays" | "visitQuietDays" | "standingJobs"> {
  const day = (n: number) => ymd(addDays(now, n));
  const at = atTime(day(-3), "19:00").toISOString();
  const holiday = addDays(now, 9).getDay() === 0 ? 10 : 9;
  return {
    familyVisits: [
      { id: "visit-family", by: FAMILY, date: day(2), start: "14:00", end: "16:00", at, demo: true },
      { id: "visit-guardian", by: GUARDIAN, date: day(5), start: "11:00", end: "13:00", at, demo: true },
      // Sprint 47, CC-364, CC-365: two visits that already happened, for the visit check-in demo.
      { id: "visit-family-past", by: FAMILY, date: day(-1), start: "15:00", end: "17:00", at: atTime(day(-4), "19:00").toISOString(), demo: true },
      { id: "visit-guardian-past", by: GUARDIAN, date: day(-2), start: "10:00", end: "12:00", at: atTime(day(-5), "19:00").toISOString(), demo: true },
    ],
    holidayDays: [{ id: "hol-demo", date: day(holiday), label: "Family holiday", by: GUARDIAN, at }],
    visitQuietDays: [],
    standingJobs: [
      { id: "job-eyes", title: "Book Elder's eye check-up", repeat: "quarterly", ownerId: FAMILY, by: GUARDIAN, at, rounds: [{ due: day(6) }], demo: true },
      { id: "job-pharmacy", title: "Call the pharmacy about refills", repeat: "monthly", ownerId: FAMILY, by: GUARDIAN, at, rounds: [{ due: day(-2) }], demo: true },
      { id: "job-post", title: "Sort Elder's post", repeat: "weekly", by: GUARDIAN, at, rounds: [{ due: day(3) }], demo: true },
    ],
  };
}

/**
 * Sprint 47 demo data, all dummy. Family visited yesterday and can add a visit check-in (CC-364). Guardian visited two
 * days ago and left one that waits for Elder's choice (CC-365). Elder already thanked Family for the groceries
 * (CC-386, CC-387), so Family's My thanks has a note. Family has a help profile; the caregiver hasn't set one (CC-391).
 */
export function sprint47Seed(now: Date): Pick<State, "visitCheckins" | "thanks" | "helpProfiles"> {
  const day = (n: number) => ymd(addDays(now, n));
  const at = (n: number, t: string) => atTime(day(n), t).toISOString();
  return {
    visitCheckins: [{
      id: "vc-demo", visitId: "visit-guardian-past", by: GUARDIAN, at: at(-2, "12:30"), sharedWith: [], views: [], demo: true,
      items: { meals: { status: "fine" }, mail: { status: "noticed", note: "A few letters from the bank are unopened on the hall table." }, upkeep: { status: "noticed", note: "The porch light is out." }, mood: { status: "fine", note: "We did the crossword together." } },
    }],
    thanks: [{ id: "ty-demo", kind: "help", ref: "help-groceries", from: ELDER, to: FAMILY, note: "Thank you, this made my day easier.", at: at(-1, "09:15"), demo: true }],
    helpProfiles: [{ member: FAMILY, skills: ["driving", "errands", "tech"], free: ["sat-afternoon", "sun-morning", "sun-afternoon", "wed-evening"], at: at(-6, "20:00") }],
  };
}

/**
 * Sprint 54 (dummy data). CC-393/394: three house notes, one kept to family only. CC-366: two life story sections,
 * one Elder wrote and one from Family member waiting for Elder's OK. CC-409: the emergency card was last checked
 * 120 days ago, so Guardian's Home shows it as worth a quick look.
 */
export function sprint54Seed(now: Date): Pick<State, "houseNotes" | "lifeStory" | "keyReviews"> {
  const at = (n: number, t: string) => atTime(ymd(addDays(now, n)), t).toISOString();
  return {
    houseNotes: [
      { id: "hn-demo-1", room: "kitchen", text: "The toaster lever sticks. Press it down gently twice.", audience: "everyone", by: ELDER, at: at(-9, "10:00"), demo: true },
      { id: "hn-demo-2", room: "bedroom", text: "Spare reading glasses are in the bedside drawer, left side.", audience: "everyone", by: CAREGIVER, at: at(-5, "14:20"), demo: true },
      { id: "hn-demo-3", room: "living", text: "The thermostat is set to 70. Please leave it there.", audience: "family", by: GUARDIAN, at: at(-3, "18:05"), demo: true },
    ],
    lifeStory: [
      { id: "ls-demo-1", title: "Growing up by the sea", text: "I grew up in a small town on the coast and learned to swim before I could ride a bike.", by: ELDER, at: at(-12, "11:00"), approvedAt: at(-12, "11:00"), sharedWith: [GUARDIAN, CAREGIVER, FAMILY], demo: true },
      { id: "ls-demo-2", title: "Sunday pancakes", text: "Every Sunday she made pancakes for the whole street. The secret was a pinch of nutmeg.", by: FAMILY, at: at(-2, "19:30"), sharedWith: [GUARDIAN, CAREGIVER], demo: true },
    ],
    keyReviews: [{ key: "emergencyCard", checkedAt: at(-120, "09:00"), checkedBy: GUARDIAN }],
  };
}

/**
 * Sprint 55: Holiday Together (dummy data). A wish list with one wish already taken and one suggestion from Guardian
 * waiting, today's photo of the day and one kept as a favourite, three dates to remember (day and month only, never
 * a year), a short message on Family member's visit, and Saturday as Elder's quiet day each week. Photos are stock
 * images that ship with the app.
 */
/** Sprint 65, CC-587, CC-597: dummy food and moving notes, shared the way Elder might share them. */
export function sprint65Seed(now: Date): Pick<State, "foodNotes" | "moveNotes"> {
  const at = (n: number, t: string) => atTime(ymd(addDays(now, n)), t).toISOString();
  return {
    foodNotes: [
      { id: "fn-demo-1", kind: "allergy", text: "Walnuts", by: ELDER, at: at(-12, "10:20"), sharedWith: [GUARDIAN, FAMILY, CAREGIVER], demo: true },
      { id: "fn-demo-2", kind: "texture", text: "Toast cut into small squares", by: ELDER, at: at(-12, "10:22"), sharedWith: [GUARDIAN, CAREGIVER], demo: true },
      { id: "fn-demo-3", kind: "like", text: "Lentil soup on cold days", by: ELDER, at: at(-12, "10:24"), sharedWith: [GUARDIAN, FAMILY, CAREGIVER], demo: true },
      { id: "fn-demo-4", kind: "dislike", text: "Very sweet tea", by: ELDER, at: at(-5, "16:05"), sharedWith: [], demo: true },
    ],
    moveNotes: [
      { key: "standing", text: "Give me a moment first. I push up from the arms of the chair and take your hand when I'm ready.", by: ELDER, at: at(-9, "11:10"), sharedWith: [GUARDIAN, CAREGIVER], demo: true },
      { key: "steps", text: "I like to hold the rail with my right hand and go one step at a time.", by: ELDER, at: at(-9, "11:14"), sharedWith: [GUARDIAN, CAREGIVER, FAMILY], demo: true },
    ],
  };
}

export function sprint55Seed(now: Date): Pick<State, "wishList" | "dayPhotos" | "datesToRemember" | "visitMessages" | "quietWeekdays" | "notToday"> {
  const day = (n: number) => ymd(addDays(now, n));
  const at = (n: number, t: string) => atTime(day(n), t).toISOString();
  const soon = addDays(now, 3);
  return {
    wishList: [
      { id: "wish-demo-1", kind: "wish", text: "A warm scarf, any colour", by: ELDER, at: at(-6, "10:10"), claimedBy: FAMILY, claimedAt: at(-4, "18:40"), demo: true },
      { id: "wish-demo-2", kind: "wish", text: "Large-print crossword books", by: ELDER, at: at(-6, "10:12"), demo: true },
      { id: "wish-demo-3", kind: "dont", text: "Please don't buy more candles", by: ELDER, at: at(-6, "10:15"), demo: true },
      { id: "wish-demo-4", kind: "wish", text: "A night light for the hallway", by: GUARDIAN, at: at(-1, "19:05"), suggested: true, demo: true },
    ],
    dayPhotos: [
      { id: "dp-demo-1", photo: "coupleOutdoors", caption: "Our walk by the bay", day: day(-3), by: GUARDIAN, at: at(-3, "09:00"), keptAt: at(-3, "11:20"), demo: true },
      { id: "dp-demo-2", photo: "family", caption: "Lunch in the park last Sunday", day: day(0), by: FAMILY, at: at(0, "08:05"), demo: true },
    ],
    datesToRemember: [
      { id: "rd-demo-1", name: "Aunt June", day: soon.getDate(), month: soon.getMonth() + 1, kind: "birthday", by: GUARDIAN, at: at(-20, "12:00"), demo: true },
      { id: "rd-demo-2", name: "Grandson Theo", day: 2, month: 2, kind: "birthday", by: FAMILY, at: at(-20, "12:05"), demo: true },
      { id: "rd-demo-3", name: "Neighbours Rosa and Ben", day: 12, month: 6, kind: "anniversary", by: ELDER, at: at(-20, "12:10"), demo: true },
    ],
    visitMessages: [{ id: "vm-demo-1", visitId: "visit-family", text: "Bringing the photo album", by: FAMILY, at: at(-1, "20:00") }],
    quietWeekdays: [6],
    notToday: [],
  };
}

/**
 * Sprint 57: Everyday Aids, Papers & Past Recaps (dummy data). Three everyday aids, one with a reminder every 7 days
 * for Caregiver and one Elder hid; two places where papers are kept (one Only Guardian, one the whole circle Elder
 * chose); and evening recaps for most of the last two weeks, with two days that have none.
 */
export function sprint57Seed(now: Date): Pick<State, "dailyAids" | "papers" | "recapHistory"> {
  const day = (n: number) => ymd(addDays(now, n));
  const at = (n: number, t: string) => atTime(day(n), t).toISOString();
  const feelings: Feeling[] = ["good", "calm", "great", "okay", "good", "calm", "good", "great", "okay", "good", "calm", "good", "good", "great"];
  const recapHistory = Array.from({ length: 14 }, (_, i) => i + 1)
    .filter((n) => n !== 4 && n !== 9)
    .map((n) => {
      const quiet = n % 5 === 0;
      return {
        date: day(-n),
        headline: quiet ? "1 dose needs a look." : "A calm day for Elder.",
        doses: { taken: quiet ? 3 : 4, total: 4 },
        tasks: { done: quiet ? 2 : 3, total: 3 },
        visits: n % 2 === 0 ? 1 : 0,
        checkin: at(-n, "08:05"),
        log: { feeling: feelings[n - 1], water: 5 + (n % 3), meals: 3 },
        demo: true,
      };
    });
  return {
    dailyAids: [
      { id: "aid-demo-1", name: "Reading glasses", where: "Bedside table, top drawer", note: "The spare pair is in the kitchen", by: ELDER, at: at(-8, "09:30"), demo: true },
      { id: "aid-demo-2", name: "Hearing aids", where: "Charging case on the hall shelf", note: "Charge overnight", by: GUARDIAN, at: at(-8, "09:40"), remindEvery: 7, remindTo: CAREGIVER, nextOn: day(2), demo: true },
      { id: "aid-demo-3", name: "Walking cane", where: "By the front door", by: CAREGIVER, at: at(-6, "14:00"), hidden: true, demo: true },
    ],
    papers: [
      { id: "pp-demo-1", kind: "insurance", where: "Blue folder in the desk, second drawer", audience: "circle", elderSet: true, by: ELDER, at: at(-10, "11:00"), demo: true },
      { id: "pp-demo-2", kind: "will", where: "Copy in the hall safe, top shelf", audience: "guardian", by: GUARDIAN, at: at(-10, "11:10"), demo: true },
    ],
    recapHistory,
  };
}

/**
 * Sprint 58: Calm Saves, On-call Evenings & Fair Shares (dummy data). Family member is on call tonight, Caregiver
 * tomorrow and Guardian the evening after; the rest of the week is open. Last month's circle recap is kept as counts by
 * role, marked as a dummy profile.
 */
export function sprint58Seed(now: Date): Pick<State, "onCall" | "monthRecaps"> {
  const day = (n: number) => ymd(addDays(now, n));
  const at = atTime(day(-1), "18:00").toISOString();
  const m = now.getMonth();
  const last = m === 0 ? `${now.getFullYear() - 1}-12` : `${now.getFullYear()}-${String(m).padStart(2, "0")}`;
  return {
    onCall: [
      { id: "oc-demo-1", date: day(0), memberId: FAMILY, by: GUARDIAN, at },
      { id: "oc-demo-2", date: day(1), memberId: CAREGIVER, by: GUARDIAN, at },
      { id: "oc-demo-3", date: day(2), memberId: GUARDIAN, by: GUARDIAN, at },
    ],
    monthRecaps: [{
      month: last, at: atTime(`${last}-28`, "09:00").toISOString(), demo: true,
      rows: [
        { role: "guardian", visits: 4, tasks: 7, posts: 6 },
        { role: "family", visits: 6, tasks: 5, posts: 0 },
        { role: "pro", visits: 18, tasks: 52, posts: 1 },
        { role: "elder", visits: 0, tasks: 0, posts: 2 },
      ],
    }],
  };
}

/**
 * Sprint 59: Week Ahead, Quiet Members, Shift Preview & Corrections (dummy data). Elder asked Guardian 32 days ago to
 * correct a medicine's instructions and has had no answer yet, so it shows as Overdue to both of them. Marked as a
 * dummy profile.
 */
export function sprint59Seed(now: Date): Pick<State, "corrections"> {
  const at = atTime(ymd(addDays(now, -32)), "10:00").toISOString();
  return {
    corrections: [{
      id: "cr-demo-1", kind: "med", itemId: "med-lisinopril", field: "instructions", what: "I take this one with breakfast, not only with water.",
      by: ELDER, at, to: GUARDIAN, status: "waiting", demo: true,
    }],
  };
}
