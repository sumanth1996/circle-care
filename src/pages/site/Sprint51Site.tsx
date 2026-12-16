import { useEffect, useState } from "react";
import { Activity, ShieldCheck, MonitorCheck, Rocket } from "lucide-react";
import { SitePage, PageHero } from "../../components/Site";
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

/** CC-481: is Circle Care up, when was that checked, and when was it last updated. */
export function Status() {
  useTitle("Status");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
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
    </SitePage>
  );
}

/* ---------- CC-453: build facts strip ---------- */

export interface BuildFacts { sprint: number | null; checks: number; screens: number; builtAt: string }

export function readBuildFacts(body: unknown): BuildFacts | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
  const checks = n(b.checks), screens = n(b.screens);
  if (!checks || !screens || typeof b.builtAt !== "string" || Number.isNaN(Date.parse(b.builtAt))) return null;
  return { sprint: n(b.sprint), checks, screens, builtAt: b.builtAt };
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });

/** The three facts as sentences. They count what was checked; they promise nothing about laws or standards. */
export function factLines(f: BuildFacts) {
  return [
    { id: "checks", icon: ShieldCheck, text: `${f.checks.toLocaleString("en-US")} automated checks run before each release` },
    { id: "screens", icon: MonitorCheck, text: `${f.screens.toLocaleString("en-US")} screens checked for accessibility on every release` },
    { id: "built", icon: Rocket, text: `Last release ${DAY.format(new Date(f.builtAt))}${f.sprint ? `, Sprint ${f.sprint}` : ""}` },
  ];
}

export function BuildFactsView({ facts }: { facts: BuildFacts }) {
  return (
    <section className="bf-strip lp-wrap" aria-label="How each release is checked" data-testid="build-facts">
      <ul>
        {factLines(facts).map((l) => (
          <li key={l.id} data-testid={`bf-${l.id}`}><span className="bf-icon" aria-hidden="true"><MotionIcon icon={l.icon} size={18} /></span>{l.text}</li>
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
