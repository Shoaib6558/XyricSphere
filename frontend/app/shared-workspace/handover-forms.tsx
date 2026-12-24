"use client";

import { EntryAttachment } from "./attachments";
import { useRef, useState } from "react";
import { dateKey } from "../prototype/model";
import { Field, fieldClass, formFooter, primary, secondary } from "../prototype/ui";
import { usePostingRequest, WorkflowPicker } from "./workflow-fields";

export type EmployeeChoice = { id: string; code: string; name: string; department: string; status: string; archivedAt: string | null };
export type PickedItem = { id: string; code: string; name: string; kind: "fixed_asset" | "consumable"; available: number; serialized: boolean };
type PickedAsset = { id: string; code: string; serialNumber: string };

export const returnLabels = { good: "Good", damaged: "Damaged", under_repair: "Under repair", missing: "Missing", lost: "Lost" };
export type ReturnCondition = keyof typeof returnLabels;
export type HandoverLine = {
  id: string; itemCode: string; itemName: string; assetCode: string | null; serialNumber: string | null; condition: "good" | "fair";
  quantity: number; returned: number; outstanding: number; returnable: boolean;
  handoverId: string; handoverCode: string; postingDate: string; expectedReturnDate: string | null;
};
export type ReturnRecord = {
  id: string; code: string; lineId: string; itemName: string; itemCode: string; assetCode: string | null;
  condition: ReturnCondition; postingDate: string; quantity: number; actor: string; notes: string | null; handoverCode: string;
};
export type HandoverSummary = {
  id: string; code: string; employeeName: string; employeeCode: string; postingDate: string; expectedReturnDate: string | null; open: boolean;
};
export type Handover = Omit<HandoverSummary, "open"> & {
  employeeId: string; department: string; designation: string; acknowledged: boolean; notes: string | null;
  actor: string; lines: HandoverLine[]; returns: ReturnRecord[];
};
export type Clearance = { employee: EmployeeChoice; outstanding: HandoverLine[]; exceptions: ReturnRecord[] };
export type Submission = (body: object, attachment?: FormDataEntryValue) => Promise<void>;

export const employeeLabel = (employee: EmployeeChoice) => employee.code + " · " + employee.name;
const itemLabel = (item: PickedItem) => item.code + " · " + item.name;
const assetLabel = (asset: PickedAsset) => asset.code + " · " + asset.serialNumber;

type DraftLine = { key: number; item?: PickedItem; asset?: PickedAsset; quantity: string; condition: "good" | "fair" };

