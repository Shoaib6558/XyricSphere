import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { SearchField } from "../prototype/filter-controls";
import { matchesQuery } from "../prototype/search";
import { card, Empty } from "../prototype/ui";
import { SearchResults } from "../prototype/workspace-search";
import type { Screen } from "./shell";

type Section = { view: Screen; label: string; permission?: string; admin?: boolean };
const groups: { label: string; sections: Section[] }[] = [
  { label: "Organization", sections: [{ view: "settings", label: "Organization setup" }] },
  { label: "Master data", sections: [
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
    sections: group.sections.filter((section) => (!section.admin || admin)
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
