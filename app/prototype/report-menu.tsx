import { ChevronRight, X } from "lucide-react";
import { reports, type Report } from "./reports";

const groups = [
  { label: "Inventory", reports: ["balances", "register", "available", "low", "damaged", "missing"] },
  { label: "Valuation and quantities", reports: ["valuation", "categoryValue", "subcategoryValue", "categoryQuantity"] },
  { label: "Employees and departments", reports: ["allocated", "employeeValue", "departments", "clearance"] },
  { label: "Operations and history", reports: ["maintenance", "purchases", "consumption", "history", "activity"] },
] as const satisfies readonly { label: string; reports: readonly Report[] }[];

type ReportMenuProps = { current?: Report; onSelect: (report: Report) => void };

export function ReportMenu({ current, onSelect }: ReportMenuProps) {
  return (
    <nav aria-label="Report types" className="grid gap-4">
      {groups.map((group) => (
        <section key={group.label}>
          <h3 className="px-2 text-[11px] font-semibold text-muted">{group.label}</h3>
          <ul className="mt-1 grid gap-0.5">
            {group.reports.map((report) => {
              const active = current === report;
              return (
                <li key={report}>
                  <button
                    type="button"
                    onClick={() => onSelect(report)}
                    aria-current={active ? "true" : undefined}
                    className={"flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border border-transparent px-2.5 py-1.5 text-left text-[13px] leading-snug font-medium " +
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
    <aside data-no-print aria-label="Report sidebar" className="sticky top-[65px] hidden max-h-[calc(100dvh-65px)] self-start overflow-y-auto border-r border-line bg-surface lg:block">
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
