import { useEffect, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen, ArrowDownToLine, ArrowLeftRight, Boxes, ChartNoAxesColumnIncreasing, ChevronRight, ClipboardList, FolderTree, LayoutDashboard, RotateCcw, Store, Tag, Users, Wrench, type LucideIcon } from "lucide-react";

import Image from "next/image";
import brandMark from "../icon.png";

const categoryMenu = {
  label: "Categories",
  icon: FolderTree,
  children: [
    { view: "categories", label: "Main Categories", icon: FolderTree },
    { view: "subcategories", label: "Subcategories", icon: Tag },
  ],
} as const;

export const navigation = [
  { label: "Workspace", items: [
    { view: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { view: "inventory", label: "Inventory", icon: Boxes },
    categoryMenu,
    { view: "employees", label: "Employees", icon: Users },
    { view: "suppliers", label: "Suppliers", icon: Store },
  ] },
  { label: "Operations", items: [
    { view: "inward", label: "Stock Inward", icon: ArrowDownToLine },
    { view: "assign", label: "Assignments", icon: ClipboardList },
    { view: "return", label: "Returns", icon: RotateCcw },
    { view: "issue", label: "Consumables", icon: ArrowLeftRight },
    { view: "maintenance", label: "Maintenance", icon: Wrench },
  ] },
  { label: "Insights", items: [
    { view: "reports", label: "Reports", icon: ChartNoAxesColumnIncreasing },
  ] },
] as const;

type NavEntry = typeof navigation[number]["items"][number];
type NavItem = Exclude<NavEntry, typeof categoryMenu> | typeof categoryMenu.children[number];
export const navigationItems = navigation.flatMap<NavItem>((group) =>
  group.items.flatMap<NavItem>((item) => "children" in item ? item.children : [item]),
);
export type View = NavItem["view"] | "activity";
type Item<T> = { view: T; label: string; icon: LucideIcon };
export type NavigationGroup<T> = { label: string; items: readonly (Item<T> | { label: string; icon: LucideIcon; children: readonly Item<T>[] })[] };

export function Brand({ onDark = false, compact = false }: { onDark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Image src={brandMark} width={40} height={40} alt="" className="size-10 shrink-0 rounded-full" />
      {!compact && <div>
        <p className="text-[19px] leading-none font-extrabold tracking-[-0.045em]">Xyric<span className={onDark ? "font-medium text-sidebar-text" : "font-medium text-muted"}>Sphere</span></p>
        <p className="mt-1 text-[11px] leading-none font-medium tracking-wide opacity-80">Office inventory</p>
      </div>}
    </div>
  );
}

type NavigationProps<T> = {
  view: T; onNavigate: (view: T) => void; groups: readonly NavigationGroup<T>[]; footer?: Item<T>;
};

export function Sidebar<T extends string>({ profile, ...props }: NavigationProps<T> & { profile: ReactNode }) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    try { setCompact(localStorage.getItem("xyric.sidebar.compact") === "true"); }
    catch { /* Storage may be disabled in private browsing. */ }
  }, []);

  function toggle() {
    setCompact(!compact);
    try { localStorage.setItem("xyric.sidebar.compact", String(!compact)); }
    catch { /* The current tab still retains the preference. */ }
  }

  const Toggle = compact ? PanelLeftOpen : PanelLeftClose;
  const label = compact ? "Expand sidebar" : "Collapse sidebar";
  return (
    <aside data-no-print className={"sticky top-0 hidden h-dvh flex-col bg-navy-deep text-white transition-[width] duration-200 lg:flex " + (compact ? "w-[4.5rem]" : "w-60")}>
      <div className={"flex items-center justify-between border-b border-sidebar-active/70 py-4 " + (compact ? "flex-col gap-2" : "px-4")}>
        <Brand onDark compact={compact} />
        <button type="button" aria-label={label} title={label} aria-expanded={!compact} onClick={toggle}
          className="rounded-md p-2 text-sidebar-text transition-colors duration-150 hover:bg-sidebar-hover hover:text-white">
          <Toggle className="size-5" aria-hidden="true" />
        </button>
      </div>
      <Navigation {...props} compact={compact} />
      {!compact && <div className="mx-3 mb-4 rounded-lg border border-sidebar-active bg-navy p-3 text-xs wrap-break-word">{profile}</div>}
    </aside>
  );
}

