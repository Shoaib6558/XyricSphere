import { useState } from "react";
import { ChevronRight, ArrowUpRight } from "lucide-react";
import { SearchField } from "../prototype/filter-controls";
import { matchesQuery } from "../prototype/search";
import { card, Empty } from "../prototype/ui";
import { SearchResults } from "../prototype/workspace-search";
import type { Screen } from "./shell";

type Section = { view: Screen; label: string; permission?: string; admin?: boolean };
const groups: { label: string; sections: Section[] }[] = [
  { label: "Organization", sections: [{ view: "settings", label: "Organization setup" }] },
  { label: "Master data", sections: [
    { view: "master", label: "Master data overview" },
    { view: "categories", label: "Main categories", permission: "inventory.read" },
    { view: "subcategories", label: "Subcategories", permission: "inventory.read" },
    { view: "inventory", label: "Inventory items", permission: "inventory.read" },
    { view: "departments", label: "Departments", permission: "employee.read" },
    { view: "designations", label: "Designations", permission: "employee.read" },
    { view: "employees", label: "Employee profiles", permission: "employee.read" },
    { view: "suppliers", label: "Supplier records", permission: "procurement.read" },
  ] },
  { label: "Users & access", sections: [
    { view: "users", label: "User accounts", admin: true },
    { view: "roles", label: "Role permissions", admin: true },
  ] },
  { label: "Audit history", sections: [{ view: "audit", label: "Server audit history", permission: "audit.read" }] },
];

export function settingsSections(permissions: string[], admin: boolean, query = "") {
  return groups.map((group) => ({
    ...group,
    sections: group.sections.filter((section) => (section.view !== "master" || permissions.some((key) => ["inventory.read", "employee.read", "procurement.read"].includes(key)))
      && (!section.admin || admin)
      && (!section.permission || permissions.includes(section.permission))
      && matchesQuery(query, section.label, group.label, "Settings")),
  })).filter((group) => group.sections.length);
}

export function SettingsMenu({ permissions, admin, view, select }: {
  permissions: string[]; admin: boolean; view: Screen; select: (view: Screen) => void;
}) {
  const [search, setSearch] = useState("");
  const visible = settingsSections(permissions, admin, search);
  return (
    <nav aria-label="Settings sections" className={card + " self-start p-3 lg:sticky lg:top-22 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"}>
      <SearchResults>
        <SearchField label="Find a setting" value={search} onChange={setSearch} fullWidth />
        {visible.map((group) => (
          <section key={group.label} className="mt-4">
            <h2 className="mb-1 px-3 text-xs font-bold text-muted">{group.label}</h2>
            {group.sections.map(({ view: page, label }) => (
              <button data-search-result type="button" key={page} aria-current={page === view ? "page" : undefined}
                onClick={() => select(page)}
                className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-semibold text-ink transition-colors duration-150 hover:bg-canvas aria-[current=page]:bg-tint aria-[current=page]:text-brand">
                {label}{page === view && <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            ))}
          </section>
        ))}
        {!visible.length && <Empty>No settings match your search.</Empty>}
      </SearchResults>
    </nav>
  );
}

export function MasterData({ permissions, select }: { permissions: string[]; select: (view: Screen) => void }) {
  const [search, setSearch] = useState("");
  const available = settingsSections(permissions, false, search).flatMap((group) => group.sections)
    .filter(({ view }) => !["master", "audit"].includes(view));
  return <section className={card + " grid gap-4 p-5"} aria-label="Master data directory">
    <SearchField label="Search master data" value={search} onChange={setSearch} />
    <div className="grid gap-4 sm:grid-cols-2">
      {[
        { title: "Organization", views: ["settings", "departments", "designations", "employees"] },
        { title: "Inventory and purchasing", views: ["categories", "subcategories", "inventory", "suppliers"] },
      ].map(({ title, views }) => {
        const items = available.filter(({ view }) => views.includes(view));
        return items.length > 0 && <section key={title} className="min-w-0 rounded-lg border border-line">
          <h2 className="border-b border-line bg-canvas px-4 py-3 font-bold">{title}</h2>
          <ul className="divide-y divide-line">
            {items.map(({ view, label }) => <li key={view}>
              <button className="flex w-full items-center justify-between gap-2 p-4 text-left text-sm font-semibold hover:bg-canvas hover:text-brand"
                onClick={() => select(view)}>
                {view === "settings" ? "Branches and locations" : label}<ArrowUpRight className="size-4 shrink-0 text-soft" aria-hidden="true" />
              </button>
            </li>)}
          </ul>
        </section>;
      })}
    </div>
    {!available.length && <Empty>No matching master data sections.</Empty>}
  </section>;
}
