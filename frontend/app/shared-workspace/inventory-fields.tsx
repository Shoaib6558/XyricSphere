"use client";

import { EntryAttachment } from "./attachments";
import { useState, type FormEvent } from "react";
import { CategoryFields } from "../prototype/category-fields";
import { categoryPath } from "../prototype/categories";
import { Dialog, Field, fieldClass, formFooter, primary, secondary } from "../prototype/ui";
import type { Organization } from "./organization";

export type InventoryLocation = Organization["locations"][number];
export type InventoryCategory = { id: string; name: string; parentId?: string | null };
export type CatalogueItem = {
  id: string; code: string; name: string; category: string; categoryId: string; kind: "fixed_asset" | "consumable";
  sku: string | null; unit: string | null; available: number; serialized: boolean; archivedAt: string | null; minimumStock: number; unitCostMinor?: number | null; currency?: string | null;
};
export type ItemDetail = CatalogueItem & {
  description: string | null; brand: string | null; model: string | null;
  locationId: string | null; location: string | null; held: number; revision: number; hasMovements: boolean;
};

export function unitCost(price: FormDataEntryValue | undefined, currency: FormDataEntryValue | undefined) {
  const amount = String(price ?? "").trim();
  const code = String(currency ?? "").trim().toUpperCase();
  if (!amount && !code) return {};
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount) || !/^[A-Z]{3}$/.test(code)) {
    throw new Error("Enter a unit cost and three-letter currency code together.");
  }
  return { unitCostMinor: Math.round(Number(amount) * 100), currency: code };
}

export function itemInput(form: HTMLFormElement) {
  const { attachment, price, currency, tracking, minimumStock, name, ...values } = Object.fromEntries(new FormData(form));
  return {
    attachment,
    body: { ...values, name: String(name).trim(), locationId: values.locationId || null, kind: tracking === "consumable" ? "consumable" : "fixed_asset",
      serialized: tracking === "serialized", minimumStock: Number(minimumStock), ...unitCost(price, currency) },
  };
}

export function StorageLocationField({ locations, selected, label = "Storage location", name = "locationId" }: {
  locations: InventoryLocation[]; selected?: string | null; label?: string; name?: string;
}) {
  return <Field label={label}><select className={fieldClass} name={name} defaultValue={selected ?? ""}>
    <option value="">No location selected</option>
    {locations.map((location) => <option key={location.id} value={location.id}>{location.name} · {location.code}</option>)}
  </select></Field>;
}

export function InventoryItemFields({ categories, locations, record, photo }: {
  categories: InventoryCategory[]; locations: InventoryLocation[]; record?: ItemDetail; photo: boolean;
}) {
  const path = categoryPath(categories, record?.categoryId ?? "");
  const [main, setMain] = useState(path.main?.id ?? "");
  const [sub, setSub] = useState(path.sub?.id ?? "");
  const tracking = record?.kind === "consumable" ? "consumable" : record?.serialized ? "serialized" : "fixed_asset";

  const [hasPrice, setHasPrice] = useState(record?.unitCostMinor != null);
  const [hasCurrency, setHasCurrency] = useState(Boolean(record?.currency));
  return <>
    <Field label={record ? "Item name" : "Product name"}>
      <input className={fieldClass} name="name" defaultValue={record?.name} maxLength={100}
        pattern=".*\S.*" title="Enter a name containing at least one non-space character." required />
    </Field>
    <div className="grid gap-2 sm:grid-cols-2">
      <CategoryFields categories={categories} main={main} sub={sub} required onMain={(id) => { setMain(id); setSub(""); }} onSub={setSub} />
      <input type="hidden" name="categoryId" value={sub || main} />
      <Field label="Tracking type">
        <select className={fieldClass} name="tracking" defaultValue={tracking} required disabled={record?.hasMovements}>
          <option value="fixed_asset">Fixed asset by quantity</option><option value="serialized">Serialized fixed asset</option><option value="consumable">Consumable</option>
        </select>
      </Field>
      {record?.hasMovements && <input type="hidden" name="tracking" value={tracking} />}
      <Field label="Minimum stock"><input className={fieldClass} type="number" name="minimumStock" min="0" max="100000" defaultValue={record?.minimumStock ?? 0} required /></Field>
      <Field label="Purchase price per unit"><input className={fieldClass} type="number" name="price" min="0" max="99999999.99" step="0.01" required={hasCurrency} onChange={(event) => setHasPrice(Boolean(event.target.value))} defaultValue={record?.unitCostMinor == null ? undefined : (record.unitCostMinor / 100).toFixed(2)} /></Field>
      <Field label="Currency code"><input className={fieldClass} name="currency" maxLength={3} pattern="[A-Za-z]{3}" title="Use a three-letter currency code such as PKR." required={hasPrice} onChange={(event) => setHasCurrency(Boolean(event.target.value.trim()))} defaultValue={record?.currency ?? ""} placeholder="e.g. PKR" /></Field>
    </div>
    <details open={Boolean(record)} className="rounded-lg border border-line p-3">
      <summary className="cursor-pointer text-sm font-bold">Item details</summary>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Field label="SKU"><input className={fieldClass} name="sku" maxLength={80} defaultValue={record?.sku ?? ""} /></Field>
        <Field label="Unit of measurement"><input className={fieldClass} name="unit" maxLength={40} defaultValue={record?.unit ?? ""} /></Field>
        <Field label="Brand"><input className={fieldClass} name="brand" maxLength={100} defaultValue={record?.brand ?? ""} /></Field>
        <Field label="Model"><input className={fieldClass} name="model" maxLength={100} defaultValue={record?.model ?? ""} /></Field>
        <StorageLocationField locations={locations} selected={record?.locationId} />
        <div className="sm:col-span-2"><Field label="Description"><textarea className={fieldClass} name="description" rows={3} maxLength={1000} defaultValue={record?.description ?? ""} /></Field></div>
      </div>
    </details>
    {photo && <EntryAttachment label="Item photo" pdf={false} />}
  </>;
}

export function CreateProductDialog({ categories, locations, photo, busy, error, onSubmit, onClose }: {
  categories: InventoryCategory[]; locations: InventoryLocation[]; photo: boolean;
  busy: boolean; error: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void;
}) {
  return <Dialog title="Add new product" description="Required fields are marked with an asterisk. The product code is assigned on save."
    onClose={() => { if (!busy) onClose(); }}>
    <form aria-label="Add new product" className="grid gap-4 [&_:is(input,select,textarea)]:scroll-mt-44 [&_:is(input,select,textarea)]:scroll-mb-24" onSubmit={onSubmit}>
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <InventoryItemFields categories={categories} locations={locations} photo={photo} />
      </fieldset>
      <footer className={formFooter}>
        <button type="button" className={secondary} disabled={busy} onClick={(event) => {
          if (!event.currentTarget.form?.hasAttribute("data-dirty") || window.confirm("Discard unsaved changes?")) onClose();
        }}>Cancel</button>
        <button className={primary} disabled={busy}>{busy ? "Saving…" : "Create product"}</button>
      </footer>
    </form>
  </Dialog>;
}