export function Navigation<T extends string>({ view, onNavigate, groups, footer, mobile = false, compact = false }:
  NavigationProps<T> & { mobile?: boolean; compact?: boolean }) {
  const idle = mobile ? "text-muted hover:bg-canvas" : "text-sidebar-text hover:bg-sidebar-hover hover:text-white";
  const selected = mobile ? "bg-tint text-brand" : "bg-sidebar-active text-white";
  const rowClass = "relative flex min-h-[40px] w-full items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors duration-150 "
    + (compact ? "justify-center " : "px-3 ");

  function renderItem({ view: page, label, icon: Icon }: Item<T>) {
    const active = page === view;
    return (
      <li key={page}>
        <button type="button" title={compact ? label : undefined} aria-label={compact ? label : undefined}
          aria-current={active ? "page" : undefined} onClick={() => onNavigate(page)}
          className={rowClass + (active ? selected : idle)}>
          {active && <span aria-hidden="true" className={"absolute inset-y-1.5 left-0 w-[3px] rounded-r-full " + (mobile ? "bg-brand" : "bg-accent")} />}
          <Icon className={"size-[18px] shrink-0 " + (active && !mobile ? "text-accent" : "")} aria-hidden="true" strokeWidth={1.8} />
          {!compact && label}
        </button>
      </li>
    );
  }

  function groupItems(group: NavigationGroup<T>) {
    return <ul className="space-y-0.5">
      {group.items.map((item) => {
        if (!("children" in item)) return renderItem(item);
        if (compact) return item.children.map(renderItem);
        const Icon = item.icon;
        const active = item.children.some((child) => child.view === view);
        return (
          <li key={item.label}>
            <details className="group/menu" open={active}>
              <summary className={rowClass + "cursor-pointer list-none marker:hidden [&::-webkit-details-marker]:hidden " + (active ? (mobile ? "text-brand" : "text-white") : idle)}>
                <Icon className="size-[18px] shrink-0" aria-hidden="true" strokeWidth={1.8} />
                <span className="flex-1">{item.label}</span>
                <ChevronRight className="size-3.5 shrink-0 transition-transform duration-150 group-open/menu:rotate-90" aria-hidden="true" />
              </summary>
              <ul aria-label={item.label} className={"mt-0.5 ml-5 space-y-0.5 border-l pl-2 " + (mobile ? "border-line" : "border-sidebar-active")}>
                {item.children.map(renderItem)}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>;
  }

  return (
    <nav aria-label="Main navigation" className={mobile ? "" : "flex min-h-0 flex-1 flex-col"}>
      <div className={mobile ? "space-y-5" : "min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4 [scrollbar-width:thin] [scrollbar-color:var(--color-sidebar-active)_transparent]"}>
        {groups.map((group) => compact ? <div key={group.label}>{groupItems(group)}</div> : (
          <details key={group.label} open className="group/section">
            <summary className={"mb-1 flex min-h-7 cursor-pointer list-none items-center justify-between px-3 text-[11px] font-bold tracking-[0.12em] uppercase marker:hidden [&::-webkit-details-marker]:hidden " + (mobile ? "text-soft" : "text-sidebar-text")}>
              {group.label}
              <ChevronRight className="size-3.5 transition-transform duration-150 group-open/section:rotate-90" aria-hidden="true" />
            </summary>
            {groupItems(group)}
          </details>
        ))}
      </div>
      {footer && <ul className={mobile ? "mt-4 border-t border-line pt-3" : "border-t border-sidebar-active/70 px-3 py-3"}>{renderItem(footer)}</ul>}
    </nav>
  );
}
