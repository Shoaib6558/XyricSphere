import { Download } from "lucide-react";
import { useState } from "react";
import { categoryPath } from "../prototype/categories";
import type { Category } from "../prototype/model";
import { card, Empty, secondary } from "../prototype/ui";
import { moneyLabel, reportAmount } from "../prototype/valuation";
import { downloadCsv } from "../prototype/workbooks";

export type SharedValue = { categoryId: string; kind: "fixed_asset" | "consumable"; currency: string | null; units: string; valueMinor: string | null };

export function SharedValuation({ categories, rows }: { categories: Category[]; rows: SharedValue[] }) {
  const [selected, setSelected] = useState("");
  const currencies = [...new Set(rows.flatMap((row) => row.currency ? [row.currency] : []))].sort();
  const currency = currencies.includes(selected) ? selected : currencies[0] ?? "";
  let assets = 0n;
  let consumables = 0n;
  let unpriced = 0n;
  const categoryValues = new Map<string, bigint>();
  for (const row of rows) {
    if (!row.currency) {
      unpriced += BigInt(row.units);
      continue;
    }
    if (row.currency !== currency) continue;
    const value = BigInt(row.valueMinor ?? "0");
    if (row.kind === "fixed_asset") assets += value;
    else consumables += value;
    const name = categoryPath(categories, row.categoryId).main?.name ?? "Uncategorized";
    categoryValues.set(name, (categoryValues.get(name) ?? 0n) + value);
  }
  const groups = [...categoryValues].sort((left, right) => left[1] > right[1] ? -1 : left[1] < right[1] ? 1 : left[0].localeCompare(right[0]));
  const biggest = groups[0]?.[1] ?? 0n;
  const total = assets + consumables;
  const share = total ? Number(assets * 1000n / total) / 10 : 0;
  return (
    <section className={card + " overflow-hidden"} aria-labelledby="shared-valuation">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div><h2 id="shared-valuation" className="text-lg font-bold">Inventory valuation</h2>
          <p className="mt-1 text-sm text-muted">Current shared holdings, grouped by currency.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Shared valuation currency" disabled={!currency} value={currency} onChange={(event) => setSelected(event.target.value)}
            className="min-h-10 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-muted">
            {!currency && <option value="">No priced stock</option>}{currencies.map((code) => <option key={code}>{code}</option>)}
          </select>
          <button className={secondary} onClick={() => downloadCsv("xyric-sphere-shared-valuation",
            ["Main category", "Subcategory", "Tracking type", "Quantity", "Currency", "Stock value"], rows.map((row) => {
              const { main, sub } = categoryPath(categories, row.categoryId);
              return [main?.name ?? "Uncategorized", sub?.name ?? "No subcategory", row.kind === "fixed_asset" ? "Fixed asset" : "Consumable",
                row.units, row.currency ?? "Unpriced", row.valueMinor ? reportAmount(BigInt(row.valueMinor)) : ""];
            }))}><Download className="size-4" /> Export values and quantities</button>
        </div>
      </div>
      <div className="grid border-y border-line sm:grid-cols-3">
        {[[ "Total inventory value", assets + consumables ], [ "Fixed asset value", assets ], [ "Consumables value", consumables ]].map(([label, value], index) => (
          <div key={String(label)} className={"min-w-0 px-5 py-3.5 " + (index === 0 ? "bg-navy text-white" : "bg-tint/50")}>
            <p className={"text-xs font-semibold " + (index === 0 ? "text-accent" : "text-muted")}>{label}</p>
            <p className="mt-2 text-xl font-bold tracking-tight wrap-break-word tabular-nums">{currency ? moneyLabel(BigInt(value), currency) : "Unpriced"}</p>
          </div>
        ))}
      </div>
      {groups.length ? (
        <div className="p-5">
          {total > 0n && <div className="mb-5 flex items-center gap-4 border-b border-line pb-4">
            <div aria-hidden="true" className="grid size-20 shrink-0 place-items-center rounded-full"
              style={{ background: "conic-gradient(var(--color-chart-blue) " + share + "%, var(--color-chart-jade) 0)" }}>
              <div className="size-14 rounded-full bg-surface" />
            </div>
            <div className="grid gap-1.5 text-sm">
              <h3 className="font-bold">Share of priced inventory</h3>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-chart-blue" />Fixed assets {share}%</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-chart-jade" />Consumables {Number((100 - share).toFixed(1))}%</span>
            </div>
          </div>}
          <h3 className="text-sm font-bold">Value by main category</h3>
          <ul className="mt-3 grid gap-3">
            {groups.map(([name, value]) => <li key={name} className="grid min-w-0 gap-1.5 text-xs">
              <div className="flex flex-wrap justify-between gap-1"><span className="wrap-break-word">{name}</span><strong className="tabular-nums">{moneyLabel(value, currency)}</strong></div>
              <div className="h-1.5 rounded-full bg-line" aria-hidden="true"><div className="h-full rounded-full bg-chart-blue" style={{ width: biggest ? Number(value * 1000n / biggest) / 10 + "%" : "0%" }} /></div>
            </li>)}
          </ul>
          {unpriced > 0n && <p className="mt-3 text-xs text-warning">{unpriced.toLocaleString("en")} units excluded from value because cost or currency is missing.</p>}
        </div>
      ) : (
        <Empty>{unpriced > 0n ? unpriced.toLocaleString("en") + " stock units need a price and currency." : "Receive stock with a price and currency to see inventory value."}</Empty>
      )}
    </section>
  );
}
