import { DataTable } from "./data-table";
import { useEffect, useState } from "react";
import { FilterToolbar, SearchField } from "../prototype/filter-controls";
import { Badge, card, Dialog, Empty, Field, fieldClass, primary, secondary } from "../prototype/ui";
import { request, RequestError } from "./request";
import type { AttachmentRecord } from "./attachments";
import { Lifecycle } from "./lifecycle";
import type { InventoryLocation } from "./inventory-fields";

type Asset = {
  id: string; code: string; custody: string; serialNumber: string; item: string; itemCode: string; location: string | null;
  receiptId: string; receiptReference: string; postingDate: string; supplierReference: string | null;
  warrantyUntil: string | null; notes: string | null; revision: number;
};
type Details = Asset & { history: { id: string; action: string; actor: string; createdAt: string }[] };
const custodyLabels: Record<string, string> = { available: "Available", assigned: "Assigned", damaged: "Damaged", under_repair: "Under repair", missing: "Missing", lost: "Lost", disposed: "Disposed" };
const eventLabels: Record<string, string> = { "asset.registered": "Registered on receipt", "asset.updated": "Details updated", "asset.assigned": "Assigned to employee", "asset.returned.good": "Returned in good condition", "asset.returned.damaged": "Returned damaged", "asset.returned.under_repair": "Returned for repair", "asset.returned.missing": "Reported missing", "asset.returned.lost": "Reported lost" };
type AssetPage = { rows: Asset[]; page: number; hasMore: boolean };

