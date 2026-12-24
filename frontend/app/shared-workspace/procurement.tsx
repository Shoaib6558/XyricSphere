import { DataTable } from "./data-table";
import { useRef, useState } from "react";
import { FilterToolbar, SearchField } from "../prototype/filter-controls";
import { Badge, card, Dialog, Empty, Field, fieldClass, primary, secondary } from "../prototype/ui";
import { moneyLabel } from "../prototype/valuation";
import { printDocument } from "../prototype/workbooks";
import type { AttachmentRecord } from "./attachments";
import type { InventoryLocation } from "./inventory-fields";
import { GoodsReceiptForm, OrderForm, RequestForm, SupplierForm, type OrderSummary, type PurchaseOrder,
  type PurchaseRequest, type RequestSummary, type Supplier } from "./procurement-forms";
import { request, RequestError } from "./request";
import { useWorkflowData, type Page } from "./workflow-fields";

type Tab = "requests" | "orders" | "suppliers";
type View =
  | { type: "new-request" } | { type: "supplier"; record?: Supplier }
  | { type: "request"; record: PurchaseRequest; ordering?: boolean }
  | { type: "order"; record: PurchaseOrder; action?: "receive" | "close" };

const tabs = { requests: "Purchase requests", orders: "Purchase orders", suppliers: "Suppliers" };
const requestStatus = { submitted: "Awaiting approval", approved: "Approved", rejected: "Rejected" };
const orderStatus = { open: "Open", complete: "Fully received", closed: "Closed early" };

