"use client";

import { EntryAttachment } from "./attachments";
import { useRef, useState } from "react";
import { dateKey } from "../prototype/model";
import { Field, fieldClass, formFooter, primary, secondary } from "../prototype/ui";
import { StorageLocationField, type InventoryLocation } from "./inventory-fields";
import { usePostingRequest, WorkflowPicker } from "./workflow-fields";

export type Supplier = { id: string; code: string; name: string; email: string | null; phone: string | null; notes: string | null; archivedAt: string | null; revision: number };
export type RequestSummary = { id: string; code: string; actor: string; requestDate: string; status: "submitted" | "approved" | "rejected"; orderId: string | null; orderCode: string | null };
export type RequestLine = { id: string; itemId: string; itemCode: string; itemName: string; quantity: number };
export type PurchaseRequest = RequestSummary & { lines: RequestLine[]; notes: string | null; decisionNote: string | null; decidedAt: string | null };
export type OrderSummary = { id: string; code: string; requestCode: string; supplierName: string; status: "open" | "complete" | "closed"; orderDate: string; expectedDate: string | null; currency: string };
export type OrderLine = { id: string; itemCode: string; itemName: string; serialized: boolean; ordered: number; received: number; remaining: number; unitCostMinor: number };
export type GoodsReceipt = { id: string; code: string; postingDate: string; documentReference: string; notes: string | null; actor: string; quantity: number };
export type PurchaseOrder = OrderSummary & {
  requestId: string; notes: string | null; closeReason: string | null; actor: string;
  lines: OrderLine[]; deliveries: GoodsReceipt[]; orderedValueMinor: string; receivedValueMinor: string;
};
type ItemChoice = { id: string; code: string; name: string };
type Submit = (body: object, attachment?: FormDataEntryValue) => Promise<void>;
const itemLabel = (item: ItemChoice) => item.code + " · " + item.name;
const supplierLabel = (supplier: Supplier) => supplier.code + " · " + supplier.name;

export function SupplierForm({ supplier, busy, submit }: { supplier?: Supplier; busy: boolean; submit: Submit }) {
  return <form aria-label="Supplier details" key={supplier?.revision ?? "new"} className="grid gap-3" onSubmit={(event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void submit({ name: values.get("name"), email: values.get("email") || null, phone: values.get("phone") || null, notes: values.get("notes") || null,
      ...(supplier && { revision: supplier.revision }) });
  }}>
    <Field label="Supplier name"><input name="name" className={fieldClass} maxLength={100} defaultValue={supplier?.name} required /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Supplier email"><input name="email" type="email" className={fieldClass} maxLength={254} defaultValue={supplier?.email ?? ""} /></Field>
      <Field label="Supplier phone"><input name="phone" type="tel" className={fieldClass} maxLength={40} defaultValue={supplier?.phone ?? ""} /></Field>
    </div>
    <Field label="Supplier notes"><textarea name="notes" className={fieldClass} rows={2} maxLength={1000} defaultValue={supplier?.notes ?? ""} /></Field>
    <footer className={formFooter}><button type="reset" className={secondary} disabled={busy}>Reset changes</button><button className={primary} disabled={busy}>{supplier ? "Save supplier" : "Add supplier"}</button></footer>
  </form>;
}

type DraftLine = { key: number; item?: ItemChoice; quantity: number };
export function RequestForm({ busy, onExpired, submit }: { busy: boolean; onExpired: () => void; submit: Submit }) {
  const [lines, setLines] = useState<DraftLine[]>([{ key: 1, quantity: 1 }]);
  const next = useRef(2);
  const withKey = usePostingRequest();
  function edit(key: number, value: Partial<DraftLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...value } : line));
  }
  return <form aria-label="Purchase request" className="grid gap-4" onSubmit={(event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void submit(withKey({ requestDate: values.get("requestDate"), notes: values.get("notes") || null,
      lines: lines.map((line) => ({ itemId: line.item?.id, quantity: line.quantity })) }));
  }}>
    <Field label="Request date"><input name="requestDate" className={fieldClass} type="date" defaultValue={dateKey()} required /></Field>
    {lines.map((line, index) => <fieldset className="grid gap-3 rounded-xl border border-line p-3" key={line.key}>
      <legend className="px-2 text-sm font-bold">Request line {index + 1}</legend>
      <WorkflowPicker<ItemChoice> endpoint="/items" label={"Catalogue item for line " + (index + 1)} format={itemLabel}
        selected={line.item} pick={(item) => edit(line.key, { item })} onExpired={onExpired}
        allowed={(item) => !lines.some((other) => other.key !== line.key && other.item?.id === item.id)} />
      <Field label={"Requested quantity for line " + (index + 1)}><input className={fieldClass} type="number" min="1" max="100000" required
        value={line.quantity || ""} onChange={(event) => edit(line.key, { quantity: Number(event.target.value) })} /></Field>
      {lines.length > 1 && <div><button className={secondary} type="button" onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}>Remove line</button></div>}
    </fieldset>)}
    <div><button className={secondary} type="button" disabled={lines.length >= 24} onClick={() => {
      const key = next.current++;
      setLines((current) => [...current, { key, quantity: 1 }]);
    }}>Add request line</button></div>
    <Field label="Request notes"><textarea name="notes" className={fieldClass} rows={2} maxLength={1000} /></Field>
    <footer className={formFooter}><button className={primary} disabled={busy || lines.some((line) => !line.item)}>Submit request</button></footer>
  </form>;
}

