import { childrenOf, mainCategories } from "./categories";
import type { Category } from "./model";
import { Field, fieldClass } from "./ui";

export function CategoryFields({ categories, main, sub, onMain, onSub, required = false }: {
  categories: Category[];
  main: string;
  sub: string;
  onMain: (value: string) => void;
  onSub: (value: string) => void;
  required?: boolean;
}) {
  const children = main ? childrenOf(categories, main) : categories.filter((category) => category.parentId);
  return (
    <>
      <Field label="Main category">
        <select className={fieldClass} value={main} required={required} onChange={(event) => onMain(event.target.value)}>
          <option value="" disabled={required}>{required ? "Choose a main category" : "All main categories"}</option>
          {mainCategories(categories).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </Field>
      <Field label="Subcategory">
        <select className={fieldClass} value={sub} disabled={required && !main} onChange={(event) => onSub(event.target.value)}>
          <option value="">{required ? "No subcategory" : "All subcategories"}</option>
          {children.map((category) => <option key={category.id} value={category.id}>
            {main ? category.name : (categories.find((parent) => parent.id === category.parentId)?.name ?? "Other") + " / " + category.name}
          </option>)}
        </select>
      </Field>
    </>
  );
}
