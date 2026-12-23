import { Download, Printer, Upload } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  assignedEquipment, formatDate, maintenanceOptions, type Employee, type Entry, type MaintenanceStage, type Supplier, type Workspace,
} from "./model";
import { FilterToolbar, SearchField } from "./filter-controls";
import { matchesQuery } from "./search";
import { card, Empty, Field, fieldClass, primary, secondary } from "./ui";
import { downloadCsv, downloadWorkbook, inventoryHeaders, printDocument, readInventoryWorkbook } from "./workbooks";

export function WorkbookImport({ busy, onImport }: { busy: boolean; onImport: (rows: unknown[][]) => void }) {
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");

  async function select(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("inventoryWorkbook");
    if (!(file instanceof File) || !file.size) return;
    setError("");
    setReading(true);
    try { onImport(await readInventoryWorkbook(file)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "The workbook could not be opened."); }
    finally { setReading(false); }
  }

  return (
    <form className="grid gap-4" onSubmit={select}>
      <p className="text-sm text-muted">Use existing category names in the template. The import adds new items and validates the whole workbook before saving.</p>
      <div>
        <button type="button" className={secondary} onClick={() => {
          setError("");
          void downloadWorkbook("xyric-sphere-inventory-template", inventoryHeaders, []).catch(() => setError("The inventory template could not be downloaded."));
        }}><Download className="size-4" /> Download Excel template</button>
      </div>
      <Field label="Inventory workbook"><input className={fieldClass} type="file" name="inventoryWorkbook" accept=".xlsx" required /></Field>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex justify-end"><button className={primary} disabled={busy || reading}><Upload className="size-4" />{busy || reading ? "Importing…" : "Import items"}</button></div>
    </form>
  );
}

export async function optionalInvoice(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || !value.size) return undefined;
  const header = await value.slice(0, 5).text();
  if (header !== "%PDF-" || value.size > 10 * 1024 * 1024) {
    throw new Error("Choose a valid invoice PDF up to 10 MB.");
  }
  return new File([value], value.name, { type: "application/pdf" });
}

export function ReceiptInvoice({ entry, busy, onSave }: { entry: Entry; busy: boolean; onSave: (file: FormDataEntryValue | null) => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!entry.invoice) return;
    const objectUrl = URL.createObjectURL(entry.invoice);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [entry.invoice]);

  return (
    <form className="grid gap-2 rounded-lg border border-line p-4" onSubmit={(event) => {
      event.preventDefault(); onSave(new FormData(event.currentTarget).get("invoiceFile"));
    }}>
      {url && entry.invoice && <a className="text-sm font-semibold text-brand hover:underline" href={url} download={entry.invoice.name}>Download {entry.invoice.name}</a>}
      <Field label={entry.invoice ? "Replace invoice PDF" : "Attach invoice PDF"}>
        <input name="invoiceFile" type="file" accept="application/pdf,.pdf" className={fieldClass} required />
      </Field>
      <div><button className={secondary} disabled={busy}>Save invoice</button></div>
    </form>
  );
}

export function MaintenanceControl({ entry, busy, change }: { entry: Entry; busy: boolean; change: (stage: MaintenanceStage) => void }) {
  const options = maintenanceOptions(entry);
  if (!options.length) return null;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault(); change(String(new FormData(event.currentTarget).get("stage")) as MaintenanceStage);
    }}>
      <Field label="Update maintenance status">
        <select className={fieldClass} name="stage" defaultValue="" required>
          <option value="" disabled>Choose next status</option>
          {options.map((stage) => <option key={stage}>{stage}</option>)}
        </select>
      </Field>
      <button className={secondary} disabled={busy}>Save status</button>
    </form>
  );
}

export function Suppliers({ records, open }: { records: Supplier[]; open: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const visible = records.filter((supplier) => matchesQuery(search, supplier.name, supplier.id, supplier.email, supplier.phone));
  return (
    <section className={card} aria-label="Supplier directory">
      <FilterToolbar search={<SearchField label="Search suppliers" placeholder="Search by supplier, code, or contact" value={search} onChange={setSearch} />}
        summary={visible.length + " of " + records.length + " suppliers"} onReset={search.trim() ? () => setSearch("") : undefined} />
      {visible.length ? (
        <ul className="divide-y divide-line border-t border-line">
          {visible.map((supplier) => (
            <li key={supplier.id}>
              <button className="flex w-full flex-wrap items-center justify-between gap-2 px-5 py-4 text-left hover:bg-canvas" onClick={() => open(supplier.id)}>
                <span><strong className="block text-sm">{supplier.name}</strong><span className="text-xs text-muted">{supplier.id}</span></span>
                <span className="text-xs text-muted">{[supplier.email, supplier.phone].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty>{records.length ? "No suppliers match your search." : "Add suppliers to make their names available in inventory and receipt forms."}</Empty>}
    </section>
  );
}

export function HandoverPrint({ workspace, entry }: { workspace: Workspace; entry: Entry }) {
  const rows = (entry.handoverId ? workspace.entries.filter((line) => line.handoverId === entry.handoverId) : [entry])
    .map((line) => {
      const item = workspace.items.find((record) => record.id === line.itemId);
      return [line.id, item?.name ?? line.itemId, item?.serial || "—", line.quantity, line.details?.fields.issueCondition ?? ""];
    });
  const employee = workspace.employees.find((record) => record.id === entry.employeeId);
  const notes = [
    [entry.handoverId ?? entry.id, formatDate(entry.date)].join(" · "),
    "Employee — " + [employee?.name ?? entry.employeeId, entry.department ?? employee?.department].filter(Boolean).join(" · "),
    ...(entry.details?.fields.issuedBy ? ["Issued by — " + entry.details.fields.issuedBy] : []),
    ...(entry.details?.fields.expectedReturn ? ["Expected return — " + formatDate(entry.details.fields.expectedReturn)] : []),
  ];

  return (
    <div className="flex flex-wrap gap-2">
      <button className={secondary} onClick={() => printDocument("Asset handover", ["Assignment", "Item", "Serial", "Quantity", "Issue condition"], rows, notes)}><Printer className="size-4" /> Print handover</button>
      <button className={secondary} onClick={() => printDocument("Employee acknowledgment", ["Assignment", "Item", "Serial", "Quantity", "Issue condition"], rows, [...notes, "I acknowledge receipt of the equipment listed below."])}><Printer className="size-4" /> Print acknowledgment</button>
    </div>
  );
}

export function EmployeePrint({ workspace, employee }: { workspace: Workspace; employee: Employee }) {
  const headings = ["Assignment", "Item", "Serial", "Outstanding units", "Return verified"];
  const rows = assignedEquipment(workspace, employee.id).map(({ entry, quantity }) => {
    const item = workspace.items.find((record) => record.id === entry.itemId);
    return [entry.id, item?.name ?? entry.itemId, item?.serial ?? "", quantity, ""];
  });
  return (
    <div className="flex flex-wrap gap-2">
      <button className={secondary} onClick={() => printDocument("Employee clearance checklist", headings,
        rows.length ? rows : [["", "No equipment outstanding", "", 0, ""]],
        [employee.name + " · " + employee.id, employee.department, employee.details?.fields.employmentStatus ?? ""])}><Printer className="size-4" /> Print clearance</button>
      <button className={secondary} onClick={() => downloadCsv("xyric-sphere-allocation-" + employee.id.toLowerCase(), headings.slice(0, 4), rows.map((row) => row.slice(0, 4)))}>
        <Download className="size-4" /> Export allocation
      </button>
    </div>
  );
}
