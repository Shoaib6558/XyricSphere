import { ChevronRight, X } from "lucide-react";
import { useState } from "react";
import { SearchField } from "./filter-controls";
import { matchesQuery } from "./search";
import { Empty } from "./ui";
import { reports, type Report } from "./report-types";

const groups: readonly { label: string; reports: readonly Report[] }[] = [
  { label: "Inventory", reports: ["balances", "register", "available", "low", "damaged", "missing"] },
  { label: "Valuation and quantities", reports: ["valuation", "categoryValue", "subcategoryValue", "categoryQuantity"] },
  { label: "Employees and departments", reports: ["allocated", "employeeValue", "departments", "clearance"] },
  { label: "Operations and history", reports: ["maintenance", "purchases", "consumption", "history", "activity"] },
];

type ReportMenuProps = { current?: Report; onSelect: (report: Report) => void };

export function ReportMenu({ current, onSelect }: ReportMenuProps) {
  const [search, setSearch] = useState("");
  const filteredGroups = groups.map((group) => ({
    ...group, reports: group.reports.filter((report) => matchesQuery(search, reports[report], group.label)),
  })).filter((group) => group.reports.length);
  return (
    <nav aria-label="Report types" className="grid gap-4">
      <SearchField label="Find a report" placeholder="Find a report" value={search} onChange={setSearch} autoFocus fullWidth />
      {!filteredGroups.length && <Empty>No reports match your search.</Empty>}
      {filteredGroups.map((group) => (
        <section key={group.label}>
          <h3 className="border-t border-line px-2 pt-3 text-xs font-bold text-muted">{group.label}</h3>
          <ul className="mt-1 grid gap-0.5">
            {group.reports.map((report) => {
              const active = current === report;
              return (
                <li key={report}>
                  <button
                    type="button"
                    onClick={() => onSelect(report)}
                    aria-current={active ? "true" : undefined}
                    className={"flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left text-sm leading-snug font-medium " +
                      (active ? "bg-tint font-semibold text-brand" : "text-ink hover:bg-canvas")}
                  >
                    {reports[report]}
                    {active && <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

export function ReportSidebar({ current, onSelect, onClose }: ReportMenuProps & { onClose: () => void }) {
  return (
    <aside data-no-print aria-label="Report sidebar" className="sticky top-[65px] hidden h-[calc(100dvh-65px)] self-start overflow-y-auto border-r border-line bg-surface lg:block">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
        <h2 className="text-sm font-bold">Report types</h2>
        <button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-canvas" aria-label="Close report list">
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>
      <div className="px-2 py-4"><ReportMenu current={current} onSelect={onSelect} /></div>
    </aside>
  );
}
