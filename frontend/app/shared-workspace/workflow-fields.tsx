"use client";

import { useEffect, useRef, useState } from "react";
import { SearchField } from "../prototype/filter-controls";
import { Field, fieldClass, secondary } from "../prototype/ui";
import { request, RequestError } from "./request";

export type Page<T> = { rows: T[]; page: number; hasMore: boolean };

export function useWorkflowData<T>(endpoint: string | undefined, onExpired: () => void, version = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setData(undefined);
    setLoading(Boolean(endpoint));
    if (endpoint) request<T>(endpoint, "GET", undefined, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof RequestError && reason.status === 401) onExpired();
        setError(reason instanceof Error ? reason.message : "The request could not be completed.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, onExpired, version]);
  return { data, error, loading };
}

export function WorkflowPicker<T extends { id: string }>({ endpoint, label, format, pick, selected, allowed, onExpired }: {
  endpoint: string; label: string; format: (record: T) => string; pick: (record?: T) => void;
  selected?: T; allowed?: (record: T) => boolean; onExpired: () => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ page: String(page), search });
  const { data, error, loading } = useWorkflowData<Page<T>>(selected ? undefined : endpoint + (endpoint.includes("?") ? "&" : "?") + query, onExpired);
  const rows = allowed ? (data?.rows ?? []).filter(allowed) : data?.rows ?? [];
  if (selected) return <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-3 text-sm wrap-break-word">
    <strong>{format(selected)}</strong>
    <button type="button" className="text-sm font-bold text-brand hover:underline" onClick={() => pick(undefined)}>Change {label.toLowerCase()}</button>
  </div>;
  return <div className="grid gap-2">
    <SearchField label={"Find " + label.toLowerCase()} value={search} fullWidth
      onChange={(value) => { setSearch(value.slice(0, 120)); setPage(1); }} />
    <Field label={label}><select className={fieldClass} value="" onChange={(event) => pick(rows.find((record) => record.id === event.target.value))}>
      <option value="">{loading ? "Loading…" : "Choose " + label.toLowerCase()}</option>
      {rows.map((record) => <option key={record.id} value={record.id}>{format(record)}</option>)}
    </select></Field>
    {!loading && !error && !rows.length && <p className="text-sm text-muted">No matching records.</p>}
    {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    {(page > 1 || data?.hasMore) && <div className="flex gap-2">
      <button type="button" className={secondary} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous choices</button>
      <button type="button" className={secondary} disabled={loading || !data?.hasMore} onClick={() => setPage(page + 1)}>Next choices</button>
    </div>}
  </div>;
}

export function usePostingRequest() {
  const pending = useRef<{ payload: string; key: string } | undefined>(undefined);
  return (body: object) => {
    const payload = JSON.stringify(body);
    if (pending.current?.payload !== payload) pending.current = { payload, key: crypto.randomUUID() };
    return { ...body, idempotencyKey: pending.current.key };
  };
}
