import { Search, X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { fieldClass } from "./ui";

export function SearchField({ value, onChange, label, placeholder, autoFocus = false, fullWidth = false }: {
  value: string; onChange: (value: string) => void; label: string; placeholder?: string; autoFocus?: boolean; fullWidth?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={"relative w-full min-w-0 " + (fullWidth ? "" : "sm:max-w-80")}>
      <Search aria-hidden="true" className="pointer-events-none absolute top-3 left-3 size-4 text-soft" />
      <input ref={input} type="search" autoFocus={autoFocus} aria-label={label} placeholder={placeholder ?? label} autoComplete="off"
        value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass + " pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden"} />
      {value && (
        <button type="button" aria-label={"Clear " + label.toLowerCase()} className="absolute top-1.5 right-1.5 rounded-md p-1.5 text-muted hover:bg-tint hover:text-brand"
          onClick={() => { onChange(""); input.current?.focus(); }}><X className="size-4" aria-hidden="true" /></button>
      )}
    </div>
  );
}

export function FilterToolbar({ search, summary, filters, actions, onReset }: {
  search: ReactNode; summary: string; filters?: ReactNode; actions?: ReactNode; onReset?: () => void;
}) {
  return (
    <div className="grid min-w-0 gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {search}
        <div className="flex flex-wrap items-center gap-3">
          <span role="status" className="text-xs font-semibold text-muted">{summary}</span>
          {actions}
          {onReset && <button type="button" onClick={onReset} className="rounded-md bg-tint px-2.5 py-1.5 text-xs font-bold text-brand hover:underline">Clear filters</button>}
        </div>
      </div>
      {filters && <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">{filters}</div>}
    </div>
  );
}
