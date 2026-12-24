import { Bell, CircleUserRound, Database, LogOut, ChevronRight, Menu, Search, Settings, PackageSearch, ShoppingCart } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Navigation, Sidebar, navigation, type NavigationGroup, type View } from "../prototype/navigation";
import { Dialog, Empty, secondary } from "../prototype/ui";
import { Metrics, Notifications, useInsights, type Jump } from "./insights";
import type { SharedValue } from "./valuation";
import { SearchField } from "../prototype/filter-controls";
import { SearchResults } from "../prototype/workspace-search";
import { SettingsMenu, settingsSections } from "./settings-menu";
import { matchesQuery } from "../prototype/search";
import { useWorkflowData, type Page } from "./workflow-fields";
import type { CatalogueItem } from "./inventory-fields";

export type Screen = View | "settings" | "assets" | "procurement" | "departments" | "designations" | "users" | "roles" | "audit" | "master";
type Account = { email: string; role: string; displayName: string; organizationName: string; permissions: string[]; roleName: string };

const searchRow = "rounded-lg p-3 text-left text-sm font-semibold transition-colors duration-150 hover:bg-canvas focus-visible:bg-tint";
const footer = { view: "settings", label: "Settings", icon: Settings } as const;

const descriptions: Record<Screen, string> = {
  dashboard: "Review stock, equipment and outstanding work across your organization.",
  inventory: "Find catalogue items, check availability and manage item details.",
  categories: "Organize inventory into main categories and review their subcategories.",
  subcategories: "Manage the groups used to classify individual inventory items.",
  employees: "Find employee profiles, employment history and equipment clearance.",
  suppliers: "Manage supplier contacts and review their purchasing records.",
  assets: "Trace serialized equipment from receipt to its current location and custody.",
  inward: "Record received quantities, purchase costs and supporting documents.",
  issue: "Post consumable issues and review recent stock movements.",
  assign: "Issue equipment and track outstanding handovers.",
  return: "Record returns and check the condition of equipment.",
  maintenance: "Review service history, repairs and the status of individual assets.",
  procurement: "Track requests, approvals, purchase orders and deliveries.",
  reports: "Choose a report to review, filter and export.",
  settings: "Manage your organization, master data and account access.",
  master: "Find the reference records used in inventory, HR and procurement.",
  departments: "Manage departments used in employee profiles and allocation reports.",
  designations: "Manage the job titles assigned to employees.",
  users: "Create accounts and assign roles to workspace users.",
  roles: "Review and update the actions allowed for each role.",
  audit: "Review the latest recorded actions and the users who performed them.",
  activity: "Review posted inventory movements.",
};

function menus(permissions: string[]) {
  const read = permissions.includes("inventory.read");
  const visible = new Set<Screen>(["dashboard", "settings"]);
  if (read) (["inventory", "categories", "subcategories", "assets", "maintenance", "reports"] as const).forEach((view) => visible.add(view));
  if (permissions.includes("employee.read")) visible.add("employees");
  if (permissions.includes("assignment.read")) { visible.add("assign"); visible.add("return"); }
  if (permissions.includes("procurement.read")) { visible.add("suppliers"); visible.add("procurement"); }
  if (permissions.includes("stock.post")) { visible.add("inward"); visible.add("issue"); }

  if (read || permissions.includes("employee.read") || permissions.includes("procurement.read")) visible.add("master");
  const groups: NavigationGroup<Screen>[] = [
    { label: "Workspace", items: [...navigation[0].items, { view: "assets", label: "Asset register", icon: PackageSearch }] },
    { label: "Operations", items: [...navigation[1].items, { view: "procurement", label: "Procurement", icon: ShoppingCart }] },
    { label: "Insights", items: navigation[2].items },
    { label: "Administration", items: [{ view: "master", label: "Master data", icon: Database }] },
  ];
  return groups.map((group) => ({ ...group, items: group.items.filter((item) => "children" in item ? read : visible.has(item.view)) }))
    .filter((group) => group.items.length);
}

