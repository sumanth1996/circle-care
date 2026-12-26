import { useEffect, useState } from "react";
import { Activity, CalendarRange, ShieldCheck, MonitorCheck, Rocket } from "lucide-react";
import { SitePage, PageHero } from "../../components/Site";
import { fill, useHomeLang, type HomeLang, type Vars } from "./homeLang"; // Sprint 62, CC-585
import { MotionIcon } from "../../components/ui";

/* Sprint 51: the public status page (CC-481) and the homepage strip that shows how each release is checked (CC-453).
   Wording rule: both say what was checked and when, in plain words. Neither names a law, a standard or a
   certification, and neither shows a server name, an address or an error's text. */

function useTitle(title: string) {
  useEffect(() => {
    const before = document.title;
    document.title = `${title} - Circle Care`;
    return () => { document.title = before; };
  }, [title]);
}

/* ---------- CC-481: status page ---------- */

export interface StatusAnswer {
  up: boolean;
  label: "Up" | "Having trouble";
  checkedAt: string;
  deployedAt: string | null;
  deployedAtLabel: string | null;
  sprint: string | null;
}

/** How often the page asks again while it is open. */
export const STATUS_REFRESH_MS = 60_000;

/** "4:05 PM PT": checked-at times read in Pacific time, as the team works in it. */
export const pacificClock = (iso: string) =>
  `${new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" }).format(new Date(iso))} PT`;

/** Only the fields the page shows, so nothing else the server might add ever reaches the screen. */
export function readStatus(body: unknown): StatusAnswer | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.up !== "boolean" || typeof b.checkedAt !== "string" || Number.isNaN(Date.parse(b.checkedAt))) return null;
  const str = (v: unknown) => (typeof v === "string" && v.length < 80 ? v : null);
  return {
    up: b.up,
    label: b.up ? "Up" : "Having trouble",
    checkedAt: b.checkedAt,
    deployedAt: str(b.deployedAt),
    deployedAtLabel: str(b.deployedAtLabel),
    sprint: typeof b.sprint === "string" && /^Sprint \d{1,4}$/.test(b.sprint) ? b.sprint : null,
  };
}

type Load = { kind: "loading" } | { kind: "ok"; status: StatusAnswer } | { kind: "unreachable"; at: string };

export function StatusCard({ load }: { load: Load }) {
  if (load.kind === "loading") return <p className="st-card" role="status" data-testid="status-loading">Checking Circle Care now.</p>;
  if (load.kind === "unreachable") {
    return (
      <div className="st-card st-down" role="status" data-testid="status-card">
        <p className="st-state"><span className="st-dot" aria-hidden="true" /> <b>We couldn't reach Circle Care</b></p>
        <p className="st-line">Tried at {pacificClock(load.at)}. This page tries again every minute.</p>
      </div>
    );
  }
  const s = load.status;
  return (
    <div className={`st-card ${s.up ? "st-up" : "st-down"}`} role="status" data-testid="status-card">
      <p className="st-state"><span className="st-dot" aria-hidden="true" /> <b data-testid="status-label">{s.label}</b></p>
      <dl className="st-facts">
        <div><dt>Checked</dt><dd data-testid="status-checked">{pacificClock(s.checkedAt)}</dd></div>
        {s.deployedAtLabel && <div><dt>Last update</dt><dd data-testid="status-deployed">{s.deployedAtLabel}</dd></div>}
        {s.sprint && <div><dt>Running</dt><dd data-testid="status-sprint">{s.sprint}</dd></div>}
      </dl>
      {!s.up && <p className="st-line">Your circle's information is kept safe while we fix this. Please try again in a few minutes.</p>}
    </div>
  );
}

/* ---------- Sprint 53, CC-482: the last 7 days ---------- */

export type DayState = "Up" | "Some trouble" | "No data";
export interface UptimeDay { day: string; label: string; state: DayState }

/** Only well-formed days from the server; anything else is dropped. */
export function readDays(body: unknown): UptimeDay[] | null {
  const list = (body as { days?: unknown })?.days;
  if (!Array.isArray(list)) return null;
  const ok = list.filter((d): d is UptimeDay => !!d && typeof d === "object" && /^\d{4}-\d{2}-\d{2}$/.test(String((d as UptimeDay).day)) && typeof (d as UptimeDay).label === "string" && ["Up", "Some trouble", "No data"].includes((d as UptimeDay).state));
  return ok.length === 7 ? ok : null;
}

const DAY_CLASS: Record<DayState, string> = { "Up": "st-day-up", "Some trouble": "st-day-trouble", "No data": "st-day-none" };

/** CC-482: seven marks, each with its state in words, so it reads without colour. */
export function UptimeStrip({ days }: { days: UptimeDay[] | null }) {
  if (!days) return <p className="st-line" data-testid="uptime-none">The last 7 days can't be shown right now.</p>;
  return (
    <ol className="st-days" aria-label="The last 7 days, Pacific time" data-testid="uptime-strip">
      {days.map((d) => (
        <li key={d.day} className={`st-day ${DAY_CLASS[d.state]}`}>
          <span className="st-mark" aria-hidden="true" />
          <span className="st-day-name">{d.label}</span>
          <span className="st-day-state">{d.state}</span>
        </li>
      ))}
    </ol>
  );
}

/** CC-481: is Circle Care up, when was that checked, and when was it last updated. */
export function Status() {
  useTitle("Status");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [days, setDays] = useState<UptimeDay[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const check = async () => {
      try {
        const res = await fetch("/api/status", { headers: { Accept: "application/json" }, cache: "no-store" });
        const status = res.ok ? readStatus(await res.json()) : null;
        if (live) setLoad(status ? { kind: "ok", status } : { kind: "unreachable", at: new Date().toISOString() });
      } catch {
        if (live) setLoad({ kind: "unreachable", at: new Date().toISOString() });
      }
      try {
        const res = await fetch("/api/status/days", { headers: { Accept: "application/json" }, cache: "no-store" });
        const d = res.ok ? readDays(await res.json()) : null;
        if (live) setDays(d);
      } catch {
        if (live) setDays(null);
      }
    };
    void check();
    const t = window.setInterval(check, STATUS_REFRESH_MS);
    return () => { live = false; window.clearInterval(t); };
  }, []);
  return (
    <SitePage>
      <PageHero kicker="Status" title="Is Circle Care working?" lede="This page checks Circle Care every minute while it's open. It shows when it last checked and when Circle Care was last updated." />
      <section className="lp-wrap st" aria-labelledby="st-now">
        <h2 id="st-now" className="t-md"><MotionIcon icon={Activity} size={20} /> Right now</h2>
        <StatusCard load={load} />
        <p className="st-note">All times are Pacific time.</p>
      </section>
      <section className="lp-wrap st" aria-labelledby="st-week">
        <h2 id="st-week" className="t-md"><MotionIcon icon={CalendarRange} size={20} /> The last 7 days</h2>
        {days !== undefined && <UptimeStrip days={days} />}
        <p className="st-note">A day with no checks shows No data, never Up. Any failed check makes the day Some trouble.</p>
      </section>
    </SitePage>
  );
}

