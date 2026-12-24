import { ChevronDown, Plus, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { type DetailField, type RecordDetails } from "./details";
import { formatDate } from "./model";
import { Field, fieldClass, secondary } from "./ui";

type Row = { id: number; label: string; value: string };

export function DetailInput({ field, value, id, suppliers }: { field: DetailField; value?: string; id?: string; suppliers?: string[] }) {
  const name = "detail-" + field.key;
  if (field.options) {
    return (
      <select id={id} name={name} defaultValue={value ?? ""} className={fieldClass}>
        <option value="">Select if applicable</option>
        {field.options.map((option) => <option key={option}>{option}</option>)}
      </select>
    );
  }
  if (field.type === "textarea") {
    return <textarea id={id} name={name} defaultValue={value} rows={2} maxLength={500} className={fieldClass + " resize-y"} />;
  }
  if (field.key === "supplier" && suppliers?.length) {
    const listId = id + "-suppliers";
    return <>
      <input id={id} name={name} list={listId} defaultValue={value} className={fieldClass} maxLength={100} />
      <datalist id={listId}>{suppliers.map((supplier) => <option key={supplier} value={supplier} />)}</datalist>
    </>;
  }
  return (
    <input
      id={id} name={name} defaultValue={value} type={field.type ?? "text"} className={fieldClass}
      maxLength={field.key === "currency" ? 3 : 100}
      min={field.type === "number" ? 0 : undefined}
      max={field.type === "number" ? 99999999.99 : undefined}
      step={field.type === "number" ? "0.01" : undefined}
      placeholder={field.key === "currency" ? "e.g. PKR" : undefined}
    />
  );
}

export function DetailsFields({ fields, details, expanded = false, suppliers }: {
  fields: DetailField[]; details?: RecordDetails; expanded?: boolean; suppliers?: string[];
}) {
  const [rows, setRows] = useState<Row[]>(() => (details?.custom ?? []).map((row, id) => ({ ...row, id })));
  const nextId = useRef(rows.length);

  return (
    <details open={expanded || undefined} onInvalid={(event) => { event.currentTarget.open = true; }} className="group/details rounded-xl border border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl bg-canvas px-4 py-3 text-sm font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
        Additional details <ChevronDown className="size-4 text-muted transition-transform duration-150 group-open/details:rotate-180" aria-hidden="true" />
      </summary>
      <div className="grid gap-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.key} className={field.type === "textarea" ? "sm:col-span-2" : undefined}>
              <Field label={field.label}><DetailInput field={field} value={details?.fields[field.key]} suppliers={suppliers} /></Field>
            </div>
          ))}
        </div>
        {rows.length > 0 && (
          <div className="grid gap-3">
            {rows.map((row, index) => (
              <div key={row.id} className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <div className="col-span-2 sm:col-span-1">
                  <Field label={"Detail name " + (index + 1)}><input name="customLabel" defaultValue={row.label} maxLength={60} className={fieldClass} /></Field>
                </div>
                <Field label={"Detail value " + (index + 1)}><input name="customValue" defaultValue={row.value} maxLength={300} className={fieldClass} /></Field>
                <button
                  type="button" aria-label={"Remove custom detail " + (index + 1)}
                  onClick={() => setRows((current) => current.filter((entry) => entry.id !== row.id))}
                  className="rounded-lg border border-line p-2.5 text-muted hover:bg-canvas"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div>
          <button type="button" disabled={rows.length >= 8} onClick={() => {
            const id = nextId.current++;
            setRows((current) => [...current, { id, label: "", value: "" }]);
          }} className={secondary}><Plus className="size-4" aria-hidden="true" /> Add custom detail</button>
        </div>
      </div>
    </details>
  );
}

export function DetailsReadout({ fields, details, extra }: { fields: DetailField[]; details?: RecordDetails; extra?: ReactNode }) {
  const values = fields.flatMap((field) => {
    const value = details?.fields[field.key];
    return value ? [{ label: field.label, value: field.type === "date" ? formatDate(value) : value, wide: field.type === "textarea" }] : [];
  });
  const custom = details?.custom ?? [];
  if (!values.length && !custom.length && !extra) return null;

  return (
    <section aria-label="Additional details" className="grid gap-2">
      <h3 className="text-sm font-bold">Additional details</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-line p-4 sm:grid-cols-3">
        {values.map(({ label, value, wide }) => (
          <DetailsValue key={label} label={label} value={value} wide={wide} />
        ))}
        {custom.map(({ label, value }) => <DetailsValue key={label} label={label} value={value} />)}
        {extra}
      </dl>
    </section>
  );
}

export function DetailsValue({ label, value, wide = false }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-full" : "min-w-0"}>
      <dt className="text-xs wrap-break-word text-muted">{label}</dt>
      <dd className="mt-1 text-sm font-semibold whitespace-pre-wrap wrap-break-word">{value}</dd>
    </div>
  );
}

export function totalCost(unitCost: string | undefined, quantity: number, currency?: string) {
  if (!unitCost) return undefined;
  const cents = Math.round(Number(unitCost) * 100) * quantity;
  return new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(cents / 100) + (currency ? " " + currency : "");
}
