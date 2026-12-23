import { Download, Printer, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { categoryLabel, matchesCategory } from "./categories";
import { FilterToolbar, SearchField } from "./filter-controls";
import { matchesQuery } from "./search";
import { CategoryFields } from "./category-fields";
import { inventoryValuation, moneyLabel, reportStockState, valueSummary } from "./valuation";
import { valueReportData, type ValuationReportData } from "./valuation-reports";
import { reports, valuationReports, type Report, type ValuationReport } from "./report-types";
import { reportDatePresets, reportWorkspaceThrough } from "./report-period";
import { actions, balances, formatDate, maintenanceStatus, mostRecent, openQuantity, type Entry, type Workspace } from "./model";
import { card, Empty, Field, fieldClass, secondary } from "./ui";
import { downloadCsv, downloadWorkbook, printDocument, type ReportValue } from "./workbooks";

type Filters = {
  asOf: string; from: string; to: string; employee: string; department: string; category: string; subcategory: string;
  item: string; status: string; kind: string; currency: string; location: string; supplier: string;
};
const initial: Filters = { asOf: "", from: "", to: "", employee: "", department: "", category: "", subcategory: "", item: "",
  status: "", kind: "", currency: "", location: "", supplier: "" };
const stockReports: Report[] = ["balances", "register", "available", "low", "damaged"];
const allocationReports: Report[] = ["allocated", "departments", "clearance"];
const peopleReports: Report[] = [...allocationReports, "employeeValue", "missing", "consumption", "history"];
const inventoryStatuses = ["Available", "Low stock", "Assigned", "Damaged", "Under repair", "Archived", "Unavailable"];
const reportStatuses = ["Available", "Low stock", "Assigned", "Returned", "Damaged", "Under repair", "Missing", "Lost", "Archived", "Reported", "Under inspection", "Repaired", "Unrepairable", "Posted", "Unavailable", "Outstanding"];

const numberColumns = /^(units|available|assigned|damaged|maintenance|total|stock value|unit cost|quantity|in maintenance|employees with equipment)\b/i;
const codeColumns = new Set(["Code", "Assignment", "Record", "SKU"]);

function reportCell(heading: string) {
  if (numberColumns.test(heading)) return "text-right whitespace-nowrap tabular-nums";
  if (codeColumns.has(heading)) return "whitespace-nowrap font-mono";
  return "";
}

function state(entry: Entry, entries: Entry[]) {
  if (entry.action === "maintenance") return maintenanceStatus(entry);
  if (entry.action === "return") return entry.condition === "Good" ? "Returned" : entry.condition;
  if (entry.action === "assign") return openQuantity(entry, entries) ? "Assigned" : "Returned";
  return "Posted";
}

function reportData(workspace: Workspace, report: Report, filter: Filters, search: string): { headings: string[]; rows: ReportValue[][]; summary?: ValuationReportData["summary"] } {
  if (Object.hasOwn(valuationReports, report)) return valueReportData(workspace, report as ValuationReport, filter, search);
  if (report === "activity") {
    return {
      headings: ["Date and time", "Change"],
      rows: [...(workspace.activity ?? [])].reverse()
        .filter((entry) => (!filter.from || entry.at.slice(0, 10) >= filter.from) && (!filter.to || entry.at.slice(0, 10) <= filter.to))
        .map((entry) => [new Date(entry.at).toLocaleString(), entry.message]),
    };
  }

  const employees = new Map(workspace.employees.map((record) => [record.id, record]));
  const items = new Map(workspace.items.map((record) => [record.id, record]));
  const isStock = stockReports.includes(report);
  if (isStock) {
    const rows = workspace.items.flatMap((item) => {
      if (!matchesCategory(workspace.categories, item.categoryId, filter.category, filter.subcategory) || (filter.item && item.id !== filter.item)) return [];
      if ((filter.kind && item.kind !== filter.kind) || (filter.location && item.location !== filter.location)) return [];
      const stock = balances(item, workspace.entries);
      const { label: status, statuses, low } = reportStockState(item, stock);
      if (report === "available" && (item.archived || stock.available <= 0)) return [];
      if (report === "low" && (item.archived || !low)) return [];
      if (report === "damaged" && stock.damaged < 1) return [];
      if (filter.status && !statuses.includes(filter.status)) return [];
      if (report === "register") {
        return [[item.id, item.name, categoryLabel(workspace.categories, item.categoryId), item.kind, item.serial,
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
      || ((filter.category || filter.subcategory) && (!item || !matchesCategory(workspace.categories, item.categoryId, filter.category, filter.subcategory))) || (filter.item && filter.item !== entry.itemId)) return [];
    if ((filter.kind && filter.kind !== item?.kind) || (filter.location && filter.location !== item?.location)
      || (filter.supplier && filter.supplier !== entry.details?.fields.supplier)) return [];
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

export function Reports({ workspace, report, initialEmployee = "" }: {
  workspace: Workspace; report: Report; initialEmployee?: string;
}) {
  const [filter, setFilter] = useState({ ...initial, employee: initialEmployee });
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const isValue = Object.hasOwn(valuationReports, report);
  const isStock = stockReports.includes(report) || (isValue && report !== "employeeValue");
  const isActivity = report === "activity";
  const cutoff = isStock ? filter.asOf : filter.to;
  const scoped = reportWorkspaceThrough(workspace, cutoff);
  const { headings, rows: reportRows, summary } = reportData(scoped, report, filter, search);
  const rows = isValue ? reportRows : reportRows.filter((row) => matchesQuery(search, ...row));
  const filterCount = Object.values(filter).filter(Boolean).length;
  const currencies = isValue && report !== "categoryQuantity"
    ? [...new Set([...valueSummary(inventoryValuation(scoped)).totals.keys(), ...(filter.currency && filter.currency !== "unpriced" ? [filter.currency] : [])])].sort() : [];
  const locations = [...new Set(workspace.items.map((item) => item.location).filter(Boolean))].sort();
  const suppliers = [...new Set(workspace.entries.flatMap((entry) => entry.action === "inward" && entry.details?.fields.supplier ? [entry.details.fields.supplier] : []))].sort();
  const datePresets = reportDatePresets();
  const selectedPreset = datePresets.find((preset) => preset.from === filter.from && preset.to === filter.to);
  const departments = [...new Set([...workspace.employees.map((employee) => employee.department), ...workspace.entries.flatMap((entry) => entry.department ? [entry.department] : [])])].sort();
  const fileName = "xyric-sphere-" + report;
  function update(key: keyof Filters, value: string) {
    setFilter((current) => ({ ...current, [key]: value, ...(key === "category" ? { subcategory: "" } : {}) }));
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
      <div className="flex flex-wrap items-end justify-between gap-4 p-4 sm:p-6">
        <div>
          <h1 id="report-title" className="text-[1.8rem] leading-tight font-extrabold tracking-[-0.045em] sm:text-[2.25rem]">{reports[report]}</h1>
          <p className="mt-1.5 text-sm font-medium text-muted">
            {isStock ? (filter.asOf ? "Stock as of " + formatDate(filter.asOf) : "Current stock snapshot")
              : filter.from && filter.to ? formatDate(filter.from) + " – " + formatDate(filter.to)
              : filter.from ? "From " + formatDate(filter.from)
              : filter.to ? "Through " + formatDate(filter.to)
              : "All recorded dates"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={secondary} onClick={() => downloadCsv(fileName, headings, rows)}><Download className="size-4" /> Export CSV</button>
          <button className={secondary} onClick={excel} disabled={exporting}><Download className="size-4" /> {exporting ? "Preparing…" : "Export Excel"}</button>
          <button className={secondary} onClick={() => printDocument(reports[report], headings, rows)}><Printer className="size-4" /> Print / Save PDF</button>
        </div>
      </div>
      {error && <p className="px-5 pb-3 text-sm text-danger" role="alert">{error}</p>}
      <div className="border-t border-line bg-canvas/70">
        <FilterToolbar
          search={<SearchField label="Search report results" placeholder="Search this report" value={search} onChange={setSearch} />}
          summary={rows.length + (rows.length === 1 ? " record" : " records")}
          actions={<button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)} className={secondary}>
            <SlidersHorizontal className="size-4" aria-hidden="true" /> Filters{filterCount ? " (" + filterCount + ")" : ""}
          </button>}
          onReset={search.trim() || filterCount ? () => { setSearch(""); setFilter(initial); } : undefined}
          filters={filtersOpen ? <>
        {isStock ? (
          <Field label="As of date"><input type="date" className={fieldClass} value={filter.asOf} onChange={(event) => update("asOf", event.target.value)} /></Field>
        ) : <>
          <Field label="Date range">
            <select className={fieldClass} value={selectedPreset?.name ?? ""} onChange={(event) => {
              const range = datePresets.find((preset) => preset.name === event.target.value);
              setFilter((current) => ({ ...current, from: range?.from ?? "", to: range?.to ?? "" }));
            }}>
              <option value="">Custom dates or all dates</option>
              {datePresets.map((preset) => <option key={preset.name}>{preset.name}</option>)}
            </select>
          </Field>
          <Field label="From date"><input type="date" className={fieldClass} value={filter.from} max={filter.to || undefined} onChange={(event) => update("from", event.target.value)} /></Field>
          <Field label="To date"><input type="date" className={fieldClass} value={filter.to} min={filter.from || undefined} onChange={(event) => update("to", event.target.value)} /></Field>
        </>}
        {peopleReports.includes(report) && <>
          <Field label="Employee"><select className={fieldClass} value={filter.employee} onChange={(event) => update("employee", event.target.value)}>
            <option value="">All employees</option>{workspace.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </select></Field>
          <Field label="Department"><select className={fieldClass} value={filter.department} onChange={(event) => update("department", event.target.value)}>
            <option value="">All departments</option>{departments.map((department) => <option key={department}>{department}</option>)}
          </select></Field>
        </>}
        {!isActivity && <>
          <CategoryFields categories={workspace.categories} main={filter.category} sub={filter.subcategory}
            onMain={(id) => update("category", id)} onSub={(id) => update("subcategory", id)} />
          <Field label="Inventory item"><select className={fieldClass} value={filter.item} onChange={(event) => update("item", event.target.value)}>
            <option value="">All items</option>{workspace.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field label="Tracking type"><select className={fieldClass} value={filter.kind} onChange={(event) => update("kind", event.target.value)}>
            <option value="">All types</option><option>Fixed asset</option><option>Consumable</option>
          </select></Field>
          <Field label="Storage location"><select className={fieldClass} value={filter.location} onChange={(event) => update("location", event.target.value)}>
            <option value="">All locations</option>{locations.map((location) => <option key={location}>{location}</option>)}
          </select></Field>
          {report !== "employeeValue" && <Field label="Status"><select className={fieldClass} value={filter.status} onChange={(event) => update("status", event.target.value)}>
            <option value="">All statuses</option>{(isStock ? inventoryStatuses : reportStatuses).map((status) => <option key={status}>{status}</option>)}
          </select></Field>}
          {report === "purchases" && <Field label="Supplier"><select className={fieldClass} value={filter.supplier} onChange={(event) => update("supplier", event.target.value)}>
            <option value="">All suppliers</option>{suppliers.map((supplier) => <option key={supplier}>{supplier}</option>)}
          </select></Field>}
          {isValue && report !== "categoryQuantity" && <Field label="Currency"><select className={fieldClass} value={filter.currency} onChange={(event) => update("currency", event.target.value)}>
            <option value="">All currencies</option><option value="unpriced">Unpriced</option>{currencies.map((currency) => <option key={currency}>{currency}</option>)}
          </select></Field>}
        </>}
          </> : undefined}
        />
      </div>
      {summary && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-xs sm:px-5" aria-label="Filtered report totals">
          <strong className="rounded bg-tint px-2.5 py-1.5 text-brand">{summary.units.toLocaleString("en")} units</strong>
          {report !== "categoryQuantity" && [...summary.values].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => (
            <strong key={currency} className="rounded bg-success-bg px-2.5 py-1.5 text-success">{moneyLabel(amount, currency)}</strong>
          ))}
          {report !== "categoryQuantity" && summary.unpriced > 0 && <span className="rounded bg-warning-bg px-2.5 py-1.5 text-warning">{summary.unpriced} units unpriced</span>}
        </div>
      )}
      {rows.length ? (
        <div className="overflow-x-auto focus-visible:outline-offset-[-2px]" tabIndex={0} aria-label="Scrollable report table">
          <table className="w-full text-left text-sm" aria-label={reports[report]}>
            <thead className="border-y border-line bg-canvas text-[11px] font-bold tracking-wide text-muted uppercase"><tr>{headings.map((label) => <th key={label} scope="col" className={"px-4 py-3 whitespace-nowrap " + reportCell(label)}>{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column} className={"px-4 py-3 " + reportCell(headings[column])}>{value || (typeof value === "number" ? 0 : "—")}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      ) : <Empty>No records match this report.</Empty>}
    </section>
  );
}
