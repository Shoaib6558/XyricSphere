import { ArrowRight, Banknote, Boxes, Package, Wallet } from "lucide-react";
import { useState } from "react";
import { categoryPath, childrenOf, mainCategories } from "./categories";
import type { Workspace } from "./model";
import { card, Empty, textButton } from "./ui";
import { inventoryValuation, moneyLabel, quantityValue, valueSummary } from "./valuation";

export function ValueDashboard({ workspace, openCategory, openReport }: {
  workspace: Workspace; openCategory: (id: string) => void; openReport: () => void;
}) {
  const [selectedCurrency, setCurrency] = useState("");
  const [selectedMain, setMain] = useState("");
  const rows = inventoryValuation(workspace);
  const { totals, unpricedUnits } = valueSummary(rows);
  const currencies = [...totals.keys()].sort();
  const currency = totals.has(selectedCurrency) ? selectedCurrency : currencies[0] ?? "";
  const summary = totals.get(currency);

  const groups = selectedMain ? childrenOf(workspace.categories, selectedMain) : mainCategories(workspace.categories);
  const values = groups.map((group) => ({ ...group, value: 0n, priced: 0, unpriced: 0 }));
  const other = { id: "", name: selectedMain ? "No subcategory" : "Uncategorized", value: 0n, priced: 0, unpriced: 0 };
  const lookup = new Map(values.map((group) => [group.id, group]));

  for (const { item, stock, cost } of rows) {
    if (stock.total < 1) continue;
    const category = categoryPath(workspace.categories, item.categoryId);
    if (selectedMain && category.main?.id !== selectedMain) continue;
    const id = selectedMain ? category.sub?.id : category.main?.id;
    const group = (id && lookup.get(id)) || other;
    if (cost?.currency === currency && cost) {
      group.value += quantityValue(cost, stock.total);
      group.priced += stock.total;
    } else if (!cost) group.unpriced += stock.total;
  }
  const breakdown = [...values, other].filter((group) => group.priced > 0 || group.unpriced > 0).sort((a, b) => a.value > b.value ? -1 : a.value < b.value ? 1 : a.name.localeCompare(b.name));
  const biggest = breakdown[0]?.value ?? 0n;

  return (
    <section aria-labelledby="valuation-title" className={card + " overflow-hidden"}>
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="valuation-title" className="text-[17px] font-bold tracking-tight">Inventory valuation</h2>
            <p className="mt-1 text-sm text-muted">Estimated value of current holdings by asset type and category.</p>
          </div>
          <button onClick={openReport} className={textButton}>Open valuation report <ArrowRight className="size-4" aria-hidden="true" /></button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-muted">
            Currency
            <select aria-label="Valuation currency" className="rounded bg-transparent text-ink" disabled={!currency} value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {!currency && <option value="">No priced stock</option>}
              {currencies.map((code) => <option key={code}>{code}</option>)}
            </select>
          </label>
          {unpricedUnits > 0 && <span role="status" className="rounded-lg bg-warning-bg px-2.5 py-1.5 text-xs font-semibold text-warning">
            {unpricedUnits.toLocaleString("en")} units without a price and currency
          </span>}
          {summary && <span className="text-xs text-muted">{summary.quantity.toLocaleString("en")} units valued in {currency}</span>}
        </div>
      </div>
      <div className="grid sm:grid-cols-3">
        {[
          { label: "Total inventory value", value: summary?.total, icon: Wallet, main: true },
          { label: "Fixed asset value", value: summary?.assets, icon: Boxes, main: false },
          { label: "Consumables value", value: summary?.consumables, icon: Package, main: false },
        ].map(({ label, value, icon: Icon, main }) => (
          <div key={label} className={"min-w-0 px-4 py-4 sm:px-5 " + (main ? "bg-linear-to-br from-navy-deep to-brand-hover text-white" : "border-b border-line bg-tint/45 sm:border-r sm:border-b-0")}>
            <div className={"flex items-center gap-2 text-xs font-semibold " + (main ? "text-sidebar-text" : "text-muted")}>
              <Icon aria-hidden="true" className="size-4 shrink-0" /> {label}
            </div>
            <p className="mt-3 text-[1.35rem] leading-tight font-extrabold tracking-tight wrap-break-word tabular-nums lg:text-[1.62rem]">
              {value === undefined ? "Unpriced" : moneyLabel(value, currency)}
            </p>
          </div>
        ))}
      </div>
      <div className="border-t border-line px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Banknote className="size-4 text-brand" aria-hidden="true" /> Value by {selectedMain ? "subcategory" : "main category"}</h3>
          <select aria-label="Value breakdown category" value={selectedMain} onChange={(event) => setMain(event.target.value)} className="max-w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs font-semibold text-muted">
            <option value="">All main categories</option>
            {mainCategories(workspace.categories).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </div>
        {breakdown.length ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 sm:gap-x-5">
            {breakdown.map((group) => (
              <li key={group.id} className="rounded-lg bg-canvas px-3 py-2">
                <div className="flex flex-wrap items-start justify-between gap-1.5 text-xs">
                  {group.id ? <button onClick={() => openCategory(group.id)} className={textButton + " text-left text-xs"}>{group.name}</button> : <strong>{group.name}</strong>}
                  <strong className="tabular-nums">{group.priced ? moneyLabel(group.value, currency) : "Unpriced"}</strong>
                </div>
                <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-chart-blue" style={{ width: biggest ? Number(group.value * 1000n / biggest) / 10 + "%" : "0%" }} />
                </div>
                <p className="mt-1.5 text-[11px] text-muted">{group.priced} priced units{group.unpriced ? " · " + group.unpriced + " unpriced" : ""}</p>
              </li>
            ))}
          </ul>
        ) : <Empty>No stock in this category and currency.</Empty>}
        <p className="mt-4 text-xs leading-relaxed text-muted">Uses the latest priced receipt for each item, or its catalogue purchase price. Each currency is shown separately.</p>
      </div>
    </section>
  );
}
