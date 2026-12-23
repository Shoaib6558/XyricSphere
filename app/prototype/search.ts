import { categoryLabel } from "./categories";
import { actions, type Workspace } from "./model";
import { reports, type Report } from "./report-types";

function normalize(value: string | number) {
  return String(value).normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase();
}

export function matchesQuery(query: string, ...values: (string | number)[]) {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const searchable = values.map(normalize);
  return words.every((word) => searchable.some((value) => value.includes(word)));
}

export type SearchTarget =
  | { type: "item" | "employee" | "supplier" | "entry" | "category"; id: string }
  | { type: "report"; id: Report };

type SearchResult = { title: string; description: string; target: SearchTarget };
export type SearchGroup = { title: string; results: SearchResult[] };

export function searchWorkspace(workspace: Workspace, query: string): SearchGroup[] {
  if (!query.trim()) return [];

  const items = new Map(workspace.items.map((item) => [item.id, item.name]));
  const people = new Map(workspace.employees.map((employee) => [employee.id, employee.name]));
  const groups: SearchGroup[] = [
    { title: "Inventory", results: workspace.items.flatMap((item) => {
      const category = categoryLabel(workspace.categories, item.categoryId);
      if (!matchesQuery(query, item.name, item.id, item.serial, item.location, category, item.details?.fields.sku ?? "", item.details?.fields.brand ?? "")) return [];
      return [{ title: item.name, description: [item.id, category, item.archived ? "Archived" : item.location].filter(Boolean).join(" · "), target: { type: "item", id: item.id } }];
    }) },
    { title: "People", results: workspace.employees.flatMap((employee) => {
      if (!matchesQuery(query, employee.name, employee.id, employee.department, employee.role, employee.details?.fields.email ?? "")) return [];
      return [{ title: employee.name, description: [employee.id, employee.department, employee.role].join(" · "), target: { type: "employee", id: employee.id } }];
    }) },
    { title: "Stock entries", results: workspace.entries.slice().reverse().flatMap((entry) => {
      const action = actions[entry.action].name;
      const item = items.get(entry.itemId) ?? entry.itemId;
      if (!matchesQuery(query, entry.id, item, action, people.get(entry.employeeId) ?? "", entry.department ?? "", entry.reference, entry.details?.fields.invoice ?? "")) return [];
      return [{ title: action + " · " + item, description: [entry.id, entry.date, entry.reference].filter(Boolean).join(" · "), target: { type: "entry", id: entry.id } }];
    }) },
    { title: "Categories", results: workspace.categories.flatMap((category) => {
      const path = categoryLabel(workspace.categories, category.id);
      if (!matchesQuery(query, path, category.id)) return [];
      return [{ title: path, description: category.id, target: { type: "category", id: category.id } }];
    }) },
    { title: "Suppliers", results: (workspace.suppliers ?? []).flatMap((supplier) => {
      if (!matchesQuery(query, supplier.name, supplier.id, supplier.email, supplier.phone)) return [];
      return [{ title: supplier.name, description: [supplier.id, supplier.email].filter(Boolean).join(" · "), target: { type: "supplier", id: supplier.id } }];
    }) },
    { title: "Reports", results: (Object.keys(reports) as Report[]).flatMap((id) => {
      const title = reports[id];
      return matchesQuery(query, title, "report", id) ? [{ title, description: "Report preview", target: { type: "report", id } }] : [];
    }) },
  ];

  return groups.filter((group) => group.results.length).map((group) => ({ ...group, results: group.results.slice(0, 5) }));
}
