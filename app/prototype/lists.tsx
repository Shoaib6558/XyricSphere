import { Camera, ChevronRight, Download, Search } from "lucide-react";
import { actions, balances, formatDate, mostRecent, openQuantity, type Action, type Entry, type Workspace } from "./model";
import { Badge, card, Empty, fieldClass, secondary } from "./ui";

export function SearchField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <label className="relative block w-full sm:max-w-72">
      <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-soft" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass + " pl-9"} />
    </label>
  );
}

type Column = { id: string; label: string; className?: string };
const dataCell = "px-4 py-3.5 leading-snug first:pl-5 last:pr-5";

function DataTable({ columns, rows, label, empty }: {
  columns: Column[]; rows: { id: string; cells: React.ReactNode[] }[]; label: string; empty: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;

  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full text-left text-sm">
        <thead className="border-y border-line bg-canvas text-xs font-semibold text-muted">
          <tr>{columns.map((column) => <th key={column.id} scope="col" className={dataCell + " whitespace-nowrap " + (column.className ?? "")}>{column.label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => <tr key={row.id} className="hover:bg-tint/30">{row.cells.map((cell, index) => <td key={columns[index].id} className={dataCell}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function RecordButton({ title, id, onOpen }: { title: string; id: string; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="group min-w-32 rounded text-left">
      <span className="block font-semibold group-hover:text-brand group-hover:underline">{title}</span>
      <span className="mt-1 block font-mono text-[11px] text-soft">{id}</span>
    </button>
  );
}

function matches(query: string, ...values: string[]) {
  return values.some((value) => value.toLowerCase().includes(query.trim().toLowerCase()));
}

export function InventoryList({ workspace, search, onSearch, filter, onFilter, onDetail }: {
  workspace: Workspace; search: string; onSearch: (value: string) => void; filter: string; onFilter: (value: string) => void; onDetail: (id: string) => void;
}) {
  const visible = workspace.items.flatMap((item) => {
    const stock = balances(item, workspace.entries);
    const category = workspace.categories.find((record) => record.id === item.categoryId)?.name ?? "";
    const low = item.minimum > 0 && stock.available <= item.minimum;
    if (filter === "low" && !low) return [];
    if (filter !== "all" && filter !== "low" && category !== filter) return [];
    if (!matches(search, item.name, item.id, item.serial, category, item.location, item.details?.fields.sku ?? "", item.details?.fields.brand ?? "", item.details?.fields.supplier ?? "")) return [];
    return [{ item, stock, category, low }];
  });

  return (
    <section className={card + " min-w-0"}>
      <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <SearchField value={search} onChange={onSearch} label="Search inventory" />
        <select aria-label="Inventory filter" value={filter} onChange={(event) => onFilter(event.target.value)} className={fieldClass + " w-auto max-w-full"}>
          <option value="all">All categories</option><option value="low">Low stock only</option>
          {workspace.categories.map((category) => <option key={category.id}>{category.name}</option>)}
        </select>
        <span className="ml-auto text-xs text-muted">{visible.length} of {workspace.items.length} items</span>
      </div>
      <DataTable
        label="Inventory items" empty="No inventory items match your search."
        columns={[{ id: "item", label: "Item name" }, { id: "category", label: "Category" }, { id: "type", label: "Tracking type" }, { id: "location", label: "Storage location" }, { id: "available", label: "Available" }, { id: "status", label: "Status" }]}
        rows={visible.map(({ item, stock, category, low }) => ({
          id: item.id,
          cells: [
            <RecordButton key="record" title={item.name} id={item.id} onOpen={() => onDetail(item.id)} />,
            category, item.kind, item.location,
            <strong key="available" className="tabular-nums">{stock.available}</strong>,
            low ? <Badge key="low" tone="amber">Low stock</Badge> : <Badge key="available" tone={stock.available ? "green" : "neutral"}>{stock.available ? "Available" : "Unavailable"}</Badge>,
          ],
        }))}
      />
    </section>
  );
}

export function entryBadge(entry: Entry, entries: Entry[]) {
  if (entry.action === "assign") return openQuantity(entry, entries) ? <Badge>Assigned</Badge> : <Badge tone="green">Returned</Badge>;
  if (entry.action === "maintenance") return entry.completed ? <Badge tone="green">Complete</Badge> : <Badge tone="amber">In maintenance</Badge>;
  if (entry.action === "return") return <Badge tone={entry.condition === "Good" ? "green" : "amber"}>{entry.condition}</Badge>;
  return <Badge tone="green">Posted</Badge>;
}

export function EntryList({ workspace, action, search, onSearch, openEntry }: {
  workspace: Workspace; action?: Action; search: string; onSearch: (value: string) => void; openEntry: (id: string) => void;
}) {
  const entries = mostRecent(workspace.entries).flatMap((entry) => {
    const item = workspace.items.find((record) => record.id === entry.itemId);
    const employee = workspace.employees.find((record) => record.id === entry.employeeId);
    const itemName = item?.name ?? entry.itemId;
    if ((action && action !== entry.action) || !matches(search, itemName, entry.id, employee?.name ?? "", actions[entry.action].name, entry.reference, entry.details?.fields.invoice ?? "", entry.details?.fields.supplier ?? "")) return [];
    return [{ entry, itemName, employee }];
  });

  return (
    <section className={card + " min-w-0"}>
      <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
        <SearchField label="Search entries" value={search} onChange={onSearch} />
        <span className="shrink-0 text-xs text-muted">{entries.length} entries</span>
      </div>
      <DataTable
        label="Posted entries" empty="No entries match your search."
        columns={[{ id: "item", label: "Record" }, { id: "action", label: "Activity" }, { id: "employee", label: "Employee" }, { id: "date", label: "Date" }, { id: "qty", label: "Quantity" }, { id: "status", label: "Status" }]}
        rows={entries.map(({ entry, itemName, employee }) => ({
          id: entry.id,
          cells: [
            <RecordButton key="item" title={itemName} id={entry.id} onOpen={() => openEntry(entry.id)} />,
            <span key="action" className="inline-flex min-w-25 items-center gap-1.5">{actions[entry.action].verb}{entry.photos.length > 0 && <Camera className="size-3.5 text-muted" aria-label="Has photos" />}</span>,
            employee?.name ?? "—", <span key="date" className="whitespace-nowrap">{formatDate(entry.date)}</span>,
            entry.quantity, entryBadge(entry, workspace.entries),
          ],
        }))}
      />
    </section>
  );
}

export function Directory({ workspace, view, openEmployee, openCategory }: {
  workspace: Workspace; view: "employees" | "categories"; openEmployee: (id: string) => void; openCategory: (name: string) => void;
}) {
  return (
    <section className={card}>
      {view === "employees" ? (
        <DataTable
          label="Employees" empty="No employees have been added."
          columns={[{ id: "name", label: "Employee" }, { id: "role", label: "Designation" }, { id: "team", label: "Department" }, { id: "assets", label: "Assigned units" }]}
          rows={workspace.employees.map((employee) => ({
            id: employee.id,
            cells: [
              <RecordButton key="employee" title={employee.name} id={employee.id} onOpen={() => openEmployee(employee.id)} />,
              employee.role, employee.department,
              workspace.entries.reduce((sum, entry) => sum + (entry.action === "assign" && entry.employeeId === employee.id ? openQuantity(entry, workspace.entries) : 0), 0),
            ],
          }))}
        />
      ) : (
        <ul className="divide-y divide-line">
          {workspace.categories.map((category) => (
            <li key={category.id}>
              <button onClick={() => openCategory(category.name)} className="flex w-full items-center justify-between gap-3 rounded-lg px-5 py-4 text-left hover:bg-canvas">
                <span><strong className="block text-sm">{category.name}</strong><span className="text-xs text-muted">{workspace.items.filter((item) => item.categoryId === category.id).length} items</span></span>
                <ChevronRight className="size-4 text-muted" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function csvCell(value: string | number) {
  const text = String(value);
  const safe = /^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function Reports({ workspace }: { workspace: Workspace }) {
  const rows = workspace.items.map((item) => ({ item, balance: balances(item, workspace.entries) }));
  const columns = ["Code", "Inventory item", "Available", "Assigned", "Damaged", "Maintenance", "Total"];
  const stockRows = rows.map(({ item, balance }) => [item.id, item.name, balance.available, balance.assigned, balance.damaged, balance.repair, balance.total]);
  const reportColumns = columns.map((label) => ({ label, id: label }));
  const [codeColumn, ...otherColumns] = reportColumns;

  function download() {
    const csv = [columns, ...stockRows].map((line) => line.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "xyric-sphere-stock-report.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className={card} aria-labelledby="stock-report">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div><h2 id="stock-report" className="font-bold">Stock balance report</h2><p className="mt-1 text-sm text-muted">Current balances from posted prototype entries.</p></div>
        <button className={secondary} onClick={download}><Download className="size-4" /> Export CSV</button>
      </div>
      <DataTable label="Stock balances" empty="Add an inventory item to see stock balances." columns={[{ ...codeColumn, className: "min-w-25" }, ...otherColumns]}
        rows={stockRows.map(([id, ...cells]) => ({ id: String(id), cells: [<span key="code" className="whitespace-nowrap font-mono text-xs text-muted">{id}</span>, ...cells] }))} />
    </section>
  );
}