/* ---------- CC-453: build facts strip ---------- */

/** Sprint 64, CC-658: `sprint` and `released` come from one entry, the newest in docs/wiki/whats-new.md. */
export interface BuildFacts { sprint: number; released: string; checks: number; screens: number }

export function readBuildFacts(body: unknown): BuildFacts | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
  const sprint = n(b.sprint), checks = n(b.checks), screens = n(b.screens);
  if (!sprint || !checks || !screens || typeof b.released !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.released) || Number.isNaN(Date.parse(b.released))) return null;
  return { sprint, released: b.released, checks, screens };
}

/** The release day has no time, so it is read and written in UTC and never slips to the day before. */
const DAY_PARTS = { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" } as const;
const DAY = { en: new Intl.DateTimeFormat("en-US", DAY_PARTS), es: new Intl.DateTimeFormat("es-US", DAY_PARTS) }; // CC-688: "20 dic 2026" on the Spanish homepage

/** The three facts as sentences. They count what was checked; they promise nothing about laws or standards. */
export function factLines(f: BuildFacts) {
  return factTemplates(f).map((l) => ({ ...l, text: fill(l.line, l.vars) }));
}

/** Sprint 62, CC-585: the same three lines as templates, so the homepage can show them in Spanish. */
export function factTemplates(f: BuildFacts, lang: HomeLang = "en") {
  const day = DAY[lang].format(new Date(f.released));
  return [
    { id: "checks", icon: ShieldCheck, line: "{n} automated checks run before each release", vars: { n: f.checks.toLocaleString("en-US") } as Vars },
    { id: "screens", icon: MonitorCheck, line: "{n} screens checked for accessibility on every release", vars: { n: f.screens.toLocaleString("en-US") } as Vars },
    { id: "built", icon: Rocket, line: "Last release {day}, Sprint {sprint}", vars: { day, sprint: f.sprint } as Vars },
  ];
}

export function BuildFactsView({ facts }: { facts: BuildFacts }) {
  const { t, shown } = useHomeLang(); // Sprint 62, CC-585
  return (
    <section className="bf-strip lp-wrap" aria-label={t("How each release is checked")} data-testid="build-facts">
      <ul>
        {factTemplates(facts, shown).map((l) => (
          <li key={l.id} data-testid={`bf-${l.id}`}><span className="bf-icon" aria-hidden="true"><MotionIcon icon={l.icon} size={18} /></span>{t(l.line, l.vars)}</li>
        ))}
      </ul>
    </section>
  );
}

/** CC-453 AC3: when the build wrote no facts (development, or a failed read), the strip is simply not there. */
export function BuildFactsStrip() {
  const [facts, setFacts] = useState<BuildFacts | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/build-facts.json", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => { if (live) setFacts(readBuildFacts(b)); })
      .catch(() => { /* no facts, no strip */ });
    return () => { live = false; };
  }, []);
  return facts ? <BuildFactsView facts={facts} /> : null;
}
