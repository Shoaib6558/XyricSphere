import { ChevronRight, Menu, Search, Settings, PackageSearch, ShoppingCart } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Brand, Navigation, navigation, type NavigationGroup, type View } from "../prototype/navigation";
import { Dialog, Empty, secondary } from "../prototype/ui";
import { SearchField } from "../prototype/filter-controls";
import { matchesQuery } from "../prototype/search";
import { useWorkflowData, type Page } from "./workflow-fields";
import type { CatalogueItem } from "./inventory-fields";

export type Screen = View | "settings" | "assets" | "procurement" | "departments" | "designations";
type Account = { displayName: string; organizationName: string; permissions: string[]; roleName: string };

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
    { label: "Insights", items: [...navigation[2].items, { view: "settings", label: "Settings", icon: Settings }] },
  ];
  return groups.map((group) => ({ ...group, items: group.items.filter((item) => "children" in item ? read : visible.has(item.view)) }))
    .filter((group) => group.items.length);
}

export function SharedShell({ user, view, navigate, preview, signOut, busy, children, onExpired, openItem }: {
  user: Account; view: Screen; navigate: (view: Screen) => void; preview: boolean; signOut: () => void;
  busy: boolean; children: ReactNode; onExpired: () => void; openItem: (id: string) => void;
}) {
  const [overlay, setOverlay] = useState<"menu" | "search">();
  const [search, setSearch] = useState("");
  const groups = menus(user.permissions);
  const items = groups.flatMap((group) => group.items.flatMap((item) => "children" in item ? [...item.children] : [item]));
  const heading = items.find((item) => item.view === view)?.label ?? (view === "departments" ? "Departments" : "Designations");
  const matches = items.filter((item) => matchesQuery(search, item.label));
  const term = search.trim();
  const results = useWorkflowData<Page<CatalogueItem>>(overlay === "search" && term && user.permissions.includes("inventory.read")
    ? "/items?search=" + encodeURIComponent(term) : undefined, onExpired);
  function select(next: Screen) {
    setOverlay(undefined);
    setSearch("");
    navigate(next);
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

  return <div className={preview ? "min-h-dvh" : "min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]"}>
    {!preview && <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-navy-deep text-white lg:flex">
      <div className="border-b border-sidebar-active/70 px-5 py-5"><Brand onDark /></div>
      <div className="flex-1 px-3 py-5"><Navigation groups={groups} view={view} onNavigate={select} /></div>
      <div className="mx-3 mb-4 rounded-lg border border-sidebar-active bg-navy p-3 text-xs">
        <p className="font-bold wrap-break-word">{user.organizationName}</p>
        <p className="mt-1 text-sidebar-text wrap-break-word">{user.displayName} · {user.roleName}</p>
      </div>
    </aside>}
    <div className="min-w-0">
      {!preview && <header className="sticky top-0 z-20 flex min-h-[65px] items-center justify-between gap-2 border-b border-line bg-surface px-4 sm:px-6 lg:px-7">
        <div className="flex items-center gap-2">
          <button className="rounded-md p-2 text-muted hover:bg-canvas lg:hidden" aria-label="Open navigation" onClick={() => setOverlay("menu")}><Menu className="size-5" /></button>
          <div className="hidden sm:block lg:hidden"><Brand /></div>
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
        <h1 className="text-[2rem] font-extrabold tracking-[-0.052em] sm:text-[2.4rem]">{heading}</h1>
        {children}
      </main>}
    </div>
    {overlay === "menu" && <Dialog title="Navigate workspace" placement="left" onClose={() => setOverlay(undefined)}>
      <Navigation groups={groups} view={view} onNavigate={select} mobile />
    </Dialog>}
    {overlay === "search" && <Dialog title="Search workspace" onClose={() => { setSearch(""); setOverlay(undefined); }}>
      <SearchField label="Search workspace" placeholder="Find a page or inventory item" value={search} onChange={(value) => setSearch(value.slice(0, 120))} autoFocus fullWidth />
      <div className="mt-3 grid gap-1">
        {matches.map((item) => <button key={item.view} className="rounded-lg p-3 text-left text-sm font-semibold hover:bg-canvas" onClick={() => select(item.view)}>{item.label}</button>)}
        {results.data?.rows.map((item) => <button key={item.id} className="rounded-lg p-3 text-left text-sm text-brand hover:bg-canvas" onClick={() => { select("inventory"); openItem(item.id); }}>{item.code} · {item.name}</button>)}
        {results.error && <p role="alert" className="text-danger">{results.error}</p>}
        {results.loading && <p className="text-sm text-muted">Searching…</p>}
        {!matches.length && !results.loading && !results.error && !results.data?.rows.length && <Empty>No matches found.</Empty>}
      </div>
    </Dialog>}
  </div>;
}
