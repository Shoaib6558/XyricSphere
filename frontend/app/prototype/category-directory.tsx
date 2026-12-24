import { ChevronDown, ChevronRight, FolderTree, Plus } from "lucide-react";
import { useState } from "react";
import { childrenOf, mainCategories } from "./categories";
import { FilterToolbar, SearchField } from "./filter-controls";
import { matchesQuery } from "./search";
import type { Workspace } from "./model";
import { Badge, card, Empty, Field, fieldClass, secondary, textButton } from "./ui";

function itemCounts({ items }: Workspace) {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.archived) counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
  }
  return counts;
}

function subcategoryCount(count: number) {
  return count + (count === 1 ? " subcategory" : " subcategories");
}

function itemCount(count: number) {
  return count + (count === 1 ? " active item" : " active items");
}

export function MainCategoryDirectory({ workspace, openInventory, addSubcategory }: {
  workspace: Workspace; openInventory: (id: string) => void; addSubcategory: (parentId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const roots = mainCategories(workspace.categories);
  const visible = roots.filter((root) => matchesQuery(search, root.name, root.id)
    || childrenOf(workspace.categories, root.id).some((child) => matchesQuery(search, root.name, child.name, child.id)));
  const counts = itemCounts(workspace);

  return (
    <section className={card} aria-label="Main category groups">
      <FilterToolbar search={<SearchField label="Search main categories" placeholder="Search categories or subcategories" value={search} onChange={setSearch} />}
        summary={visible.length + " of " + roots.length + " main categories"} onReset={search.trim() ? () => setSearch("") : undefined} />
      {visible.length === 0 ? <Empty>{roots.length ? "No main categories match your search." : "No main categories yet."}</Empty> : (
        <ul className="divide-y divide-line">
          {visible.map((root) => {
            const children = childrenOf(workspace.categories, root.id);
            const matchingChildren = matchesQuery(search, root.name, root.id) ? children
              : children.filter((child) => matchesQuery(search, root.name, child.name, child.id));
            const total = children.reduce((count, child) => count + (counts.get(child.id) ?? 0), counts.get(root.id) ?? 0);
            return (
              <li key={root.id}>
                <details className="group/category" open={search.trim().length > 0}>
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 hover:bg-canvas focus-visible:outline-offset-[-3px] marker:hidden sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-tint text-brand">
                      <FolderTree className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block text-sm wrap-break-word">{root.name}</strong>
                      <span className="mt-0.5 block text-xs text-muted">{subcategoryCount(children.length)} · {itemCount(total)}</span>
                    </span>
                    <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-150 group-open/category:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="border-t border-line bg-canvas/55 px-4 py-4 sm:px-5 sm:pl-17">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className={secondary} onClick={() => openInventory(root.id)}>View category inventory</button>
                      <button type="button" className={secondary} onClick={() => addSubcategory(root.id)}>
                        <Plus className="size-4" aria-hidden="true" /> Add subcategory
                      </button>
                    </div>
                    {matchingChildren.length ? (
                      <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface" aria-label={root.name + " subcategories"}>
                        {matchingChildren.map((child) => (
                          <li key={child.id}>
                            <button type="button" onClick={() => openInventory(child.id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-canvas">
                              <span className="min-w-0 flex-1 wrap-break-word">{child.name}</span>
                              <span className="text-right text-xs text-muted">{itemCount(counts.get(child.id) ?? 0)}</span>
                              <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-3 text-sm text-muted">No subcategories in this group yet.</p>}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function SubcategoryDirectory({ workspace, openInventory }: { workspace: Workspace; openInventory: (id: string) => void }) {
  const [parentId, setParentId] = useState("");
  const [search, setSearch] = useState("");
  const roots = mainCategories(workspace.categories);
  const parents = new Map(roots.map((category) => [category.id, category.name]));
  const counts = itemCounts(workspace);
  const rows = workspace.categories.flatMap((category) => {
    if (!category.parentId || (parentId && parentId !== category.parentId)) return [];
    const parent = parents.get(category.parentId);
    if (!parent || !matchesQuery(search, category.name, parent, category.id)) return [];
    return [{ category, parent }];
  }).sort((left, right) => left.parent.localeCompare(right.parent) || left.category.name.localeCompare(right.category.name));

  return (
    <section className={card + " min-w-0"} aria-label="Subcategory directory">
      <FilterToolbar search={<SearchField label="Search subcategories" value={search} onChange={setSearch} />}
        summary={subcategoryCount(rows.length)}
        onReset={search.trim() || parentId ? () => { setSearch(""); setParentId(""); } : undefined}
        filters={<Field label="Main category">
          <select className={fieldClass} value={parentId} onChange={(event) => setParentId(event.target.value)}>
            <option value="">All main categories</option>
            {roots.map((root) => <option key={root.id} value={root.id}>{root.name}</option>)}
          </select>
        </Field>} />
      {rows.length === 0 ? <Empty>No subcategories match your filters.</Empty> : (
        <div className="overflow-x-auto">
          <table aria-label="Subcategories" className="w-full text-left text-sm">
            <thead className="border-y border-line bg-canvas text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 sm:pl-5">Subcategory</th>
                <th scope="col" className="px-4 py-3">Main category</th>
                <th scope="col" className="px-4 py-3">Active items</th>
                <th scope="col" className="px-4 py-3 sm:pr-5">Inventory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ category, parent }) => (
                <tr key={category.id}>
                  <td className="px-4 py-3 font-semibold sm:pl-5">{category.name}<span className="mt-0.5 block font-mono text-[11px] font-normal text-muted">{category.id}</span></td>
                  <td className="px-4 py-3"><Badge tone="neutral">{parent}</Badge></td>
                  <td className="px-4 py-3 tabular-nums">{counts.get(category.id) ?? 0}</td>
                  <td className="px-4 py-3 sm:pr-5">
                    <button type="button" className={textButton + " whitespace-nowrap"} aria-label={"View inventory in " + category.name} onClick={() => openInventory(category.id)}>
                      View items <ChevronRight className="size-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
