import { useState } from "react";
import { ArrowUpRight, Boxes, ClipboardCheck, Clock3, Package, PackageCheck, TriangleAlert, Users, Wrench, type LucideIcon } from "lucide-react";
import { card, Empty, secondary } from "../prototype/ui";
import { dateKey } from "../prototype/model";
import { useWorkflowData, type Page } from "./workflow-fields";
import type { HandoverSummary } from "./handover-forms";
import type { RequestSummary } from "./procurement-forms";
import type { SharedValue } from "./valuation";
import type { Screen } from "./shell";

type StockReport = { count: number; rows: { code: string; item: string; quantity: string }[] };
type Asset = { id: string; code: string; item: string; custody: string; warrantyUntil: string | null };
type Notice = { id: string; title: string; detail: string; date?: string; view: Screen; filter?: string };
type Metric = { title: string; detail: string; icon: LucideIcon; value?: string; view: Screen; filter?: string; warn?: boolean };
type Source = { data?: Page<unknown> };

function count(source: Source) {
  return source.data ? source.data.rows.length.toLocaleString("en") + (source.data.hasMore ? "+" : "") : undefined;
}

export function useInsights(permissions: string[], valuation: SharedValue[], dashboard: boolean, onExpired: () => void, version: number) {
  const today = dateKey();
  const inventory = permissions.includes("inventory.read");
  const people = dashboard && permissions.includes("employee.read");
  const employees = useWorkflowData<Page<unknown>>(people ? "/employees" : undefined, onExpired, version);
  const active = useWorkflowData<Page<unknown>>(people ? "/employees?status=active" : undefined, onExpired, version);
  const items = useWorkflowData<StockReport>(dashboard && inventory ? "/reports/inventory?through=" + today : undefined, onExpired, version);
  const low = useWorkflowData<StockReport>(inventory ? "/reports/low?through=" + today : undefined, onExpired, version);
  const assigned = useWorkflowData<Page<Asset>>(dashboard && inventory ? "/assets?custody=assigned" : undefined, onExpired, version);
  const available = useWorkflowData<Page<Asset>>(dashboard && inventory ? "/assets?custody=available" : undefined, onExpired, version);
  const repair = useWorkflowData<Page<Asset>>(inventory ? "/assets?custody=under_repair" : undefined, onExpired, version);
  const assets = useWorkflowData<Page<Asset>>(inventory ? "/assets" : undefined, onExpired, version);
  const returns = useWorkflowData<Page<HandoverSummary>>(permissions.includes("assignment.read") ? "/handovers?open=true" : undefined, onExpired, version);
  const approvals = useWorkflowData<Page<RequestSummary>>(permissions.includes("procurement.read") ? "/procurement/requests?status=submitted" : undefined, onExpired, version);
  const metrics: Metric[] = [];
  const notices: Notice[] = [];
  const errors = [employees, active, items, low, assigned, available, repair, assets, returns, approvals].filter((source) => source.error);
  const loading = [low, repair, assets, returns, approvals].some((source) => source.loading);
  const limited = Boolean(low.data && low.data.count > low.data.rows.length || repair.data?.hasMore || assets.data?.hasMore || returns.data?.hasMore || approvals.data?.hasMore);

  if (inventory) {
    const held = valuation.reduce((sum, row) => row.kind === "fixed_asset" ? sum + BigInt(row.units) : sum, 0n);
    metrics.push(
      { title: "Inventory items", detail: "Current catalogue", icon: Boxes, value: items.data?.count.toLocaleString("en"), view: "inventory" },
      { title: "Total assets", detail: "Fixed asset units held", icon: Package, value: held.toLocaleString("en"), view: "inventory", filter: "fixed_asset" },
      { title: "Assigned assets", detail: "Serialized units", icon: ClipboardCheck, value: count(assigned), view: "assets", filter: "assigned" },
      { title: "Available assets", detail: "Serialized units", icon: PackageCheck, value: count(available), view: "assets", filter: "available" },
      { title: "Under maintenance", detail: "Units in repair", icon: Wrench, value: count(repair), view: "maintenance", filter: "under_repair" },
      { title: "Low stock", detail: "At or below minimum", icon: TriangleAlert, value: low.data?.count.toLocaleString("en"), view: "inventory", filter: "low", warn: Boolean(low.data?.count) },
    );
    for (const row of low.data?.rows ?? []) notices.push({
      id: "low:" + row.code + ":" + row.quantity, title: "Low stock", detail: row.item + " · " + row.quantity + " available", view: "inventory", filter: "low",
    });
    for (const asset of repair.data?.rows ?? []) notices.push({
      id: "repair:" + asset.id, title: "Under repair", detail: asset.code + " · " + asset.item, view: "maintenance", filter: "under_repair",
    });
    const expiry = new Date();
    expiry.setDate(expiry.getDate() + 30);
    for (const asset of assets.data?.rows ?? []) {
      if (asset.warrantyUntil && asset.warrantyUntil >= today && asset.warrantyUntil <= dateKey(expiry) && !["lost", "disposed"].includes(asset.custody)) {
        notices.push({ id: "warranty:" + asset.id + ":" + asset.warrantyUntil, title: "Warranty expiring", detail: asset.code + " · " + asset.item,
          date: asset.warrantyUntil, view: "assets", filter: asset.code });
      }
    }
  }
  if (people) metrics.push(
    { title: "Employees", detail: "Current profiles", icon: Users, value: count(employees), view: "employees" },
    { title: "Active employees", detail: "Active status", icon: Users, value: count(active), view: "employees", filter: "active" },
  );
  if (permissions.includes("assignment.read")) {
    metrics.push({ title: "Pending returns", detail: "Open handovers", icon: Clock3, value: count(returns), view: "return" });
    for (const row of returns.data?.rows ?? []) {
      if (row.expectedReturnDate && row.expectedReturnDate <= today) notices.push({
        id: "return:" + row.id + ":" + row.expectedReturnDate, title: row.expectedReturnDate < today ? "Overdue return" : "Return due today",
        detail: row.code + " · " + row.employeeName, date: row.expectedReturnDate, view: "return", filter: row.code,
      });
    }
  }
  if (permissions.includes("procurement.read")) {
    metrics.push({ title: "Pending approvals", detail: "Purchase requests", icon: ClipboardCheck, value: count(approvals), view: "procurement", filter: "submitted" });
    for (const row of approvals.data?.rows ?? []) notices.push({
      id: "request:" + row.id, title: "Awaiting approval", detail: row.code + " · " + row.actor, date: row.requestDate, view: "procurement", filter: "submitted",
    });
  }
  return { metrics, notices, loading, limited, failed: errors.length > 0 };
}