export function HandoverForm({ busy, photos, consumables, onExpired, submit, cancel }: {
  busy: boolean; photos: boolean; consumables: boolean; onExpired: () => void; submit: Submission; cancel: () => void;
}) {
  const [employee, setEmployee] = useState<EmployeeChoice>();
  const [lines, setLines] = useState<DraftLine[]>([{ key: 1, quantity: "1", condition: "good" }]);
  const next = useRef(2);
  const withKey = usePostingRequest();

  function edit(key: number, changes: Partial<DraftLine>) {
    setLines((current) => current.map((row) => row.key === key ? { ...row, ...changes } : row));
  }
  const complete = employee && lines.every((line) => line.item && (!line.item.serialized || line.asset));

  return <form aria-label="Post employee handover" className="grid gap-4" onSubmit={(event) => {
    event.preventDefault();
    if (!complete) return;
    const form = new FormData(event.currentTarget);
    void submit(withKey({
      employeeId: employee.id, postingDate: form.get("postingDate"), expectedReturnDate: form.get("expectedReturnDate") || null,
      notes: form.get("notes") || null, acknowledged: form.get("acknowledged") === "on",
      lines: lines.map((line) => ({
        itemId: line.item?.id, assetId: line.asset?.id ?? null, quantity: Number(line.quantity), condition: line.condition,
      })),
    }), form.get("attachment") ?? undefined);
  }}>
    <WorkflowPicker<EmployeeChoice> endpoint="/handovers/employees" label="Employee for handover" selected={employee}
      format={employeeLabel} pick={setEmployee} onExpired={onExpired} allowed={(row) => !row.archivedAt && row.status !== "resigned" && row.status !== "terminated"} />
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Handover date"><input name="postingDate" className={fieldClass} type="date" defaultValue={dateKey()} required /></Field>
      <Field label="Expected return date"><input name="expectedReturnDate" className={fieldClass} type="date" /></Field>
    </div>
    {lines.map((line, index) => <fieldset className="grid gap-3 rounded-xl border border-line p-3" key={line.key}>
      <legend className="px-2 text-sm font-bold">Equipment line {index + 1}</legend>
      <WorkflowPicker<PickedItem> endpoint="/items" label={"Item for line " + (index + 1)} selected={line.item}
        format={itemLabel} pick={(item) => edit(line.key, { item, asset: undefined, quantity: "1" })}
        onExpired={onExpired} allowed={(item) => item.available > 0 && (consumables || item.kind !== "consumable")} />
      {line.item?.serialized && <WorkflowPicker<PickedAsset> key={line.item.id} endpoint={"/assets?custody=available&itemId=" + line.item.id}
        label={"Asset for line " + (index + 1)} selected={line.asset} format={assetLabel}
        pick={(asset) => edit(line.key, { asset })} onExpired={onExpired}
        allowed={(asset) => !lines.some((other) => other.key !== line.key && other.asset?.id === asset.id)} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Handover quantity"><input className={fieldClass} type="number" min="1" max={line.item?.available ?? 100000} required
          readOnly={line.item?.serialized} value={line.quantity} onChange={(event) => edit(line.key, { quantity: event.target.value })} /></Field>
        <Field label="Condition at issue"><select className={fieldClass} value={line.condition}
          onChange={(event) => edit(line.key, { condition: event.target.value === "fair" ? "fair" : "good" })}>
          <option value="good">Good</option><option value="fair">Fair</option>
        </select></Field>
      </div>
      {lines.length > 1 && <div><button type="button" className={secondary} onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}>Remove line</button></div>}
    </fieldset>)}
    <div><button type="button" className={secondary} disabled={lines.length >= 24} onClick={() => {
      const key = next.current++;
      setLines((current) => [...current, { key, quantity: "1", condition: "good" }]);
    }}>Add equipment line</button></div>
    <Field label="Handover notes"><textarea className={fieldClass} name="notes" maxLength={1000} rows={2} /></Field>
    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="acknowledged" className="size-4 accent-brand" /> Employee acknowledgment recorded</label>
    {photos && <EntryAttachment label="Handover photo or PDF" />}
    <footer className={formFooter}>
      <button type="button" className={secondary} disabled={busy} onClick={cancel}>Cancel</button>
      <button className={primary} disabled={busy || !complete}>Post handover</button>
    </footer>
  </form>;
}

export function ReturnForm({ handover, busy, photos, submit, cancel }: { handover: Handover; busy: boolean; photos: boolean; submit: Submission; cancel: () => void }) {
  const open = handover.lines.filter((line) => line.outstanding > 0);
  const [lineId, setLineId] = useState(open[0]?.id ?? "");
  const line = open.find((entry) => entry.id === lineId);
  const withKey = usePostingRequest();

  return <form aria-label="Post equipment return" className="grid gap-3 border-t border-line pt-4" onSubmit={(event) => {
    event.preventDefault();
    if (!line) return;
    const values = new FormData(event.currentTarget);
    void submit(withKey({
      lineId, postingDate: values.get("postingDate"), quantity: Number(values.get("quantity")),
      condition: values.get("condition"), notes: values.get("notes") || null,
    }), values.get("attachment") ?? undefined);
  }}>
    <h3 className="text-base font-bold">Record return</h3>
    <Field label="Outstanding item"><select className={fieldClass} value={lineId} required onChange={(event) => setLineId(event.target.value)}>
      {open.map((row) => <option key={row.id} value={row.id}>{row.itemName}{row.assetCode ? " · " + row.assetCode : ""} ({row.outstanding} open)</option>)}
    </select></Field>
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label="Return date"><input className={fieldClass} type="date" name="postingDate" min={handover.postingDate}
        defaultValue={dateKey() > handover.postingDate ? dateKey() : handover.postingDate} required /></Field>
      <Field label="Return quantity"><input key={lineId} className={fieldClass} type="number" name="quantity" min="1" max={line?.outstanding}
        defaultValue="1" readOnly={Boolean(line?.assetCode)} required /></Field>
    </div>
    <Field label="Return condition"><select className={fieldClass} name="condition">
      {Object.entries(returnLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></Field>
    <Field label="Return notes"><textarea className={fieldClass} name="notes" maxLength={1000} rows={2} /></Field>
    {photos && <EntryAttachment label="Return photo or PDF" />}
    <footer className={formFooter}>
      <button type="button" className={secondary} disabled={busy} onClick={cancel}>Cancel</button>
      <button className={primary} disabled={busy || !line}>Post return</button>
    </footer>
  </form>;
}
