import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, Boxes, CalendarDays, ClipboardList, Package, TriangleAlert, Users, Wrench,
} from "lucide-react";
import { useState } from "react";
import { mainCategories, matchesCategory } from "./categories";
import { ValueDashboard } from "./value-dashboard";
import { actions, balances, dateKey, formatDate, mostRecent, numberFormat, openQuantity, type Workspace } from "./model";
import { Badge, card, Empty, textButton } from "./ui";

export function Dashboard({ workspace, viewInventory, viewValuation, viewActivity, openEntry }: {
  workspace: Workspace; viewInventory: (lowStock?: boolean, category?: string) => void; viewValuation: () => void;
  viewActivity: () => void; openEntry: (id: string) => void;
}) {
  const [period, setPeriod] = useState(6);
  const [chartView, setChartView] = useState("Stock movements");
  const [activityView, setActivityView] = useState("All activity");
  const activeItems = workspace.items.filter((item) => !item.archived);
  const stock = activeItems.map((item) => ({ item, ...balances(item, workspace.entries) }));
  const available = stock.reduce((sum, row) => sum + row.available, 0);
  const assigned = stock.reduce((sum, row) => sum + row.assigned, 0);
  const total = stock.reduce((sum, row) => sum + row.total, 0);
  const damaged = stock.reduce((sum, row) => sum + row.damaged, 0);
  const maintenance = stock.reduce((sum, row) => sum + row.repair, 0);
  const allocation = workspace.entries.filter((entry) => entry.action === "assign" && openQuantity(entry, workspace.entries) > 0);
  const people = new Set(allocation.map((entry) => entry.employeeId)).size;
  const departmentUnits = new Map<string, number>();
  for (const entry of allocation) {
    const name = entry.department ?? workspace.employees.find((employee) => employee.id === entry.employeeId)?.department ?? "Unspecified";
    departmentUnits.set(name, (departmentUnits.get(name) ?? 0) + openQuantity(entry, workspace.entries));
  }
  const lowStock = stock.filter((row) => row.item.minimum > 0 && row.available <= row.item.minimum);
  const metrics = [
    { title: "Inventory items", value: activeItems.length, icon: Boxes, tone: "bg-tint text-brand", detail: mainCategories(workspace.categories).length + " main categories" },
    { title: "Available stock", value: available, icon: Package, tone: "bg-success-bg text-success", detail: "Units ready to use" },
    { title: "Assigned assets", value: assigned, icon: ClipboardList, tone: "bg-violet-bg text-violet", detail: "Units with employees" },
    { title: "Low stock items", value: lowStock.length, icon: TriangleAlert, tone: "bg-warning-bg text-warning", detail: "At or below minimum" },
  ];
  const otherMetrics = [
    { label: "Total assets and stock", count: total, icon: Package },
    { label: "Items under maintenance", count: maintenance, icon: Wrench },
    { label: "Damaged units", count: damaged, icon: TriangleAlert },
    { label: "Employees with assets", count: people, icon: Users },
  ];
  const today = new Date();
  const months = Array.from({ length: period }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() - period + index + 1, 1);
    const key = dateKey(date).slice(0, 7);
    const entries = workspace.entries.filter((entry) => entry.date.startsWith(key));
    return {
      key,
      label: new Intl.DateTimeFormat("en", { month: "short" }).format(date),
      received: chartView === "Stock movements"
        ? entries.reduce((sum, entry) => sum + (entry.action === "inward" ? entry.quantity : 0), 0) : 0,
      issued: entries.reduce((sum, entry) => sum + (
        (chartView === "Stock movements" && (entry.action === "issue" || entry.action === "assign"))
        || (chartView === "Asset allocations" && entry.action === "assign")
        || (chartView === "Consumable usage" && entry.action === "issue") ? entry.quantity : 0), 0),
    };
  });

  const issuedLabel = chartView === "Asset allocations" ? "Assigned" : chartView === "Consumable usage" ? "Consumed" : "Issued";
  const chartMaximum = Math.max(20, Math.ceil(Math.max(...months.flatMap(({ received, issued }) => [received, issued])) / 20) * 20);
  const categories = mainCategories(workspace.categories).map((category) => ({
    ...category,
    count: activeItems.filter((item) => matchesCategory(workspace.categories, item.categoryId, category.id, "")).length,
  }));
  const categoryColors = ["var(--color-chart-blue)", "var(--color-chart-light)", "var(--color-chart-slate)", "var(--color-chart-jade)", "var(--color-chart-clay)"];
  let progress = 0;
  const stops = categories.flatMap((category, index) => {
    if (!category.count) return [];
    const beginning = progress;
    progress += category.count / activeItems.length * 100;
    return [categoryColors[index % categoryColors.length] + " " + beginning + "% " + progress + "%"];
  });
  const ringFill = stops.length ? "conic-gradient(" + stops.join(", ") + ")" : "var(--color-line)";
  const recent = mostRecent(workspace.entries).filter((entry) => activityView === "All activity"
    || (activityView === "Assignments" && entry.action === "assign") || (activityView === "Returns" && entry.action === "return")).slice(0, 5);

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(({ title, value, icon: Icon, tone, detail }) => (
          <article key={title} className={card + " min-w-0 px-3 py-3.5 sm:px-4 lg:px-5"}>
            <div className="flex items-center gap-2 sm:gap-3">
              <span className={"grid size-8 shrink-0 place-items-center rounded-lg sm:size-9 " + tone}><Icon className="size-4.5" aria-hidden="true" /></span>
              <h2 className="text-xs font-semibold text-muted sm:text-sm">{title}</h2>
            </div>
            <p className="mt-3 text-[2rem] leading-none font-extrabold tracking-[-0.055em] tabular-nums">{numberFormat.format(value)}</p>
            <p className="mt-2 text-xs font-medium text-soft">{detail}</p>
          </article>
        ))}
      </div>

      <ul className={card + " grid grid-cols-2 divide-line xl:grid-cols-4 xl:divide-x"}>
        {otherMetrics.map(({ label, count, icon: Icon }) => (
          <li key={label} className="flex items-center gap-2 px-3 py-3 sm:px-4">
            <Icon aria-hidden="true" className="size-4 shrink-0 text-brand" /><span className="flex-1 text-xs text-muted">{label}</span>
            <strong className="text-sm tabular-nums">{numberFormat.format(count)}</strong>
          </li>
        ))}
      </ul>

      <ValueDashboard workspace={workspace} openCategory={(id) => viewInventory(false, id)} openReport={viewValuation} />

      <div className="grid min-w-0 gap-5 xl:grid-cols-[1.65fr_1fr]">
        <section className={card + " min-w-0 p-4 sm:p-5"} aria-labelledby="movements-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="movements-title" className="text-[17px] font-extrabold tracking-[-0.025em]">{chartView}</h2>
              <p className="mt-1 text-sm text-muted">{chartView === "Stock movements" ? "Units received and issued by month" : "Units by month"}</p>
            </div>
            <select aria-label="Inventory chart" className="self-start rounded-lg border border-line px-2 py-2 text-xs font-semibold text-muted" value={chartView} onChange={(event) => setChartView(event.target.value)}>
              <option>Stock movements</option><option>Asset allocations</option><option>Consumable usage</option>
            </select>
            <label className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-semibold text-muted">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              <select aria-label="Stock movement period" value={period} onChange={(event) => setPeriod(Number(event.target.value))} className="rounded bg-transparent py-1.5">
                <option value={6}>Last 6 months</option>
                <option value={3}>Last 3 months</option>
              </select>
            </label>
          </div>
          <div className="mt-5 grid grid-cols-[2rem_1fr] gap-1.5" role="img"
            aria-label={"Monthly stock movements. " + months.map((month) => month.label + ": " + month.received + " received, " + month.issued + " " + issuedLabel.toLowerCase()).join(". ")}>
            <div className="relative h-40 text-right text-[10px] font-medium text-soft" aria-hidden="true">
              {[4, 3, 2, 1, 0].map((step) => <span key={step} className="absolute right-1 -translate-y-1/2" style={{ top: (4 - step) * 25 + "%" }}>{chartMaximum * step / 4}</span>)}
            </div>
            <div>
              <div className="relative h-40 border-b border-line">
                {[0, 25, 50, 75].map((step) => <div key={step} className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: step + "%" }} />)}
                <div className="relative flex h-full">
                  {months.map((month) => (
                    <div key={month.key} className="flex flex-1 items-end justify-center gap-1 sm:gap-1.5" title={month.label + ": " + month.received + " received, " + month.issued + " " + issuedLabel.toLowerCase()}>
                      <div className="w-[24%] max-w-7 rounded-t-sm bg-chart-blue" style={{ height: month.received / chartMaximum * 100 + "%" }} />
                      <div className="w-[24%] max-w-7 rounded-t-sm bg-chart-light" style={{ height: month.issued / chartMaximum * 100 + "%" }} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-2 flex text-center text-[11px] font-medium text-muted" aria-hidden="true">
                {months.map((month) => <span key={month.key} className="flex-1">{month.label}</span>)}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-center gap-5 text-xs font-medium text-muted">
            {chartView === "Stock movements" && <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm bg-chart-blue" /> Received</span>}
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm bg-chart-light" /> {issuedLabel}</span>
          </div>
        </section>

        <section className={card + " p-4 sm:p-5"} aria-labelledby="category-title">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 id="category-title" className="text-[17px] font-extrabold tracking-[-0.025em]">Inventory by category</h2>
              <p className="mt-1 text-sm text-muted">Catalogue items across storage groups</p>
            </div>
            <button type="button" onClick={() => viewInventory()} className="rounded-md border border-line p-2 text-muted hover:bg-canvas" aria-label="Open inventory">
              <ArrowUpRight className="size-4" />
            </button>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
            <div className="grid size-35 shrink-0 place-items-center rounded-full" style={{ background: ringFill }} aria-hidden="true">
              <div className="grid size-[80%] place-items-center rounded-full bg-surface">
                <p className="text-center"><strong className="block text-[27px] leading-none tracking-tight">{activeItems.length}</strong><span className="text-xs text-muted">Total items</span></p>
              </div>
            </div>
            <ul className="max-h-48 min-w-36 flex-1 space-y-2.5 overflow-y-auto text-xs font-medium text-muted">
              {categories.map((category, index) => (
                <li key={category.id} className="flex items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: categoryColors[index % categoryColors.length] }} />
                  <span className="flex-1">{category.name}</span><strong className="text-ink">{category.count}</strong>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[1.65fr_1fr]">
        <section className={card + " min-w-0"} aria-labelledby="activity-title">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
            <div><h2 id="activity-title" className="text-[17px] font-extrabold tracking-[-0.025em]">Recent activity</h2><p className="mt-1 text-sm text-muted">Latest posted inventory entries</p></div>
            <div className="flex flex-wrap justify-end gap-2">
              <select aria-label="Recent activity type" value={activityView} onChange={(event) => setActivityView(event.target.value)} className="rounded border border-line px-2 py-1 text-xs font-semibold text-muted">
                <option>All activity</option><option>Assignments</option><option>Returns</option>
              </select>
              <button onClick={viewActivity} className={textButton + " shrink-0"}>View all <ArrowRight className="size-3.5" /></button>
            </div>
          </div>
          {recent.length ? (
            <ul className="divide-y divide-line">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <button onClick={() => openEntry(entry.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-canvas sm:px-5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-tint text-brand">
                      {entry.action === "inward" ? <ArrowDownToLine className="size-4" /> : <ArrowUpRight className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm">{workspace.items.find((item) => item.id === entry.itemId)?.name}</strong>
                      <span className="block text-xs text-muted">{actions[entry.action].verb} · {entry.quantity} {entry.quantity === 1 ? "unit" : "units"}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted">{formatDate(entry.date)}</span>
                    <ArrowUpRight className="hidden size-3.5 text-soft sm:block" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Posted entries will appear here.</Empty>}
        </section>

        <section className={card} aria-labelledby="low-title">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
            <div><h2 id="low-title" className="text-[17px] font-extrabold tracking-[-0.025em]">Low stock alerts</h2><p className="mt-1 text-sm text-muted">Items that may need replenishment</p></div>
            <span className="rounded-lg bg-warning-bg p-2 text-warning"><TriangleAlert aria-hidden="true" className="size-4" /></span>
          </div>
          {lowStock.length ? (
            <ul className="divide-y divide-line">
              {lowStock.slice(0, 4).map(({ item, available }) => (
                <li key={item.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{item.name}</strong>
                    <span className="text-xs text-muted">{item.location} · Min. {item.minimum}</span>
                  </span>
                  <Badge tone="amber">{available} left</Badge>
                </li>
              ))}
            </ul>
          ) : <Empty>All tracked stock is above its minimum.</Empty>}
          <div className="border-t border-line px-4 py-3 sm:px-5">
            <button onClick={() => viewInventory(true)} className={textButton}>Review stock levels <ArrowRight className="size-3.5" /></button>
          </div>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className={card + " grid gap-4 p-5"} aria-labelledby="allocation-title">
          <div><h2 id="allocation-title" className="font-bold">Assigned vs. available assets</h2><p className="mt-1 text-sm text-muted">Fixed assets by their current stock status</p></div>
          {(() => {
            const assets = stock.filter((row) => row.item.kind === "Fixed asset");
            const values = [
              { label: "Available", count: assets.reduce((sum, row) => sum + row.available, 0), color: "bg-chart-blue" },
              { label: "Assigned", count: assets.reduce((sum, row) => sum + row.assigned, 0), color: "bg-violet" },
              { label: "Unavailable", count: assets.reduce((sum, row) => sum + row.repair + row.damaged, 0), color: "bg-warning" },
            ];
            const units = values.reduce((sum, row) => sum + row.count, 0);
            return (
              <>
                <div className="flex h-4 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
                  {values.map((row) => <span key={row.label} className={row.color} style={{ width: (units ? row.count / units * 100 : 0) + "%" }} />)}
                </div>
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                  {values.map((row) => <li key={row.label} className="flex items-center gap-1.5"><i className={"size-2 rounded-full " + row.color} />{row.label} <strong>{row.count}</strong></li>)}
                </ul>
              </>
            );
          })()}
        </section>
        <section className={card + " p-5"} aria-labelledby="department-title">
          <h2 id="department-title" className="font-bold">Asset allocation by department</h2>
          {[...departmentUnits].length ? <ul className="mt-4 space-y-2 text-sm">
            {[...departmentUnits].sort((a, b) => b[1] - a[1]).map(([name, units]) => (
              <li key={name} className="grid grid-cols-[minmax(5rem,1fr)_2fr_auto] items-center gap-2">
                <span className="truncate text-xs text-muted" title={name}>{name}</span>
                <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-canvas"><span className="block h-full rounded-full bg-chart-blue" style={{ width: units / assigned * 100 + "%" }} /></span>
                <strong className="text-xs">{units}</strong>
              </li>
            ))}
          </ul> : <Empty>No active allocations.</Empty>}
        </section>
      </div>
    </div>
  );
}
