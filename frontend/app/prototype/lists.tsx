import { Camera } from "lucide-react";
import { useState } from "react";
import { categoryLabel, categoryPath, matchesCategory } from "./categories";
import { CategoryFields } from "./category-fields";
import { FilterToolbar, SearchField } from "./filter-controls";
import { actions, formatDate, maintenanceStatus, mostRecent, openQuantity, type Action, type Entry, type Workspace } from "./model";
import { matchesQuery } from "./search";
import { Badge, card, Empty, Field, fieldClass } from "./ui";
import { inventoryValuation, moneyLabel, quantityValue } from "./valuation";

type Column = { id: string; label: string };
const dataCell = "px-4 py-3.5 leading-snug first:pl-5 last:pr-5";

function DataTable({ columns, rows, label, empty }: {
  columns: Column[]; rows: { id: string; cells: React.ReactNode[] }[]; label: string; empty: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;

  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full text-left text-sm">
        <thead className="border-y border-line bg-canvas text-[11px] font-bold tracking-wide text-muted uppercase">
          <tr>{columns.map((column) => <th key={column.id} scope="col" className={dataCell + " whitespace-nowrap"}>{column.label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => <tr key={row.id} className="transition-colors hover:bg-tint/45 focus-within:bg-tint/45">{row.cells.map((cell, index) => <td key={columns[index].id} className={dataCell}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function RecordButton({ title, id, onOpen }: { title: string; id: string; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="group min-w-32 rounded text-left">
      <span className="block font-bold group-hover:text-brand group-hover:underline">{title}</span>
      <span className="mt-1 block font-mono text-[11px] text-soft">{id}</span>
    </button>
  );
}

export function InventoryList({ workspace, search, onSearch, filter, onFilter, onDetail, categoryFocus }: {
  workspace: Workspace; search: string; onSearch: (value: string) => void; filter: string; onFilter: (value: string) => void;
  onDetail: (id: string) => void; categoryFocus: string;
}) {
  const initial = categoryPath(workspace.categories, categoryFocus);
  const [main, setMain] = useState(initial.main?.id ?? "");
  const [sub, setSub] = useState(initial.sub?.id ?? "");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState("code");
  const visible = inventoryValuation(workspace).flatMap(({ item, stock, cost }) => {
    const category = categoryLabel(workspace.categories, item.categoryId);
    const low = item.minimum > 0 && stock.available <= item.minimum;
    if (filter === "archived" ? !item.archived : item.archived) return [];
    if ((filter === "low" && !low) || (filter === "available" && stock.available === 0) || (filter === "unavailable" && stock.available > 0)) return [];
    if (kind && item.kind !== kind) return [];
    if (!matchesCategory(workspace.categories, item.categoryId, main, sub)) return [];
    if (!matchesQuery(search, item.name, item.id, item.serial, category, item.location, item.details?.fields.sku ?? "", item.details?.fields.brand ?? "", item.details?.fields.supplier ?? "")) return [];
    return [{ item, stock, category, low, cost }];
  });
  if (sort === "name") visible.sort((left, right) => left.item.name.localeCompare(right.item.name));
  if (sort === "stock") visible.sort((left, right) => right.stock.available - left.stock.available || left.item.id.localeCompare(right.item.id));
  const active = Boolean(search.trim() || main || sub || kind || sort !== "code" || filter !== "all");
  function reset() {
    onSearch(""); onFilter("all"); setMain(""); setSub(""); setKind(""); setSort("code");
  }

  return (
    <section className={card + " min-w-0"}>
      <FilterToolbar
        search={<SearchField value={search} onChange={onSearch} label="Search inventory" placeholder="Search item, SKU, serial, or location" />}
        summary={visible.length + " of " + workspace.items.length + " items"}
        onReset={active ? reset : undefined}
        filters={<>
          <CategoryFields categories={workspace.categories} main={main} sub={sub}
            onMain={(id) => { setMain(id); setSub(""); }} onSub={setSub} />
          <Field label="Tracking type"><select className={fieldClass} value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">All tracking types</option><option>Fixed asset</option><option>Consumable</option>
          </select></Field>
          <Field label="Inventory status">
            <select aria-label="Inventory filter" value={filter} onChange={(event) => onFilter(event.target.value)} className={fieldClass}>
              <option value="all">Active inventory</option><option value="low">Low stock only</option>
              <option value="available">Available stock</option><option value="unavailable">Unavailable stock</option><option value="archived">Archived items</option>
            </select>
          </Field>
          <Field label="Sort inventory"><select className={fieldClass} value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="code">Item code</option><option value="name">Item name</option><option value="stock">Available stock, highest first</option>
          </select></Field>
        </>}
      />
      <DataTable
        label="Inventory items" empty="No inventory items match your filters."
        columns={[{ id: "item", label: "Item name" }, { id: "category", label: "Category / subcategory" }, { id: "type", label: "Tracking type" }, { id: "location", label: "Storage location" }, { id: "available", label: "Available" }, { id: "value", label: "Stock value" }, { id: "status", label: "Status" }]}
        rows={visible.map(({ item, stock, category, low, cost }) => ({
          id: item.id,
          cells: [
            <RecordButton key="record" title={item.name} id={item.id} onOpen={() => onDetail(item.id)} />,
            category, item.kind, item.location,
            <strong key="available" className="tabular-nums">{stock.available}</strong>,
            cost ? moneyLabel(quantityValue(cost, stock.total), cost.currency) : "Unpriced",
            item.archived ? <Badge key="archived" tone="neutral">Archived</Badge> : low ? <Badge key="low" tone="amber">Low stock</Badge> : <Badge key="available" tone={stock.available ? "green" : "neutral"}>{stock.available ? "Available" : "Unavailable"}</Badge>,
          ],
        }))}
      />
    </section>
  );
}

function entryStatus(entry: Entry, entries: Entry[]) {
  if (entry.action === "assign") return openQuantity(entry, entries) ? "Assigned" : "Returned";
  if (entry.action === "maintenance") return maintenanceStatus(entry);
  if (entry.action === "return") return entry.condition;
  return "Posted";
}

export function entryBadge(entry: Entry, entries: Entry[]) {
  const status = entryStatus(entry, entries);
  const tone = status === "Assigned" ? "blue"
    : ["Posted", "Returned", "Repaired", "Good"].includes(status) ? "green"
    : status === "Unrepairable" ? "red" : "amber";
  return <Badge tone={tone}>{status}</Badge>;
}

const initialEntryFilters = { from: "", to: "", status: "", department: "", action: "" };

export function EntryList({ workspace, action, search, onSearch, openEntry }: {
  workspace: Workspace; action?: Action; search: string; onSearch: (value: string) => void; openEntry: (id: string) => void;
}) {
  const [filters, setFilters] = useState(initialEntryFilters);
  const people = new Map(workspace.employees.map((employee) => [employee.id, employee]));
  const items = new Map(workspace.items.map((item) => [item.id, item.name]));
  const candidates = mostRecent(workspace.entries).flatMap((entry) => {
    if (action && action !== entry.action) return [];
    const employee = people.get(entry.employeeId);
    return { entry, employee, itemName: items.get(entry.itemId) ?? entry.itemId, department: entry.department ?? employee?.department ?? "", status: entryStatus(entry, workspace.entries) };
  });
  const statuses = [...new Set(candidates.map((entry) => entry.status))].sort();
  const departments = [...new Set(candidates.map((entry) => entry.department).filter(Boolean))].sort();
  const rows = candidates.filter(({ entry, employee, itemName, status, department }) => {
    return (!filters.status || filters.status === status) && (!filters.department || filters.department === department)
      && (!filters.action || filters.action === entry.action) && (!filters.from || entry.date >= filters.from)
      && (!filters.to || entry.date <= filters.to)
      && matchesQuery(search, itemName, entry.id, employee?.name ?? "", department, actions[entry.action].name, entry.reference, status, entry.details?.fields.invoice ?? "", entry.details?.fields.supplier ?? "");
  });
  const active = search.trim() || Object.values(filters).some(Boolean);
  function update(field: keyof typeof initialEntryFilters, value: string) {
    setFilters((current) => ({ ...current, [field]: value }));
  }
  return (
    <section className={card + " min-w-0"}>
      <FilterToolbar
        search={<SearchField label="Search entries" placeholder="Search entry, item, employee, or reference" value={search} onChange={onSearch} />}
        summary={rows.length + " of " + candidates.length + " entries"}
        onReset={active ? () => { setFilters(initialEntryFilters); onSearch(""); } : undefined}
        filters={<>
          {!action && <Field label="Entry type"><select className={fieldClass} value={filters.action} onChange={(event) => update("action", event.target.value)}>
            <option value="">All types</option>{Object.entries(actions).map(([key, current]) => <option key={key} value={key}>{current.name}</option>)}
          </select></Field>}
          <Field label="Entry status"><select className={fieldClass} value={filters.status} onChange={(event) => update("status", event.target.value)}>
            <option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}
          </select></Field>
          <Field label="Department"><select className={fieldClass} value={filters.department} onChange={(event) => update("department", event.target.value)}>
            <option value="">All departments</option>{departments.map((department) => <option key={department}>{department}</option>)}
          </select></Field>
          <Field label="From date"><input type="date" className={fieldClass} value={filters.from} max={filters.to || undefined} onChange={(event) => update("from", event.target.value)} /></Field>
          <Field label="To date"><input type="date" className={fieldClass} value={filters.to} min={filters.from || undefined} onChange={(event) => update("to", event.target.value)} /></Field>
        </>}
      />
      <DataTable
        label="Posted entries" empty="No entries match your filters."
        columns={[{ id: "item", label: "Record" }, { id: "action", label: "Activity" }, { id: "employee", label: "Employee or department" }, { id: "date", label: "Date" }, { id: "qty", label: "Quantity" }, { id: "status", label: "Status" }]}
        rows={rows.map(({ entry, itemName, employee, department }) => ({
          id: entry.id,
          cells: [
            <RecordButton key="item" title={itemName} id={entry.id} onOpen={() => openEntry(entry.id)} />,
            <span key="action" className="inline-flex min-w-25 items-center gap-1.5">{actions[entry.action].verb}{entry.photos.length > 0 && <Camera className="size-3.5 text-muted" aria-label="Has photos" />}</span>,
            employee?.name ?? (department || "—"), <span key="date" className="whitespace-nowrap">{formatDate(entry.date)}</span>,
            entry.quantity, entryBadge(entry, workspace.entries),
          ],
        }))}
      />
    </section>
  );
}

export function EmployeeDirectory({ workspace, openEmployee }: {
  workspace: Workspace; openEmployee: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState("");
  const departments = [...new Set(workspace.employees.map((employee) => employee.department))].sort();
  const employmentStatus = (fields?: Record<string, string>) => fields?.employmentStatus || "Unspecified";
  const statuses = [...new Set(workspace.employees.map((employee) => employmentStatus(employee.details?.fields)))].sort();
  const rows = workspace.employees.filter((employee) => (!department || employee.department === department)
    && (!status || employmentStatus(employee.details?.fields) === status)
    && matchesQuery(search, employee.name, employee.id, employee.department, employee.role, employee.details?.fields.email ?? ""));
  return (
    <section className={card}>
      <FilterToolbar
        search={<SearchField label="Search employees" placeholder="Search name, ID, or email" value={search} onChange={setSearch} />}
        summary={rows.length + " of " + workspace.employees.length + " employees"}
        onReset={search.trim() || department || status ? () => { setSearch(""); setDepartment(""); setStatus(""); } : undefined}
        filters={<>
          <Field label="Department"><select className={fieldClass} value={department} onChange={(event) => setDepartment(event.target.value)}>
            <option value="">All departments</option>{departments.map((name) => <option key={name}>{name}</option>)}
          </select></Field>
          <Field label="Employment status"><select className={fieldClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>{statuses.map((label) => <option key={label}>{label}</option>)}
          </select></Field>
        </>}
      />
      <DataTable
        label="Employees" empty="No employees match your filters."
        columns={[{ id: "name", label: "Employee" }, { id: "role", label: "Designation" }, { id: "team", label: "Department" }, { id: "status", label: "Status" }, { id: "assets", label: "Assigned units" }]}
        rows={rows.map((employee) => ({
          id: employee.id,
          cells: [
            <RecordButton key="employee" title={employee.name} id={employee.id} onOpen={() => openEmployee(employee.id)} />,
            employee.role, employee.department,
            <Badge key="status" tone={employee.details?.fields.employmentStatus === "Active" ? "green" : "neutral"}>{employmentStatus(employee.details?.fields)}</Badge>,
            workspace.entries.reduce((sum, entry) => sum + (entry.action === "assign" && entry.employeeId === employee.id ? openQuantity(entry, workspace.entries) : 0), 0),
          ],
        }))}
      />
    </section>
  );
}