export function AssetDirectory({ initialFilter, maintenance, locations, refresh, editable, manageLifecycle, depreciation, photos, attachOnSave, onStockChanged, onAttachment, onExpired }: {
  initialFilter: string; maintenance: boolean; locations: InventoryLocation[]; refresh: number; editable: boolean; manageLifecycle: boolean; depreciation: boolean; photos: boolean;
  attachOnSave: (record: AttachmentRecord, file: FormDataEntryValue | undefined) => Promise<void>; onStockChanged: () => void;
  onAttachment: (record: AttachmentRecord) => void; onExpired: () => void;
}) {
  const [search, setSearch] = useState(initialFilter in custodyLabels ? "" : initialFilter);
  const [custody, setCustody] = useState(initialFilter in custodyLabels ? initialFilter : "");
  const [location, setLocation] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<AssetPage>();
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [details, setDetails] = useState<Details>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page), search });
    if (custody) query.set("custody", custody);
    if (location) query.set("locationId", location);
    setLoading(true);
    setListError("");
    request<AssetPage>("/assets?" + query, "GET", undefined, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResults(value); })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof RequestError && reason.status === 401) onExpired();
        setListError(reason instanceof Error ? reason.message : "Could not load assets.");
        setResults(undefined);
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, search, location, custody, refresh, onExpired]);

  async function open(id: string, changes?: object) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (changes) await request("/assets/" + id, "PATCH", changes);
      setDetails(await request<Details>("/assets/" + id));
    } catch (reason) {
      if (reason instanceof RequestError && reason.status === 401) onExpired();
      setError(reason instanceof Error ? reason.message : "Could not open the asset.");
    } finally { setBusy(false); }
  }

  const rows = results?.rows ?? [];
  return <section id="shared-assets" className={card + " min-w-0 overflow-hidden"} aria-labelledby="asset-register-title">
    <h2 className="px-5 pt-5 text-lg font-extrabold" id="asset-register-title">Individual assets</h2>
    {maintenance && <p className="px-5 pt-2 text-sm text-muted">Open an asset to report an issue, manage a repair, or record a lifecycle event.</p>}
    <FilterToolbar
      search={<SearchField label="Search individual assets" placeholder="Serial number, asset code, or item" value={search}
        onChange={(value) => { setPage(1); setSearch(value.slice(0, 120)); }} />}
      summary={loading ? "Loading assets…" : rows.length + (rows.length === 1 ? " asset on this page" : " assets on this page")}
      onReset={search || location || custody ? () => { setPage(1); setSearch(""); setLocation(""); setCustody(""); } : undefined}
      filters={<><Field label="Custody"><select className={fieldClass} value={custody} onChange={(event) => { setPage(1); setCustody(event.target.value); }}>
        <option value="">All statuses</option>
        {Object.entries(custodyLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>
      <Field label="Filter asset location"><select className={fieldClass} value={location}
        onChange={(event) => { setPage(1); setLocation(event.target.value); }}>
        <option value="">All locations</option>
        {locations.map((row) => <option key={row.id} value={row.id}>{row.name} · {row.code}</option>)}
      </select></Field></>}
    />
    {listError && <p className="px-5 pb-4 text-sm text-danger" role="alert">{listError}</p>}
    {error && !details && <p className="px-5 pb-4 text-sm text-danger" role="alert">{error}</p>}
    {!listError && <DataTable name="Individual assets" rows={rows} rowKey={(asset) => asset.id} loading={loading} paged customize
      empty={search || location || custody ? "No assets match your filters." : "Post a serialized receipt to register individual assets."}
      columns={[
        { label: "Asset code", value: (asset) => asset.code, cell: (asset) =>
          <button type="button" className="font-bold text-brand hover:underline" disabled={busy} onClick={() => void open(asset.id)}>{asset.code}</button> },
        { label: "Serial number", value: (asset) => asset.serialNumber },
        { label: "Catalogue item", value: (asset) => asset.item },
        { label: "Receipt", value: (asset) => asset.receiptReference },
        { label: "Location", value: (asset) => asset.location },
        { label: "Custody", value: (asset) => custodyLabels[asset.custody], cell: (asset) =>
          <Badge tone={asset.custody === "available" ? "green" : asset.custody === "under_repair" ? "amber" : "neutral"}>{custodyLabels[asset.custody]}</Badge> },
        { label: "Warranty expiry", value: (asset) => asset.warrantyUntil },
      ]} />}
    {(page > 1 || results?.hasMore) && <div className="flex items-center justify-end gap-2 border-t border-line p-4 text-sm">
      <button className={secondary} disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button className={secondary} disabled={loading || !results?.hasMore} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
    {details && <Dialog title={details.code} description={details.item} onClose={() => { if (!busy) setDetails(undefined); }}>
      <div className="grid gap-4">
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <dl className="grid gap-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
          {[["Serial number", details.serialNumber], ["Custody", custodyLabels[details.custody]], ["Receipt", details.receiptReference], ["Received on", details.postingDate],
            ["Storage location", details.location], ["Supplier reference", details.supplierReference],
            ["Warranty expiry", details.warrantyUntil], ["Notes", details.notes]].map(([label, value]) =>
            <div key={label}><dt className="font-semibold text-muted">{label}</dt><dd className="mt-1 wrap-break-word">{value || "—"}</dd></div>)}
        </dl>
        {photos && <div className="flex flex-wrap gap-2">
          <button className={secondary} onClick={() => onAttachment({ type: "asset", id: details.id, title: details.code })}>Asset photos</button>
          <button className={secondary} onClick={() => onAttachment({ type: "movement", id: details.receiptId, title: details.receiptReference })}>Receipt attachments</button>
        </div>}
        {editable && <form key={details.revision} className="grid gap-3 border-t border-line pt-4" onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void open(details.id, { revision: details.revision, warrantyUntil: values.get("warrantyUntil") || null, notes: values.get("notes") || null });
        }}>
          <Field label="Update warranty expiry"><input className={fieldClass} name="warrantyUntil" type="date" defaultValue={details.warrantyUntil ?? ""} /></Field>
          <Field label="Asset notes"><textarea className={fieldClass} name="notes" defaultValue={details.notes ?? ""} rows={2} maxLength={1000} /></Field>
          <div className="flex flex-wrap justify-end gap-2"><button className={secondary} type="reset" disabled={busy}>Reset changes</button><button className={primary} disabled={busy}>Save asset details</button></div>
        </form>}
        <Lifecycle key={details.id} asset={details} manage={manageLifecycle} depreciation={depreciation} photos={photos}
          onExpired={onExpired} onAttachment={onAttachment} attachOnSave={attachOnSave}
          refresh={() => { void open(details.id); onStockChanged(); }} />
        <section aria-label="Asset history" className="border-t border-line pt-3">
          <h3 className="font-bold">Asset history</h3>
          <ul className="mt-2 grid gap-2 text-sm">{details.history.map((event) => <li className="flex flex-wrap items-center gap-2" key={event.id}>
            <Badge tone="neutral">{eventLabels[event.action] ?? event.action}</Badge>
            <span>{event.actor} · {new Date(event.createdAt).toLocaleString()}</span>
          </li>)}</ul>
        </section>
      </div>
    </Dialog>}
  </section>;
}
