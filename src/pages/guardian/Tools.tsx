import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { ChevronRight, Search, SearchX } from "lucide-react";
import { EmptyState } from "../../components/ui";
import { badgeText, hintOf, searchTools, toolSections, TOOLS_LABEL, type NavItem, type ShellContext } from "../../components/guardianMenu";
import "./tools.css";

/**
 * CC-330: the page behind "Plan ahead and more tools". It lists every tool in Guardian's menu, grouped by what it's
 * for, with the ones that aren't in the side menu first, and a search box that filters as you type. The list comes
 * from AppShell's own menu items, so a tool added to the menu shows here too.
 */
export default function GuardianTools() {
  const shell = useOutletContext<ShellContext | undefined>();
  return <ToolsDirectory items={shell?.navItems ?? []} />;
}

const plural = (n: number) => `${n} ${n === 1 ? "tool" : "tools"}`;
/** Spoken name holds the visible words in order (label, hint) then the count, for axe-core's label-in-name rule. */
const toolName = (i: NavItem, hint?: string) => {
  const base = hint ? `${i.label}. ${hint}` : i.label;
  return i.badge ? `${base}, ${badgeText(i)}` : base;
};
const hintId = (to: string) => `tool-hint${to.replace(/[^a-z0-9]+/gi, "-")}`;

export function ToolsDirectory({ items }: { items: NavItem[] }) {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [said, setSaid] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const sections = useMemo(() => toolSections(items), [items]);
  const shown = useMemo(() => searchTools(sections, query), [sections, query]);
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const found = shown.reduce((n, s) => n + s.items.length, 0);
  const typed = query.trim();

  // Keep the search in the address, so Back from a tool comes back to the same results.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get("q") ?? "") !== typed) setParams(typed ? { q: typed } : {}, { replace: true });
    }, 300);
    return () => clearTimeout(t);
  }, [typed, params, setParams]);

  // Say how many match once typing pauses, rather than after every letter.
  useEffect(() => {
    const t = setTimeout(() => {
      setSaid((before) => (typed ? (found ? `${found === 1 ? "1 tool matches" : `${found} tools match`} “${typed}”` : `No tools match “${typed}”`) : before ? `Showing all ${plural(total)}` : ""));
    }, 450);
    return () => clearTimeout(t);
  }, [typed, found, total]);

  const clear = () => { setQuery(""); input.current?.focus(); };

  return (
    <div className="page narrow tools-page">
      <div className="page-head">
        <div><p className="page-kicker">Guardian's tools</p><h1>{TOOLS_LABEL}</h1></div>
      </div>
      <p className="tools-lede">Every tool, grouped by what it's for. The ones that aren't in the menu come first.</p>

      <div className="tools-search" role="search">
        <label htmlFor="tools-q" className="tools-search-label">Search tools</label>
        <div className="tools-field">
          <Search size={18} className="tools-field-icon" />
          <input id="tools-q" ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Try medicines, away or notes" autoComplete="off" spellCheck={false} enterKeyHint="search" aria-describedby="tools-count" />
        </div>
        <p id="tools-count" className="tools-count">{typed ? `${found} of ${plural(total)}` : plural(total)}</p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{said}</p>

      {total === 0 ? (
        <EmptyState icon={SearchX} text="The list of tools didn't load. Go to Home, then open this page again." action="Go to Home" to="/app/guardian" />
      ) : shown.length > 0 ? (
        shown.map((s) => (
          <section key={s.id} className="tools-section" aria-labelledby={`tools-${s.id}`}>
            <h2 id={`tools-${s.id}`} className="tools-group-title">{s.title}</h2>
            <ul className="menu-list">
              {s.items.map((i) => {
                const hint = hintOf(i.to);
                return (
                  <li key={i.to}>
                    <Link to={i.to} className="menu-row tools-row" aria-label={toolName(i, hint)}>
                      <span className="menu-icon" aria-hidden="true"><i.icon size={20} /></span>
                      <span className="tools-text">
                        <span className="menu-label">{i.label}</span>
                        {hint && <>{" "}<span className="tools-hint" id={hintId(i.to)}>{hint}</span></>}
                      </span>{" "}
                      {!!i.badge && <span className="menu-badge" aria-hidden="true">{i.badge}</span>}
                      <ChevronRight size={18} className="menu-chev" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      ) : (
        <EmptyState icon={SearchX} text={`No tools match “${typed}”. Check the spelling, or try one word such as medicines.`} action="Clear search" onAction={clear} />
      )}
    </div>
  );
}