export function Procurement({ initialTab, initialStatus = "", manageable, approvable, receivable, photos, locations, onExpired, onAttachment, attachOnSave, onStockChanged }: {
  initialTab?: Tab; initialStatus?: string; manageable: boolean; approvable: boolean; receivable: boolean; photos: boolean; locations: InventoryLocation[];
  onExpired: () => void; onAttachment: (target: AttachmentRecord) => void; attachOnSave: (target: AttachmentRecord, file?: FormDataEntryValue) => Promise<void>;
  onStockChanged: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialStatus ? "requests" : initialTab ?? (receivable && !manageable && !approvable ? "orders" : "requests"));
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [view, setView] = useState<View>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const occupied = useRef(false);
  const query = new URLSearchParams({ page: String(page), search });
  if (status && tab !== "suppliers") query.set("status", status);
  if (status && tab === "suppliers") query.set("active", status);
  const requests = useWorkflowData<Page<RequestSummary>>(tab === "requests" ? "/procurement/requests?" + query : undefined, onExpired, version);
  const orders = useWorkflowData<Page<OrderSummary>>(tab === "orders" ? "/procurement/orders?" + query : undefined, onExpired, version);
  const suppliers = useWorkflowData<Page<Supplier>>(tab === "suppliers" ? "/procurement/suppliers?" + query : undefined, onExpired, version);
  const list = tab === "requests" ? requests : tab === "orders" ? orders : suppliers;

  async function run(action: () => Promise<void>) {
    if (occupied.current) return;
    occupied.current = true;
    setError("");
    setNotice("");
    setBusy(true);
    try { await action(); }
    catch (reason) {
      if (reason instanceof RequestError && reason.status === 401) onExpired();
      setError(reason instanceof Error ? reason.message : "The request could not be completed.");
    } finally { occupied.current = false; setBusy(false); }
  }

  async function loadRequest(id: string) {
    setView({ type: "request", record: await request<PurchaseRequest>("/procurement/requests/" + id) });
  }
  async function loadOrder(id: string) {
    setView({ type: "order", record: await request<PurchaseOrder>("/procurement/orders/" + id) });
  }
  function refreshed(message: string) {
    setVersion((value) => value + 1);
    setNotice(message);
  }
  function printOrder(order: PurchaseOrder) {
    printDocument("Purchase order · " + order.code, ["Item", "Ordered", "Unit price", "Line total"], order.lines.map((line) => [
      line.itemCode + " · " + line.itemName, line.ordered, moneyLabel(BigInt(line.unitCostMinor), order.currency),
      moneyLabel(BigInt(line.unitCostMinor) * BigInt(line.ordered), order.currency),
    ]), ["Supplier: " + order.supplierName, "Issued: " + order.orderDate + " · Requested under " + order.requestCode,
      ...(order.expectedDate ? ["Expected delivery: " + order.expectedDate] : []),
      "Total: " + moneyLabel(BigInt(order.orderedValueMinor), order.currency), ...(order.notes ? [order.notes] : [])]);
  }

  const flash = <>{error && <p className="mb-3 text-sm text-danger" role="alert">{error}</p>}
    {notice && <p className="mb-3 text-sm text-success" role="status">{notice}</p>}</>;

  return <section id="shared-procurement" className={card + " min-w-0 overflow-hidden"} aria-labelledby="procurement-heading">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
      <h2 id="procurement-heading" className="text-xl font-extrabold">Procurement</h2>
      {manageable && tab !== "orders" && <button type="button" className={primary} disabled={busy}
        onClick={() => { setError(""); setNotice(""); setView(tab === "suppliers" ? { type: "supplier" } : { type: "new-request" }); }}>
        {tab === "suppliers" ? "New supplier" : "New purchase request"}
      </button>}
    </header>
    <nav aria-label="Procurement sections" className="flex flex-wrap gap-2 border-b border-line bg-canvas/60 px-5 py-3">
      {(Object.entries(tabs) as [Tab, string][]).map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key}
        className={tab === key ? primary : secondary} onClick={() => { setTab(key); setSearch(""); setStatus(""); setPage(1); }}>{label}</button>)}
    </nav>
    {!view && (error || notice) && <div className="px-5 pt-3">{flash}</div>}
    <FilterToolbar search={<SearchField label={"Search " + tabs[tab].toLowerCase()} value={search}
      onChange={(text) => { setSearch(text.slice(0, 120)); setPage(1); }} />}
      summary={list.loading ? "Loading…" : (list.data?.rows.length ?? 0) + " records on this page"}
      onReset={search || status ? () => { setSearch(""); setStatus(""); setPage(1); } : undefined}
      filters={<Field label="Procurement status"><select className={fieldClass} value={status}
        onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
        <option value="">All statuses</option>
        {Object.entries(tab === "requests" ? requestStatus : tab === "orders" ? orderStatus : { true: "Active" }).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>} />
    {list.error ? <p className="px-5 pb-4 text-sm text-danger" role="alert">{list.error}</p> :
      <DataTable<RequestSummary | OrderSummary | Supplier> key={tab} name={tabs[tab]} loading={list.loading} paged rowKey={(row) => row.id} empty="No records match this view."
        rows={tab === "requests" ? requests.data?.rows ?? [] : tab === "orders" ? orders.data?.rows ?? [] : suppliers.data?.rows ?? []}
        columns={[
          { label: tab === "suppliers" ? "Supplier" : "Reference", value: (row) => "name" in row ? row.name : row.code,
            cell: (row) => <button className="font-bold text-brand hover:underline" disabled={busy} onClick={() => {
              if ("name" in row) { setError(""); setNotice(""); setView({ type: "supplier", record: row }); }
              else void run(() => "requestDate" in row ? loadRequest(row.id) : loadOrder(row.id));
            }}>{"name" in row ? row.name : row.code}</button> },
          { label: tab === "suppliers" ? "Code" : tab === "requests" ? "Requested by" : "Supplier",
            value: (row) => "name" in row ? row.code : "requestDate" in row ? row.actor : row.supplierName },
          { label: tab === "suppliers" ? "Contact" : "Date", value: (row) => "name" in row ? row.email || row.phone : "requestDate" in row ? row.requestDate : row.orderDate },
          { label: "Status", value: (row) => "name" in row ? row.archivedAt ? "Archived" : "Active" : "requestDate" in row ? requestStatus[row.status] : orderStatus[row.status],
            cell: (row) => "name" in row ? <Badge tone={row.archivedAt ? "neutral" : "green"}>{row.archivedAt ? "Archived" : "Active"}</Badge> :
              <Badge tone={row.status === "submitted" || row.status === "open" ? "amber" : row.status === "approved" || row.status === "complete" ? "green" : "neutral"}>
                {"requestDate" in row ? requestStatus[row.status] : orderStatus[row.status]}
              </Badge> },
          { label: tab === "suppliers" ? "Phone" : "Related record", value: (row) => "name" in row ? row.phone : "requestDate" in row ? row.orderCode : row.requestCode },
        ]} />}
    {(page > 1 || list.data?.hasMore) && <div className="flex flex-wrap justify-end gap-2 border-t border-line p-4">
      <button className={secondary} disabled={list.loading || page === 1} onClick={() => setPage(page - 1)}>Previous records</button>
      <button className={secondary} disabled={list.loading || !list.data?.hasMore} onClick={() => setPage(page + 1)}>Next records</button>
    </div>}
    {view && <Dialog title={view.type === "supplier" ? view.record?.name ?? "New supplier"
      : view.type === "new-request" ? "New purchase request" : view.record.code} onClose={() => { if (!busy) setView(undefined); }}>
      {flash}
      {view.type === "supplier" && <div className="grid gap-4">
        {manageable ? <SupplierForm supplier={view.record} busy={busy} submit={(body) => run(async () => {
          const id = view.record?.id;
          const supplier = await request<Supplier>("/procurement/suppliers" + (id ? "/" + id : ""), id ? "PATCH" : "POST", body);
          setView({ type: "supplier", record: supplier });
          refreshed("Supplier saved.");
        })} /> : view.record && <dl className="grid gap-3 text-sm">
          <div><dt className="font-semibold">Supplier code</dt><dd>{view.record.code}</dd></div>
          <div><dt className="font-semibold">Email</dt><dd>{view.record.email || "—"}</dd></div>
          <div><dt className="font-semibold">Phone</dt><dd>{view.record.phone || "—"}</dd></div>
          {view.record.notes && <div><dt className="font-semibold">Notes</dt><dd>{view.record.notes}</dd></div>}
        </dl>}
        {manageable && view.record && <div><button type="button" className={secondary} disabled={busy} onClick={() => void run(async () => {
          if (!view.record || (!view.record.archivedAt && !window.confirm("Archive " + view.record.name + "?"))) return;
          const supplier = await request<Supplier>("/procurement/suppliers/" + view.record.id + "/archive", "PATCH", {
            archived: !view.record.archivedAt, revision: view.record.revision,
          });
          setView({ type: "supplier", record: supplier });
          refreshed(supplier.archivedAt ? "Supplier archived." : "Supplier restored.");
        })}>{view.record.archivedAt ? "Restore supplier" : "Archive supplier"}</button></div>}
      </div>}
      {view.type === "new-request" && <RequestForm busy={busy} onExpired={onExpired} submit={(body) => run(async () => {
        const result = await request<{ id: string }>("/procurement/requests", "POST", body);
        await loadRequest(result.id);
        refreshed("Purchase request submitted.");
      })} />}
      {view.type === "request" && <div className="grid gap-4">
        <p className="text-sm">{view.record.requestDate} · {view.record.actor} · {requestStatus[view.record.status]}</p>
        {view.record.notes && <p className="text-sm">{view.record.notes}</p>}
        {view.record.decisionNote && <p className="text-sm">Decision note · {view.record.decisionNote}</p>}
        <ul aria-label="Requested items" className="divide-y divide-line rounded-xl border border-line px-4">{view.record.lines.map((line) => <li key={line.id} className="py-2 text-sm">
          {line.itemCode} · {line.itemName} · {line.quantity} requested
        </li>)}</ul>
        {view.record.status === "submitted" && approvable && <form aria-label="Decide purchase request" className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void run(async () => {
            await request("/procurement/requests/" + view.record.id + "/decision", "POST", { decision: values.get("decision"), note: values.get("note") || null });
            await loadRequest(view.record.id);
            refreshed("Purchase decision recorded.");
          });
        }}>
          <Field label="Purchase decision"><select name="decision" className={fieldClass}><option value="approved">Approve</option><option value="rejected">Reject</option></select></Field>
          <Field label="Decision note"><textarea name="note" className={fieldClass} maxLength={1000} rows={2} /></Field>
          <div><button className={primary} disabled={busy}>Record decision</button></div>
        </form>}
        {view.record.orderId && <div><button className={secondary} disabled={busy} onClick={() => {
          const id = view.record.orderId;
          if (id) void run(() => loadOrder(id));
        }}>Open {view.record.orderCode}</button></div>}
        {manageable && view.record.status === "approved" && !view.record.orderId && (
          view.ordering ? <OrderForm purchase={view.record} busy={busy} onExpired={onExpired} submit={(body) => run(async () => {
            const result = await request<{ id: string }>("/procurement/orders", "POST", body);
            await loadOrder(result.id);
            refreshed("Purchase order issued.");
          })} /> : <div><button type="button" className={primary} onClick={() => setView({ ...view, ordering: true })}>Create purchase order</button></div>
        )}
      </div>}
      {view.type === "order" && <div className="grid gap-4">
        <p className="text-sm">{view.record.supplierName} · {view.record.orderDate} · {orderStatus[view.record.status]}</p>
        {view.record.expectedDate && <p className="text-sm">Expected delivery {view.record.expectedDate}</p>}
        {view.record.closeReason && <p className="text-sm">Closed balance · {view.record.closeReason}</p>}
        <div role="region" aria-label="Order lines" tabIndex={0} className="overflow-x-auto"><table aria-label="Order quantities" className="w-full min-w-[25rem] text-left text-sm">
          <thead className="border-y border-line bg-canvas"><tr>{["Item", "Ordered", "Received", "Remaining", "Unit price"].map((label) =>
            <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{view.record.lines.map((line) => <tr key={line.id}>
            <td className="p-2">{line.itemCode} · {line.itemName}</td><td className="p-2">{line.ordered}</td>
            <td className="p-2">{line.received}</td><td className="p-2">{line.remaining}</td>
            <td className="p-2">{moneyLabel(BigInt(line.unitCostMinor), view.record.currency)}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="flex flex-wrap gap-2">
          <Badge>Ordered {moneyLabel(BigInt(view.record.orderedValueMinor), view.record.currency)}</Badge>
          <Badge tone="green">Received {moneyLabel(BigInt(view.record.receivedValueMinor), view.record.currency)}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={secondary} type="button" onClick={() => printOrder(view.record)}>Print purchase order</button>
          {view.record.status === "open" && receivable && <button className={primary} disabled={busy} onClick={() => setView({ ...view, action: "receive" })}>Receive delivery</button>}
          {view.record.status === "open" && manageable && <button className={secondary} disabled={busy} onClick={() => setView({ ...view, action: "close" })}>Close unreceived balance</button>}
        </div>
        {view.action === "receive" && receivable && <GoodsReceiptForm cancel={() => setView({ ...view, action: undefined })} order={view.record} locations={locations} photos={photos} busy={busy} submit={(body, file) => run(async () => {
          const result = await request<{ id: string; code: string }>("/procurement/orders/" + view.record.id + "/receipts", "POST", body);
          onStockChanged();
          await attachOnSave({ type: "goods_receipt", id: result.id, title: result.code }, file);
          await loadOrder(view.record.id);
          refreshed("Goods receipt posted. " + result.code);
        })} />}
        {view.action === "close" && manageable && <form aria-label="Close purchase order" className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!window.confirm("Close the unreceived balance for " + view.record.code + "?")) return;
            const form = new FormData(event.currentTarget);
            void run(async () => {
              await request("/procurement/orders/" + view.record.id + "/close", "POST", { reason: form.get("reason") });
              await loadOrder(view.record.id);
              refreshed("The unreceived balance is closed.");
            });
          }}>
          <Field label="Closing reason"><textarea className={fieldClass} name="reason" maxLength={500} rows={2} required /></Field>
          <div className="flex flex-wrap justify-end gap-2"><button type="button" className={secondary} disabled={busy} onClick={() => setView({ ...view, action: undefined })}>Cancel</button><button className={primary} disabled={busy}>Close balance</button></div>
        </form>}
        {view.record.deliveries.length > 0 && <section aria-label="Goods receipts"><h3 className="mb-2 font-bold">Goods receipts</h3>
          <ul className="divide-y divide-line rounded-xl border border-line px-4">{view.record.deliveries.map((delivery) => <li key={delivery.id} className="grid gap-1 py-2 text-sm">
            <strong>{delivery.code}</strong><p>{delivery.postingDate} · {delivery.documentReference} · {delivery.quantity} units</p>
            {delivery.notes && <p>{delivery.notes}</p>}
            {photos && <div><button className={secondary} onClick={() => onAttachment({ type: "goods_receipt", id: delivery.id, title: delivery.code })}>Delivery attachments</button></div>}
          </li>)}</ul>
        </section>}
      </div>}
    </Dialog>}
  </section>;
}
