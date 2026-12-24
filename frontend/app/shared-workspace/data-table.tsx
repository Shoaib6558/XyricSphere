import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3 } from "lucide-react";
import { Empty, secondary } from "../prototype/ui";

type Column<T> = {
  label: string;
  value?: (row: T) => string | number | null;
  cell?: (row: T) => ReactNode;
  numeric?: boolean;
};

const compare = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function DataTable<T>({ name, rows, columns, rowKey, empty = "No records yet.", loading, customize, paged }: {
  name: string; rows: T[]; columns: Column<T>[]; rowKey: (row: T, index: number) => string | number;
  empty?: string; loading?: boolean; customize?: boolean; paged?: boolean;
}) {
  const [sort, setSort] = useState<{ label: string; descending: boolean }>();
  const [hidden, setHidden] = useState<string[]>([]);
  const [size, setSize] = useState(0);
  const [page, setPage] = useState(1);
  const shown = columns.filter((column) => !hidden.includes(column.label));
  const order = shown.find((column) => column.label === sort?.label)?.value;
  const sorted = order ? [...rows].sort((a, b) => {
    const first = order(a);
    const second = order(b);
    const result = typeof first === "number" && typeof second === "number" ? first - second :
      compare.compare(String(first ?? ""), String(second ?? ""));
    return sort?.descending ? -result : result;
  }) : rows;
  const pages = size ? Math.ceil(rows.length / size) : 1;
  const current = Math.min(page, pages);
  const visible = size ? sorted.slice((current - 1) * size, current * size) : sorted;
  if (loading) return <div role="status" className="grid gap-3 border-t border-line px-5 py-4">
    <span className="sr-only">Loading {name}</span>
    {[0, 1, 2].map((line) => <div key={line} className="h-9 rounded-md bg-canvas motion-safe:animate-pulse" />)}
  </div>;
  if (!rows.length) return <Empty>{empty}</Empty>;

  return <>
    {(customize || rows.length > 10) && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line px-4 py-2 text-xs text-muted">
      {paged && <span className="mr-auto">Sorting applies to this page</span>}
      {rows.length > 10 && <label className="flex items-center gap-2">Rows per view
        <select className="rounded-md border border-line bg-surface px-2 py-1.5" value={size}
          onChange={(event) => { setSize(Number(event.target.value)); setPage(1); }}>
          <option value={0}>All loaded</option>
          {[10, 25, 50].filter((count) => count < rows.length).map((count) => <option key={count}>{count}</option>)}
        </select>
      </label>}
      {customize && <details className="relative">
        <summary className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 font-semibold text-brand marker:hidden">
          <Columns3 className="size-4" aria-hidden="true" />Columns
        </summary>
        <div className="absolute right-0 z-10 grid min-w-52 gap-2 rounded-lg border border-line bg-surface p-3 shadow-lg">
          {columns.map(({ label }) => <label className="flex gap-2" key={label}>
            <input type="checkbox" className="accent-brand" checked={!hidden.includes(label)}
              disabled={shown.length === 1 && !hidden.includes(label)}
              onChange={(event) => setHidden(event.target.checked ? hidden.filter((key) => key !== label) : [...hidden, label])} />
            {label}
          </label>)}
        </div>
      </details>}
    </div>}
    <div role="region" aria-label={name + " table"} tabIndex={0} className="max-w-full overflow-x-auto focus-visible:outline-offset-[-2px]">
      <table aria-label={name} className="w-full min-w-max text-left text-sm">
        <thead className="border-y border-line"><tr>
          {shown.map(({ label, value, numeric }) => {
            const active = sort?.label === label;
            const Arrow = active ? sort.descending ? ArrowDown : ArrowUp : ArrowUpDown;
            return <th key={label} scope="col" aria-sort={active ? sort.descending ? "descending" : "ascending" : undefined}
              className={"px-4 py-3 " + (numeric ? "text-right" : "")}>
              {value ? <button type="button" className="inline-flex items-center gap-1.5 hover:text-brand"
                onClick={() => { setSort({ label, descending: active && !sort.descending }); setPage(1); }}>
                {label}<Arrow aria-hidden="true" className={"size-3.5 " + (active ? "text-brand" : "text-soft")} />
              </button> : label}
            </th>;
          })}
        </tr></thead>
        <tbody className="divide-y divide-line">
          {visible.map((row, index) => <tr key={rowKey(row, index)}>
            {shown.map(({ label, cell, value, numeric }) => <td key={label}
              className={"max-w-64 px-4 py-3 " + (numeric ? "text-right tabular-nums" : "")}>
              {cell ? cell(row) : value?.(row) ?? "—"}
            </td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
    {pages > 1 && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line p-3 text-xs">
      <button className={secondary} disabled={current === 1} onClick={() => setPage(current - 1)}>Previous rows</button>
      <span>{current} of {pages}</span>
      <button className={secondary} disabled={current === pages} onClick={() => setPage(current + 1)}>Next rows</button>
    </div>}
  </>;
}