export type Insights = ReturnType<typeof useInsights>;
export type Jump = (view: Screen, filter?: string) => void;

export function Metrics({ insights, jump }: { insights: Insights; jump: Jump }) {
  return <section aria-label="Workspace totals" className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
    {insights.metrics.map(({ title, detail, icon: Icon, value, view, filter, warn }) => (
      <button type="button" key={title} onClick={() => jump(view, filter)}
        className={card + " group flex min-w-0 flex-col gap-2 p-3 text-left sm:p-4 transition-colors hover:border-chart-light hover:bg-tint/20"}>
        <span className="flex w-full items-center gap-1.5 text-xs font-semibold text-muted sm:gap-2 sm:text-sm">
          <span className={"grid size-6 shrink-0 place-items-center rounded-md sm:size-8 " + (warn ? "bg-warning-bg text-warning" : "bg-tint text-brand")}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">{title}</span>
          <ArrowUpRight className="hidden size-4 shrink-0 text-soft group-hover:text-brand sm:block" aria-hidden="true" />
        </span>
        <strong className="text-2xl leading-tight tracking-tight tabular-nums sm:text-[1.7rem]">{value ?? "—"}</strong>
        <span className="text-[11px] text-muted sm:text-xs">{detail}</span>
      </button>
    ))}
    {insights.failed && <p role="alert" className="text-sm text-danger sm:col-span-2">Some workspace totals could not be loaded.</p>}
  </section>;
}

export function Notifications({ insights, read, mark, jump, refresh }: {
  insights: Insights; read: Set<string>; mark: (ids: string[]) => void; jump: Jump; refresh: () => void;
}) {
  const [filter, setFilter] = useState("");
  const shown = insights.notices.filter((row) => !filter || row.title === filter);
  const unread = insights.notices.filter((row) => !read.has(row.id));
  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Notification category" className="min-h-10 rounded-lg border border-line px-3 text-sm" value={filter}
        onChange={(event) => setFilter(event.target.value)}>
        <option value="">All categories</option>
        {[...new Set(insights.notices.map((row) => row.title))].map((title) => <option key={title}>{title}</option>)}
      </select>
      <button className={secondary} onClick={refresh} disabled={insights.loading}>Refresh</button>
      <button className={secondary} disabled={!unread.length} onClick={() => mark(unread.map((row) => row.id))}>Mark all as read</button>
    </div>
    {insights.failed && <p role="alert" className="text-sm text-danger">Some alerts could not be loaded.</p>}
    {insights.loading && <p role="status" className="text-sm text-muted">Checking for alerts…</p>}
    {insights.limited && <p className="text-xs text-muted">Showing alerts from the first page of each source. Open the relevant list to see more.</p>}
    {!shown.length && !insights.loading && !insights.failed && <Empty>No matching alerts.</Empty>}
    <ul className="divide-y divide-line">
      {shown.map((row) => <li key={row.id}>
        <button className="flex w-full items-start gap-3 rounded-lg p-3 text-left hover:bg-canvas"
          onClick={() => { mark([row.id]); jump(row.view, row.filter); }}>
          <span className={"mt-1.5 size-2 shrink-0 rounded-full " + (read.has(row.id) ? "bg-line" : "bg-brand")} />
          <span className="min-w-0 flex-1">
            <strong className="block text-sm">{row.title}<span className="sr-only">{read.has(row.id) ? " Read" : " Unread"}</span></strong>
            <span className="mt-1 block text-sm wrap-break-word text-muted">{row.detail}</span>
            {row.date && <time className="mt-1 block text-xs text-soft" dateTime={row.date}>{row.date}</time>}
          </span>
          <ArrowUpRight className="size-4 text-muted" aria-hidden="true" />
        </button>
      </li>)}
    </ul>
  </div>;
}
