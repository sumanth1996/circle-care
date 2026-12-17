/**
 * CC-330: the menu pieces of AppShell. The side menu link, Guardian's grouped side menu and Guardian's More sheet.
 * Kept apart from AppShell so they can be drawn on their own, in tests too.
 */
import { NavLink, Link } from "react-router-dom";
import { LayoutGrid, ChevronRight } from "lucide-react";
import { badgeName, isAt, TOOLS_ROUTE, TOOLS_LABEL, type GuardianMenu, type NavItem } from "./guardianMenu";

/** One link in the side menu. A count shows as a badge and is read out with the name ("Approvals, 2 waiting"). */
export function SideLink({ i, path }: { i: NavItem; path: string }) {
  return (
    <NavLink to={i.to} end aria-label={badgeName(i.label, i)}
      className={({ isActive }) => `side-link${isActive ? " active" : isAt(path, i.to) ? " within" : ""}`}>
      <i.icon size={20} /> <span className="grow">{i.label}</span>{" "}
      {!!i.badge && <span className="side-badge" aria-hidden="true">{i.badge}</span>}
    </NavLink>
  );
}

/**
 * CC-330: Guardian's side menu. Home, Approvals and Chat; then Care, Circle and Records, each a short titled list;
 * then one link to every other tool; then Privacy Center and Settings. Nothing is collapsed, so every link stays
 * one click away.
 */
export function GuardianSideNav({ menu, path }: { menu: GuardianMenu; path: string }) {
  const inTools = menu.tools.some((i) => isAt(path, i.to));
  return (
    <nav className="side-nav grouped">
      <ul className="side-list">
        {menu.top.map((i) => <li key={i.to}><SideLink i={i} path={path} /></li>)}
      </ul>
      {menu.groups.map((g) => (
        <div key={g.id} className="side-group">
          <p className="side-group-title" id={`side-group-${g.id}`}>{g.title}</p>
          <ul className="side-list" aria-labelledby={`side-group-${g.id}`}>
            {g.items.map((i) => <li key={i.to}><SideLink i={i} path={path} /></li>)}
          </ul>
        </div>
      ))}
      <ul className="side-list">
        <li>
          <NavLink to={TOOLS_ROUTE} end className={({ isActive }) => `side-link side-tools${isActive ? " active" : inTools ? " within" : ""}`}>
            <LayoutGrid size={20} /> <span className="grow">{TOOLS_LABEL}</span><ChevronRight size={16} className="side-chev" />
          </NavLink>
        </li>
      </ul>
      {menu.bottom.length > 0 && (
        <ul className="side-list side-bottom">
          {menu.bottom.map((i) => <li key={i.to}><SideLink i={i} path={path} /></li>)}
        </ul>
      )}
    </nav>
  );
}

/** A row in the More sheet: icon, name, count and a chevron. Following it closes the sheet. */
function MoreRow({ i, onGo }: { i: Pick<NavItem, "to" | "label" | "icon" | "badge">; onGo: () => void }) {
  return (
    <li>
      <Link to={i.to} className="menu-row" onClick={onGo} aria-label={badgeName(i.label, i)}>
        <span className="menu-icon" aria-hidden="true"><i.icon size={20} /></span>
        <span className="menu-label">{i.label}</span>{" "}
        {!!i.badge && <span className="menu-badge" aria-hidden="true">{i.badge}</span>}
        <ChevronRight size={18} className="menu-chev" />
      </Link>
    </li>
  );
}

/**
 * CC-330: Guardian's More sheet on a phone, in the same groups as the side menu, leaving out what's already on the
 * tab bar. Approvals comes first, with its count.
 */
export function GuardianMoreMenu({ menu, onTabBar, onGo }: { menu: GuardianMenu; onTabBar: NavItem[]; onGo: () => void }) {
  const off = (list: NavItem[]) => list.filter((i) => !onTabBar.some((t) => t.to === i.to));
  const top = off(menu.top);
  const bottom = off(menu.bottom);
  return (
    <div className="more-menu">
      {top.length > 0 && <ul className="menu-list">{top.map((i) => <MoreRow key={i.to} i={i} onGo={onGo} />)}</ul>}
      {menu.groups.map((g) => {
        const rows = off(g.items);
        return rows.length > 0 && (
          <div key={g.id} className="more-group">
            <h3 className="more-group-title" id={`more-group-${g.id}`}>{g.title}</h3>
            <ul className="menu-list" aria-labelledby={`more-group-${g.id}`}>{rows.map((i) => <MoreRow key={i.to} i={i} onGo={onGo} />)}</ul>
          </div>
        );
      })}
      <ul className="menu-list">
        <MoreRow i={{ to: TOOLS_ROUTE, label: TOOLS_LABEL, icon: LayoutGrid }} onGo={onGo} />
      </ul>
      {bottom.length > 0 && <ul className="menu-list">{bottom.map((i) => <MoreRow key={i.to} i={i} onGo={onGo} />)}</ul>}
    </div>
  );
}
