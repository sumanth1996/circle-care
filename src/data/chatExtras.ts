import type { ChatMessage, State } from "./types";
import { audit, allowed, pushAlert } from "./store";
import { can, roleOf } from "./policy";
import { chatAudience, chatMembers, chatMessages, CHAT_MAX, inChat, phiHint } from "./everyday";
import { matchesSafeWord } from "./safeWord";
import { elderShowsRead } from "./circleMessages";
import { clock, nameOf, personaOf, todayOf } from "./selectors";
import { ELDER } from "./demo";
import { uid } from "../lib/time";

// Sprint 48: Clear Chat. Quick replies (CC-423, CC-424), @mentions (CC-421, CC-422) and important updates with
// Got it (CC-425, CC-426). Every notification here says who, never what: the message is read in the app.

/* ---------- CC-423, CC-424: quick replies ---------- */

export const DEFAULT_QUICK_REPLIES = ["On my way", "Running 10 min late", "Done"] as const;
export const QUICK_MAX = 40;
export const QUICK_LIMIT = 6;
/** The quick reply that also marks the task done, when sent from a task. */
export const DONE_REPLY = "Done";

/** The replies in use: Guardian's list, or the default three when there isn't one. */
export function quickReplies(s: State): string[] {
  const list = (s.quickReplies ?? []).map((r) => r.trim()).filter(Boolean);
  return list.length ? list : [...DEFAULT_QUICK_REPLIES];
}

export const isDoneReply = (text: string) => text.trim().toLowerCase() === DONE_REPLY.toLowerCase();

/** CC-424: why a list of replies can't be saved, in plain words, or null. */
export function quickRepliesProblem(s: State, list: string[]): string | null {
  const clean = list.map((r) => r.trim()).filter(Boolean);
  if (!clean.length) return "Keep at least one quick reply.";
  if (clean.length > QUICK_LIMIT) return `Keep it to ${QUICK_LIMIT} quick replies.`;
  if (clean.some((r) => r.length > QUICK_MAX)) return `Keep each reply to ${QUICK_MAX} characters or fewer.`;
  if (new Set(clean.map((r) => r.toLowerCase())).size !== clean.length) return "Each quick reply needs to be different.";
  if (clean.some((r) => phiHint(s, r).length)) return "Quick replies go to the whole chat, so leave out health details.";
  return null;
}

/** CC-424: Guardian saves the list. Returns the problem, or null when it saved. Refusals are logged. */
export function setQuickReplies(s: State, by: string, list: string[]): string | null {
  if (!allowed(s, by, "write", "quickReplies")) return "Only Guardian can change the quick replies.";
  const problem = quickRepliesProblem(s, list);
  if (problem) { audit(s, by, "denied", "change the quick replies"); return problem; }
  s.quickReplies = list.map((r) => r.trim()).filter(Boolean);
  audit(s, by, "updated", "the quick replies");
  return null;
}

/* ---------- CC-421: @mentions ---------- */

/** The people the @ picker offers: everyone in the chat right now, except the writer. */
export const mentionable = (s: State, by: string) => chatMembers(s).filter((m) => m.id !== by);

/** What the chat shows for a member after @. */
export const mentionLabel = (s: State, id: string) => `@${nameOf(s, id)}`;

/** The text in a message split into plain parts and the mentions in it, for highlighting. */
export function splitMentions(s: State, m: ChatMessage): { text: string; mention?: string }[] {
  const ids = m.mentions ?? [];
  if (!ids.length || m.removedAt) return [{ text: m.text }];
  const labels = ids.map((id) => ({ id, label: mentionLabel(s, id) })).sort((a, b) => b.label.length - a.label.length);
  const out: { text: string; mention?: string }[] = [];
  let rest = m.text;
  while (rest) {
    let best: { i: number; id: string; label: string } | null = null;
    for (const l of labels) {
      const i = rest.indexOf(l.label);
      if (i >= 0 && (!best || i < best.i)) best = { i, ...l };
    }
    if (!best) { out.push({ text: rest }); break; }
    if (best.i) out.push({ text: rest.slice(0, best.i) });
    out.push({ text: best.label, mention: best.id });
    rest = rest.slice(best.i + best.label.length);
  }
  return out;
}

