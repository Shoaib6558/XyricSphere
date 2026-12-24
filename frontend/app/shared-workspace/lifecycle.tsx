import { EntryAttachment } from "./attachments";
import { useState } from "react";
import { dateKey } from "../prototype/model";
import { Field, fieldClass, formFooter, primary, secondary } from "../prototype/ui";
import { moneyLabel } from "../prototype/valuation";
import type { AttachmentRecord } from "./attachments";
import { unitCost } from "./inventory-fields";
import { request, RequestError } from "./request";
import { usePostingRequest, useWorkflowData, type Page } from "./workflow-fields";

export const lifecycleLabels = {
  reported: "Report maintenance", inspection: "Start inspection", repair: "Start repair", repaired: "Complete repair",
  unrepairable: "Mark unrepairable", missing: "Report missing", recovered: "Recover for inspection", lost: "Confirm loss",
  disposed: "Dispose asset", depreciation_basis: "Set depreciation basis",
};
type Action = keyof typeof lifecycleLabels;
type Entry = { id: string; code: string; action: Action; postingDate: string; actor: string; notes: string; provider: string | null;
  amountMinor: number | null; currency: string | null; warrantyUntil: string | null; usefulLifeMonths: number | null; inventoryBasisMinor: number | null; residualMinor: number | null };
type Props = {
  asset: { id: string; custody: string; postingDate: string };
  manage: boolean; depreciation: boolean; photos: boolean; onExpired: () => void; refresh: () => void;
  onAttachment: (record: AttachmentRecord) => void;
  attachOnSave: (target: AttachmentRecord, file: FormDataEntryValue | undefined) => Promise<void>;
};
function actions(custody: string, latest?: Action): Action[] {
  if (custody === "missing") return ["recovered", "lost"];
  if (custody === "under_repair" && (latest === "reported" || latest === "inspection" || latest === "repair")) {
    return [...(latest === "reported" ? ["inspection" as const] : []), ...(latest !== "repair" ? ["repair" as const] : []), "repaired", "unrepairable"];
  }
  return ["available", "damaged", "under_repair"].includes(custody) ? ["reported", "missing", "disposed"] : [];
}

