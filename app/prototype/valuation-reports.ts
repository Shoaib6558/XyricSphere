import type { ValuationReport } from "./report-types";
import { categoryPath, matchesCategory } from "./categories";
import { matchesQuery } from "./search";
import { openQuantity, type Workspace } from "./model";
import { inventoryValuation, quantityValue, reportAmount, reportStockState, type UnitCost } from "./valuation";
import type { ReportValue } from "./workbooks";

type Filters = { from: string; to: string; employee: string; department: string; category: string; subcategory: string; item: string; kind: string; currency: string; location?: string; status?: string };
export type ValuationReportData = {
  headings: string[];
  rows: ReportValue[][];
  summary: { units: number; unpriced: number; values: Map<string, bigint> };
};

export function valueReportData(workspace: Workspace, report: ValuationReport, filter: Filters, search = ""): ValuationReportData {
  const inventory = inventoryValuation(workspace).filter(({ item, stock, cost }) => {
    if (!matchesCategory(workspace.categories, item.categoryId, filter.category, filter.subcategory)) return false;
    if (filter.item && filter.item !== item.id) return false;
    if (filter.kind && filter.kind !== item.kind) return false;
    if (filter.location && filter.location !== item.location) return false;
    if (report !== "employeeValue" && filter.status && !reportStockState(item, stock).statuses.includes(filter.status)) return false;
    return !filter.currency || (filter.currency === "unpriced" ? !cost : cost?.currency === filter.currency);
  });

  const label = (id: string) => {
    const path = categoryPath(workspace.categories, id);
    return { main: path.main?.name ?? "Uncategorized", sub: path.sub?.name ?? "No subcategory", mainId: path.main?.id ?? "", subId: path.sub?.id ?? "" };
  };

  const summary: ValuationReportData["summary"] = { units: 0, unpriced: 0, values: new Map() };
  function include(quantity: number, cost?: UnitCost) {
    summary.units += quantity;
    if (!cost) summary.unpriced += quantity;
    else summary.values.set(cost.currency, (summary.values.get(cost.currency) ?? 0n) + quantityValue(cost, quantity));
  }

  if (report === "employeeValue") {
    const byId = new Map(inventory.map((row) => [row.item.id, row]));
    const people = new Map(workspace.employees.map((employee) => [employee.id, employee]));
    const rows = workspace.entries.flatMap((entry) => {
      if (entry.action !== "assign" || (filter.employee && filter.employee !== entry.employeeId)) return [];
      if ((filter.from && entry.date < filter.from) || (filter.to && entry.date > filter.to)) return [];
      const employee = people.get(entry.employeeId);
      const department = entry.department ?? employee?.department ?? "";
      if (filter.department && filter.department !== department) return [];
      const row = byId.get(entry.itemId);
      if (!row) return [];
      const quantity = openQuantity(entry, workspace.entries);
      if (quantity < 1) return [];
      const { item, cost } = row;
      const { main, sub } = label(item.categoryId);
      if (!matchesQuery(search, employee?.name ?? "", entry.employeeId, department, item.name, item.id, main, sub, entry.id, cost?.currency ?? "Unpriced", quantity)) return [];
      include(quantity, cost);
      return [[employee?.name ?? entry.employeeId, department, item.name, main, sub, entry.id, quantity,
        cost?.currency ?? "Unpriced", cost ? reportAmount(quantityValue(cost, quantity)) : ""]];
    });
    return { headings: ["Employee", "Department", "Inventory item", "Main category", "Subcategory", "Assignment", "Assigned units", "Currency", "Assigned value"], rows, summary };
  }

  if (report === "valuation") {
    const rows = inventory.flatMap(({ item, stock, cost }) => {
      const { main, sub } = label(item.categoryId);
      if (!matchesQuery(search, item.name, item.id, main, sub, item.kind, cost?.currency ?? "Unpriced", item.details?.fields.sku ?? "")) return [];
      include(stock.total, cost);
      return [[item.id, item.name, item.kind, main, sub, stock.available, stock.assigned, stock.total, cost?.currency ?? "Unpriced",
        cost ? reportAmount(cost.minor) : "", cost ? reportAmount(quantityValue(cost, stock.total)) : "", cost?.source ?? ""]];
    });
    return { headings: ["Code", "Inventory item", "Tracking type", "Main category", "Subcategory", "Available", "Assigned", "Total units", "Currency", "Unit cost", "Stock value", "Cost source"], rows, summary };
  }

  type Group = { labels: string[]; available: number; assigned: number; repair: number; damaged: number; total: number; value: bigint; currency?: string };
  const groups = new Map<string, Group>();
  for (const { item, stock, cost } of inventory) {
    if (!stock.total) continue;
    const { main, sub, mainId, subId } = label(item.categoryId);
    if (!matchesQuery(search, main, sub, item.name, item.id, cost?.currency ?? "Unpriced")) continue;
    const identifiers = report === "categoryValue" ? [mainId] : [mainId, subId];
    const labels = report === "categoryValue" ? [main] : [main, sub];
    const currency = report === "categoryQuantity" ? undefined : cost?.currency ?? "Unpriced";
    const key = JSON.stringify([...identifiers, currency]);
    const group = groups.get(key) ?? { labels, available: 0, assigned: 0, repair: 0, damaged: 0, total: 0, value: 0n, currency };
    group.available += stock.available;
    group.assigned += stock.assigned;
    group.repair += stock.repair;
    group.damaged += stock.damaged;
    group.total += stock.total;
    if (cost) group.value += quantityValue(cost, stock.total);
    groups.set(key, group);
    include(stock.total, cost);
  }

  const organized = [...groups.values()].sort((a, b) => a.labels.join(" / ").localeCompare(b.labels.join(" / ")) || (a.currency ?? "").localeCompare(b.currency ?? ""));
  if (report === "categoryQuantity") {
    return { headings: ["Main category", "Subcategory", "Available", "Assigned", "In maintenance", "Damaged", "Total units"],
      rows: organized.map((row) => [...row.labels, row.available, row.assigned, row.repair, row.damaged, row.total]), summary };
  }
  return {
    headings: [...(report === "categoryValue" ? ["Main category"] : ["Main category", "Subcategory"]), "Units", "Currency", "Stock value"],
    rows: organized.map((row) => [...row.labels, row.total, row.currency ?? "", row.currency === "Unpriced" ? "" : reportAmount(row.value)]),
    summary,
  };
}
