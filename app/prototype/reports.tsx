import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { actions, balances, maintenanceStatus, mostRecent, openQuantity, type Entry, type Workspace } from "./model";
import { card, Empty, Field, fieldClass, secondary } from "./ui";
import { downloadCsv, downloadWorkbook, printDocument, type ReportValue } from "./workbooks";

const reports = {
  balances: "Stock balance report",
  register: "Complete inventory register",
  available: "Available stock",
  low: "Low stock",
  damaged: "Damaged equipment",
  allocated: "Employee asset allocation",
  departments: "Department asset allocation",
  clearance: "Employee clearance",
  missing: "Missing and lost equipment",
  maintenance: "Asset maintenance",
  purchases: "Asset purchase history",
  consumption: "Consumable issuance",
  history: "Assignment and return history",
  activity: "Prototype change history",
};

type Report = keyof typeof reports;
type Filters = { from: string; to: string; employee: string; department: string; category: string; item: string; status: string };
const initial: Filters = { from: "", to: "", employee: "", department: "", category: "", item: "", status: "" };
const stockReports: Report[] = ["balances", "register", "available", "low", "damaged"];
const allocationReports: Report[] = ["allocated", "departments", "clearance"];
const reportStatuses = ["Available", "Low stock", "Assigned", "Returned", "Damaged", "Under repair", "Missing", "Lost", "Archived", "Reported", "Under inspection", "Repaired", "Unrepairable", "Posted", "Unavailable", "Outstanding"];

function state(entry: Entry, entries: Entry[]) {
  if (entry.action === "maintenance") return maintenanceStatus(entry);
  if (entry.action === "return") return entry.condition === "Good" ? "Returned" : entry.condition;
  if (entry.action === "assign") return openQuantity(entry, entries) ? "Assigned" : "Returned";
  return "Posted";
}

function reportData(workspace: Workspace, report: Report, filter: Filters): { headings: string[]; rows: ReportValue[][] } {
  if (report === "activity") {
    return {
      headings: ["Date and time", "Change"],
      rows: [...(workspace.activity ?? [])].reverse()
        .filter((entry) => (!filter.from || entry.at.slice(0, 10) >= filter.from) && (!filter.to || entry.at.slice(0, 10) <= filter.to))
        .map((entry) => [new Date(entry.at).toLocaleString(), entry.message]),
    };
  }

  const categories = new Map(workspace.categories.map((record) => [record.id, record.name]));
  const employees = new Map(workspace.employees.map((record) => [record.id, record]));
  const items = new Map(workspace.items.map((record) => [record.id, record]));
  const isStock = stockReports.includes(report);
  if (isStock) {
    const rows = workspace.items.flatMap((item) => {
      if ((filter.category && item.categoryId !== filter.category) || (filter.item && item.id !== filter.item)) return [];
      const stock = balances(item, workspace.entries);
      const low = item.minimum > 0 && stock.available <= item.minimum;
      if (report === "available" && (item.archived || stock.available <= 0)) return [];
      if (report === "low" && (item.archived || !low)) return [];
      if (report === "damaged" && stock.damaged < 1) return [];
      const status = item.archived ? "Archived" : low ? "Low stock" : stock.available > 0 ? "Available" : "Unavailable";
      const statuses = [status, ...(stock.assigned > 0 ? ["Assigned"] : []), ...(stock.damaged > 0 ? ["Damaged"] : []), ...(stock.repair > 0 ? ["Under repair"] : [])];
      if (filter.status && !statuses.includes(filter.status)) return [];
      if (report === "register") {
        return [[item.id, item.name, categories.get(item.categoryId) ?? "", item.kind, item.serial,
          item.details?.fields.sku ?? "", item.location, stock.total, status]];
      }
      return [[item.id, item.name, stock.available, stock.assigned, stock.damaged, stock.repair, stock.total, status]];
    });
    const headings = report === "register"
      ? ["Code", "Inventory item", "Category", "Tracking type", "Serial number", "SKU", "Location", "Total", "Status"]
      : ["Code", "Inventory item", "Available", "Assigned", "Damaged", "Maintenance", "Total", "Status"];
    return { headings, rows };
  }

  const isAllocation = allocationReports.includes(report);
  const included = mostRecent(workspace.entries).flatMap((entry) => {
    const employee = employees.get(entry.employeeId);
    const department = entry.department ?? employee?.department ?? "";
    const item = items.get(entry.itemId);
    const itemName = item?.name ?? entry.itemId;
    if ((filter.from && entry.date < filter.from) || (filter.to && entry.date > filter.to)
      || (filter.employee && filter.employee !== entry.employeeId) || (filter.department && department !== filter.department)
      || (filter.category && filter.category !== item?.categoryId) || (filter.item && filter.item !== entry.itemId)) return [];
    const status = report === "clearance" ? "Outstanding" : state(entry, workspace.entries);
    if (filter.status && filter.status !== status) return [];
    if (isAllocation && entry.action !== "assign") return [];
    if (report === "missing" && (entry.action !== "return" || !["Missing", "Lost"].includes(entry.condition))) return [];
    if (report === "maintenance" && entry.action !== "maintenance") return [];
    if (report === "purchases" && entry.action !== "inward") return [];
    if (report === "consumption" && entry.action !== "issue") return [];
    if (report === "history" && entry.action !== "assign" && entry.action !== "return") return [];
    const quantity = isAllocation ? openQuantity(entry, workspace.entries) : entry.quantity;
    if (!quantity) return [];
    return [{ entry, employee: employee?.name ?? "", department, itemName, quantity, status }];
  });

  if (report === "departments") {
    const byDepartment = new Map<string, { units: number; people: Set<string> }>();
    for (const { department, quantity, entry } of included) {
      const label = department || "Unspecified";
      const record = byDepartment.get(label) ?? { units: 0, people: new Set<string>() };
      record.units += quantity;
      record.people.add(entry.employeeId);
      byDepartment.set(label, record);
    }
    return { headings: ["Department", "Employees with equipment", "Assigned units"],
      rows: [...byDepartment].sort(([a], [b]) => a.localeCompare(b)).map(([department, record]) => [department, record.people.size, record.units]) };
  }
  if (report === "purchases") {
    return { headings: ["Reference", "Date", "Item", "Supplier", "Invoice", "Quantity", "Unit cost", "Currency"],
      rows: included.map(({ entry, itemName, quantity }) => [entry.reference || entry.id, entry.date, itemName,
        entry.details?.fields.supplier ?? "", entry.details?.fields.invoice ?? "", quantity, entry.details?.fields.unitCost ?? "", entry.details?.fields.currency ?? ""]) };
  }

  return { headings: ["Record", "Entry date", "Inventory item", "Employee", "Department", "Activity", "Quantity", "Status"],
    rows: included.map(({ entry, employee, department, itemName, quantity, status }) => [
      entry.id, entry.date, itemName, employee, department, actions[entry.action].verb, quantity, status]) };
}

