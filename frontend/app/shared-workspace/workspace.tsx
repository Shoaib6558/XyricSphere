"use client";

import { Plus } from "lucide-react";
import { MasterData } from "./settings-menu";
import { DataTable } from "./data-table";
import { MovementChart } from "./movement-chart";
import { SignIn } from "./sign-in/SignIn";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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
import { SharedShell, type Screen } from "./shell";
import { WorkflowPicker } from "./workflow-fields";
import { SharedReports } from "./reports";
import { Procurement } from "./procurement";
import { CreateProductDialog, InventoryItemFields, itemInput, StorageLocationField, unitCost, type CatalogueItem, type InventoryCategory, type ItemDetail } from "./inventory-fields";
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
  const [initialFilter, setInitialFilter] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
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
  const [creatingItem, setCreatingItem] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [createdItemId, setCreatedItemId] = useState("");
  const [itemDetail, setItemDetail] = useState<ItemDetail>();
  const [itemEditing, setItemEditing] = useState(false);
  const [catalogueFilter, setCatalogueFilter] = useState(emptyCatalogueFilter);
  const [catalogueQuery, setCatalogueQuery] = useState("");
  const [movementQuery, setMovementQuery] = useState("");
  const [movementFrom, setMovementFrom] = useState("");
  const [movementThrough, setMovementThrough] = useState("");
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
    setCreatingItem(false);
    setCreatedItemId("");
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

  function readCatalogue(page: number, filters: typeof emptyCatalogueFilter) {
    const query = new URLSearchParams({ page: String(page) });
    if (filters.main) query.set("main", filters.main);
    if (filters.sub) query.set("sub", filters.sub);
    if (filters.search) query.set("search", filters.search);
    if (filters.kind) query.set("kind", filters.kind);
    if (filters.lowStock) query.set("lowStock", filters.lowStock);
    if (filters.archived) query.set("archived", filters.archived);
    return request<ItemPage>("/items?" + query.toString());
  }

  async function readData(user: Session, page = 1, filters = catalogueFilter) {
    const canRead = user.permissions.includes("inventory.read");
    const [items, categories, movements, accounts, audit, capabilities, valuation, organization, directory] = await Promise.all([
      canRead ? readCatalogue(page, filters) : Promise.resolve({ rows: [], page: 1, hasMore: false }),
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

  function signIn(body: { email: string; password: string }) {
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

  function filterCatalogue(value: typeof emptyCatalogueFilter, page = 1) {
    if (!account) return;
    void run(async () => {
      setCatalogueLoading(true);
      try {
        const items = await readCatalogue(page, value);
        setData((current) => current && { ...current, items });
        setCatalogueFilter(value);
      } finally {
        setCatalogueLoading(false);
      }
    });
  }

  function closeCreateItem() {
    setCreatingItem(false);
    setError("");
  }

  function createItem(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    event.preventDefault();
    if (!account || !data) return;
    void run(async () => {
      const { body, attachment } = itemInput(form);
      const created = await request<{ id: string; code: string; name: string }>("/items", "POST", body);
      // The write is committed. Never offer a second POST if a follow-up request fails.
      setCreatingItem(false);
      setNotice("Product created. " + created.code + " · " + created.name);
      setCreatedItemId(created.id);
      setCatalogueLoading(true);
      try {
        await attachOnSave({ type: "item", id: created.id, title: created.name }, attachment);
        let filters = emptyCatalogueFilter;
        let items = await readCatalogue(1, filters);
        if (!items.rows.some((row) => row.id === created.id)) {
          filters = { ...emptyCatalogueFilter, search: created.code };
          items = await readCatalogue(1, filters);
        }
        setCatalogueFilter(filters);
        setCatalogueQuery(filters.search);
        setData((current) => current && { ...current, items });
      } catch (reason) {
        if (reason instanceof RequestError && reason.status === 401) throw reason;
        setError("The product was saved, but the list could not be refreshed. Search for " + created.code + " to retry.");
      } finally {
        setCatalogueLoading(false);
      }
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
    const form = event.currentTarget;
    const body = formValues(event);
    if (!account) return;
    void run(async () => {
      await request("/accounts/" + id + "/role", "PATCH", body);
      delete form.dataset.dirty;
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
    && (!movementFrom || movement.postingDate >= movementFrom) && (!movementThrough || movement.postingDate <= movementThrough)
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
        {notice && <div key={notice} role="status" className="motion-safe:animate-confirm flex items-center justify-between gap-3 rounded-lg border border-success/15 bg-success-bg px-4 py-3 text-sm font-semibold text-success">
          <span>{notice}</span><button type="button" className="shrink-0 text-xs underline" onClick={() => setNotice("")}>Dismiss</button>
        </div>}

  </>;
  useEffect(() => {
    if (!account) return;
    function dirty(event: Event) {
      if (!(event.target instanceof HTMLElement)) return;
      const form = event.target.closest("form");
      if (!form) return;
      if (event.type === "reset") delete form.dataset.dirty;
      else if (!(event.target instanceof HTMLInputElement && event.target.type === "search")) form.dataset.dirty = "";
    }
    function beforeUnload(event: BeforeUnloadEvent) {
      if (document.querySelector("form[data-dirty]")) event.preventDefault();
    }
    document.addEventListener("input", dirty, true);
    document.addEventListener("change", dirty, true);
    document.addEventListener("reset", dirty, true);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      document.removeEventListener("input", dirty, true);
      document.removeEventListener("change", dirty, true);
      document.removeEventListener("reset", dirty, true);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [account]);

  function jump(next: Screen, filter = "") {
    if (!navigate(next, false, false, filter)) return;
    if (next === "inventory") {
      setCatalogueQuery("");
      filterCatalogue({ ...emptyCatalogueFilter, lowStock: filter === "low" ? "true" : "", kind: filter === "fixed_asset" ? filter : "" });
    }
  }

  function navigate(next: Screen, settings = next === "settings", create = false, filter = "") {
    if (document.querySelector("form[data-dirty]") && !window.confirm("Discard unsaved changes?")) return false;
    setInitialFilter(filter);
    setCategoryQuery("");
    setUserQuery("");
    setAuditQuery("");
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
    setMovementFrom("");
    setMovementThrough("");
    window.scrollTo(0, 0);
    return true;
  }
  return (
    <>
      {!account ? <SignIn busy={busy} error={error} onSignIn={signIn} /> : data && <SharedShell user={account} valuation={data.valuation} jump={jump} view={view} inSettings={inSettings} preview={preview} navigate={navigate} busy={busy}
        onExpired={expireSession} openItem={openItem} signOut={() => void run(async () => {
          await request("/session", "DELETE", {});
          expireSession();
        })}>
        {!creatingItem && feedback}
        {view === "dashboard" && <>
          {canRead && <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <MovementChart movements={data.movements} />
            <SharedValuation categories={data.categories} rows={data.valuation} />
          </div>}
          <section className="flex flex-wrap items-center gap-2" aria-label="Quick access">
            {canRead && <button className={secondary} onClick={() => navigate("inventory")}>View inventory</button>}
            {canPostStock && <button className={primary} onClick={() => navigate("inward")}>Receive stock</button>}
            {canRead && <button className={secondary} onClick={() => navigate("reports")}>Open shared reports</button>}
            <button className={secondary} onClick={() => navigate("settings")}>Workspace settings</button>
          </section>
        </>}
        {view === "master" && <MasterData permissions={account.permissions} select={(next) => navigate(next, true)} />}
        {view === "settings" && <OrganizationSettings organization={data.organization} editable={account.permissions.includes("organization.manage")} busy={busy} save={saveSettings} />}
        {view === "users" && data.directory && <section className={card + " p-5"}>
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
          <div className="mb-4"><SearchField label="Search user accounts" value={userQuery} onChange={setUserQuery} /></div>
          {!data.accounts.some((user) => matchesQuery(userQuery, user.displayName, user.email, user.role)) && <Empty>No matching accounts.</Empty>}
          <ul className="divide-y divide-line">
            {data.accounts.filter((user) => matchesQuery(userQuery, user.displayName, user.email, user.role)).map((user) => <li className="py-3" key={user.id}>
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
          <div className="p-5"><SearchField label="Search audit history" value={auditQuery} onChange={setAuditQuery} /></div>
          <DataTable name="Server audit history" rowKey={(event) => event.id}
            rows={data.audit.filter((event) => matchesQuery(auditQuery, event.action, event.actor, event.createdAt))}
            columns={[
              { label: "Action", value: (event) => event.action.replaceAll(".", " ") },
              { label: "Actor", value: (event) => event.actor },
              { label: "Time", value: (event) => event.createdAt, cell: (event) => new Date(event.createdAt).toLocaleString() },
            ]} />
        </section>}
        {view === "roles" && data.directory && <RolePermissions directory={data.directory} busy={busy} save={saveSettings} />}
        {canReadEmployees && (view === "employees" || view === "departments" || view === "designations") &&
          <EmployeeDirectory key={view + initialFilter} initialStatus={initialFilter} initialTab={view} canManage={Boolean(canManageEmployees)} onExpired={expireSession}
            onClearance={canReadHandovers ? (id) => { navigate("assign"); setClearanceEmployee(id); } : undefined} />}
        {canReadHandovers && (view === "assign" || view === "return") &&
          <Handovers key={clearanceEmployee ?? view + initialFilter} initialSearch={initialFilter} initialEmployee={clearanceEmployee} initialPanel={view === "return" ? "returns" : "handovers"}
            editable={Boolean(canPostHandovers)} consumables={Boolean(canPostStock)} photos={data.attachments}
            onExpired={expireSession} onAttachment={(record) => setAttachmentView({ record })} attachOnSave={attachOnSave} onStockChanged={refreshPostedInventory} />}
        {canReadProcurement && (view === "suppliers" || view === "procurement") &&
          <Procurement key={view + initialFilter} initialStatus={initialFilter} initialTab={view === "suppliers" ? "suppliers" : undefined} manageable={account.permissions.includes("procurement.manage")}
            approvable={account.permissions.includes("procurement.approve")} receivable={Boolean(canPostStock)}
            photos={data.attachments} locations={data.organization.locations} onExpired={expireSession}
            onAttachment={(record) => setAttachmentView({ record })} attachOnSave={attachOnSave} onStockChanged={refreshPostedInventory} />}
            {canRead && (view === "assets" || view === "maintenance") && <AssetDirectory key={view + initialFilter} initialFilter={initialFilter} maintenance={view === "maintenance"} locations={data.organization.locations} refresh={assetsRefresh} editable={Boolean(canEditCatalogue)}
              manageLifecycle={Boolean(canManageLifecycle)} depreciation={account.permissions.includes("lifecycle.depreciation")}
              photos={data.attachments} onAttachment={(record) => setAttachmentView({ record })} onExpired={expireSession}
              attachOnSave={attachOnSave} onStockChanged={refreshPostedInventory} />}

        {canRead && view === "reports" && <SharedReports categories={data.categories} onPreview={setPreview} onExpired={expireSession} />}
        {canRead && categoryView && <>
          <section className={card + " grid gap-2 p-5"} aria-label="Category hierarchy">
            <SearchField label="Search categories" value={categoryQuery} onChange={setCategoryQuery} />
            {mainCategories(data.categories).map((main) => {
              const children = data.categories.filter((entry) => entry.parentId === main.id);
              if (!matchesQuery(categoryQuery, main.name) && !children.some((child) => matchesQuery(categoryQuery, child.name))) return null;
              return <details key={main.id} className="rounded-lg border border-line px-4 py-3" open={view === "subcategories" || Boolean(categoryQuery.trim())}>
                <summary className="cursor-pointer text-sm font-bold wrap-break-word">{main.name} <span className="text-xs font-medium text-muted">({children.length})</span></summary>
                <ul className="mt-3 grid gap-1 border-l border-line pl-4 text-sm">{children.map((entry) => <li key={entry.id} className="wrap-break-word">{entry.name}</li>)}</ul>
                {!children.length && <p className="mt-2 text-sm text-muted">No subcategories yet.</p>}
              </details>;
            })}
            {!data.categories.some((entry) => matchesQuery(categoryQuery, entry.name)) &&
              <Empty>{categoryQuery ? "No categories match your search." : "No main categories yet."}</Empty>}
          </section>
            {canEditCatalogue && <details key={view} open className={card + " p-4"}>
              <summary className="cursor-pointer font-semibold">Manage main categories and subcategories</summary>
              <form onSubmit={createCategory} aria-label="Add category" className="mt-3 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <Field label="Category name"><input name="name" className={fieldClass} maxLength={90} required /></Field>
                {view === "subcategories" && <Field label="Parent category"><select name="parentId" className={fieldClass} required defaultValue="">
                  <option value="">Select a main category</option>
                  {mainCategories(data.categories).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select></Field>}
                <button className={primary} disabled={busy}>Save category</button>
              </form>
              <form onSubmit={renameCategory} aria-label="Rename category" className="mt-3 grid items-end gap-3 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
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
            <section className={card + " overflow-hidden"} aria-labelledby="live-catalogue">
              <div className="flex flex-wrap items-center justify-between gap-3 p-5">
                <h2 className="text-lg font-bold" id="live-catalogue">Products</h2>
                {canEditCatalogue && <button type="button" className={primary} disabled={busy}
                  onClick={() => { setError(""); setNotice(""); setCreatingItem(true); }}>
                  <Plus className="size-4" aria-hidden="true" /> Add new
                </button>}
              </div>
              <div className="border-t border-line bg-canvas/45">
                <FilterToolbar search={
                  <form className="flex w-full items-center gap-2 sm:max-w-sm" onSubmit={(event) => {
                    event.preventDefault();
                    filterCatalogue({ ...catalogueFilter, search: catalogueQuery.trim().slice(0, 120) });
                  }}>
                    <SearchField label="Search products" value={catalogueQuery} onChange={setCatalogueQuery} placeholder="Name, code, SKU or category" />
                    <button className={secondary} disabled={busy}>Search</button>
                  </form>
                }
                  summary={catalogueLoading ? "Loading products…" : data.items.rows.length + (data.items.rows.length === 1 ? " product" : " products") + " on this page"}
                  onReset={catalogueQuery.trim() || Object.values(catalogueFilter).some(Boolean) ? () => { setCatalogueQuery(""); filterCatalogue(emptyCatalogueFilter); } : undefined}
                  filters={<>
                    <CategoryFields categories={data.categories} main={catalogueFilter.main} sub={catalogueFilter.sub}
                      onMain={(id) => filterCatalogue({ ...catalogueFilter, main: id, sub: "" })} onSub={(id) => filterCatalogue({ ...catalogueFilter, sub: id })} />
                    <Field label="Stock level"><select className={fieldClass} disabled={busy} value={catalogueFilter.lowStock}
                      onChange={(event) => filterCatalogue({ ...catalogueFilter, lowStock: event.target.value })}>
                      <option value="">All stock levels</option><option value="true">Low stock only</option>
                    </select></Field>
                    <Field label="Catalogue view"><select className={fieldClass} disabled={busy} value={catalogueFilter.archived}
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
              <DataTable key={createdItemId} name="Products" loading={catalogueLoading} rows={data.items.rows} rowKey={(item) => item.id} customize paged
                empty={Object.values(catalogueFilter).some(Boolean) ? "No products match your filters." : "No products yet."}
                columns={[
                  { label: "Code", value: (item) => item.code },
                  { label: "Product", value: (item) => item.name, cell: (item) =>
                    <button className="text-left font-bold text-brand hover:underline" disabled={busy} onClick={() => openItem(item.id)}>{item.name}</button> },
                  { label: "SKU", value: (item) => item.sku },
                  { label: "Main category", value: (item) => categoryPath(data.categories, item.categoryId).main?.name ?? item.category },
                  { label: "Subcategory", value: (item) => categoryPath(data.categories, item.categoryId).sub?.name ?? "None" },
                  { label: "Tracking", value: (item) => item.kind === "consumable" ? "Consumable" : item.serialized ? "Serialized" : "Fixed asset" },
                  { label: "Available", numeric: true, value: (item) => item.available, cell: (item) =>
                    <span className="inline-flex items-center gap-2">{item.available} {item.unit}
                      {item.minimumStock > 0 && item.available <= item.minimumStock && <Badge tone="amber">Low stock</Badge>}
                    </span> },
                  { label: "Stock value", numeric: true, cell: (item) =>
                    item.unitCostMinor != null && item.currency ? moneyLabel(BigInt(item.unitCostMinor) * BigInt(item.available), item.currency) : "Unpriced" },
                  ...(data.attachments ? [{ label: "Files", cell: (item: Item) =>
                    <button className={secondary} aria-label={"Attachments for " + item.name}
                      onClick={() => setAttachmentView({ record: { type: "item", id: item.id, title: item.name } })}>Attachments</button> }] : []),
                ]} />
              {(data.items.page > 1 || data.items.hasMore) && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line p-4">
                <button className={secondary} disabled={busy || data.items.page <= 1} onClick={() => filterCatalogue(catalogueFilter, data.items.page - 1)}>Previous</button>
                <span className="text-xs text-muted">Page {data.items.page}</span>
                <button className={secondary} disabled={busy || !data.items.hasMore} onClick={() => filterCatalogue(catalogueFilter, data.items.page + 1)}>Next</button>
              </div>}
            </section>
        {creatingItem && canEditCatalogue && <CreateProductDialog
          categories={data.categories} locations={data.organization.locations} photo={Boolean(data.attachments && canUpload)}
          busy={busy} error={error} onSubmit={createItem} onClose={closeCreateItem} />}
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
              <h2 className="px-5 pt-5 text-lg font-bold tracking-tight">Recent stock movements</h2>
              <FilterToolbar search={<SearchField label="Search recent movements" placeholder="Search item, reference or notes" value={movementQuery} onChange={setMovementQuery} />}
                summary={movements.length + " of " + data.movements.length + (data.movements.length === 1 ? " movement" : " movements")}
                onReset={movementQuery.trim() || movementType || movementFrom || movementThrough ? () => {
                  setMovementQuery(""); setMovementType(""); setMovementFrom(""); setMovementThrough("");
                } : undefined}
                filters={<><Field label="Movement type">
                  <select value={movementType} className={fieldClass} onChange={(event) => setMovementType(event.target.value)}>
                    <option value="">All movements</option>{Object.entries(movementLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Field>
                  <Field label="From date"><input type="date" className={fieldClass} value={movementFrom} max={movementThrough || undefined}
                    onChange={(event) => setMovementFrom(event.target.value)} /></Field>
                  <Field label="Through date"><input type="date" className={fieldClass} value={movementThrough} min={movementFrom || undefined}
                    onChange={(event) => setMovementThrough(event.target.value)} /></Field>
                </>} />
              {movementThrough && movementFrom > movementThrough && <p role="alert" className="px-5 pb-3 text-sm text-danger">Choose a valid date range.</p>}
              <DataTable name="Recent stock movements" rows={movements} rowKey={(movement) => movement.id}
                empty={movementQuery || movementType ? "No movements match your filters." : "No recent stock movements."}
                columns={[
                  { label: "Item", value: (movement) => movement.item },
                  { label: "Movement", value: (movement) => movementLabels[movement.action] ?? movement.action },
                  { label: "Quantity", numeric: true, value: (movement) => movement.quantity },
                  { label: "Date", value: (movement) => movement.postingDate },
                  { label: "Reference", value: (movement) => movement.reference, cell: (movement) =>
                    <div className="min-w-32 wrap-break-word">{movement.reference}
                      {movement.notes && <p className="mt-1 text-muted whitespace-pre-wrap">{movement.notes}</p>}
                    </div> },
                  ...(data.attachments ? [{ label: "Files", cell: (movement: Movement) => movement.workflowEvidence ? "See source record" :
                    <button className={secondary} aria-label={"Attachments for " + movement.reference}
                      onClick={() => setAttachmentView({ record: { type: "movement", id: movement.id, title: movement.reference } })}>Attachments</button> }] : []),
                ]} />
            </section>
        )}
      </SharedShell>}
      {itemDetail && account && data && (
        <Dialog title={itemDetail.name} description={itemDetail.code} onClose={() => { if (!busy) { setItemDetail(undefined); setItemEditing(false); setError(""); } }}>
          {error && <p className="mb-3 text-sm text-danger" role="alert">{error}</p>}
          {notice && <p className="mb-3 text-sm text-success" role="status">{notice}</p>}
          {itemEditing ? <form onSubmit={saveItem} className="grid gap-3">
            <InventoryItemFields key={itemDetail.revision} record={itemDetail} categories={data.categories} locations={data.organization.locations} photo={Boolean(data.attachments && canUpload)} />
            <div className={formFooter}>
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
                onClick={() => { if (itemDetail.archivedAt || window.confirm("Archive " + itemDetail.name + "?")) archiveItem(); }}>{itemDetail.archivedAt ? "Restore item" : "Archive item"}</button>}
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