export function OrderForm({ purchase, busy, onExpired, submit }: {
  purchase: PurchaseRequest; busy: boolean; onExpired: () => void; submit: Submit;
}) {
  const [supplier, setSupplier] = useState<Supplier>();
  const withKey = usePostingRequest();
  return <form aria-label="Purchase order" className="grid gap-4" onSubmit={(event) => {
    event.preventDefault();
    if (!supplier) return;
    const values = new FormData(event.currentTarget);
    const prices = purchase.lines.map((line) => ({
      requestLineId: line.id, unitCostMinor: Math.round(Number(values.get("price-" + line.id)) * 100),
    }));
    void submit(withKey({
      requestId: purchase.id, supplierId: supplier.id, orderDate: values.get("orderDate"), expectedDate: values.get("expectedDate") || null,
      currency: values.get("currency"), notes: values.get("notes") || null, prices,
    }));
  }}>
    <WorkflowPicker<Supplier> endpoint="/procurement/suppliers?active=true" label="Order supplier" format={supplierLabel}
      selected={supplier} pick={setSupplier} onExpired={onExpired} />
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Order date"><input name="orderDate" className={fieldClass} type="date" min={purchase.requestDate}
        defaultValue={dateKey() > purchase.requestDate ? dateKey() : purchase.requestDate} required /></Field>
      <Field label="Expected delivery date"><input name="expectedDate" className={fieldClass} type="date" /></Field>
      <Field label="Order currency"><input name="currency" className={fieldClass} maxLength={3} pattern="[A-Za-z]{3}" placeholder="e.g. PKR" required /></Field>
    </div>
    {purchase.lines.map((line) => <Field key={line.id} label={"Unit price " + line.itemCode + " · " + line.itemName + " (" + line.quantity + " units)"}>
      <input name={"price-" + line.id} className={fieldClass} type="number" min="0" max="99999999.99" step="0.01" required />
    </Field>)}
    <Field label="Purchase order notes"><textarea name="notes" className={fieldClass} rows={2} maxLength={1000} /></Field>
    <footer className={formFooter}><button className={primary} disabled={busy || !supplier}>Issue purchase order</button></footer>
  </form>;
}

export function GoodsReceiptForm({ order, locations, busy, photos, submit, cancel }: {
  order: PurchaseOrder; locations: InventoryLocation[]; busy: boolean; photos: boolean; submit: Submit; cancel: () => void;
}) {
  const open = order.lines.filter((line) => line.remaining > 0);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const withKey = usePostingRequest();
  return <form aria-label="Post goods receipt" className="grid gap-4" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const lines = open.filter((line) => (quantities[line.id] ?? 0) > 0).map((line) => ({
      orderLineId: line.id, quantity: quantities[line.id], locationId: form.get("location-" + line.id) || undefined,
      warrantyUntil: form.get("warranty-" + line.id) || undefined,
      serialNumbers: line.serialized ? String(form.get("serial-" + line.id) ?? "").split(/\r?\n/).map((serial) => serial.trim()).filter(Boolean) : undefined,
    }));
    void submit(withKey({ postingDate: form.get("postingDate"), documentReference: form.get("documentReference"),
      notes: form.get("notes") || null, lines }), form.get("attachment") ?? undefined);
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Goods receipt date"><input name="postingDate" className={fieldClass} type="date" min={order.orderDate}
        defaultValue={dateKey() > order.orderDate ? dateKey() : order.orderDate} required /></Field>
      <Field label="Invoice or delivery reference"><input name="documentReference" className={fieldClass} maxLength={100} required /></Field>
    </div>
    {open.map((line) => <fieldset className="grid gap-3 rounded-xl border border-line p-3" key={line.id}>
      <legend className="px-2 text-sm font-bold">{line.itemCode} · {line.itemName}</legend>
      <Field label={"Receive " + line.itemCode + " · " + line.remaining + " remaining"}><input className={fieldClass} type="number" min="0"
        max={line.serialized ? Math.min(100, line.remaining) : line.remaining} value={quantities[line.id] || ""}
        onChange={(event) => setQuantities({ ...quantities, [line.id]: Number(event.target.value) })} /></Field>
      {Boolean(quantities[line.id]) && <div className="grid gap-3 sm:grid-cols-2">
        <StorageLocationField locations={locations} name={"location-" + line.id} />
        {line.serialized && <>
          <Field label="Warranty expiry"><input name={"warranty-" + line.id} className={fieldClass} type="date" /></Field>
          <div className="sm:col-span-2"><Field label={"Serials for " + line.itemCode}><textarea name={"serial-" + line.id}
            className={fieldClass} placeholder="One serial per line" rows={3} required /></Field></div>
        </>}
      </div>}
    </fieldset>)}
    <Field label="Goods receipt notes"><textarea name="notes" className={fieldClass} rows={2} maxLength={1000} /></Field>
    {photos && <EntryAttachment label="Delivery photo or PDF" />}
    <footer className={formFooter}>
      <button type="button" className={secondary} disabled={busy} onClick={cancel}>Cancel</button>
      <button className={primary} disabled={busy || !open.some((line) => quantities[line.id] > 0)}>Post goods receipt</button>
    </footer>
  </form>;
}