export function Reports({ workspace, initialReport = "balances" }: { workspace: Workspace; initialReport?: Report }) {
  const [report, setReport] = useState<Report>(initialReport);
  const [filter, setFilter] = useState(initial);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const isStock = stockReports.includes(report);
  const isActivity = report === "activity";
  const { headings, rows } = reportData(workspace, report, filter);
  const departments = [...new Set([...workspace.employees.map((employee) => employee.department), ...workspace.entries.flatMap((entry) => entry.department ? [entry.department] : [])])].sort();
  const fileName = "xyric-sphere-" + report;
  function update(key: keyof Filters, value: string) {
    setFilter((current) => ({ ...current, [key]: value }));
  }
  async function excel() {
    setExporting(true);
    setError("");
    try { await downloadWorkbook(fileName, headings, rows); }
    catch { setError("The workbook could not be exported."); }
    finally { setExporting(false); }
  }

  return (
    <section className={card} aria-labelledby="report-title">
      <div className="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 id="report-title" className="font-bold">{reports[report]}</h2>
          <p className="mt-1 text-sm text-muted">{rows.length} {rows.length === 1 ? "record" : "records"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={secondary} onClick={() => downloadCsv(fileName, headings, rows)}><Download className="size-4" /> Export CSV</button>
          <button className={secondary} onClick={excel} disabled={exporting}><Download className="size-4" /> {exporting ? "Preparing…" : "Export Excel"}</button>
          <button className={secondary} onClick={() => printDocument(reports[report], headings, rows)}><Printer className="size-4" /> Print / Save PDF</button>
        </div>
      </div>
      {error && <p className="px-5 pb-3 text-sm text-danger" role="alert">{error}</p>}
      <div className="grid gap-3 border-t border-line bg-canvas/50 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4">
        <Field label="Report">
          <select className={fieldClass} value={report} onChange={(event) => { setReport(event.target.value as Report); setFilter(initial); }}>
            {Object.entries(reports).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
        {!isStock && <>
          <Field label="From date"><input type="date" className={fieldClass} value={filter.from} max={filter.to || undefined} onChange={(event) => update("from", event.target.value)} /></Field>
          <Field label="To date"><input type="date" className={fieldClass} value={filter.to} min={filter.from || undefined} onChange={(event) => update("to", event.target.value)} /></Field>
        </>}
        {!isStock && !isActivity && <>
          <Field label="Employee"><select className={fieldClass} value={filter.employee} onChange={(event) => update("employee", event.target.value)}>
            <option value="">All employees</option>{workspace.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </select></Field>
          <Field label="Department"><select className={fieldClass} value={filter.department} onChange={(event) => update("department", event.target.value)}>
            <option value="">All departments</option>{departments.map((department) => <option key={department}>{department}</option>)}
          </select></Field>
        </>}
        {!isActivity && <>
          <Field label="Category"><select className={fieldClass} value={filter.category} onChange={(event) => update("category", event.target.value)}>
            <option value="">All categories</option>{workspace.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></Field>
          <Field label="Inventory item"><select className={fieldClass} value={filter.item} onChange={(event) => update("item", event.target.value)}>
            <option value="">All items</option>{workspace.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field label="Status"><select className={fieldClass} value={filter.status} onChange={(event) => update("status", event.target.value)}>
            <option value="">All statuses</option>{reportStatuses.map((status) => <option key={status}>{status}</option>)}
          </select></Field>
        </>}
      </div>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" aria-label={reports[report]}>
            <thead className="border-y border-line bg-canvas text-xs text-muted"><tr>{headings.map((label) => <th key={label} scope="col" className="px-4 py-3 whitespace-nowrap">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column} className="px-4 py-3">{value || (typeof value === "number" ? 0 : "—")}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      ) : <Empty>No records match this report.</Empty>}
    </section>
  );
}
