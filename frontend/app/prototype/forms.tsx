import { useState, type FormEvent } from "react";
import { categoryPath } from "./categories";
import { CategoryFields } from "./category-fields";
import { entryFields, itemFields } from "./details";
import { DetailsFields, DetailInput } from "./record-details";
import {
  actions, balances, conditions, dateKey, maintenanceAvailable, maintenanceSources, nextCode, openQuantity,
  type Action, type Condition, type Entry, type EntryInput, type Item, type ItemInput, type Kind, type MaintenanceSource, type Photo, type Workspace,
} from "./model";
import { Badge, Field, fieldClass, formFooter, PhotoPicker, primary, secondary } from "./ui";

function value(data: FormData, field: string) {
  return String(data.get(field) ?? "").trim();
}

function FormActions({ text, busy, onClose }: { text: string; busy: boolean; onClose: () => void }) {
  return (
    <footer className={formFooter + " -mb-5 sm:-mb-6"}>
      <button type="button" className={secondary} onClick={onClose} disabled={busy}>Cancel</button>
      <button type="submit" className={primary} disabled={busy}>{busy ? "Saving…" : text}</button>
    </footer>
  );
}

export function ItemForm({ workspace, item, busy, onSave, onClose }: {
  workspace: Workspace; item?: Item; busy: boolean; onSave: (input: ItemInput, data: FormData) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(item?.kind ?? "Fixed asset");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const selection = categoryPath(workspace.categories, item?.categoryId ?? "");
  const [main, setMain] = useState(selection.main?.id ?? "");
  const [sub, setSub] = useState(selection.sub?.id ?? "");
  const locked = item && workspace.entries.some((entry) => entry.itemId === item.id);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave({
      name: value(data, "name"),
      categoryId: sub || main,
      kind,
      serial: locked ? item.serial : value(data, "serial"),
      opening: item?.opening ?? Number(value(data, "opening")),
      minimum: Number(value(data, "minimum")),
      location: value(data, "location"),
      photos,
    }, data);
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <Field label="Item name">
          <input autoFocus name="name" defaultValue={item?.name} className={fieldClass} maxLength={90} required />
        </Field>
        <Field label="Item code">
          <input readOnly value={item?.id ?? nextCode("ITM", workspace.items)} className={fieldClass + " bg-canvas font-mono text-muted"} />
        </Field>
        <CategoryFields categories={workspace.categories} main={main} sub={sub} required
          onMain={(id) => { setMain(id); setSub(""); }} onSub={setSub} />
        <Field label="Tracking type">
          <select value={kind} onChange={(event) => setKind(event.target.value as Kind)} disabled={Boolean(locked)} className={fieldClass}>
            <option>Fixed asset</option><option>Consumable</option>
          </select>
        </Field>
        {kind === "Fixed asset" && (
          <Field label="Serial number">
            <input name="serial" defaultValue={item?.serial} disabled={Boolean(locked)} className={fieldClass} maxLength={60} placeholder="Optional" />
          </Field>
        )}
        <Field label="Storage location">
          <input name="location" defaultValue={item?.location} className={fieldClass} maxLength={70} required />
        </Field>
        {!item && (
          <Field label="Opening quantity">
            <input type="number" name="opening" defaultValue="0" min="0" max="100000" className={fieldClass} required />
          </Field>
        )}
        <Field label="Minimum stock level">
          <input type="number" name="minimum" defaultValue={item?.minimum ?? 0} min="0" max="100000" className={fieldClass} required />
        </Field>
      </fieldset>
      <div className="rounded-xl border border-line bg-canvas p-4">
        <h3 className="text-sm font-bold">Stock valuation</h3>
        <p className="mt-1 text-xs text-muted">Enter the purchase price per unit and its currency to include this item in valuation.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Purchase price per unit">
            <input type="number" min="0" max="99999999.99" step="0.01" name="detail-purchasePrice" defaultValue={item?.details?.fields.purchasePrice} className={fieldClass} />
          </Field>
          <Field label="Currency code">
            <input name="detail-currency" maxLength={3} placeholder="e.g. PKR" defaultValue={item?.details?.fields.currency} className={fieldClass} />
          </Field>
        </div>
      </div>
      <DetailsFields fields={itemFields.filter((field) => field.key !== "purchasePrice" && field.key !== "currency")} details={item?.details} suppliers={workspace.suppliers?.map((supplier) => supplier.name)} />
      <PhotoPicker photos={photos} onChange={setPhotos} existing={item?.photos.length} busy={busy} />
      <FormActions text={item ? "Save changes" : "Add inventory item"} busy={busy} onClose={onClose} />
    </form>
  );
}

