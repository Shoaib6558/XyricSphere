import { ChevronRight, Menu, Search, Settings, PackageSearch, ShoppingCart } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Brand, Navigation, Sidebar, navigation, type NavigationGroup, type View } from "../prototype/navigation";
import { Dialog, Empty, secondary } from "../prototype/ui";
import { SearchField } from "../prototype/filter-controls";
import { SearchResults } from "../prototype/workspace-search";
import { SettingsMenu, settingsSections } from "./settings-menu";
import { matchesQuery } from "../prototype/search";
import { useWorkflowData, type Page } from "./workflow-fields";
import type { CatalogueItem } from "./inventory-fields";

export type Screen = View | "settings" | "assets" | "procurement" | "departments" | "designations" | "users" | "roles" | "audit";
type Account = { role: string; displayName: string; organizationName: string; permissions: string[]; roleName: string };

const searchRow = "rounded-lg p-3 text-left text-sm font-semibold transition-colors duration-150 hover:bg-canvas focus-visible:bg-tint";
const footer = { view: "settings", label: "Settings", icon: Settings } as const;

function menus(permissions: string[]) {
  const read = permissions.includes("inventory.read");
  const visible = new Set<Screen>(["dashboard", "settings"]);
  if (read) (["inventory", "categories", "subcategories", "assets", "maintenance", "reports"] as const).forEach((view) => visible.add(view));
  if (permissions.includes("employee.read")) visible.add("employees");
  if (permissions.includes("assignment.read")) { visible.add("assign"); visible.add("return"); }
  if (permissions.includes("procurement.read")) { visible.add("suppliers"); visible.add("procurement"); }
  if (permissions.includes("stock.post")) { visible.add("inward"); visible.add("issue"); }

  const groups: NavigationGroup<Screen>[] = [
    { label: "Workspace", items: [...navigation[0].items, { view: "assets", label: "Asset register", icon: PackageSearch }] },
    { label: "Operations", items: [...navigation[1].items, { view: "procurement", label: "Procurement", icon: ShoppingCart }] },
    { label: "Insights", items: navigation[2].items },
  ];
  return groups.map((group) => ({ ...group, items: group.items.filter((item) => "children" in item ? read : visible.has(item.view)) }))
    .filter((group) => group.items.length);
}

export function SharedShell({ user, view, inSettings, navigate, preview, signOut, busy, children, onExpired, openItem }: {
  user: Account; view: Screen; inSettings: boolean; navigate: (view: Screen, settings?: boolean, createUser?: boolean) => void; preview: boolean; signOut: () => void;
  busy: boolean; children: ReactNode; onExpired: () => void; openItem: (id: string) => void;
}) {
  const [overlay, setOverlay] = useState<"menu" | "search" | "settings">();
  const [search, setSearch] = useState("");
  const groups = menus(user.permissions);
  const items = groups.flatMap((group) => group.items.flatMap((item) => "children" in item ? [...item.children] : [item]));
  const admin = user.role === "super_admin";
  const current = inSettings && settingsSections(user.permissions, admin).flatMap((group) => group.sections).find((section) => section.view === view);
  const heading = current ? "Settings" : items.find((item) => item.view === view)?.label;
  const matches = [...items, footer].filter((item) => matchesQuery(search, item.label));
  const settings = search.trim() ? settingsSections(user.permissions, admin, search).flatMap((group) => group.sections) : [];
  const createUser = admin && matchesQuery(search, "Create user", "Settings");
  const receive = user.permissions.includes("stock.post") && matchesQuery(search, "Receive stock", "Stock inward");
  const term = search.trim();
  const results = useWorkflowData<Page<CatalogueItem>>(overlay === "search" && term && user.permissions.includes("inventory.read")
    ? "/items?search=" + encodeURIComponent(term) : undefined, onExpired);
  function select(next: Screen, settings = next === "settings", create = false) {
    setOverlay(undefined);
    setSearch("");
    navigate(next, settings, create);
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
  return <div className={preview ? "min-h-dvh" : "min-h-dvh lg:grid lg:grid-cols-[auto_minmax(0,1fr)]"}>
    {!preview && <Sidebar {...navigationProps} profile={<>
      <p className="font-bold">{user.organizationName}</p>
      <p className="mt-1 text-sidebar-text">{user.displayName} · {user.roleName}</p>
    </>} />}
    <div className="min-w-0">
      {!preview && <header className="sticky top-0 z-20 flex min-h-[65px] items-center justify-between gap-2 border-b border-line bg-surface px-4 sm:px-6 lg:px-7">
        <div className="flex items-center gap-2">
          <button className="rounded-md p-2 text-muted hover:bg-canvas lg:hidden" aria-label="Open navigation" onClick={() => setOverlay("menu")}><Menu className="size-5" /></button>
          <div className="hidden md:block lg:hidden"><Brand /></div>
          <div className="flex items-center gap-2 text-sm"><span className="hidden text-muted lg:block">Workspace</span><ChevronRight className="hidden size-3.5 text-soft lg:block" /><strong>{heading}</strong></div>
        </div>
        <div className="flex items-center gap-2">
          <button className={secondary + " bg-canvas text-muted"} aria-label="Search workspace" onClick={() => setOverlay("search")}>
            <Search className="size-4" /><span className="hidden sm:inline">Search workspace</span><kbd className="hidden rounded border border-line bg-surface px-1.5 text-xs lg:inline">Ctrl K</kbd>
          </button>
          <button className={secondary} disabled={busy} onClick={signOut}>Sign out</button>
        </div>
      </header>}
      {view === "reports" ? children : <main className="grid min-w-0 gap-5 px-4 py-6 sm:px-6 lg:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[1.85rem] font-extrabold tracking-[-0.045em] sm:text-[2rem]">{heading}</h1>
          {current && <button aria-label={"Change settings section, " + current.label} className={secondary + " lg:hidden"} onClick={() => setOverlay("settings")}>
            <Settings className="size-4" aria-hidden="true" /> {current.label}
          </button>}
        </div>
        {current ? <div className="grid min-w-0 gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="hidden lg:block">{menu}</div>
          <div className="grid min-w-0 content-start gap-5">{children}</div>
        </div> : children}
      </main>}
    </div>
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
          {results.data?.rows.map((item) => <button key={item.id} data-search-result className={searchRow + " text-brand"} onClick={() => { select("inventory"); openItem(item.id); }}>{item.code} · {item.name}</button>)}
          {results.error && <p role="alert" className="text-danger">{results.error}</p>}
          {results.loading && <p className="text-sm text-muted">Searching…</p>}
          {!createUser && !receive && !settings.length && !matches.length && !results.loading && !results.error && !results.data?.rows.length && <Empty>No matches found.</Empty>}
        </div>
      </SearchResults>
    </Dialog>}
  </div>;
}
