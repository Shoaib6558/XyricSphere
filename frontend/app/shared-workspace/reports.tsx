import { useEffect, useState } from "react";
import { ArrowLeft, ChartNoAxesColumnIncreasing, ChevronRight, PanelLeftOpen, X } from "lucide-react";
import { SearchField } from "../prototype/filter-controls";
import { matchesQuery } from "../prototype/search";
import { dateKey } from "../prototype/model";
import { card, Dialog, Field, fieldClass, primary, secondary } from "../prototype/ui";
import { moneyLabel } from "../prototype/valuation";
import { printDocument } from "../prototype/workbooks";
import { CategoryFields } from "../prototype/category-fields";
import type { InventoryCategory } from "./inventory-fields";
import { useWorkflowData } from "./workflow-fields";

type Definition = { key: string; label: string; snapshot: boolean };
type Row = { dated: string | null; code: string | null; item: string | null; party: string | null; state: string | null;
  quantity: string; amount: string | null; currency: string | null; detail: string | null };
type Result = { rows: Row[]; count: number; units: string; headers: string[]; totals: { currency: string; amount: string }[]; hasMore: boolean };
const headings = ["Date", "Code", "Item or category", "Employee, department or source", "Status", "Quantity", "Amount", "Currency", "Details"];
const label = (value: string | null) => value?.replaceAll("_", " ") ?? "";
const cells = (row: Row) => [row.dated, row.code, row.item, row.party, label(row.state), row.quantity,
  row.amount !== null && row.currency ? moneyLabel(BigInt(row.amount), row.currency) : null, row.currency, row.detail];