export function EntryForm({ workspace, action, initialItem, busy, onSave, onClose }: {
  workspace: Workspace; action: Action; initialItem?: string; busy: boolean; onSave: (entry: EntryInput, data: FormData, extraLines: { itemId: string; quantity: number }[]) => void; onClose: () => void;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [selection, setSelection] = useState(initialItem ?? "");
  const [issueRecipient, setIssueRecipient] = useState("Employee");
  const [maintenanceSource, setMaintenanceSource] = useState<MaintenanceSource>("Available stock");
  const [extraLines, setExtraLines] = useState<number[]>([]);
  const [nextLine, setNextLine] = useState(2);
  const departments = [...new Set(workspace.employees.map((employee) => employee.department))].sort();
  const assignments = workspace.entries.filter((entry) => entry.action === "assign" && openQuantity(entry, workspace.entries) > 0);
  const selectedAssignment = assignments.find((entry) => entry.id === selection);
  const selectedItem = workspace.items.find((item) => item.id === selection);
  const eligibleItems = workspace.items.filter((item) => {
    if (item.archived) return false;
    if (action === "inward") return true;
    if (action === "issue") return item.kind === "Consumable";
    return item.kind === "Fixed asset";
  });
  const requiresEmployee = action === "assign" || (action === "issue" && issueRecipient === "Employee");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave({
      action, photos,
      itemId: action === "return" ? "" : selection,
      assignmentId: action === "return" ? selection : "",
      employeeId: value(data, "employee"),
      department: value(data, "department") || undefined,
      maintenanceSource: action === "maintenance" ? maintenanceSource : undefined,
      quantity: Number(value(data, "quantity")),
      date: value(data, "date"),
      condition: (value(data, "condition") || "Good") as Condition,
      reference: value(data, "reference"),
      notes: value(data, "notes"),
    }, data, extraLines.map((line) => ({ itemId: value(data, "item-" + line), quantity: Number(value(data, "quantity-" + line)) })));
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-bold">Item and quantity</legend>
        <Field label={action === "return" ? "Assigned asset" : "Inventory item"}>
          <select autoFocus required value={selection} onChange={(event) => setSelection(event.target.value)} className={fieldClass}>
            <option value="" disabled>{action === "return" ? "Choose an open assignment" : "Choose an item"}</option>
            {action === "return" ? assignments.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {workspace.items.find((item) => item.id === entry.itemId)?.name} — {workspace.employees.find((employee) => employee.id === entry.employeeId)?.name}
              </option>
            )) : eligibleItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
        {action === "issue" && (
          <Field label="Issue to">
            <select className={fieldClass} value={issueRecipient} onChange={(event) => setIssueRecipient(event.target.value)}>
              <option>Employee</option><option>Department</option>
            </select>
          </Field>
        )}
        {action === "issue" && issueRecipient === "Department" && (
          <Field label="Department">
            <select name="department" defaultValue="" className={fieldClass} required>
              <option value="" disabled>Choose a department</option>
              {departments.map((department) => <option key={department}>{department}</option>)}
            </select>
          </Field>
        )}
        {action === "maintenance" && (
          <Field label="Stock source">
            <select className={fieldClass} value={maintenanceSource} onChange={(event) => setMaintenanceSource(event.target.value as MaintenanceSource)}>
              {maintenanceSources.map((source) => <option key={source}>{source}</option>)}
            </select>
          </Field>
        )}
        {requiresEmployee && (
          <Field label="Employee">
            <select name="employee" defaultValue="" className={fieldClass} required>
              <option value="" disabled>Choose an employee</option>
              {workspace.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Entry date">
          <input type="date" name="date" defaultValue={dateKey()} className={fieldClass} required />
        </Field>
        <Field label="Quantity">
          <input type="number" name="quantity" defaultValue="1" min="1" max="100000" className={fieldClass} required />
        </Field>
        {action === "assign" && (
          <div className="grid gap-3 sm:col-span-2">
            {extraLines.map((line, index) => (
              <div className="grid grid-cols-[1fr_6rem_auto] items-end gap-2" key={line}>
                <Field label={"Additional item " + (index + 2)}>
                  <select name={"item-" + line} defaultValue="" className={fieldClass} required>
                    <option value="" disabled>Choose an item</option>
                    {eligibleItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </Field>
                <Field label={"Quantity " + (index + 2)}>
                  <input type="number" name={"quantity-" + line} defaultValue="1" min="1" max="100000" className={fieldClass} required />
                </Field>
                <button type="button" className={secondary} aria-label={"Remove item " + (index + 2)}
                  onClick={() => setExtraLines((current) => current.filter((id) => id !== line))}>×</button>
              </div>
            ))}
            <div><button type="button" className={secondary} disabled={extraLines.length >= 19} onClick={() => {
              setExtraLines((current) => [...current, nextLine]); setNextLine(nextLine + 1);
            }}>Add another item</button></div>
          </div>
        )}
        {action === "return" && (
          <Field label="Return condition">
            <select name="condition" className={fieldClass}>
              {conditions.map((condition) => <option key={condition}>{condition}</option>)}
            </select>
          </Field>
        )}
      </fieldset>
      {action === "inward" && <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-bold">Supplier and cost</legend>
        <Field label="Supplier name">
          <DetailInput field={{ key: "supplier", label: "Supplier name" }} suppliers={workspace.suppliers?.map((supplier) => supplier.name)} />
        </Field>
        <Field label="Purchase reference">
          <input name="reference" className={fieldClass} maxLength={70} placeholder="Optional PO or invoice number" />
        </Field>
        <Field label="Unit cost">
          <input type="number" min="0" max="99999999.99" step="0.01" name="detail-unitCost" className={fieldClass} />
        </Field>
        <Field label="Currency code"><input name="detail-currency" maxLength={3} placeholder="e.g. PKR" className={fieldClass} /></Field>
        <Field label="Invoice PDF"><input name="invoiceFile" type="file" accept="application/pdf,.pdf" className={fieldClass} /></Field>
      </fieldset>}
      <fieldset disabled={busy} className="grid gap-3">
        <legend className="mb-3 text-base font-bold">Photos and notes</legend>
        <Field label="Notes">
          <textarea name="notes" className={fieldClass + " resize-y"} rows={2} maxLength={500} />
        </Field>
        <PhotoPicker photos={photos} onChange={setPhotos} busy={busy} />
      </fieldset>
      {selectedAssignment && <div><Badge>Remaining: {openQuantity(selectedAssignment, workspace.entries)}</Badge></div>}
      {selectedItem && action !== "inward" && <div><Badge>Available: {action === "maintenance" ? maintenanceAvailable(selectedItem, maintenanceSource, workspace.entries) : balances(selectedItem, workspace.entries).available}</Badge></div>}
      <DetailsFields fields={action === "inward" ? entryFields.inward.filter((field) => field.key !== "unitCost" && field.key !== "currency" && field.key !== "supplier") : entryFields[action]} suppliers={workspace.suppliers?.map((supplier) => supplier.name)} />
      <FormActions text={"Post " + actions[action].name.toLowerCase()} busy={busy} onClose={onClose} />
    </form>
  );
}


export function EntryDetailsForm({ entry, busy, onSave, onClose }: {
  entry: Entry; busy: boolean; onSave: (data: FormData) => void; onClose: () => void;
}) {
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(new FormData(event.currentTarget)); }} className="grid gap-5">
      <p className="rounded-lg bg-tint p-3 text-sm text-muted">Stock quantities, posting date, and the linked item stay fixed. Use this form to update supporting information.</p>
      <fieldset disabled={busy} className="grid gap-4">
        {entry.action === "inward" && (
          <Field label="Purchase reference"><input name="reference" defaultValue={entry.reference} className={fieldClass} maxLength={70} /></Field>
        )}
        <Field label="Notes">
          <textarea name="notes" defaultValue={entry.notes} className={fieldClass + " resize-y"} rows={2} maxLength={500} />
        </Field>
        <DetailsFields fields={entryFields[entry.action]} details={entry.details} expanded />
      </fieldset>
      <FormActions text="Save details" busy={busy} onClose={onClose} />
    </form>
  );
}