/* ---------- CC-421, CC-423, CC-425: sending ---------- */

export interface SendOptions {
  mentions?: string[];
  important?: boolean;
  taskId?: string;
  quick?: boolean;
}

/**
 * Send a chat message with mentions, an important flag or a task. Everyone named with @ gets one notification of their
 * own and not the ordinary "new message" one. Someone outside the circle can't be named: the message isn't sent and
 * the refusal is logged. Returns the new message, or null.
 */
export function sendChatWith(s: State, by: string, text: string, opts: SendOptions = {}): ChatMessage | null {
  const t = text.trim();
  if (!t || t.length > CHAT_MAX || matchesSafeWord(s, t)) return null;
  if (!allowed(s, by, "write", "chat")) return null;
  const mentions = [...new Set(opts.mentions ?? [])];
  const ok = new Set(mentionable(s, by).map((m) => m.id));
  if (mentions.some((id) => !ok.has(id))) { audit(s, by, "denied", "mention someone outside the circle"); return null; }
  if (opts.taskId && !s.tasks.some((x) => x.id === opts.taskId)) return null;
  const at = clock(s).toISOString();
  const msg: ChatMessage = {
    id: uid("msg"), by, at, text: t,
    ...(mentions.length ? { mentions, mentionReadBy: [] } : {}),
    ...(opts.important ? { important: true, confirms: [], remindedTo: [] } : {}),
    ...(opts.taskId ? { taskId: opts.taskId } : {}),
    ...(opts.quick ? { quick: true } : {}),
  };
  s.chat.messages.push(msg);
  s.chat.readAt[by] = at;
  const named = new Set(mentions.map(personaOf).filter(Boolean));
  for (const id of mentions) {
    const p = personaOf(id);
    // Quiet hours hold the notification for the morning summary (pushAlert). The text stays in the app.
    if (p) pushAlert(s, { to: [p], severity: "info", title: "You were mentioned in Circle Care", detail: `${nameOf(s, by)} mentioned you in the family chat.`, link: "/app/chat", key: `mention-${msg.id}-${id}` });
  }
  const rest = chatAudience(s, by).filter((p) => !named.has(p));
  if (rest.length) pushAlert(s, { to: rest, severity: "info", title: opts.important ? "Important update in Circle Care" : "New message in Circle Care", detail: `${nameOf(s, by)} wrote in the family chat.`, link: "/app/chat", key: `chat-${msg.id}` });
  if (mentions.length) audit(s, by, "created", `a chat message that mentions ${mentions.length === 1 ? "one person" : `${mentions.length} people`}`);
  if (opts.important) audit(s, by, "created", "an important update in the chat");
  return msg;
}

/**
 * CC-423: a quick reply, from a care task or from the chat. From a task it's marked as from that task, and Done also
 * marks today's task done. Returns whether it went.
 */
export function sendQuickReply(s: State, by: string, reply: string, taskId?: string): boolean {
  if (!quickReplies(s).includes(reply)) { audit(s, by, "denied", "send a quick reply that isn't on the list"); return false; }
  const msg = sendChatWith(s, by, reply, { quick: true, ...(taskId ? { taskId } : {}) });
  if (!msg) return false;
  if (taskId && isDoneReply(reply) && can(s, by, "write", "tasks")) {
    const today = todayOf(s);
    s.taskLogs = s.taskLogs.filter((l) => !(l.taskId === taskId && l.date === today));
    s.taskLogs.push({ taskId, date: today, by, at: msg.at });
    audit(s, by, "updated", "a care task (done, from a quick reply)");
  }
  return true;
}

/** The task a message came from, by title, for the "From" tag. */
export const taskTitleOf = (s: State, m: ChatMessage) => (m.taskId ? s.tasks.find((t) => t.id === m.taskId)?.title : undefined);

/* ---------- CC-422: Mentioned you ---------- */

