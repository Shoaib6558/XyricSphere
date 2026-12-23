"use client";

import {
  ArrowDownToLine, ArrowLeft, ArrowLeftRight, ArrowUpRight, Bell, Boxes, Camera, ChartNoAxesColumnIncreasing,
  Check, ChevronRight, ClipboardList, FolderTree, LayoutDashboard, Menu, Package, PanelLeftOpen, Plus, RotateCcw, Search, Store, Tag, Upload, Users, Wrench,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { categoryPath, createCategory, mainCategories } from "./categories";
import { moneyLabel, quantityValue, referenceCost } from "./valuation";
import { Dashboard } from "./dashboard";
import { employeeFields, entryFields, itemFields, readRecordDetails } from "./details";
import { EntryDetailsForm, EntryForm, ItemForm } from "./forms";
import { DetailsFields, DetailsReadout, DetailsValue, totalCost } from "./record-details";
import { MainCategoryDirectory, SubcategoryDirectory } from "./category-directory";
import { EmployeeDirectory, EntryList, entryBadge, InventoryList } from "./lists";
import {
  actions, addItem, archiveItem, attachPhotos, balances, editEntryDetails, formatDate, mostRecent, nextCode,
  openQuantity, postEntry, postHandover, progressMaintenance,
  type Action, type Entry, type EntryInput, type ItemInput, type Photo, type Workspace,
} from "./model";
import { EmployeePrint, HandoverPrint, MaintenanceControl, optionalInvoice, ReceiptInvoice, Suppliers, WorkbookImport } from "./operations";
import { ReportMenu, ReportSidebar } from "./report-menu";
import type { SearchTarget } from "./search";
import { WorkspaceSearch } from "./workspace-search";
import { Reports } from "./reports";
import type { Report } from "./report-types";
import { importInventory } from "./workbooks";
import { updateWorkspace } from "./storage";
import { Badge, card, Dialog, Empty, Field, fieldClass, PhotoGallery, PhotoPicker, primary, secondary } from "./ui";

const categoryMenu = {
  label: "Categories",
  icon: FolderTree,
  children: [
    { view: "categories", label: "Main Categories", icon: FolderTree },
    { view: "subcategories", label: "Subcategories", icon: Tag },
  ],
} as const;

const navigation = [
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
const navigationItems = navigation.flatMap<NavItem>((group) =>
  group.items.flatMap<NavItem>((item) => "children" in item ? item.children : [item]),
);
type View = NavItem["view"] | "activity";
type Overlay =
  | { type: "new" | "navigation" | "newEmployee" | "importInventory" | "workspaceSearch" }
  | { type: "newCategory" }
  | { type: "newSubcategory"; parentId?: string }
  | { type: "supplier"; id?: string }
  | { type: "itemForm"; id?: string }
  | { type: "entryForm"; action: Action; item?: string }
  | { type: "item" | "entry" | "entryDetails" | "employee" | "editEmployee"; id: string };

const actionIcons = { inward: ArrowDownToLine, assign: ClipboardList, return: RotateCcw, issue: ArrowLeftRight, maintenance: Wrench };

const pageCopy: Record<View, [string, string]> = {
  dashboard: ["Inventory overview", "Monitor office inventory, employee allocations, and stock activity."],
  inventory: ["Inventory", "Track fixed assets and consumables across storage locations."],
  categories: ["Main categories", "Expand a main category to view and manage its subcategories."],
  subcategories: ["Subcategories", "Browse subcategories by their main category and open the matching inventory."],
  employees: ["Employees", "Find employees and review equipment currently assigned to them."],
  suppliers: ["Suppliers", "Manage supplier contacts for inventory and procurement."],
  inward: ["Stock inward", "Post receipts and review stock delivered to the office."],
  assign: ["Asset assignments", "Issue equipment and track employee allocations."],
  return: ["Asset returns", "Record returns and their physical condition."],
  issue: ["Consumables", "Issue supplies and review consumption by employee."],
  maintenance: ["Asset maintenance", "Track items in maintenance and return them to available stock when complete."],
  reports: ["Reports", "Choose a report to preview its data, apply filters, and export the results."],
  activity: ["Inventory activity", "Review posted receipts, assignments, returns, issues, and maintenance."],
};

function isAction(view: View): view is Action {
  return Object.hasOwn(actions, view);
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-sm">
        <Package className="size-[21px]" aria-hidden="true" strokeWidth={2.15} />
      </span>
      <div>
        <p className="text-[19px] leading-none font-extrabold tracking-[-0.055em]">XyricSphere</p>
        <p className="mt-1 text-[10px] leading-none font-medium tracking-wide opacity-75">Office inventory</p>
      </div>
    </div>
  );
}

function Navigation({ view, onNavigate, mobile = false }: { view: View; onNavigate: (view: View) => void; mobile?: boolean }) {
  const idle = mobile ? "text-muted hover:bg-canvas" : "text-sidebar-text hover:bg-sidebar-active/55 hover:text-white";
  const selected = mobile ? "bg-tint text-brand" : "bg-sidebar-active text-white";
  const rowClass = "relative flex min-h-9 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[13px] font-bold ";

  function renderItem({ view: page, label, icon: Icon }: NavItem) {
    const active = page === view;
    return (
      <li key={page}>
        <button type="button" aria-current={active ? "page" : undefined} onClick={() => onNavigate(page)}
          className={rowClass + (active ? selected : idle)}>
          {active && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-chart-light" />}
          <Icon className="size-[17px] shrink-0" aria-hidden="true" strokeWidth={1.8} /> {label}
        </button>
      </li>
    );
  }

  return (
    <nav aria-label="Main navigation" className="space-y-5">
      {navigation.map((group) => (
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

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 text-sm font-semibold">{value}</dd></div>;
}

function AttachmentSection({ current, busy, onSave }: { current: Photo[]; busy: boolean; onSave: (photos: Photo[], done: () => void) => void }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  return (
    <section className="grid gap-3 pt-2" aria-label="Record photos">
      <h3 className="flex items-center gap-2 text-sm font-bold"><Camera className="size-4 text-brand" aria-hidden="true" /> Photos</h3>
      <PhotoGallery photos={current} />
      <PhotoPicker photos={photos} onChange={setPhotos} existing={current.length} busy={busy} />
      {photos.length > 0 && (
        <div className="flex justify-end">
          <button disabled={busy} className={primary} onClick={() => onSave(photos, () => setPhotos([]))}>{busy ? "Saving…" : "Save photos"}</button>
        </div>
      )}
    </section>
  );
}

export function Prototype() {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [view, setView] = useState<View>("dashboard");
  const [overlay, setOverlay] = useState<Overlay>();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [inventoryCategory, setInventoryCategory] = useState("");
  const [selectedReport, setSelectedReport] = useState<Report>();
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false);
  const [reportMenuOpen, setReportMenuOpen] = useState(false);
  const [compactReports, setCompactReports] = useState(false);
  const [reportEmployee, setReportEmployee] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const working = useRef(false);
  const main = useRef<HTMLElement>(null);
  const reportListToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    updateWorkspace((current) => current).then((data) => {
      if (active) setWorkspace(data);
    }).catch(() => {
      if (active) setError("Browser storage is unavailable. Reload in a browser that allows site storage.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    const viewport = window.matchMedia("(width < 64rem)");
    const update = () => setCompactReports(viewport.matches);
    update();
    viewport.addEventListener("change", update);
    return () => viewport.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || (!event.metaKey && !event.ctrlKey) || !workspace || overlay || working.current
        || (view === "reports" && reportMenuOpen && compactReports)) return;
      event.preventDefault();
      setOverlay({ type: "workspaceSearch" });
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [workspace, overlay, view, reportMenuOpen, compactReports]);

  function navigate(next: View, inventoryFilter = "all", category = "") {
    setOverlay(undefined);
    setReportPreviewOpen(false);
    if (next === "reports" && view === "reports") {
      setReportMenuOpen(true);
      return;
    }
    setView(next);
    setSelectedReport(undefined);
    setReportMenuOpen(next === "reports");
    setReportEmployee("");
    setSearch("");
    setFilter(inventoryFilter);
    setInventoryCategory(category);
    setError("");
    window.scrollTo({ top: 0 });
    main.current?.focus();
  }

  function revealReport(report: Report, employee: string) {
    setSelectedReport(report);
    setReportEmployee(employee);
    setReportPreviewOpen(true);
    setReportMenuOpen(false);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => main.current?.focus());
  }

  function openReport(report: Report, employee = "") {
    navigate("reports");
    revealReport(report, employee);
  }

  function backToReports() {
    setReportPreviewOpen(false);
    setReportMenuOpen(true);
    window.scrollTo({ top: 0 });
    if (!compactReports) requestAnimationFrame(() => main.current?.focus());
  }

  function closeReportMenu() {
    setReportMenuOpen(false);
    requestAnimationFrame(() => reportListToggle.current?.focus());
  }

  function chooseReport(report: Report) {
    revealReport(report, report === selectedReport ? reportEmployee : "");
  }

  function openSearchTarget(target: SearchTarget) {
    if (target.type === "report") openReport(target.id);
    else if (target.type === "category") navigate("inventory", "all", target.id);
    else show({ type: target.type, id: target.id });
  }

  function show(next?: Overlay) {
    if (working.current) return;
    setError("");
    setOverlay(next);
  }

  function persist(
    update: (current: Workspace) => Workspace, message: string,
    done?: (current: Workspace) => void, prepare?: () => Promise<void>,
  ) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    let lowAlert = "";
    void Promise.resolve().then(prepare).then(() => updateWorkspace((current) => {
      const next = update(current);
      const newlyLow = next.items.filter((item) => {
        if (item.archived || item.minimum < 1 || balances(item, next.entries).available > item.minimum) return false;
        const old = current.items.find((record) => record.id === item.id);
        return !old || old.archived || old.minimum < 1 || balances(old, current.entries).available > old.minimum;
      });
      if (newlyLow.length > 0) lowAlert = " Low stock: " + newlyLow.map((item) => item.name).slice(0, 2).join(", ") + (newlyLow.length > 2 ? " and more." : ".");
      const at = new Date().toISOString();
      return { ...next, activity: [...(next.activity ?? []), { id: crypto.randomUUID(), at, message }] };
    })).then((data) => {
      setWorkspace(data);
      setNotice(message + lowAlert);
      done?.(data);
    }).catch((failure: unknown) => {
      setError(failure instanceof Error ? failure.message : "The change could not be saved.");
    }).finally(() => {
      working.current = false;
      setBusy(false);
    });
  }

  function saveItem(input: ItemInput, detailData: FormData, id?: string) {
    persist((data) => addItem(data, { ...input, details: readRecordDetails(detailData, itemFields) }, id), id ? "Inventory item updated." : "Inventory item added.", (data) => {
      setOverlay({ type: "item", id: id ?? data.items.at(-1)!.id });
    });
  }

  function saveEntry(input: EntryInput, detailData: FormData, extraLines: { itemId: string; quantity: number }[]) {
    let invoice: File | undefined;
    persist((data) => {
      const draft = { ...input, invoice, details: readRecordDetails(detailData, entryFields[input.action]) };
      if (input.action === "assign") {
        return postHandover(data, draft, [{ itemId: input.itemId, quantity: input.quantity }, ...extraLines]);
      }
      return postEntry(data, draft);
    }, "Entry posted and stock balances updated.", (data) => {
      const last = data.entries.at(-1)!;
      const first = last.handoverId ? data.entries.find((entry) => entry.handoverId === last.handoverId) ?? last : last;
      setOverlay({ type: "entry", id: first.id });
    }, async () => {
      if (input.action === "inward") invoice = await optionalInvoice(detailData.get("invoiceFile"));
    });
  }

  function saveSupplier(event: FormEvent<HTMLFormElement>, id?: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const email = String(values.get("email") ?? "").trim();
    const phone = String(values.get("phone") ?? "").trim();

    persist((current) => {
      const records = current.suppliers ?? [];
      if (!name) throw new Error("Enter a supplier name.");
      if (records.some((supplier) => supplier.id !== id && supplier.name.toLowerCase() === name.toLowerCase())) {
        throw new Error("A supplier with that name already exists.");
      }
      if (id && !records.some((supplier) => supplier.id === id)) throw new Error("This supplier is unavailable.");
      const record = { id: id ?? nextCode("SUP", records), name, email, phone };
      return { ...current, suppliers: id ? records.map((supplier) => supplier.id === id ? record : supplier) : [...records, record] };
    }, id ? "Supplier updated." : "Supplier added.", () => setOverlay(undefined));
  }

  function saveEntryDetails(entry: Entry, detailData: FormData) {
    persist((data) => editEntryDetails(data, entry.id, {
      notes: String(detailData.get("notes") ?? ""),
      reference: String(detailData.get("reference") ?? ""),
      details: readRecordDetails(detailData, entryFields[entry.action]),
    }), "Entry details updated.", () => setOverlay({ type: "entry", id: entry.id }));
  }

  function saveEmployee(event: FormEvent<HTMLFormElement>, employeeId?: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const department = String(values.get("department") ?? "").trim();
    const role = String(values.get("role") ?? "").trim();

    persist((data) => {
      if (!name) throw new Error("Enter a name.");
      if (!department || !role) throw new Error("Enter the department and designation.");
      const id = employeeId ?? nextCode("EMP", data.employees);
      const record = { id, name, department, role, details: readRecordDetails(values, employeeFields) };
      if (employeeId) {
        if (!data.employees.some((current) => current.id === employeeId)) throw new Error("This employee is unavailable.");
        return { ...data, employees: data.employees.map((current) => current.id === id ? record : current) };
      }
      return { ...data, employees: [...data.employees, record] };
    }, employeeId ? "Employee details updated." : "Employee added.", () => {
      setOverlay(employeeId ? { type: "employee", id: employeeId } : undefined);
    });
  }

  function saveCategory(event: FormEvent<HTMLFormElement>, isSubcategory: boolean) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "");
    const parentId = String(fields.get("parentId") ?? "");
    persist((data) => {
      if (isSubcategory && !parentId) throw new Error("Choose a main category.");
      return createCategory(data, name, isSubcategory ? parentId : undefined);
    }, isSubcategory ? "Subcategory added." : "Main category added.", () => setOverlay(undefined));
  }

  function openCategoryInventory(id: string) {
    navigate("inventory", "all", id);
  }

  function openEntry(id: string) {
    show({ type: "entry", id });
  }

  function openPrimary() {
    if (view === "inventory") show({ type: "itemForm" });
    else if (view === "categories") show({ type: "newCategory" });
    else if (view === "subcategories") show({ type: "newSubcategory" });
    else if (view === "employees") show({ type: "newEmployee" });
    else if (view === "suppliers") show({ type: "supplier" });
    else if (isAction(view)) show({ type: "entryForm", action: view });
    else show({ type: "new" });
  }

  const preview = view === "reports" && reportPreviewOpen && selectedReport !== undefined;
  const [title, summary] = pageCopy[view];
  const navLabel = navigationItems.find((item) => item.view === view)?.label ?? "Activity";
  const primaryLabel = view === "inventory" ? "Add item" : view === "employees" ? "Add employee" :
    view === "categories" ? "Add main category" : view === "subcategories" ? "Add subcategory" : view === "suppliers" ? "Add supplier" : isAction(view) ? "New " + actions[view].name.toLowerCase() : "New entry";
  const selectedSupplier = overlay?.type === "supplier" ? workspace?.suppliers?.find((record) => record.id === overlay.id) : undefined;
  const lowStockCount = useMemo(() => workspace?.items.filter((item) => !item.archived && item.minimum > 0
    && balances(item, workspace.entries).available <= item.minimum).length ?? 0, [workspace]);
  const currentDate = workspace ? new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" }).format(new Date()) : "";
  const selectedItem = overlay && "id" in overlay ? workspace?.items.find((item) => item.id === overlay.id) : undefined;
  const selectedEntry = overlay?.type === "entry" || overlay?.type === "entryDetails"
    ? workspace?.entries.find((entry) => entry.id === overlay.id) : undefined;
  const selectedEmployee = overlay?.type === "employee" || overlay?.type === "editEmployee"
    ? workspace?.employees.find((employee) => employee.id === overlay.id) : undefined;
  const linkedItem = selectedEntry && workspace?.items.find((item) => item.id === selectedEntry.itemId);
  const linkedEmployee = selectedEntry && workspace?.employees.find((employee) => employee.id === selectedEntry.employeeId);
  const itemBalance = selectedItem && workspace ? balances(selectedItem, workspace.entries) : undefined;
  const itemCategory = categoryPath(workspace?.categories ?? [], selectedItem?.categoryId ?? "");
  const itemCost = selectedItem && workspace ? referenceCost(selectedItem, workspace.entries) : undefined;
  const latestReturn = selectedEntry?.action === "assign" && workspace
    ? mostRecent(workspace.entries.filter((entry) => entry.assignmentId === selectedEntry.id))[0] : undefined;
  const receiptCost = selectedEntry?.action === "inward" && totalCost(
    selectedEntry.details?.fields.unitCost, selectedEntry.quantity, selectedEntry.details?.fields.currency,
  );
  const displayError = error ? <p role="alert" className="mb-4 rounded-lg bg-danger-bg px-4 py-2.5 text-sm text-danger">{error}</p> : null;

  return (
    <div className={preview ? "min-h-dvh" : "min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]"}>
      <a href="#workspace-main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-surface focus:p-3">Skip to content</a>
      {!preview && <aside data-no-print className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-navy-deep text-white lg:flex">
        <div className="border-b border-sidebar-active/70 px-5 py-5"><Brand /></div>
        <div className="flex-1 px-3 py-5"><Navigation view={view} onNavigate={navigate} /></div>
        <div className="mx-3 mb-4 flex items-center gap-2.5 rounded-lg border border-sidebar-active bg-navy px-3 py-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-active text-xs font-bold text-white">XS</span>
          <div><p className="text-xs font-semibold">Demo workspace</p><p className="mt-1 text-[11px] text-sidebar-text">HR &amp; Administration</p></div>
        </div>
      </aside>}
      <div className="min-w-0">
        {preview ? (
          <header data-no-print className="sticky top-0 z-20 flex min-h-[65px] items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-6 lg:px-8">
            <button type="button" onClick={backToReports} className={secondary}>
              <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> Back to report list
            </button>
            <span className="text-sm font-extrabold tracking-tight text-muted">XyricSphere</span>
          </header>
        ) : <header data-no-print className="sticky top-0 z-20 flex min-h-[65px] items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-6 lg:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <button type="button" className="rounded-md p-2 text-muted hover:bg-canvas lg:hidden" aria-label="Open navigation" onClick={() => show({ type: "navigation" })}>
              <Menu className="size-5" />
            </button>
            <div className="lg:hidden"><Brand /></div>
            <div className="hidden items-center gap-2 text-[13px] lg:flex">
              <span className="text-muted">Workspace</span><ChevronRight className="size-3.5 text-soft" aria-hidden="true" /><strong>{navLabel}</strong>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Search workspace"
              onClick={() => show({ type: "workspaceSearch" })}
              disabled={!workspace}
              className="flex min-h-9 items-center gap-2 rounded-lg border border-line bg-canvas px-2.5 text-sm font-semibold text-muted transition-colors hover:bg-tint disabled:opacity-50 sm:px-3"
            >
              <Search aria-hidden="true" className="size-4 shrink-0" /><span className="hidden sm:inline">Search workspace</span>
              <kbd className="ml-3 hidden rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted md:inline">Ctrl K</kbd>
            </button>
            <button type="button" onClick={() => navigate("inventory", "low")} aria-label="Low stock alerts" title={lowStockCount + " low stock items"}
              className="relative rounded-lg border border-line bg-surface p-2 text-muted hover:bg-canvas">
              <Bell className="size-4" aria-hidden="true" />
              {lowStockCount > 0 && <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-brand" />}
            </button>
          </div>
        </header>}

        <div className={!preview && view === "reports" && reportMenuOpen ? "lg:grid lg:grid-cols-[15.25rem_minmax(0,1fr)]" : undefined}>
          {!preview && view === "reports" && reportMenuOpen && !compactReports && (
            <ReportSidebar current={selectedReport} onSelect={chooseReport} onClose={closeReportMenu} />
          )}
          <main id="workspace-main" ref={main} tabIndex={-1} aria-labelledby={preview ? "report-title" : undefined}
            className={"mx-auto w-full min-w-0 px-4 pt-6 pb-10 outline-none sm:px-6 lg:pt-7 " + (preview ? "lg:px-8" : "max-w-[96rem] lg:px-7")}>
            {!preview && <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-[1.85rem] leading-[1.12] font-extrabold tracking-[-0.052em] sm:text-[2.4rem]">{title}</h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed font-medium text-muted">{summary}</p>
              </div>
              <div data-no-print className="flex min-w-0 flex-wrap items-center gap-2.5">
                {view === "dashboard" && <span className="hidden text-xs font-medium text-muted md:block">{currentDate}</span>}
                {view === "inventory" && workspace && <>
                  <button type="button" onClick={() => show({ type: "importInventory" })} className={secondary}><Upload className="size-4" aria-hidden="true" /> Import Excel</button>
                  <button type="button" onClick={() => openReport("register")} className={secondary}>Inventory register</button>
                </>}
                {view === "reports" ? (
                  <button ref={reportListToggle} type="button" onClick={() => setReportMenuOpen((open) => !open)} aria-expanded={reportMenuOpen} className={secondary}>
                    <PanelLeftOpen className="size-4" aria-hidden="true" /> {reportMenuOpen ? "Hide report list" : "Browse reports"}
                  </button>
                ) : (
                  <button type="button" onClick={openPrimary} disabled={!workspace} className={primary}><Plus className="size-4" aria-hidden="true" />{primaryLabel}</button>
                )}
              </div>
            </div>}

            {!overlay && displayError}
            {!workspace && !error && <div className={card}><Empty>Loading workspace…</Empty></div>}
            {workspace && view === "dashboard" && (
              <Dashboard workspace={workspace} viewInventory={(low, category) => navigate("inventory", low ? "low" : "all", category)}
                viewValuation={() => openReport("valuation")} viewActivity={() => navigate("activity")} openEntry={openEntry} />
            )}
            {workspace && view === "inventory" && (
              <InventoryList key={inventoryCategory} workspace={workspace} categoryFocus={inventoryCategory} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} onDetail={(id) => show({ type: "item", id })} />
            )}
            {workspace && (view === "activity" || isAction(view)) && (
              <EntryList key={view} workspace={workspace} search={search} onSearch={setSearch} action={view === "activity" ? undefined : view} openEntry={openEntry} />
            )}
            {workspace && view === "employees" && (
              <EmployeeDirectory workspace={workspace} openEmployee={(id) => show({ type: "employee", id })} />
            )}
            {workspace && view === "categories" && (
              <MainCategoryDirectory workspace={workspace} openInventory={openCategoryInventory}
                addSubcategory={(parentId) => show({ type: "newSubcategory", parentId })} />
            )}
            {workspace && view === "subcategories" && (
              <SubcategoryDirectory workspace={workspace} openInventory={openCategoryInventory} />
            )}
            {workspace && view === "suppliers" && <Suppliers records={workspace.suppliers ?? []} open={(id) => show({ type: "supplier", id })} />}
            {workspace && view === "reports" && selectedReport && (
              <div hidden={!preview}>
                <Reports key={selectedReport + ":" + reportEmployee} workspace={workspace} report={selectedReport} initialEmployee={reportEmployee} />
              </div>
            )}
            {workspace && view === "reports" && !preview && (
              <section className={card + " grid justify-items-center gap-2 px-4 py-16 text-center sm:px-6"}>
                <span className="grid size-11 place-items-center rounded-xl bg-tint text-brand">
                  <ChartNoAxesColumnIncreasing aria-hidden="true" className="size-5" />
                </span>
                <h2 className="mt-1 text-lg font-bold">Select a report to preview</h2>
                <p className="text-sm text-muted">Choose a report type from the report list.</p>
              </section>
            )}
            {!preview && <p className="mt-5 text-xs text-muted">Prototype data is stored in this browser. <Link href="/shared-workspace" className="font-semibold text-brand hover:underline">Open shared workspace</Link></p>}
          </main>
        </div>
      </div>

      {view === "reports" && reportMenuOpen && compactReports && (
        <Dialog key="report-menu" title="Report types" placement="left" onClose={closeReportMenu}>
          <ReportMenu current={selectedReport} onSelect={chooseReport} />
        </Dialog>
      )}

      {overlay?.type === "navigation" && (
        <Dialog key="navigation" title="Navigate workspace" onClose={() => show()}>
          <Navigation view={view} onNavigate={navigate} mobile />
        </Dialog>
      )}

      {workspace && overlay?.type === "workspaceSearch" && (
        <WorkspaceSearch workspace={workspace} onSelect={openSearchTarget} onClose={() => show()} />
      )}

      {workspace && overlay?.type === "new" && (
        <Dialog key="new" title="New entry" description="Choose the type of record to create." onClose={() => show()}>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(actions).map(([action, settings]) => {
              const key = action as Action;
              const Icon = actionIcons[key];
              return (
                <button key={key} onClick={() => show({ type: "entryForm", action: key })} className={secondary + " justify-start"}>
                  <Icon className="size-4 text-brand" aria-hidden="true" /> {settings.name}
                </button>
              );
            })}
            <button onClick={() => show({ type: "itemForm" })} className={secondary + " justify-start"}><Boxes className="size-4 text-brand" /> Inventory item</button>
          </div>
        </Dialog>
      )}

      {workspace && overlay?.type === "importInventory" && (
        <Dialog key="import" title="Import inventory from Excel" onClose={() => show()}>
          {displayError}
          <WorkbookImport busy={busy} onImport={(rows) => persist((data) => importInventory(data, rows), rows.length + " inventory items imported.", () => {
            setFilter("all"); setSearch(""); setOverlay(undefined);
          })} />
        </Dialog>
      )}

      {workspace && overlay?.type === "supplier" && (
        <Dialog key={overlay.id ?? "newSupplier"} title={selectedSupplier ? "Edit supplier" : "Add supplier"} onClose={() => show()}>
          {displayError}
          <form className="grid gap-4" onSubmit={(event) => saveSupplier(event, selectedSupplier?.id)}>
            <Field label="Supplier name"><input name="name" className={fieldClass} defaultValue={selectedSupplier?.name} required maxLength={100} /></Field>
            <Field label="Work email"><input type="email" name="email" className={fieldClass} defaultValue={selectedSupplier?.email} maxLength={100} /></Field>
            <Field label="Contact number"><input type="tel" name="phone" className={fieldClass} defaultValue={selectedSupplier?.phone} maxLength={30} /></Field>
            <div className="flex justify-end"><button className={primary} disabled={busy}>Save supplier</button></div>
          </form>
        </Dialog>
      )}

      {workspace && overlay?.type === "itemForm" && (
        <Dialog key={"itemForm-" + overlay.id} title={selectedItem ? "Edit inventory item" : "Add inventory item"} onClose={() => show()}>
          {displayError}
          <ItemForm workspace={workspace} item={selectedItem} busy={busy} onSave={(input, detailData) => saveItem(input, detailData, overlay.id)} onClose={() => show()} />
        </Dialog>
      )}

      {workspace && overlay?.type === "entryForm" && (
        <Dialog key={"entryForm-" + overlay.action} title={"New " + actions[overlay.action].name.toLowerCase()} onClose={() => show()}>
          {displayError}
          <EntryForm workspace={workspace} action={overlay.action} initialItem={overlay.item} busy={busy} onSave={saveEntry} onClose={() => show()} />
        </Dialog>
      )}

      {workspace && overlay?.type === "item" && selectedItem && itemBalance && (
        <Dialog key={selectedItem.id} title={selectedItem.name} description={selectedItem.id + " · " + selectedItem.kind} onClose={() => show()}>
          {displayError}
          <div className="grid gap-5">
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-canvas p-4 sm:grid-cols-3">
              <Detail label="Location" value={selectedItem.location} /><Detail label="Available" value={itemBalance.available} />
              <Detail label="Assigned" value={itemBalance.assigned} /><Detail label="Damaged" value={itemBalance.damaged} />
              <Detail label="In maintenance" value={itemBalance.repair} /><Detail label="Serial number" value={selectedItem.serial || "—"} />
              <Detail label="Total stock" value={itemBalance.total} /><Detail label="Minimum stock" value={selectedItem.minimum} />
              <Detail label="Main category" value={itemCategory.main?.name ?? "Uncategorized"} />
              <Detail label="Subcategory" value={itemCategory.sub?.name ?? "None"} />
              <Detail label="Current stock value" value={itemCost ? moneyLabel(quantityValue(itemCost, itemBalance.total), itemCost.currency) : "Unpriced"} />
            </dl>
            <div className="flex flex-wrap gap-2">
              <button className={secondary} onClick={() => show({ type: "itemForm", id: selectedItem.id })}>Edit item</button>
              {!selectedItem.archived && <button className={secondary} onClick={() => show({ type: "entryForm", action: "inward", item: selectedItem.id })}>Receive stock</button>}
              <button className={secondary} disabled={busy} onClick={() => persist(
                (data) => archiveItem(data, selectedItem.id, !selectedItem.archived),
                selectedItem.archived ? "Inventory item restored." : "Inventory item archived.",
              )}>{selectedItem.archived ? "Restore item" : "Archive item"}</button>
            </div>
            <DetailsReadout fields={itemFields} details={selectedItem.details} />
            <AttachmentSection current={selectedItem.photos} busy={busy} onSave={(photos, done) => {
              persist((data) => ({ ...data, items: attachPhotos(data.items, selectedItem.id, photos) }), "Photos saved to " + selectedItem.id + ".", done);
            }} />
          </div>
        </Dialog>
      )}

      {overlay?.type === "entryDetails" && selectedEntry && (
        <Dialog key={selectedEntry.id + "-edit"} title="Edit entry details" description={selectedEntry.id + " · " + actions[selectedEntry.action].name}
          onClose={() => show({ type: "entry", id: selectedEntry.id })}>
          {displayError}
          <EntryDetailsForm entry={selectedEntry} busy={busy} onSave={(detailData) => saveEntryDetails(selectedEntry, detailData)}
            onClose={() => show({ type: "entry", id: selectedEntry.id })} />
        </Dialog>
      )}

      {workspace && overlay?.type === "entry" && selectedEntry && (
        <Dialog key={selectedEntry.id} title={actions[selectedEntry.action].name} description={(selectedEntry.handoverId ? selectedEntry.handoverId + " · " : "") + selectedEntry.id + " · " + formatDate(selectedEntry.date)} onClose={() => show()}>
          {displayError}
          <div className="grid gap-5">
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-canvas p-4 sm:grid-cols-3">
              <Detail label="Inventory item" value={linkedItem?.name ?? selectedEntry.itemId} />
              <Detail label="Quantity" value={selectedEntry.quantity} />
              <Detail label="Status" value={entryBadge(selectedEntry, workspace.entries)} />
              {linkedEmployee && <Detail label="Employee" value={linkedEmployee.name} />}
              {selectedEntry.department && <Detail label="Department" value={selectedEntry.department} />}
              {selectedEntry.maintenanceSource && <Detail label="Stock source" value={selectedEntry.maintenanceSource} />}
              {selectedEntry.reference && <Detail label="Reference" value={selectedEntry.reference} />}
              {selectedEntry.action === "assign" && <Detail label="Outstanding quantity" value={openQuantity(selectedEntry, workspace.entries)} />}
              {latestReturn && <Detail label="Latest return" value={formatDate(latestReturn.date)} />}
              {selectedEntry.completedAt && <Detail label="Completed on" value={formatDate(selectedEntry.completedAt)} />}
            </dl>
            <DetailsReadout fields={entryFields[selectedEntry.action]} details={selectedEntry.details}
              extra={receiptCost ? <DetailsValue label="Total cost" value={receiptCost} /> : undefined} />
            {selectedEntry.notes && <div><h3 className="mb-1 text-sm font-bold">Notes</h3><p className="text-sm whitespace-pre-wrap wrap-break-word text-muted">{selectedEntry.notes}</p></div>}
            <div><button className={secondary} onClick={() => show({ type: "entryDetails", id: selectedEntry.id })}>Edit details</button></div>
            {selectedEntry.action === "assign" && openQuantity(selectedEntry, workspace.entries) > 0 && (
              <div><button className={secondary} onClick={() => show({ type: "entryForm", action: "return", item: selectedEntry.id })}><RotateCcw className="size-4" /> Record return</button></div>
            )}
            {selectedEntry.action === "assign" && <HandoverPrint workspace={workspace} entry={selectedEntry} />}
            {selectedEntry.action === "maintenance" && <MaintenanceControl entry={selectedEntry} busy={busy}
              change={(stage) => persist((data) => progressMaintenance(data, selectedEntry.id, stage), "Maintenance status updated.")} />}
            {selectedEntry.action === "inward" && <ReceiptInvoice entry={selectedEntry} busy={busy} onSave={(selected) => {
              let invoice: File | undefined;
              persist((data) => ({ ...data, entries: data.entries.map((entry) => entry.id === selectedEntry.id ? { ...entry, invoice } : entry) }),
                "Invoice attached to " + selectedEntry.id + ".", undefined, async () => {
                  invoice = await optionalInvoice(selected);
                  if (!invoice) throw new Error("Choose an invoice PDF.");
                });
            }} />}
            <AttachmentSection current={selectedEntry.photos} busy={busy} onSave={(photos, done) => {
              persist((data) => ({ ...data, entries: attachPhotos(data.entries, selectedEntry.id, photos) }), "Photos saved to " + selectedEntry.id + ".", done);
            }} />
          </div>
        </Dialog>
      )}

      {workspace && (overlay?.type === "newCategory" || overlay?.type === "newSubcategory") && (
        <Dialog key={overlay.type} title={overlay.type === "newSubcategory" ? "Add subcategory" : "Add main category"} onClose={() => show()}>
          {displayError}
          <form className="grid gap-4" onSubmit={(event) => saveCategory(event, overlay.type === "newSubcategory")}>
            {overlay.type === "newSubcategory" && (
              <Field label="Main category">
                <select name="parentId" className={fieldClass} defaultValue={overlay.parentId ?? ""} required>
                  <option value="" disabled>Choose a main category</option>
                  {mainCategories(workspace.categories).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="Name"><input autoFocus name="name" className={fieldClass} required maxLength={90} /></Field>
            <div className="flex justify-end gap-2"><button type="button" className={secondary} disabled={busy} onClick={() => show()}>Cancel</button><button className={primary} disabled={busy}>{busy ? "Saving…" : "Save category"}</button></div>
          </form>
        </Dialog>
      )}

      {workspace && (overlay?.type === "newEmployee" || overlay?.type === "editEmployee") && (
        <Dialog key={overlay.type} title={selectedEmployee ? "Edit employee details" : "Add employee"} onClose={() => show()}>
          {displayError}
          <form className="grid gap-4" onSubmit={(event) => saveEmployee(event, selectedEmployee?.id)}>
            <Field label="Name"><input autoFocus name="name" defaultValue={selectedEmployee?.name} className={fieldClass} required maxLength={90} /></Field>
            <Field label="Department"><input name="department" defaultValue={selectedEmployee?.department} className={fieldClass} required maxLength={70} /></Field>
            <Field label="Designation"><input name="role" defaultValue={selectedEmployee?.role} className={fieldClass} required maxLength={70} /></Field>
            <DetailsFields fields={employeeFields} details={selectedEmployee?.details} expanded={Boolean(selectedEmployee)} />
            <div className="flex justify-end gap-2"><button type="button" className={secondary} disabled={busy} onClick={() => show()}>Cancel</button><button className={primary} disabled={busy}>{busy ? "Saving…" : "Save record"}</button></div>
          </form>
        </Dialog>
      )}

      {workspace && selectedEmployee && overlay?.type === "employee" && (
        <Dialog key={selectedEmployee.id} title={selectedEmployee.name} description={selectedEmployee.id + " · " + selectedEmployee.department} onClose={() => show()}>
          <div className="mb-5 grid gap-3">
            <p className="text-sm text-muted">{selectedEmployee.role}</p>
            <DetailsReadout fields={employeeFields} details={selectedEmployee.details} />
            <div><button className={secondary} onClick={() => show({ type: "editEmployee", id: selectedEmployee.id })}>Edit employee details</button></div>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <EmployeePrint workspace={workspace} employee={selectedEmployee} />
            <button className={secondary} onClick={() => openReport("employeeValue", selectedEmployee.id)}>
              View employee value report
            </button>
          </div>
          <h3 className="text-sm font-bold">Assigned equipment</h3>
          <div className="mt-2 divide-y divide-line">
            {workspace.entries.filter((entry) => entry.action === "assign" && entry.employeeId === selectedEmployee.id && openQuantity(entry, workspace.entries) > 0).map((entry) => (
              <button key={entry.id} onClick={() => openEntry(entry.id)} className="flex w-full items-center justify-between gap-2 rounded px-1 py-2 text-left text-sm hover:bg-canvas">
                {workspace.items.find((item) => item.id === entry.itemId)?.name}
                <Badge>{openQuantity(entry, workspace.entries)} assigned <ArrowUpRight className="ml-1 size-3" /></Badge>
              </button>
            ))}
          </div>
          {!workspace.entries.some((entry) => entry.action === "assign" && entry.employeeId === selectedEmployee.id && openQuantity(entry, workspace.entries) > 0) && <Empty>No equipment is currently assigned.</Empty>}
        </Dialog>
      )}

      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-30 max-w-[calc(100%-2rem)]">
        {notice && <p className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-sm font-semibold shadow-lg"><Check className="size-4 text-success" />{notice}</p>}
      </div>
    </div>
  );
}
