import { ArrowDownToLine, ArrowLeftRight, Boxes, ChartNoAxesColumnIncreasing, ChevronRight, ClipboardList, FolderTree, LayoutDashboard, RotateCcw, Store, Tag, Users, Wrench, type LucideIcon } from "lucide-react";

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

export function Brand({ onDark = false }: { onDark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Image src={brandMark} width={40} height={40} alt="" className="size-10 shrink-0 rounded-full" />
      <div>
        <p className="text-[19px] leading-none font-extrabold tracking-[-0.045em]">Xyric<span className={onDark ? "font-medium text-sidebar-text" : "font-medium text-muted"}>Sphere</span></p>
        <p className="mt-1 text-[11px] leading-none font-medium tracking-wide opacity-80">Office inventory</p>
      </div>
    </div>
  );
}

export function Navigation<T extends string>({ view, onNavigate, groups, mobile = false }: {
  view: T; onNavigate: (view: T) => void; groups: readonly NavigationGroup<T>[]; mobile?: boolean;
}) {
  const idle = mobile ? "text-muted hover:bg-canvas" : "text-sidebar-text hover:bg-sidebar-active/55 hover:text-white";
  const selected = mobile ? "bg-tint text-brand" : "bg-sidebar-active text-white";
  const rowClass = "relative flex min-h-9 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[13px] font-bold ";

  function renderItem({ view: page, label, icon: Icon }: Item<T>) {
    const active = page === view;
    return (
      <li key={page}>
        <button type="button" aria-current={active ? "page" : undefined} onClick={() => onNavigate(page)}
          className={rowClass + (active ? selected : idle)}>
          {active && <span aria-hidden="true" className={"absolute inset-y-1.5 left-0 w-[3px] rounded-r-full " + (mobile ? "bg-brand" : "bg-accent")} />}
          <Icon className={"size-[17px] shrink-0 " + (active && !mobile ? "text-accent" : "")} aria-hidden="true" strokeWidth={1.8} /> {label}
        </button>
      </li>
    );
  }

  return (
    <nav aria-label="Main navigation" className="space-y-5">
      {groups.map((group) => (
        <div key={group.label}>
          <p className={"mb-2 px-3 text-[10px] font-bold tracking-[0.13em] uppercase " + (mobile ? "text-soft" : "text-sidebar-text")}>{group.label}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              if (!("children" in item)) return renderItem(item);

              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <details className="group/menu" open={item.children.some((child) => child.view === view)}>
                    <summary className={rowClass + "cursor-pointer list-none marker:hidden [&::-webkit-details-marker]:hidden " + idle}>
                      <Icon className="size-[17px] shrink-0" aria-hidden="true" strokeWidth={1.8} />
                      <span className="flex-1">{item.label}</span>
                      <ChevronRight className="size-3.5 shrink-0 group-open/menu:rotate-90" aria-hidden="true" />
                    </summary>
                    <ul aria-label={item.label} className={"mt-0.5 ml-5 space-y-0.5 border-l pl-2 " + (mobile ? "border-line" : "border-sidebar-active")}>
                      {item.children.map(renderItem)}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