export function SharedShell({ user, view, inSettings, navigate, preview, signOut, busy, children, onExpired, openItem, valuation, jump }: {
  user: Account; view: Screen; inSettings: boolean; navigate: (view: Screen, settings?: boolean, createUser?: boolean) => boolean; preview: boolean; signOut: () => void;
  valuation: SharedValue[]; jump: Jump;
  busy: boolean; children: ReactNode; onExpired: () => void; openItem: (id: string) => void;
}) {
  const [overlay, setOverlay] = useState<"menu" | "search" | "settings" | "notifications" | "profile">();
  const [read, setRead] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);
  const insights = useInsights(user.permissions, valuation, view === "dashboard", onExpired, version);
  const unread = insights.notices.filter((row) => !read.has(row.id)).length;
  const refresh = () => setVersion((value) => value + 1);
  useEffect(() => { if (view === "dashboard") refresh(); }, [view, valuation]);
  const [search, setSearch] = useState("");
  const groups = menus(user.permissions);
  const items = groups.flatMap((group) => group.items.flatMap((item) => "children" in item ? [...item.children] : [item]));
  const admin = user.role === "super_admin";
  const current = inSettings ? settingsSections(user.permissions, admin).flatMap((group) => group.sections).find((section) => section.view === view) : undefined;
  const heading = current?.label ?? items.find((item) => item.view === view)?.label ?? "Workspace";
  const matches = [...items, footer].filter((item) => matchesQuery(search, item.label));
  const settings = search.trim() ? settingsSections(user.permissions, admin, search).flatMap((group) => group.sections) : [];
  const createUser = admin && matchesQuery(search, "Create user", "Settings");
  const receive = user.permissions.includes("stock.post") && matchesQuery(search, "Receive stock", "Stock inward");
  const term = search.trim();
  const results = useWorkflowData<Page<CatalogueItem>>(overlay === "search" && term && user.permissions.includes("inventory.read")
    ? "/items?search=" + encodeURIComponent(term) : undefined, onExpired);
  function select(next: Screen, settings = next === "settings", create = false) {
    const selected = navigate(next, settings, create);
    if (!selected) return false;
    setOverlay(undefined);
    setSearch("");
    return true;
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setOverlay("search");
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const menu = <SettingsMenu permissions={user.permissions} admin={admin} view={view} select={(next) => select(next, true)} />;
  const navigationProps = { groups, footer, view: inSettings ? footer.view : view, onNavigate: (next: Screen) => select(next) };
  return <div data-workspace className={preview ? "min-h-dvh" : "min-h-dvh lg:grid lg:grid-cols-[auto_minmax(0,1fr)]"}>
    {!preview && <Sidebar {...navigationProps} profile={<>
      <p className="font-bold">{user.organizationName}</p>
      <p className="mt-1 text-sidebar-text">{user.displayName} · {user.roleName}</p>
    </>} />}
    <div className="min-w-0">
      {!preview && <header className="sticky top-0 z-20 flex min-h-[65px] items-center justify-between gap-2 border-b border-line bg-surface px-4 sm:px-6 lg:px-7">
        <div className="flex min-w-0 items-center gap-2">
          <button className="rounded-md p-2 text-muted hover:bg-canvas lg:hidden" aria-label="Open navigation" onClick={() => setOverlay("menu")}><Menu className="size-5" /></button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            {view !== "dashboard" && <button className="hidden font-semibold text-muted hover:text-brand lg:block" onClick={() => select("dashboard")}>Dashboard</button>}
            {view !== "dashboard" && <ChevronRight className="hidden size-3.5 text-soft lg:block" aria-hidden="true" />}
            {current && view !== "settings" && <>
              <button className="hidden font-semibold text-muted hover:text-brand lg:block" onClick={() => select("settings")}>Settings</button>
              <ChevronRight className="hidden size-3.5 text-soft lg:block" aria-hidden="true" />
            </>}
            <strong aria-current="page" className="truncate text-[13px] sm:text-sm">{heading}</strong>
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button className={secondary + " bg-canvas px-2.5 text-muted sm:px-3"} aria-label="Search workspace" onClick={() => setOverlay("search")}>
            <Search className="size-4" /><span className="hidden sm:inline">Search workspace</span><kbd className="hidden rounded border border-line bg-surface px-1.5 text-xs lg:inline">Ctrl K</kbd>
          </button>
          <button className="relative grid size-10 place-items-center rounded-lg text-muted hover:bg-canvas" aria-label={"Notifications, " + unread + " unread"}
            title="Notifications" onClick={() => { refresh(); setOverlay("notifications"); }}>
            <Bell className="size-5" aria-hidden="true" />
            {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-brand px-1 text-[10px] font-bold text-white">{unread}</span>}
          </button>
          <button aria-label="Account menu" title={user.displayName} className="grid size-10 place-items-center rounded-full bg-tint text-brand hover:bg-line"
            onClick={() => setOverlay("profile")}><CircleUserRound className="size-5" /></button>
          <button className={secondary + " px-2.5 sm:px-3.5"} aria-label="Sign out" disabled={busy} onClick={signOut}>
            <LogOut aria-hidden="true" className="size-4 sm:hidden" /><span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>}
      {view === "reports" ? children : <main className="mx-auto grid max-w-[100rem] min-w-0 gap-5 px-4 py-5 sm:px-6 lg:px-7">
        <div key={view} className="motion-safe:animate-page flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-[-0.035em] sm:text-[1.75rem]">{heading}</h1>
            <p className="mt-1 text-sm text-muted">{descriptions[view]}</p>
          </div>
          {current && <button aria-label={"Change settings section, " + current.label} className={secondary + " lg:hidden"} onClick={() => setOverlay("settings")}>
            <Settings className="size-4" aria-hidden="true" /> Settings sections
          </button>}
        </div>
        {view === "dashboard" && <Metrics insights={insights} jump={jump} />}
        {current ? <div className="grid min-w-0 gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="hidden lg:block">{menu}</div>
          <div className="grid min-w-0 content-start gap-5">{children}</div>
        </div> : children}
      </main>}
    </div>
    {overlay === "notifications" && <Dialog title="Notifications" placement="right" onClose={() => setOverlay(undefined)}>
      <Notifications insights={insights} read={read} mark={(ids) => setRead((current) => new Set([...current, ...ids]))}
        refresh={refresh} jump={(next, filter) => { setOverlay(undefined); jump(next, filter); }} />
    </Dialog>}
    {overlay === "profile" && <Dialog title="My account" onClose={() => setOverlay(undefined)}>
      <dl className="grid gap-3 text-sm">
        {Object.entries({ Name: user.displayName, Email: user.email, Organization: user.organizationName, Role: user.roleName }).map(([label, value]) =>
          <div key={label} className="flex flex-wrap justify-between gap-2 border-b border-line pb-3">
            <dt className="font-semibold text-muted">{label}</dt><dd className="min-w-0 wrap-break-word">{value}</dd>
          </div>)}
      </dl>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button className={secondary} onClick={() => select("settings")}>Workspace settings</button>
        <button className={secondary} disabled={busy} onClick={signOut}>Sign out</button>
      </div>
    </Dialog>}
    {overlay === "settings" && <Dialog title="Settings" placement="left" onClose={() => setOverlay(undefined)}>{menu}</Dialog>}
    {overlay === "menu" && <Dialog title="Navigate workspace" placement="left" onClose={() => setOverlay(undefined)}>
      <Navigation {...navigationProps} mobile />
    </Dialog>}
    {overlay === "search" && <Dialog title="Search workspace" onClose={() => { setSearch(""); setOverlay(undefined); }}>
      <SearchResults>
        <SearchField label="Search workspace" placeholder="Find a page, action or item" value={search} onChange={(value) => setSearch(value.slice(0, 120))} autoFocus fullWidth />
        <div className="mt-3 grid gap-1">
          {createUser && <button data-search-result className={searchRow} onClick={() => select("users", true, true)}>Create user</button>}
          {receive && <button data-search-result className={searchRow} onClick={() => select("inward")}>Receive stock</button>}
          {matches.map((item) => <button key={item.view} data-search-result className={searchRow} onClick={() => select(item.view)}>{item.label}</button>)}
          {settings.map((item) => <button key={"setting-" + item.view} data-search-result className={searchRow} onClick={() => select(item.view, true)}>Settings · {item.label}</button>)}
          {results.data?.rows.map((item) => <button key={item.id} data-search-result className={searchRow + " text-brand"} onClick={() => { if (select("inventory")) openItem(item.id); }}>{item.code} · {item.name}</button>)}
          {results.error && <p role="alert" className="text-danger">{results.error}</p>}
          {results.loading && <p className="text-sm text-muted">Searching…</p>}
          {!createUser && !receive && !settings.length && !matches.length && !results.loading && !results.error && !results.data?.rows.length && <Empty>No matches found.</Empty>}
        </div>
      </SearchResults>
    </Dialog>}
  </div>;
}
