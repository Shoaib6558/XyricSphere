import { useEffect, useRef, useState } from "react";
import { dateKey } from "../prototype/model";
import { Field, fieldClass, primary, secondary } from "../prototype/ui";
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

export function SharedReports({ categories, onClose, onExpired }: {
  categories: InventoryCategory[]; onClose: () => void; onExpired: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const definitions = useWorkflowData<Definition[]>("/reports", onExpired);
  const [active, setActive] = useState("inventory");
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
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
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

  return <dialog ref={dialog} aria-labelledby="shared-report-heading" onCancel={(event) => { event.preventDefault(); onClose(); }}
    className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-canvas text-ink backdrop:bg-navy/40">
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-3 sm:px-6">
      <button className={secondary} onClick={onClose}>Back to workspace</button>
      <button className={secondary} aria-controls="shared-report-navigation" aria-expanded={menu} onClick={() => setMenu((open) => !open)}>Report menu</button>
      <h2 id="shared-report-heading" className="ml-auto text-base font-bold sm:text-xl">Shared reports</h2>
    </header>
    <div className="flex min-h-0 flex-col lg:flex-row">
      {menu && <nav id="shared-report-navigation" aria-label="Report types" className="grid content-start gap-1 border-b border-line bg-surface p-3 sm:grid-cols-2 lg:min-h-[calc(100dvh-4rem)] lg:w-64 lg:shrink-0 lg:grid-cols-1 lg:border-r lg:border-b-0">
        {definitions.loading && <p role="status" className="px-3 text-sm text-muted">Loading reports…</p>}
        {definitions.error && <p role="alert" className="px-3 text-sm text-danger">{definitions.error}</p>}
        {definitions.data?.map((definition) => <button key={definition.key} aria-current={definition.key === active ? "page" : undefined}
          className={"rounded-lg px-3 py-2 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand " + (definition.key === active ? "bg-tint text-brand" : "hover:bg-canvas")}
          onClick={() => { setActive(definition.key); setPage(1); setMenu(false); setExportError(""); }}>{definition.label}</button>)}
      </nav>}
      <main className="min-w-0 flex-1 p-4 sm:p-6">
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
    </div>
  </dialog>;
}
