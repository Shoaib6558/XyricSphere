"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SharedAttachments, uploadAttachment, type AttachmentRecord, type PendingAttachment } from "./attachments";
import { dateKey } from "../prototype/model";
import { Badge, card, Empty, Field, fieldClass, primary, secondary } from "../prototype/ui";

const roles = { super_admin: "Super administrator", hr_manager: "HR manager", inventory_manager: "Inventory manager", viewer: "Viewer" };
type Role = keyof typeof roles;
type Account = { id: string; email: string; displayName: string; role: Role };
type Category = { id: string; name: string };
type Item = { id: string; code: string; name: string; category: string; kind: "fixed_asset" | "consumable"; available: number };
type ItemPage = { rows: Item[]; page: number; hasMore: boolean };
type Movement = { id: string; code: string; item: string; action: string; quantity: number; postingDate: string; reference: string };
type AuditEvent = { id: string; action: string; actor: string; subjectId: string; createdAt: string };
type Data = { items: ItemPage; categories: Category[]; movements: Movement[]; accounts: Account[]; audit: AuditEvent[]; attachments: boolean };

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function request<T>(path: string, method = "GET", data?: object): Promise<T> {
  const response = await fetch("/api/v1/live" + path, {
    method, cache: "no-store", ...(data ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}),
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(response.status, body?.title ?? "The shared service is unavailable. Check its API configuration.");
  return body as T;
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget).entries());
}