/** Messages that mention `me`, newest first. */
export function mentionsOf(s: State, me: string): ChatMessage[] {
  if (!inChat(s, me)) return [];
  return chatMessages(s, me).filter((m) => !m.removedAt && (m.mentions ?? []).includes(me)).sort((a, b) => b.at.localeCompare(a.at));
}

export const mentionRead = (m: ChatMessage, me: string) => (m.mentionReadBy ?? []).includes(me);
export const unreadMentions = (s: State, me: string) => mentionsOf(s, me).filter((m) => !mentionRead(m, me)).length;

/** CC-422: opening a mention marks it read for that member only. */
export function readMention(s: State, me: string, id: string) {
  const m = s.chat.messages.find((x) => x.id === id);
  if (!m || !(m.mentions ?? []).includes(me) || mentionRead(m, me)) return;
  (m.mentionReadBy ??= []).push(me);
}

/** CC-422: opening the filter marks every mention read. */
export function readAllMentions(s: State, me: string) {
  for (const m of mentionsOf(s, me)) readMention(s, me, m.id);
}

/* ---------- CC-425, CC-426: important updates ---------- */

export const REMIND_AFTER_MS = 24 * 3_600_000;

/** Who an important update asks for Got it: everyone in the chat when it was sent, except its sender. */
export function confirmAudience(s: State, m: ChatMessage) {
  return chatMembers(s).filter((p) => p.id !== m.by && (s.chat.joinedAt[p.id] ?? "") <= m.at);
}

export const hasConfirmed = (m: ChatMessage, id: string) => (m.confirms ?? []).some((c) => c.by === id);

/** CC-425: tap Got it. Once each; the sender can't confirm their own. */
export function confirmImportant(s: State, by: string, id: string): boolean {
  const m = s.chat.messages.find((x) => x.id === id);
  if (!m?.important || m.removedAt || m.by === by || hasConfirmed(m, by)) return false;
  if (!allowed(s, by, "read", "chat")) return false;
  (m.confirms ??= []).push({ by, at: clock(s).toISOString() });
  audit(s, by, "updated", "an important update (Got it)");
  return true;
}

/**
 * CC-426: who confirmed. Elder's own Got it isn't shared while her read tracking is off (CC-250), so she's left out of
 * the count. Messages Elder sends show no confirmations while her read tracking is off. `null` means show nothing.
 */
export function confirmations(s: State, m: ChatMessage): { done: number; total: number; rows: { id: string; name: string; role: string; confirmed: boolean }[] } | null {
  if (!m.important || m.removedAt) return null;
  const hideElder = !elderShowsRead(s);
  if (m.by === ELDER && hideElder) return null;
  const rows = confirmAudience(s, m)
    .filter((p) => !(p.id === ELDER && hideElder))
    .map((p) => ({ id: p.id, name: p.short, role: roleOf(s, p.id) ?? "", confirmed: hasConfirmed(m, p.id) }));
  return { done: rows.filter((r) => r.confirmed).length, total: rows.length, rows };
}

/** CC-426: only the sender, Elder and Guardian see who confirmed; everyone else sees the count. */
export function seesWhoConfirmed(s: State, viewer: string, m: ChatMessage) {
  const role = roleOf(s, viewer);
  return viewer === m.by || role === "elder" || role === "guardian";
}

/**
 * CC-425: after a day, one gentle reminder to each member who hasn't tapped Got it. It never quotes the message, and
 * quiet hours hold it (pushAlert). Runs with the rules.
 */
export function runImportantReminders(s: State) {
  const now = clock(s).getTime();
  for (const m of s.chat.messages) {
    if (!m.important || m.removedAt || now - Date.parse(m.at) < REMIND_AFTER_MS) continue;
    for (const p of confirmAudience(s, m)) {
      if (hasConfirmed(m, p.id) || (m.remindedTo ?? []).includes(p.id)) continue;
      (m.remindedTo ??= []).push(p.id);
      const persona = personaOf(p.id);
      if (persona) pushAlert(s, { to: [persona], severity: "info", title: "An important update is waiting", detail: `${nameOf(s, m.by)} asked everyone to read an update in the family chat.`, link: "/app/chat", key: `important-remind-${m.id}-${p.id}` });
    }
  }
}
