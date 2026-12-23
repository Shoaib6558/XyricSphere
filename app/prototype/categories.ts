import { nextCode, type Category, type Workspace } from "./model";

export const startingSubcategories = [
  { parent: "IT Equipment", children: ["Computers & laptops", "Monitors", "Peripherals", "Networking"] },
  { parent: "Office Equipment", children: ["Furniture", "Printers & scanners", "Meeting equipment"] },
  { parent: "Stationery", children: ["Paper", "Writing supplies", "Notebooks & filing"] },
  { parent: "Employee Accessories", children: ["Welcome kits", "Drinkware", "Identification"] },
  { parent: "Other Items", children: ["Cables & adapters", "General supplies"] },
];

export function mainCategories(categories: Category[]) {
  return categories.filter((category) => !category.parentId);
}

export function childrenOf(categories: Category[], parentId: string) {
  return categories.filter((category) => category.parentId === parentId);
}

export function categoryPath(categories: Category[], id: string) {
  const selected = categories.find((category) => category.id === id);
  if (!selected) return { main: undefined, sub: undefined };
  if (!selected.parentId) return { main: selected, sub: undefined };
  return { main: categories.find((category) => category.id === selected.parentId), sub: selected };
}

export function categoryLabel(categories: Category[], id: string) {
  const { main, sub } = categoryPath(categories, id);
  return [main?.name, sub?.name].filter(Boolean).join(" / ");
}

export function matchesCategory(categories: Category[], itemCategory: string, mainId: string, subId: string) {
  const { main, sub } = categoryPath(categories, itemCategory);
  return (!mainId || mainId === main?.id) && (!subId || subId === sub?.id);
}

export function createCategory(workspace: Workspace, name: string, parentId?: string) {
  const label = name.trim();
  if (!label || label.length > 90) throw new Error("Enter a category name up to 90 characters.");
  if (parentId && !mainCategories(workspace.categories).some((record) => record.id === parentId)) {
    throw new Error("Choose a main category for this subcategory.");
  }

  if (workspace.categories.some((record) => (record.parentId ?? "") === (parentId ?? "")
    && record.name.toLowerCase() === label.toLowerCase())) {
    throw new Error("This category already exists at this level.");
  }
  const record = { id: nextCode("CAT", workspace.categories), name: label, parentId };
  return { ...workspace, categories: [...workspace.categories, record] };
}

export function addStartingSubcategories(categories: Category[]) {
  const next = [...categories];
  for (const group of startingSubcategories) {
    const parent = categories.find((record) => !record.parentId && record.name === group.parent);
    if (!parent) continue;
    for (const name of group.children) {
      if (!next.some((record) => record.parentId === parent.id && record.name.toLowerCase() === name.toLowerCase())) {
        next.push({ id: nextCode("CAT", next), name, parentId: parent.id });
      }
    }
  }
  return next.length === categories.length ? categories : next;
}
