import { ArrowUpRight, Search } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { matchesQuery } from "./search";
import { SearchField } from "./filter-controls";
import type { Workspace } from "./model";
import { searchWorkspace, type SearchTarget } from "./search";
import { Dialog, Empty } from "./ui";

export function SearchResults({ children }: { children: ReactNode }) {
  const controls = useRef<HTMLDivElement>(null);

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!controls.current || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    const input = controls.current.querySelector<HTMLInputElement>("input[type=search]");
    const results = [...controls.current.querySelectorAll<HTMLButtonElement>("[data-search-result]")];
    if (!input || !results.length) return;
    if (event.key === "Enter" && event.target === input) {
      event.preventDefault();
      results[0].click();
    } else if (event.key !== "Enter") {
      const current = results.findIndex((button) => button === event.target);
      if (event.target !== input && current < 0) return;
      event.preventDefault();
      if (event.key === "ArrowDown") results[(current + 1) % results.length].focus();
      else if (current <= 0) input.focus();
      else results[current - 1].focus();
    }
  }

  return <div ref={controls} onKeyDown={handleKey}>{children}</div>;
}

export function WorkspaceSearch({ workspace, onSelect, onClose, receiveStock }: {
  workspace: Workspace; onSelect: (target: SearchTarget) => void; onClose: () => void; receiveStock: () => void;
}) {
  const [query, setQuery] = useState("");
  const groups = searchWorkspace(workspace, query);
  const receive = query.trim() && matchesQuery(query, "Receive stock", "Stock inward", "Stock receipt");
  return (
    <Dialog title="Search workspace" onClose={onClose}>
      <SearchResults>
        <SearchField value={query} onChange={setQuery} label="Search all records" placeholder="Find an action, record or report" autoFocus fullWidth />
        {receive && <button type="button" data-search-result onClick={receiveStock}
          className="mt-3 w-full rounded-lg p-3 text-left text-sm font-semibold hover:bg-canvas focus-visible:bg-tint">Receive stock</button>}
        {groups.length ? (
          <div aria-label="Search results" className="mt-4 grid gap-3">
            {groups.map((group) => (
              <section key={group.title}>
                <h3 className="mb-1 px-2 text-xs font-bold text-muted">{group.title}</h3>
                <ul className="grid gap-0.5">
                  {group.results.map((result) => (
                    <li key={result.target.id}>
                      <button type="button" data-search-result onClick={() => onSelect(result.target)}
                        className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-canvas focus-visible:bg-tint">
                        <span className="min-w-0 flex-1">
                          <strong className="block text-sm wrap-break-word">{result.title}</strong>
                          <span className="mt-0.5 block text-xs wrap-break-word text-muted">{result.description}</span>
                        </span>
                        <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-soft" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : receive ? null : query.trim() ? <Empty>No records or reports match your search.</Empty> : (
          <div className="grid justify-items-center gap-2 px-3 py-7 text-center">
            <Search aria-hidden="true" className="size-5 text-brand" />
            <p className="text-sm text-muted">Find inventory, employees, suppliers, entries, categories, and reports.</p>
          </div>
        )}
      </SearchResults>
    </Dialog>
  );
}