export function Lifecycle({ asset, manage, depreciation, photos, onExpired, refresh, onAttachment, attachOnSave }: Props) {
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [action, setAction] = useState<Action | "">("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
  const endpoint = "/assets/" + asset.id + "/lifecycle";
  const list = useWorkflowData<Page<Entry>>(endpoint + "?page=" + page, onExpired, version);
  const rows = list.data?.rows ?? [];
  const recent = rows.find((entry) => entry.action !== "depreciation_basis");
  const choices = page === 1 && list.data ? [
    ...(manage ? actions(asset.custody, recent?.action) : []),
    ...(depreciation && !["missing", "lost", "disposed"].includes(asset.custody) && !rows.some((entry) => entry.action === "depreciation_basis") ? ["depreciation_basis" as const] : []),
  ] : [];
  const withKey = usePostingRequest();
  return <section className="grid gap-3 border-t border-line pt-3" aria-label="Asset lifecycle">
    <h3 className="font-bold">Asset lifecycle</h3>
    {list.error && <p role="alert" className="text-sm text-danger">{list.error}</p>}
    {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-danger" : "text-sm"}>{feedback.message}</p>}
    {choices.length > 0 && <Field label="Lifecycle action"><select className={fieldClass} value={action && choices.includes(action) ? action : ""}
      disabled={busy} onChange={(event) => setAction(event.target.value as Action | "")}>
      <option value="">Choose an action</option>{choices.map((value) => <option key={value} value={value}>{lifecycleLabels[value]}</option>)}
    </select></Field>}
    {action && choices.includes(action) && <form key={action} aria-label="Post lifecycle event" className="grid gap-3 rounded-xl border border-line p-3" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      const form = new FormData(event.currentTarget);
      try {
        setBusy(true);
        setFeedback(undefined);
        const payload = { action, postingDate: form.get("postingDate"), notes: form.get("notes") };
        const currency = String(form.get("currency") ?? "").trim().toUpperCase();
        const result = await request<{ id: string; code: string }>(endpoint, "POST", withKey(action === "depreciation_basis"
          ? { ...payload, usefulLifeMonths: Number(form.get("life")), residualMinor: unitCost(form.get("residual") ?? undefined, "XXX").unitCostMinor }
          : { ...payload, provider: form.get("provider") || undefined, amountMinor: unitCost(form.get("price") ?? undefined, currency).unitCostMinor, currency: currency || undefined }));
        await attachOnSave({ type: "lifecycle_event", id: result.id, title: result.code }, form.get("attachment") ?? undefined);
        setFeedback({ error: false, message: result.code + " posted." });
        setAction("");
        setVersion((value) => value + 1);
        refresh();
      } catch (error) {
        if (error instanceof RequestError && error.status === 401) onExpired();
        setFeedback({ error: true, message: error instanceof Error ? error.message : "The event could not be recorded." });
      } finally { setBusy(false); }
    }}>
      <Field label={action === "depreciation_basis" ? "Depreciation start date" : "Lifecycle date"}><input name="postingDate" className={fieldClass} type="date"
        min={action === "depreciation_basis" ? asset.postingDate : recent?.postingDate ?? asset.postingDate} defaultValue={dateKey()} required /></Field>
      {action === "depreciation_basis" ? <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Useful life in months"><input name="life" type="number" min="1" max="600" required className={fieldClass} /></Field>
        <Field label="Residual value in receipt currency"><input name="residual" type="number" min="0" step=".01" required defaultValue="0" className={fieldClass} /></Field>
      </div> : <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Service provider"><input name="provider" maxLength={150} className={fieldClass} /></Field>
        <Field label="Service cost"><input name="price" type="number" min="0" step=".01" className={fieldClass} /></Field>
        <Field label="Cost currency"><input name="currency" maxLength={3} pattern="[A-Za-z]{3}" className={fieldClass} /></Field>
      </div>}
      <Field label="Issue or event notes"><textarea name="notes" className={fieldClass} maxLength={1000} required rows={2} /></Field>
      {photos && action !== "depreciation_basis" && <EntryAttachment label="Lifecycle photo or PDF" />}
      <footer className={formFooter}>
        <button type="button" className={secondary} disabled={busy} onClick={() => setAction("")}>Cancel</button>
        <button className={primary} disabled={busy}>Post lifecycle event</button>
      </footer>
    </form>}
    {list.loading && <p className="text-sm text-muted" role="status">Loading lifecycle events…</p>}
    {list.data && !rows.length && <p className="text-sm text-muted">No lifecycle events yet.</p>}
    <ul className="divide-y divide-line">{rows.map((entry) => <li key={entry.id} className="grid gap-1 py-2 text-sm">
      <strong>{entry.code} · {lifecycleLabels[entry.action]}</strong>
      <p>{entry.postingDate} · {entry.actor}</p><p className="wrap-break-word">{entry.notes}</p>
      {entry.provider && <p>{entry.provider}</p>}
      {entry.amountMinor !== null && entry.currency && <p>{moneyLabel(BigInt(entry.amountMinor), entry.currency)}</p>}
      {entry.warrantyUntil && <p>Warranty {entry.warrantyUntil >= entry.postingDate ? "in date" : "expired"} · {entry.warrantyUntil}</p>}
      {entry.usefulLifeMonths && entry.currency && <p>{entry.usefulLifeMonths} months · Cost basis {moneyLabel(BigInt(entry.inventoryBasisMinor ?? 0), entry.currency)} · Residual {moneyLabel(BigInt(entry.residualMinor ?? 0), entry.currency)}</p>}
      {photos && <div><button className={secondary} onClick={() => onAttachment({ type: "lifecycle_event", id: entry.id, title: entry.code })}>Lifecycle attachments</button></div>}
    </li>)}</ul>
    {(page > 1 || list.data?.hasMore) && <div className="flex gap-2">
      <button className={secondary} disabled={page === 1 || list.loading} onClick={() => setPage(page - 1)}>Previous lifecycle events</button>
      <button className={secondary} disabled={!list.data?.hasMore || list.loading} onClick={() => setPage(page + 1)}>More lifecycle events</button>
    </div>}
  </section>;
}