export function SharedWorkspace() {
  const [account, setAccount] = useState<Account>();
  const [data, setData] = useState<Data>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attachmentView, setAttachmentView] = useState<{ record: AttachmentRecord; pending?: PendingAttachment }>();
  const pending = useRef<{ input: string; id: string } | undefined>(undefined);
  const occupied = useRef(false);

  function failure(error: unknown) {
    if (error instanceof RequestError && error.status === 401) { setAccount(undefined); setData(undefined); }
    setError(error instanceof Error ? error.message : "The shared service is unavailable.");
  }

  async function readData(user: Account, page = 1) {
    const [items, categories, movements, accounts, audit, capabilities] = await Promise.all([
      request<ItemPage>("/items?page=" + page),
      request<Category[]>("/categories"),
      request<Movement[]>("/movements"),
      user.role === "super_admin" ? request<Account[]>("/accounts") : Promise.resolve([]),
      user.role === "super_admin" ? request<AuditEvent[]>("/audit") : Promise.resolve([]),
      request<{ attachments: boolean }>("/capabilities"),
    ]);
    return { items, categories, movements, accounts, audit, attachments: capabilities.attachments };
  }

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      try {
        const user = await request<Account>("/session");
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
    if (occupied.current) return;
    occupied.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try { await action(); }
    catch (error) { failure(error); }
    finally { occupied.current = false; setBusy(false); }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    const body = formValues(event);
    void run(async () => {
      const user = await request<Account>("/session", "POST", body);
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

  function createItem(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const { attachment, ...body } = formValues(event);
    if (!account) return;
    void run(async () => {
      const created = await request<{ id: string; name: string }>("/items", "POST", body);
      await attachOnSave({ type: "item", id: created.id, title: created.name }, attachment);
      form.reset();
      setNotice("Inventory item created.");
      setData(await readData(account, data?.items.page));
    });
  }

  function postStock(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const { attachment, ...values } = formValues(event);
    if (!account) return;
    const body = { ...values, quantity: Number(values.quantity) };
    const input = JSON.stringify(body);
    if (pending.current?.input !== input) pending.current = { input, id: crypto.randomUUID() };
    const idempotencyKey = pending.current.id;
    void run(async () => {
      const created = await request<{ id: string }>("/movements", "POST", { ...body, idempotencyKey });
      pending.current = undefined;
      await attachOnSave({ type: "movement", id: created.id, title: String(values.reference) }, attachment);
      form.reset();
      setNotice("Stock movement posted.");
      setData(await readData(account, data?.items.page));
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

  const manages = account?.role === "super_admin" || account?.role === "inventory_manager";

  return (
    <>
      <header className="border-b border-line bg-navy-deep text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Link href="/" className="text-lg font-bold">XyricSphere</Link>
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm text-sidebar-text hover:underline">Demo workspace</Link>
            {account && <button className="rounded-lg bg-sidebar-active px-3 py-2 text-sm font-semibold" disabled={busy} onClick={() => void run(async () => {
              await request("/session", "DELETE", {});
              setAccount(undefined);
              setData(undefined);
            })}>Sign out</button>}
          </div>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-5 px-5 py-7">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Shared workspace</h1>
          <p className="mt-1 text-sm text-muted">PostgreSQL inventory and stock records for your organization.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-success-bg p-3 text-sm text-success">{notice}</p>}
        {!account ? (
          <form onSubmit={signIn} className={card + " grid max-w-md gap-4 p-5"}>
            <h2 className="text-lg font-bold">Sign in</h2>
            <Field label="Work email"><input className={fieldClass} type="email" name="email" autoComplete="username" maxLength={254} required /></Field>
            <Field label="Password"><input className={fieldClass} type="password" name="password" autoComplete="current-password" maxLength={128} required /></Field>
            <button className={primary} disabled={busy}>{busy ? "Checking workspace…" : "Sign in"}</button>
          </form>
        ) : data && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm"><strong>{account.displayName}</strong><Badge>{roles[account.role]}</Badge></div>
            {manages && (
              <div className="grid gap-4 md:grid-cols-2">
                <form onSubmit={createItem} className={card + " grid content-start gap-3 p-5"}>
                  <h2 className="text-lg font-bold">Add catalogue item</h2>
                  <Field label="Item name"><input className={fieldClass} name="name" maxLength={100} required /></Field>
                  <Field label="Category">
                    <select className={fieldClass} name="categoryId" defaultValue="" required>
                      <option disabled value="">Select a category</option>
                      {data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Tracking type">
                    <select className={fieldClass} name="kind"><option value="fixed_asset">Fixed asset</option><option value="consumable">Consumable</option></select>
                  </Field>
                  {data.attachments && <Field label="Item photo"><input className={fieldClass} name="attachment" type="file" accept="image/jpeg,image/png,image/webp" /></Field>}
                  <button className={primary} disabled={busy}>Add item</button>
                </form>
                <form onSubmit={postStock} className={card + " grid content-start gap-3 p-5"}>
                  <h2 className="text-lg font-bold">Post stock movement</h2>
                  <Field label="Inventory item">
                    <select className={fieldClass} name="itemId" defaultValue="" required>
                      <option disabled value="">Select an item from this page</option>
                      {data.items.rows.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}
                    </select>
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Movement"><select className={fieldClass} name="kind"><option value="receipt">Stock receipt</option><option value="consumable_issue">Consumable issue</option></select></Field>
                    <Field label="Quantity"><input className={fieldClass} name="quantity" type="number" min="1" max="100000" defaultValue="1" required /></Field>
                    <Field label="Posting date"><input className={fieldClass} name="postingDate" type="date" defaultValue={dateKey()} required /></Field>
                    <Field label="Reference"><input className={fieldClass} name="reference" maxLength={100} required /></Field>
                  </div>
                  {data.attachments && <Field label="Stock photo or PDF"><input className={fieldClass} name="attachment" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></Field>}
                  <button className={primary} disabled={busy || !data.items.rows.length}>Post movement</button>
                </form>
              </div>
            )}
            <section className={card + " overflow-hidden"} aria-labelledby="live-catalogue">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5">
                <h2 className="text-lg font-bold" id="live-catalogue">Catalogue</h2>
                <div className="flex items-center gap-2">
                  <button className={secondary} disabled={busy || data.items.page <= 1} onClick={() => void run(async () => setData(await readData(account, data.items.page - 1)))}>Previous</button>
                  <span className="text-xs text-muted">Page {data.items.page}</span>
                  <button className={secondary} disabled={busy || !data.items.hasMore} onClick={() => void run(async () => setData(await readData(account, data.items.page + 1)))}>Next</button>
                </div>
              </div>
              <Table name="Shared catalogue" headers={["Code", "Item", "Category", "Tracking", "Available", ...(data.attachments ? ["Files"] : [])]}
                rows={data.items.rows.map((item) => [item.code, item.name, item.category, item.kind === "consumable" ? "Consumable" : "Fixed asset", item.available,
                  ...(data.attachments ? [<button key="attachments" className={secondary} aria-label={"Attachments for " + item.name}
                    onClick={() => setAttachmentView({ record: { type: "item", id: item.id, title: item.name } })}>Attachments</button>] : [])])} />
            </section>
            <section className={card + " overflow-hidden"}>
              <h2 className="p-5 text-lg font-bold">Recent stock movements</h2>
              <Table name="Recent stock movements" headers={["Item", "Movement", "Quantity", "Date", "Reference", ...(data.attachments ? ["Files"] : [])]}
                rows={data.movements.map((movement) => [movement.item, movement.action === "receipt" ? "Receipt" : "Issue", movement.quantity, movement.postingDate, movement.reference,
                  ...(data.attachments ? [<button key="attachments" className={secondary} aria-label={"Attachments for " + movement.reference}
                    onClick={() => setAttachmentView({ record: { type: "movement", id: movement.id, title: movement.reference } })}>Attachments</button>] : [])])} />
            </section>
            {account.role === "super_admin" && (
              <div className="grid gap-4 xl:grid-cols-2">
                <section className={card + " p-5"}>
                  <h2 className="mb-3 text-lg font-bold">Account roles</h2>
                  <ul className="divide-y divide-line">
                    {data.accounts.map((user) => <li className="py-3" key={user.id}>
                      <form className="flex flex-wrap items-center justify-between gap-2" onSubmit={(event) => changeRole(event, user.id)}>
                        <div><p className="text-sm font-semibold">{user.displayName}</p><p className="text-xs text-muted">{user.email}</p></div>
                        {user.id === account.id ? <Badge>{roles[user.role]}</Badge> : <div className="flex items-center gap-2">
                          <select aria-label={"Role for " + user.displayName} name="role" className={fieldClass} defaultValue={user.role} key={user.role}>
                            {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                          <button className={secondary} disabled={busy}>Save role</button>
                        </div>}
                      </form>
                    </li>)}
                  </ul>
                </section>
                <section className={card + " overflow-hidden"}>
                  <h2 className="p-5 text-lg font-bold">Server audit history</h2>
                  <Table name="Server audit history" headers={["Action", "Actor", "Time"]}
                    rows={data.audit.map((event) => [event.action, event.actor, new Date(event.createdAt).toLocaleString()])} />
                </section>
              </div>
            )}
          </>
        )}
      </main>
      {attachmentView && account && (
        <SharedAttachments key={attachmentView.record.id} target={attachmentView.record} initial={attachmentView.pending}
          canUpload={manages} onClose={() => setAttachmentView(undefined)} />
      )}
    </>
  );
}

function Table({ name, headers, rows }: { name: string; headers: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <Empty>No records yet.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table aria-label={name} className="w-full text-left text-sm">
        <thead className="bg-canvas text-xs text-muted"><tr>{headers.map((label) => <th key={label} scope="col" className="px-4 py-3 whitespace-nowrap">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column} className="px-4 py-3">{value}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
