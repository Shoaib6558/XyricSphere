"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { EntryAttachment, SharedAttachments, uploadAttachment, type AttachmentRecord, type PendingAttachment } from "./attachments";
import { FilterToolbar, SearchField } from "../prototype/filter-controls";
import { matchesQuery } from "../prototype/search";
import { categoryPath, mainCategories } from "../prototype/categories";
import { CategoryFields } from "../prototype/category-fields";
import { moneyLabel } from "../prototype/valuation";
import { SharedValuation, type SharedValue } from "./valuation";
import { EmployeeDirectory } from "./employees";
import { AssetDirectory } from "./assets";
import { Handovers } from "./handovers";
import Image from "next/image";
import signInLogo from "./xyric-sphere-logo.png";
import { SharedShell, type Screen } from "./shell";
import { WorkflowPicker } from "./workflow-fields";
import { SharedReports } from "./reports";
import { Procurement } from "./procurement";
import { InventoryItemFields, itemInput, StorageLocationField, unitCost, type CatalogueItem, type InventoryCategory, type ItemDetail } from "./inventory-fields";
import { request, RequestError } from "./request";
import { OrganizationSettings, RolePermissions, type Organization, type RoleDirectory } from "./organization";
import { dateKey } from "../prototype/model";
import { Badge, card, Dialog, Empty, Field, fieldClass, formFooter, primary, secondary } from "../prototype/ui";

const movementLabels: Record<string, string> = {
  receipt: "Receipt", consumable_issue: "Consumable issue", asset_assignment: "Asset handover", return_good: "Good return",
  maintenance_out: "Sent to maintenance", maintenance_in: "Returned from maintenance", asset_missing_out: "Asset reported missing",
  asset_missing_held: "Held asset reported missing", asset_recovered: "Asset recovered", asset_disposed_out: "Asset disposed",
  asset_disposed_held: "Held asset disposed",
  return_damaged: "Damaged return", return_repair: "Returned for repair", return_missing: "Missing equipment", return_lost: "Lost equipment",
};

const emptyCatalogueFilter = { main: "", sub: "", search: "", kind: "", archived: "", lowStock: "" };

type Account = { id: string; email: string; displayName: string; role: string };
type Session = Account & { organizationId: string; organizationName: string; roleName: string; permissions: string[] };
type Category = InventoryCategory;
type Item = CatalogueItem;
type ItemPage = { rows: Item[]; page: number; hasMore: boolean };
type Movement = { id: string; code: string; item: string; action: string; quantity: number; postingDate: string; reference: string; notes: string | null; workflowEvidence?: boolean };
type AuditEvent = { id: string; action: string; actor: string; subjectId: string; createdAt: string };
type Data = { items: ItemPage; categories: Category[]; movements: Movement[]; accounts: Account[]; audit: AuditEvent[]; attachments: boolean; valuation: SharedValue[]; organization: Organization; directory?: RoleDirectory };

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget).entries());
}