export function SharedReports({ categories, onPreview, onExpired }: {
  categories: InventoryCategory[]; onPreview: (active: boolean) => void; onExpired: () => void;
}) {
  const [compact, setCompact] = useState(false);
  const [filter, setFilter] = useState("");
  const definitions = useWorkflowData<Definition[]>("/reports", onExpired);
  const [active, setActive] = useState("");
  const selected = definitions.data?.find((report) => report.key === active);
  const [page, setPage] = useState(1);
  const [main, setMain] = useState("");
  const [sub, setSub] = useState("");
  const [through, setThrough] = useState(dateKey);
  const [from, setFrom] = useState("");
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const query = new URLSearchParams({ through, page: String(page) });
  if (!selected?.snapshot && from) query.set("from", from);
  if (main) query.set("main", main);
  if (sub) query.set("sub", sub);
  if (search.trim()) query.set("search", search.trim());
  const valid = Boolean(through && (selected?.snapshot || !from || from <= through));
  const path = selected && valid ? "/reports/" + selected.key + "?" + query : undefined;
  const report = useWorkflowData<Result>(path, onExpired);

  useEffect(() => {
    const viewport = window.matchMedia("(max-width: 1023px)");
    const update = () => setCompact(viewport.matches);
    update();
    viewport.addEventListener("change", update);
    return () => viewport.removeEventListener("change", update);
  }, []);

  function reset() {
    setSearch(""); setMain(""); setSub(""); setFrom(""); setThrough(dateKey()); setPage(1); setExportError("");
  }
  async function exportCsv() {
    if (!path || !selected || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const response = await fetch("/api/v1/live" + path + "&format=csv", { cache: "no-store" });
      if (response.status === 401) onExpired();
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(problem?.title ?? "Could not export this report.");
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "xyric-" + selected.key + ".csv";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not export this report.");
    } finally { setExporting(false); }
  }

  const groups = [
    { label: "Inventory", keys: ["balances", "inventory", "available", "low", "damaged", "missing"] },
    { label: "Valuation and quantities", keys: ["valuation", "value", "subcategoryValue", "quantity", "depreciation"] },
    { label: "Employees and departments", keys: ["employee", "employeeValue", "department", "clearance"] },
    { label: "Operations and history", keys: ["maintenance", "purchases", "consumption", "handovers"] },
  ].map((group) => ({ ...group, items: group.keys.flatMap((key) =>
    (definitions.data ?? []).filter((entry) => entry.key === key && matchesQuery(filter, entry.label, group.label)),
  ) })).filter((group) => group.items.length);
  const list = <nav aria-label="Report types" className="grid gap-4">
    <SearchField label="Find a report" placeholder="Find a report" value={filter} onChange={setFilter} fullWidth />
    {definitions.loading && <p role="status" className="text-sm text-muted">Loading reports…</p>}
    {definitions.error && <p role="alert" className="text-sm text-danger">{definitions.error}</p>}
    {definitions.data && !groups.length && <p className="text-sm text-muted">No reports match your search.</p>}
    {groups.map((group) => <section key={group.label}>
      <h3 className="border-t border-line px-2 pt-3 text-xs font-bold text-muted">{group.label}</h3>
      <ul className="mt-1 grid gap-0.5">{group.items.map((entry) => <li key={entry.key}>
        <button aria-current={entry.key === active ? "page" : undefined} className={"flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm leading-snug font-medium " +
          (entry.key === active ? "bg-tint font-semibold text-brand" : "text-ink hover:bg-canvas")}
          onClick={() => { setActive(entry.key); setPage(1); setMenu(false); setExportError(""); onPreview(true); window.scrollTo(0, 0); }}>
          {entry.label}{entry.key === active && <ChevronRight className="size-3.5" />}
        </button>
      </li>)}</ul>
    </section>)}
  </nav>;

  return <section aria-label="Shared reports" className={menu && !compact ? "grid lg:grid-cols-[16rem_minmax(0,1fr)]" : "min-w-0"}>
    {menu && compact && <Dialog title="Report types" placement="left" onClose={() => setMenu(false)}>{list}</Dialog>}
    {menu && !compact && <aside aria-label="Report sidebar" className="sticky top-[65px] hidden h-[calc(100dvh-65px)] self-start overflow-y-auto border-r border-line bg-surface lg:block">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-4 py-3">
        <h2 className="text-sm font-bold">Report types</h2>
        <button onClick={() => setMenu(false)} aria-label="Close report list" className="rounded-md p-1.5 text-muted hover:bg-canvas"><X className="size-4" /></button>
      </header>
      <div className="px-2 py-4">{list}</div>
    </aside>}
    <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-7">
      {selected ? <div className="mb-5 flex items-center justify-between gap-3">
        <button className={secondary} onClick={() => { setActive(""); setMenu(true); onPreview(false); }}><ArrowLeft className="size-4" />Back to report list</button>
        <strong className="text-sm text-muted">XyricSphere</strong>
      </div> : <>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-[2rem] font-extrabold tracking-[-0.052em] sm:text-[2.4rem]">Reports</h1>
            <p className="mt-1.5 text-sm font-medium text-muted">Choose a report to preview its data, apply filters, and export the results.</p></div>
          <button className={secondary} onClick={() => setMenu(!menu)}><PanelLeftOpen className="size-4" />{menu ? "Hide report list" : "Show report list"}</button>
        </div>
        <div className={card + " grid min-h-64 place-items-center p-6 text-center"}>
          <div><div className="mx-auto grid size-12 place-items-center rounded-xl bg-tint text-brand"><ChartNoAxesColumnIncreasing className="size-6" /></div>
            <h2 className="mt-4 text-lg font-bold">Select a report to preview</h2>
            <p className="mt-2 text-sm text-muted">Choose a report type from the report list.</p>
          </div>
        </div>
      </>}
        {selected && <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{selected.label}</h3>
            <div className="flex flex-wrap gap-2">
              <button className={secondary} disabled={!report.data?.rows.length} onClick={() => report.data && printDocument(selected.label, headings,
                report.data.rows.map((row) => cells(row).map((value) => value ?? "")), ["Through " + through, "Page " + page + " · " + report.data.count + " matching rows"])}>Print current page</button>
              <button className={primary} disabled={!report.data?.count || exporting} onClick={() => void exportCsv()}>{exporting ? "Exporting…" : "Export CSV"}</button>
            </div>
          </div>
          <div className="mb-4 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 xl:grid-cols-3">
            {!selected.snapshot && <Field label="From date"><input type="date" className={fieldClass} value={from}
              onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></Field>}
            <Field label={selected.snapshot ? "As of date" : "Through date"}><input type="date" className={fieldClass} value={through} required
              onChange={(event) => { setThrough(event.target.value); setPage(1); }} /></Field>
            <Field label="Search report"><input type="search" className={fieldClass} placeholder="Item, code, employee or department" maxLength={120} value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></Field>
            <CategoryFields categories={categories} main={main} sub={sub} onMain={(value) => { setMain(value); setSub(""); setPage(1); }}
              onSub={(value) => { setSub(value); setPage(1); }} />
            <div className="self-end"><button className={secondary} onClick={reset}>Reset filters</button></div>
          </div>
          {!valid && <p className="mb-3 text-sm text-danger" role="alert">Choose a valid date or date range.</p>}
          {(report.error || exportError) && <p role="alert" className="mb-3 text-sm text-danger">{report.error || exportError}</p>}
          {report.loading && path && <p role="status" className="text-sm text-muted">Loading report…</p>}
          {report.data && path && <>
            <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Report totals">
              <span>{report.data.count} rows</span><span>{report.data.units} units</span>
              {report.data.totals.map((total) => <strong key={total.currency}>{moneyLabel(BigInt(total.amount), total.currency)}</strong>)}
            </div>
            {report.data.rows.length ? <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full min-w-[56rem] text-left text-sm" aria-label={selected.label}>
                <thead className="bg-tint"><tr>{headings.map((heading) => <th className="px-3 py-2" scope="col" key={heading}>{heading}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{report.data.rows.map((row, rowIndex) => <tr key={rowIndex}>
                  {cells(row).map((value, index) => <td className="max-w-56 px-3 py-2 wrap-break-word" key={headings[index]}>{value || "—"}</td>)}
                </tr>)}</tbody>
              </table>
            </div> : <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">No records match these filters.</p>}
            {(page > 1 || report.data.hasMore) && <div className="mt-4 flex items-center justify-end gap-2">
              <button className={secondary} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous page</button>
              <span className="text-sm">Page {page}</span>
              <button className={secondary} disabled={!report.data.hasMore} onClick={() => setPage(page + 1)}>Next page</button>
            </div>}
          </>}
        </>}
    </main>
  </section>;
}