export function SharedWorkspace() {
  const [view, setView] = useState<Screen>("dashboard");
  const [inSettings, setInSettings] = useState(false);
  const [createUser, setCreateUser] = useState(false);
  const [preview, setPreview] = useState(false);
  const [clearanceEmployee, setClearanceEmployee] = useState<string>();
  const [account, setAccount] = useState<Session>();
  const [data, setData] = useState<Data>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stockError, setStockError] = useState("");
  const [stockItem, setStockItem] = useState<Item>();
  const stockKind = view === "issue" ? "consumable_issue" : "receipt";
  const [assetsRefresh, setAssetsRefresh] = useState(0);
  const [itemDetail, setItemDetail] = useState<ItemDetail>();
  const [itemEditing, setItemEditing] = useState(false);
  const [catalogueFilter, setCatalogueFilter] = useState(emptyCatalogueFilter);
  const [catalogueQuery, setCatalogueQuery] = useState("");
  const [movementQuery, setMovementQuery] = useState("");
  const [movementType, setMovementType] = useState("");
  const [attachmentView, setAttachmentView] = useState<{ record: AttachmentRecord; pending?: PendingAttachment }>();
  const pending = useRef<{ input: string; id: string } | undefined>(undefined);
  const occupied = useRef(false);

  const expireSession = useCallback(() => {
    setAccount(undefined);
    setData(undefined);
    setView("dashboard");
    setInSettings(false);
    setCreateUser(false);
    setStockError("");
    setPreview(false);
    setCatalogueFilter(emptyCatalogueFilter);
    setCatalogueQuery("");
    setClearanceEmployee(undefined);
    setItemDetail(undefined);
    setItemEditing(false);
    setAttachmentView(undefined);
    setStockItem(undefined);
    pending.current = undefined;
  }, []);

  function failure(error: unknown) {
    if (error instanceof RequestError && error.status === 401) expireSession();
    setError(error instanceof Error ? error.message : "The shared service is unavailable.");
  }

  async function readData(user: Session, page = 1, filters = catalogueFilter) {
    const query = new URLSearchParams({ page: String(page) });
    if (filters.main) query.set("main", filters.main);
    if (filters.sub) query.set("sub", filters.sub);
    if (filters.search) query.set("search", filters.search);
    if (filters.kind) query.set("kind", filters.kind);
    if (filters.lowStock) query.set("lowStock", filters.lowStock);
    if (filters.archived) query.set("archived", filters.archived);
    const canRead = user.permissions.includes("inventory.read");
    const [items, categories, movements, accounts, audit, capabilities, valuation, organization, directory] = await Promise.all([
      canRead ? request<ItemPage>("/items?" + query.toString()) : Promise.resolve({ rows: [], page: 1, hasMore: false }),
      canRead ? request<Category[]>("/categories") : Promise.resolve([]),
      canRead ? request<Movement[]>("/movements") : Promise.resolve([]),
      user.role === "super_admin" ? request<Account[]>("/accounts") : Promise.resolve([]),
      user.permissions.includes("audit.read") ? request<AuditEvent[]>("/audit") : Promise.resolve([]),
      request<{ attachments: boolean }>("/capabilities"),
      canRead ? request<SharedValue[]>("/valuation") : Promise.resolve([]),
      request<Organization>("/organization"),
      user.role === "super_admin" ? request<RoleDirectory>("/roles") : Promise.resolve(undefined),
    ]);
    return { items, categories, movements, accounts, audit, attachments: capabilities.attachments, valuation, organization, directory };
  }

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      try {
        const user = await request<Session>("/session");
        const workspace = await readData(user);
        if (mounted) { setAccount(user); setData(workspace); }
      } catch (error) {
        if (mounted && !(error instanceof RequestError && error.status === 401)) failure(error);
      } finally {
        if (mounted) setBusy(false);
      }
    }
    void initialize();
    return () => { mounted = false; };
  }, []);

  async function run(action: () => Promise<void>) {
    if (occupied.current) return false;
    occupied.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try { await action(); return true; }
    catch (error) {
      failure(error);
      if (error instanceof RequestError && error.status === 403 && account) {
        try {
          const current = await request<Session>("/session");
          setData(await readData(current, data?.items.page));
          setAccount(current);
          if (!current.permissions.includes("inventory.read")) setAttachmentView(undefined);
        } catch (refreshError) { failure(refreshError); }
      }
      return false;
    }
    finally { occupied.current = false; setBusy(false); }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    const body = formValues(event);
    void run(async () => {
      const user = await request<Session>("/session", "POST", body);
      const workspace = await readData(user);
      setAccount(user);
      setData(workspace);
    });
  }

  async function attachOnSave(record: AttachmentRecord, candidate: FormDataEntryValue | undefined) {
    if (!(candidate instanceof File) || !candidate.size) return;
    const pending = { id: crypto.randomUUID(), file: candidate };
    try { await uploadAttachment(record, pending); }
    catch { setAttachmentView({ record, pending }); }
  }

  function createCategory(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const body = formValues(event);
    if (!account) return;
    void run(async () => {
      await request("/categories", "POST", { name: body.name, parentId: body.parentId || undefined });
      form.reset();
      setNotice("Category created.");
      setData(await readData(account, data?.items.page));
    });
  }

  function filterCatalogue(value: typeof emptyCatalogueFilter) {
    if (!account) return;
    void run(async () => {
      setData(await readData(account, 1, value));
      setCatalogueFilter(value);
    });
  }

  function createItem(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    event.preventDefault();
    if (!account) return;
    void run(async () => {
      const { body, attachment } = itemInput(form);
      const created = await request<{ id: string; name: string }>("/items", "POST", body);
      await attachOnSave({ type: "item", id: created.id, title: created.name }, attachment);
      form.reset();
      setNotice("Inventory item created.");
      setData(await readData(account, data?.items.page));
    });
  }

  function postStock(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    setStockError("");
    const { attachment, price, currency, serials, locationId, supplierReference, warrantyUntil, ...values } = formValues(event);
    if (!account) return;
    let cost: ReturnType<typeof unitCost> = {};
    try { cost = unitCost(price, currency); }
    catch (error) {
      setStockError(error instanceof Error ? error.message : "Check the unit cost and currency.");
      form.querySelector<HTMLInputElement>(price ? "[name=currency]" : "[name=price]")?.focus();
      return;
    }
    const serialNumbers = String(serials ?? "").split(/\r?\n/).map((serial) => serial.trim()).filter(Boolean);
    const body = { ...values, ...cost, quantity: Number(values.quantity),
      locationId: locationId || undefined, supplierReference: supplierReference || undefined, warrantyUntil: warrantyUntil || undefined,
      serialNumbers: serialNumbers.length ? serialNumbers : undefined };
    const input = JSON.stringify(body);
    if (pending.current?.input !== input) pending.current = { input, id: crypto.randomUUID() };
    const idempotencyKey = pending.current.id;
    void run(async () => {
      const created = await request<{ id: string }>("/movements", "POST", { ...body, idempotencyKey });
      pending.current = undefined;
      await attachOnSave({ type: "movement", id: created.id, title: String(values.reference) }, attachment);
      form.reset();
      setStockItem(undefined);
      if (serialNumbers.length) setAssetsRefresh((value) => value + 1);
      setNotice("Stock movement posted.");
      setData(await readData(account, data?.items.page));
    });
  }

  function openItem(id: string) {
    void run(async () => {
      setItemDetail(await request<ItemDetail>("/items/" + id));
      setItemEditing(false);
    });
  }

  function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!account || !itemDetail) return;
    void run(async () => {
      const { body, attachment } = itemInput(form);
      await request("/items/" + itemDetail.id, "PATCH", { ...body, revision: itemDetail.revision });
      await attachOnSave({ type: "item", id: itemDetail.id, title: String(body.name) }, attachment);
      setItemEditing(false);
      setItemDetail(await request<ItemDetail>("/items/" + itemDetail.id));
      setData(await readData(account, data?.items.page));
      setNotice("Item details saved.");
    });
  }

  function archiveItem() {
    if (!account || !itemDetail) return;
    void run(async () => {
      const archived = !itemDetail.archivedAt;
      await request("/items/" + itemDetail.id + "/archive", "PATCH", { archived, revision: itemDetail.revision });
      setItemDetail(await request<ItemDetail>("/items/" + itemDetail.id));
      setData(await readData(account, data?.items.page));
      setNotice(archived ? "Item archived." : "Item restored.");
    });
  }

  function renameCategory(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const { categoryId, name } = formValues(event);
    if (!account) return;
    void run(async () => {
      await request("/categories/" + categoryId, "PATCH", { name });
      form.reset();
      setData(await readData(account, data?.items.page));
      setNotice("Category renamed.");
    });
  }

  function changeRole(event: FormEvent<HTMLFormElement>, id: string) {
    const body = formValues(event);
    if (!account) return;
    void run(async () => {
      await request("/accounts/" + id + "/role", "PATCH", body);
      setNotice("Account role updated.");
      setData(await readData(account, data?.items.page));
    });
  }

  function saveSettings(path: string, method: "POST" | "PATCH", body: object, message: string) {
    if (!account) return Promise.resolve(false);
    return run(async () => {
      await request(path, method, body);
      const updated = await request<Session>("/session");
      setData(await readData(updated, data?.items.page));
      setAccount(updated);
      setNotice(message);
    });
  }

  const serialReceipt = stockKind === "receipt" && stockItem?.serialized;
  const movements = data?.movements.filter((movement) => (!movementType || movement.action === movementType)
    && matchesQuery(movementQuery, movement.item, movement.code, movement.reference, movement.notes ?? "", movement.postingDate, movementLabels[movement.action])) ?? [];
  const canRead = account?.permissions.includes("inventory.read");
  const canEditCatalogue = account?.permissions.includes("catalogue.write");
  function refreshPostedInventory() {
    if (!account) return;
    setAssetsRefresh((value) => value + 1);
    void run(async () => setData(await readData(account, data?.items.page)));
  }

  const canReadProcurement = account?.permissions.includes("procurement.read");
  const canPostStock = account?.permissions.includes("stock.post");
  const canManageLifecycle = account?.permissions.includes("lifecycle.manage");
  const canUpload = account?.permissions.includes("attachment.write");
  const canReadHandovers = account?.permissions.includes("assignment.read");
  const canPostHandovers = account?.permissions.includes("assignment.manage");

  const categoryView = view === "categories" || view === "subcategories";
  const stockPage = view === "inward" || view === "issue";
  const canReadEmployees = account?.permissions.includes("employee.read");
  const canManageEmployees = account?.permissions.includes("employee.manage");
  const feedback = <>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        {notice && <p key={notice} role="status" className="motion-safe:animate-confirm rounded-lg bg-success-bg p-3 text-sm text-success">{notice}</p>}

  </>;
  function navigate(next: Screen, settings = next === "settings", create = false) {
    setStockError("");
    setInSettings(settings);
    setCreateUser(create);
    setView(next);
    setPreview(false);
    setError(""); setNotice("");
    setClearanceEmployee(undefined);
    setStockItem(undefined);
    setMovementType(next === "issue" ? "consumable_issue" : next === "inward" ? "receipt" : "");
    setMovementQuery("");
    window.scrollTo(0, 0);
  }
  return (
    <>
      {!account ? <main className="grid min-h-dvh grid-cols-[minmax(0,26rem)] content-center justify-center gap-5 bg-navy-deep px-5 py-7">
        <Image src={signInLogo} alt="XyricSphere" className="mx-auto h-auto w-48" sizes="192px" />
        {feedback}
          <form onSubmit={signIn} className={card + " grid max-w-md gap-4 p-5"}>
            <h2 className="text-lg font-bold">Sign in</h2>
            <Field label="Work email"><input className={fieldClass} type="email" name="email" autoComplete="username" maxLength={254} required /></Field>
            <Field label="Password"><input className={fieldClass} type="password" name="password" autoComplete="current-password" maxLength={128} required /></Field>
            <button className={primary} disabled={busy}>{busy ? "Checking workspace…" : "Sign in"}</button>
          </form>

        <Link href="/" className="justify-self-center text-sm font-semibold text-sidebar-text hover:text-white hover:underline">Demo workspace</Link>
      </main> : data && <SharedShell user={account} view={view} inSettings={inSettings} preview={preview} navigate={navigate} busy={busy}
        onExpired={expireSession} openItem={openItem} signOut={() => void run(async () => {
          await request("/session", "DELETE", {});
          expireSession();
        })}>
        {feedback}
        {view === "dashboard" && <>
          {canRead && <SharedValuation categories={data.categories} rows={data.valuation} />}
          <section className={card + " flex flex-wrap items-center gap-3 p-5"} aria-label="Quick access">
            {canRead && <button className={secondary} onClick={() => navigate("inventory")}>View inventory</button>}
            {canPostStock && <button className={primary} onClick={() => navigate("inward")}>Receive stock</button>}
            {canRead && <button className={secondary} onClick={() => navigate("reports")}>Open shared reports</button>}
            <button className={secondary} onClick={() => navigate("settings")}>Workspace settings</button>
          </section>
        </>}
        {view === "settings" && <OrganizationSettings organization={data.organization} editable={account.permissions.includes("organization.manage")} busy={busy} save={saveSettings} />}
        {view === "users" && data.directory && <section className={card + " p-5"}>
          <h2 className="mb-3 text-lg font-bold">User accounts</h2>
          <details open={createUser} onToggle={(event) => setCreateUser(event.currentTarget.open)} className="mb-3 rounded-xl border border-line p-4">
            <summary className="cursor-pointer font-bold text-brand">Create user</summary>
            <form aria-label="Create user" className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={async (event) => {
              const form = event.currentTarget;
              const body = formValues(event);
              if (await saveSettings("/accounts", "POST", body, "User created.")) form.reset();
            }}>
              <Field label="Display name"><input autoFocus={createUser} className={fieldClass} name="displayName" maxLength={100} required /></Field>
              <Field label="User email"><input className={fieldClass} name="email" type="email" maxLength={254} autoComplete="off" required /></Field>
              <Field label="User role"><select className={fieldClass} name="role" defaultValue="viewer">
                {data.directory.roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
              </select></Field>
              <Field label="Initial password"><input className={fieldClass} name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required /></Field>
              <p className="text-xs text-muted sm:col-span-2">Use at least 15 characters. Share the password privately with the user.</p>
              <footer className={formFooter + " sm:col-span-2"}>
                <button type="button" className={secondary} disabled={busy} onClick={(event) => {
                  event.currentTarget.form?.reset();
                  setCreateUser(false);
                  setError("");
                }}>Cancel</button>
                <button className={primary} disabled={busy}>Create user</button>
              </footer>
            </form>
          </details>
          <ul className="divide-y divide-line">
            {data.accounts.map((user) => <li className="py-3" key={user.id}>
              <form className="flex flex-wrap items-center justify-between gap-2" onSubmit={(event) => changeRole(event, user.id)}>
                <div className="min-w-0 wrap-break-word"><p className="text-sm font-semibold">{user.displayName}</p><p className="text-xs wrap-break-word text-muted">{user.email}</p></div>
                {user.id === account.id ? <Badge>{account.roleName}</Badge> : <div className="flex min-w-0 items-center gap-2">
                  <select aria-label={"Role for " + user.displayName} name="role" className={fieldClass} defaultValue={user.role} key={user.role}>
                    {data.directory?.roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
                  </select>
                  <button className={secondary + " shrink-0"} disabled={busy}>Save role</button>
                </div>}
              </form>
            </li>)}
          </ul>
        </section>}
        {view === "audit" && account.permissions.includes("audit.read") && <section className={card + " overflow-hidden"}>
          <h2 className="p-5 text-lg font-bold">Server audit history</h2>
          <Table name="Server audit history" headers={["Action", "Actor", "Time"]}
            rows={data.audit.map((event) => [event.action, event.actor, new Date(event.createdAt).toLocaleString()])} />
        </section>}
        {view === "roles" && data.directory && <RolePermissions directory={data.directory} busy={busy} save={saveSettings} />}
        {canReadEmployees && (view === "employees" || view === "departments" || view === "designations") &&
          <EmployeeDirectory key={view} initialTab={view} canManage={Boolean(canManageEmployees)} onExpired={expireSession}
            onClearance={canReadHandovers ? (id) => { navigate("assign"); setClearanceEmployee(id); } : undefined} />}
        {canReadHandovers && (view === "assign" || view === "return") &&
          <Handovers key={clearanceEmployee ?? view} initialEmployee={clearanceEmployee} initialPanel={view === "return" ? "returns" : "handovers"}
            editable={Boolean(canPostHandovers)} consumables={Boolean(canPostStock)} photos={data.attachments}
            onExpired={expireSession} onAttachment={(record) => setAttachmentView({ record })} attachOnSave={attachOnSave} onStockChanged={refreshPostedInventory} />}
        {canReadProcurement && (view === "suppliers" || view === "procurement") &&
          <Procurement key={view} initialTab={view === "suppliers" ? "suppliers" : undefined} manageable={account.permissions.includes("procurement.manage")}
            approvable={account.permissions.includes("procurement.approve")} receivable={Boolean(canPostStock)}
            photos={data.attachments} locations={data.organization.locations} onExpired={expireSession}
            onAttachment={(record) => setAttachmentView({ record })} attachOnSave={attachOnSave} onStockChanged={refreshPostedInventory} />}
            {canRead && (view === "assets" || view === "maintenance") && <AssetDirectory key={view} maintenance={view === "maintenance"} locations={data.organization.locations} refresh={assetsRefresh} editable={Boolean(canEditCatalogue)}
              manageLifecycle={Boolean(canManageLifecycle)} depreciation={account.permissions.includes("lifecycle.depreciation")}
              photos={data.attachments} onAttachment={(record) => setAttachmentView({ record })} onExpired={expireSession}
              attachOnSave={attachOnSave} onStockChanged={refreshPostedInventory} />}

        {canRead && view === "reports" && <SharedReports categories={data.categories} onPreview={setPreview} onExpired={expireSession} />}
        {canRead && categoryView && <>
          <section className={card + " grid gap-2 p-5"} aria-label="Category hierarchy">
            {mainCategories(data.categories).map((main) => {
              const children = data.categories.filter((entry) => entry.parentId === main.id);
              return <details key={main.id} className="rounded-xl border border-line px-4 py-3" open={view === "subcategories"}>
                <summary className="cursor-pointer font-bold">{main.name} <span className="text-xs font-medium text-muted">({children.length})</span></summary>
                <ul className="mt-3 grid gap-1 border-l border-line pl-4 text-sm">{children.map((entry) => <li key={entry.id}>{entry.name}</li>)}</ul>
                {!children.length && <p className="mt-2 text-sm text-muted">No subcategories yet.</p>}
              </details>;
            })}
            {!mainCategories(data.categories).length && <Empty>No main categories yet.</Empty>}
          </section>
            {canEditCatalogue && <details key={view} open className={card + " p-4"}>
              <summary className="cursor-pointer font-semibold">Manage main categories and subcategories</summary>
              <form onSubmit={createCategory} aria-label="Add category" className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Field label="Category name"><input name="name" className={fieldClass} maxLength={90} required /></Field>
                {view === "subcategories" && <Field label="Parent category"><select name="parentId" className={fieldClass} required defaultValue="">
                  <option value="">Select a main category</option>
                  {mainCategories(data.categories).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select></Field>}
                <button className={primary} disabled={busy}>Save category</button>
              </form>
              <form onSubmit={renameCategory} aria-label="Rename category" className="mt-3 grid items-end gap-3 border-t border-line pt-3 sm:grid-cols-[1fr_1fr_auto]">
                <Field label="Category to rename"><select name="categoryId" className={fieldClass} defaultValue="" required>
                  <option value="">Choose a category</option>
                  {data.categories.filter((category) => Boolean(category.parentId) === (view === "subcategories")).map((category) => {
                    const path = categoryPath(data.categories, category.id);
                    return <option key={category.id} value={category.id}>{[path.main?.name, path.sub?.name].filter(Boolean).join(" / ")}</option>;
                  })}
                </select></Field>
                <Field label="New category name"><input className={fieldClass} name="name" maxLength={90} required /></Field>
                <button className={secondary} disabled={busy}>Rename category</button>
              </form>
            </details>}

        </>}
        {canRead && view === "inventory" && <>
          {canEditCatalogue && <details className={card + " p-5"}><summary className="cursor-pointer font-bold text-brand">New inventory item</summary>
                <form onSubmit={createItem} aria-labelledby="create-catalogue-item" className="mt-4 grid content-start gap-3">
                  <h2 id="create-catalogue-item" className="text-lg font-extrabold tracking-tight">Add catalogue item</h2>
                  <InventoryItemFields categories={data.categories} locations={data.organization.locations} photo={Boolean(data.attachments && canUpload)} />
                  <button className={primary} disabled={busy}>Add item</button>
                </form>
          </details>}
            <section className={card + " overflow-hidden"} aria-labelledby="live-catalogue">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5">
                <h2 className="text-lg font-bold" id="live-catalogue">Catalogue</h2>
                <div className="flex items-center gap-2">
                  <button className={secondary} disabled={busy || data.items.page <= 1} onClick={() => void run(async () => setData(await readData(account, data.items.page - 1)))}>Previous</button>
                  <span className="text-xs text-muted">Page {data.items.page}</span>
                  <button className={secondary} disabled={busy || !data.items.hasMore} onClick={() => void run(async () => setData(await readData(account, data.items.page + 1)))}>Next</button>
                </div>
              </div>
              <div className="border-t border-line bg-canvas/45">
                <FilterToolbar search={
                  <form className="flex w-full items-center gap-2 sm:max-w-sm" onSubmit={(event) => {
                    event.preventDefault();
                    filterCatalogue({ ...catalogueFilter, search: catalogueQuery.trim().slice(0, 120) });
                  }}>
                    <SearchField label="Search shared catalogue" value={catalogueQuery} onChange={setCatalogueQuery} placeholder="Search item, code, or category" />
                    <button className={secondary} disabled={busy}>Search</button>
                  </form>
                }
                  summary={data.items.rows.length + " items on this page"}
                  onReset={catalogueQuery.trim() || Object.values(catalogueFilter).some(Boolean) ? () => { setCatalogueQuery(""); filterCatalogue(emptyCatalogueFilter); } : undefined}
                  filters={<>
                    <CategoryFields categories={data.categories} main={catalogueFilter.main} sub={catalogueFilter.sub}
                      onMain={(id) => filterCatalogue({ ...catalogueFilter, main: id, sub: "" })} onSub={(id) => filterCatalogue({ ...catalogueFilter, sub: id })} />
                    <Field label="Stock level"><select className={fieldClass} disabled={busy} value={catalogueFilter.lowStock}
                      onChange={(event) => filterCatalogue({ ...catalogueFilter, lowStock: event.target.value })}>
                      <option value="">All stock levels</option><option value="true">Low stock only</option>
                    </select></Field>
                    <Field label="Catalogue view"><select className={fieldClass} value={catalogueFilter.archived}
                      onChange={(event) => filterCatalogue({ ...catalogueFilter, archived: event.target.value })}>
                      <option value="">Current items</option><option value="true">Archived items</option>
                    </select></Field>
                    <Field label="Tracking type">
                      <select className={fieldClass} disabled={busy} value={catalogueFilter.kind} onChange={(event) => filterCatalogue({ ...catalogueFilter, kind: event.target.value })}>
                        <option value="">All tracking types</option><option value="fixed_asset">Fixed asset</option><option value="consumable">Consumable</option>
                      </select>
                    </Field>
                  </>}
                />
              </div>
              <Table name="Shared catalogue" empty={Object.values(catalogueFilter).some(Boolean) ? "No catalogue items match your filters." : "No catalogue items yet."} headers={["Code", "Item", "Main category", "Subcategory", "Tracking", "Available", "Stock value", ...(data.attachments ? ["Files"] : [])]}
                rows={data.items.rows.map((item) => {
                  const { main, sub } = categoryPath(data.categories, item.categoryId);
                  return [item.code, <button key="item" className="text-left font-bold text-brand hover:underline" disabled={busy} onClick={() => openItem(item.id)}>{item.name}</button>,
                    main?.name ?? item.category, sub?.name ?? "None", item.kind === "consumable" ? "Consumable" : item.serialized ? "Serialized" : "Fixed asset",
                    item.minimumStock > 0 && item.available <= item.minimumStock ? <span key="low-stock" className="flex flex-wrap items-center gap-2">{item.available}<Badge tone="amber">Low stock</Badge></span> : item.available,
                    item.unitCostMinor != null && item.currency ? moneyLabel(BigInt(item.unitCostMinor) * BigInt(item.available), item.currency) : "Unpriced",
                  ...(data.attachments ? [<button key="attachments" className={secondary} aria-label={"Attachments for " + item.name}
                    onClick={() => setAttachmentView({ record: { type: "item", id: item.id, title: item.name } })}>Attachments</button>] : [])];
                })} />
            </section>

        </>}
        {canPostStock && stockPage && <form onSubmit={postStock} aria-labelledby="post-shared-stock" key={view} className={card + " grid content-start gap-5 px-5 pt-5"}>
          <h2 id="post-shared-stock" className="sr-only">Post stock movement</h2>
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            <legend className="mb-3 text-lg font-bold">Item and quantity</legend>
            <WorkflowPicker<Item> endpoint={view === "issue" ? "/items?kind=consumable" : "/items"} label="Inventory item"
              format={(item) => item.name + " · " + item.code} selected={stockItem} pick={setStockItem} onExpired={expireSession} />
            <input type="hidden" name="itemId" value={stockItem?.id ?? ""} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input type="hidden" name="kind" value={stockKind} />
              <Field label="Quantity"><input className={fieldClass} name="quantity" type="number" min="1" max={serialReceipt ? 100 : 100000} defaultValue="1" required /></Field>
              <Field label="Posting date"><input className={fieldClass} name="postingDate" type="date" defaultValue={dateKey()} required /></Field>
              <div className="sm:col-span-2 lg:col-span-1"><Field label="Reference"><input className={fieldClass} name="reference" maxLength={100} required /></Field></div>
            </div>
            {serialReceipt && <Field label="Serial numbers"><textarea name="serials" className={fieldClass} rows={4} required placeholder="One serial number per received unit" /></Field>}
          </fieldset>
          {stockKind === "receipt" && <fieldset disabled={busy} className="grid min-w-0 gap-3 border-t border-line pt-4 sm:grid-cols-2" onChange={() => setStockError("")}>
            <legend className="pr-3 font-bold">Supplier and cost</legend>
            <Field label="Receipt unit cost"><input className={fieldClass} type="number" name="price" min="0" max="99999999.99" step="0.01" /></Field>
            <Field label="Receipt currency"><input className={fieldClass} name="currency" maxLength={3} placeholder="e.g. PKR" /></Field>
            {stockError && <p role="alert" className="text-sm text-danger sm:col-span-2">{stockError}</p>}
            <StorageLocationField locations={data.organization.locations} label="Receipt location" />
            <Field label="Supplier reference"><input className={fieldClass} name="supplierReference" maxLength={100} /></Field>
            {serialReceipt && <Field label="Warranty expiry"><input className={fieldClass} name="warrantyUntil" type="date" /></Field>}
          </fieldset>}
          <fieldset disabled={busy} className="grid min-w-0 gap-3 border-t border-line pt-4">
            <legend className="pr-3 font-bold">{data.attachments && canUpload ? "Photos and notes" : "Notes"}</legend>
            <Field label="Movement notes"><textarea name="notes" className={fieldClass} rows={2} maxLength={1000} /></Field>
            {data.attachments && canUpload && <EntryAttachment label="Stock photo or PDF" />}
          </fieldset>
          <footer className={formFooter}>
            <button type="button" className={secondary} disabled={busy} onClick={() => navigate("dashboard")}>Cancel</button>
            <button className={primary} disabled={busy || !stockItem}>{busy ? "Posting…" : "Post movement"}</button>
          </footer>
        </form>}
        {canRead && (stockPage || view === "dashboard") && (
          <section className={card + " overflow-hidden"}>
              <h2 className="px-5 pt-5 text-lg font-extrabold tracking-tight">Recent stock movements</h2>
              <FilterToolbar search={<SearchField label="Search recent movements" placeholder="Search item, reference or notes" value={movementQuery} onChange={setMovementQuery} />}
                summary={movements.length + " of " + data.movements.length + " movements"}
                onReset={movementQuery.trim() || movementType ? () => { setMovementQuery(""); setMovementType(""); } : undefined}
                filters={<Field label="Movement type">
                  <select value={movementType} className={fieldClass} onChange={(event) => setMovementType(event.target.value)}>
                    <option value="">All movements</option>{Object.entries(movementLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Field>} />
              <Table name="Recent stock movements" empty={movementQuery || movementType ? "No movements match your filters." : "No recent stock movements."} headers={["Item", "Movement", "Quantity", "Date", "Reference", ...(data.attachments ? ["Files"] : [])]}
                rows={movements.map((movement) => [movement.item, movementLabels[movement.action] ?? movement.action, movement.quantity, movement.postingDate, <div key="reference" className="min-w-32 wrap-break-word">{movement.reference}{movement.notes && <p className="mt-1 text-muted whitespace-pre-wrap">{movement.notes}</p>}</div>,
                  ...(data.attachments ? [movement.workflowEvidence ? "See source record" : <button key="attachments" className={secondary} aria-label={"Attachments for " + movement.reference}
                    onClick={() => setAttachmentView({ record: { type: "movement", id: movement.id, title: movement.reference } })}>Attachments</button>] : [])])} />
            </section>
        )}
      </SharedShell>}
      {itemDetail && account && data && (
        <Dialog title={itemDetail.name} description={itemDetail.code} onClose={() => { if (!busy) { setItemDetail(undefined); setItemEditing(false); setError(""); } }}>
          {error && <p className="mb-3 text-sm text-danger" role="alert">{error}</p>}
          {notice && <p className="mb-3 text-sm text-success" role="status">{notice}</p>}
          {itemEditing ? <form onSubmit={saveItem} className="grid gap-3">
            <InventoryItemFields key={itemDetail.revision} record={itemDetail} categories={data.categories} locations={data.organization.locations} photo={Boolean(data.attachments && canUpload)} />
            <div className="flex flex-wrap gap-2">
              <button className={primary} disabled={busy}>Save item details</button>
              <button type="button" className={secondary} disabled={busy} onClick={() => setItemEditing(false)}>Cancel</button>
            </div>
          </form> : <div className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              <Badge>{itemDetail.kind === "consumable" ? "Consumable" : itemDetail.serialized ? "Serialized fixed asset" : "Fixed asset by quantity"}</Badge>
              {itemDetail.archivedAt && <Badge tone="neutral">Archived</Badge>}
            </div>
            <dl className="grid gap-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
              {[["Available", itemDetail.available], ["Total held", itemDetail.held], ["Minimum stock", itemDetail.minimumStock], ["SKU", itemDetail.sku],
                ["Unit of measurement", itemDetail.unit], ["Brand", itemDetail.brand], ["Model", itemDetail.model],
                ["Storage location", itemDetail.location], ["Description", itemDetail.description]].map(([label, value]) =>
                <div key={label}><dt className="font-semibold text-muted">{label}</dt><dd className="mt-1 wrap-break-word">{value ?? "—"}</dd></div>)}
            </dl>
            <div className="flex flex-wrap gap-2">
              {canEditCatalogue && !itemDetail.archivedAt && <button type="button" className={primary} disabled={busy} onClick={() => { setNotice(""); setItemEditing(true); }}>Edit item</button>}
              {canEditCatalogue && <button type="button" className={secondary} disabled={busy || (!itemDetail.archivedAt && itemDetail.held !== 0)}
                onClick={archiveItem}>{itemDetail.archivedAt ? "Restore item" : "Archive item"}</button>}
              {data.attachments && <button type="button" className={secondary} onClick={() => setAttachmentView({ record: { type: "item", id: itemDetail.id, title: itemDetail.name } })}>Item photos</button>}
            </div>
          </div>}
        </Dialog>
      )}
      {attachmentView && account && (
        <SharedAttachments key={attachmentView.record.id} target={attachmentView.record} initial={attachmentView.pending}
          canUpload={Boolean(attachmentView.record.type === "goods_receipt" ? canReadProcurement && canPostStock :
            attachmentView.record.type === "lifecycle_event" ? canManageLifecycle :
            attachmentView.record.type === "handover" || attachmentView.record.type === "return" ? canPostHandovers : canUpload)} onClose={() => setAttachmentView(undefined)} />
      )}
    </>
  );
}

function Table({ name, headers, rows, empty = "No records yet." }: { name: string; headers: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table aria-label={name} className="w-full text-left text-sm">
        <thead className="bg-canvas text-[11px] font-bold tracking-wide text-muted uppercase"><tr>{headers.map((label) => <th key={label} scope="col" className="px-4 py-3 whitespace-nowrap">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column} className="px-4 py-3">{value}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
