"use client";

import { useRef, useState } from "react";
import { FilterToolbar, SearchField } from "../prototype/filter-controls";
import { Badge, card, Dialog, Empty, primary, secondary } from "../prototype/ui";
import { printDocument } from "../prototype/workbooks";
import { request, RequestError } from "./request";
import type { AttachmentRecord } from "./attachments";
import { employeeLabel, HandoverForm, ReturnForm, returnLabels,
  type Clearance, type EmployeeChoice, type Handover, type HandoverLine, type HandoverSummary } from "./handover-forms";
import { useWorkflowData, WorkflowPicker, type Page } from "./workflow-fields";

type Panel = "handovers" | "returns" | "clearance";

export function Handovers({ initialPanel = "handovers", editable, consumables, photos, initialEmployee, onExpired, onAttachment, attachOnSave, onStockChanged }: {
  initialPanel?: Panel; editable: boolean; consumables: boolean; photos: boolean; initialEmployee?: string;
  onExpired: () => void; onAttachment: (record: AttachmentRecord) => void;
  attachOnSave: (record: AttachmentRecord, file?: FormDataEntryValue) => Promise<void>;
  onStockChanged: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(initialEmployee ? "clearance" : initialPanel);
  const [employee, setEmployee] = useState<EmployeeChoice>();
  const [employeeId, setEmployeeId] = useState(initialEmployee);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [detail, setDetail] = useState<Handover>();
  const [create, setCreate] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false);
  const listQuery = new URLSearchParams({ page: String(page), search, ...(panel === "returns" ? { open: "true" } : {}) });
  const list = useWorkflowData<Page<HandoverSummary>>(panel !== "clearance" ? "/handovers?" + listQuery : undefined, onExpired, version);
  const clearance = useWorkflowData<Clearance>(panel === "clearance" && employeeId ? "/clearance/" + employeeId : undefined, onExpired, version);
  const openLines = detail?.lines.some((line) => line.outstanding > 0);

  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setError("");
    setNotice("");
    setBusy(true);
    try { await work(); }
    catch (reason) {
      if (reason instanceof RequestError && reason.status === 401) onExpired();
      setError(reason instanceof Error ? reason.message : "The request could not be completed.");
    } finally { locked.current = false; setBusy(false); }
  }

  function open(id: string) {
    void run(async () => {
      setDetail(await request<Handover>("/handovers/" + id));
      setShowReturn(panel === "returns" && editable);
    });
  }

  async function post(body: object, file?: FormDataEntryValue) {
    await run(async () => {
      const target = detail;
      const posted = await request<{ id: string; code: string }>(target ? "/returns" : "/handovers", "POST", body);
      setCreate(false);
      setShowReturn(false);
      setVersion((value) => value + 1);
      onStockChanged();
      setNotice((target ? "Return posted. " : "Handover posted. ") + posted.code);
      await attachOnSave({ type: target ? "return" : "handover", id: posted.id, title: posted.code }, file);
      setDetail(await request<Handover>("/handovers/" + (target?.id ?? posted.id)));
    });
  }

  function close() {
    if (busy) return;
    setCreate(false);
    setDetail(undefined);
    setError("");
  }

  function printHandover(record: Handover, acknowledgment = false) {
    printDocument((acknowledgment ? "Employee acknowledgment · " : "Asset handover · ") + record.code,
      ["Item code", "Equipment or supply", "Asset code", "Serial number", "Condition", "Quantity"],
      record.lines.map((line) => [line.itemCode, line.itemName, line.assetCode ?? "", line.serialNumber ?? "", line.condition === "good" ? "Good" : "Fair", line.quantity]),
      [
        "Employee: " + record.employeeCode + " · " + record.employeeName,
        [record.department, record.designation].join(" · "),
        "Handover date: " + record.postingDate + " · Issued by: " + record.actor,
        "Expected return: " + (record.expectedReturnDate ?? "No date recorded"),
        "Acknowledgment recorded: " + (record.acknowledged ? "Yes" : "No"),
        ...(record.notes ? ["Notes: " + record.notes] : []),
        "Employee signature: __________________   Issuer signature: __________________   Date: __________",
      ]);
  }

  const dialogOpen = create || detail;
  const flash = <>
    {error && <p className="mb-3 text-sm text-danger" role="alert">{error}</p>}
    {notice && <p className="mb-3 text-sm text-success" role="status">{notice}</p>}
  </>;
  return <section id="shared-handovers" className={card + " min-w-0 overflow-hidden"} aria-labelledby="handover-heading">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
      <h2 id="handover-heading" className="text-xl font-extrabold">Equipment handovers</h2>
      {editable && <button type="button" className={primary} disabled={busy} onClick={() => { setNotice(""); setError(""); setCreate(true); }}>New handover</button>}
    </header>
    <nav aria-label="Handover workspace" className="flex flex-wrap gap-2 border-b border-line bg-canvas/60 px-5 py-3">
      {(["handovers", "returns", "clearance"] as const).map((entry) => <button type="button" key={entry} className={entry === panel ? primary : secondary}
        onClick={() => { setPanel(entry); setPage(1); setSearch(""); setNotice(""); setError(""); }} aria-pressed={panel === entry}>
        {entry === "handovers" ? "Handovers" : entry === "returns" ? "Returns" : "Employee clearance"}
      </button>)}
    </nav>
    {!dialogOpen && <div className={error || notice ? "px-5 pt-3" : ""}>{flash}</div>}
    {panel !== "clearance" ? <>
      <FilterToolbar search={<SearchField label="Search handovers" placeholder="Employee name, code, or handover" value={search}
        onChange={(value) => { setSearch(value.slice(0, 120)); setPage(1); }} />}
        summary={list.loading ? "Loading handovers…" : (list.data?.rows.length ?? 0) + " handover(s) on this page"} />
      {list.error && <p role="alert" className="px-5 pb-4 text-sm text-danger">{list.error}</p>}
      {list.data?.rows.length ? <div className="overflow-x-auto"><table aria-label={panel === "returns" ? "Handovers awaiting returns" : "Handovers"}
        className="w-full min-w-[29rem] text-left text-sm">
        <thead className="border-y border-line bg-canvas text-xs text-muted"><tr>
          {["Handover", "Employee", "Posting date", "Expected return", "Status"].map((label) => <th scope="col" key={label} className="px-4 py-3">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">{list.data.rows.map((record) => <tr key={record.id}>
          <td className="px-4 py-3"><button className="font-bold text-brand hover:underline" type="button" disabled={busy} onClick={() => open(record.id)}>{record.code}</button></td>
          <td className="px-4 py-3">{record.employeeName}<small className="block text-muted">{record.employeeCode}</small></td>
          <td className="px-4 py-3">{record.postingDate}</td><td className="px-4 py-3">{record.expectedReturnDate || "—"}</td>
          <td className="px-4 py-3"><Badge tone={record.open ? "amber" : "neutral"}>{record.open ? "Outstanding" : "Closed"}</Badge></td>
        </tr>)}</tbody>
      </table></div> : !list.loading && !list.error && <Empty>{panel === "returns" ? "No handovers are awaiting returns." : "No handovers match this view."}</Empty>}
      {(page > 1 || list.data?.hasMore) && <div className="flex justify-end gap-2 border-t border-line p-4">
        <button className={secondary} disabled={list.loading || page === 1} onClick={() => setPage(page - 1)}>Previous handovers</button>
        <button className={secondary} disabled={list.loading || !list.data?.hasMore} onClick={() => setPage(page + 1)}>Next handovers</button>
      </div>}
    </> : <div className="grid gap-4 p-5">
      <WorkflowPicker<EmployeeChoice> endpoint="/handovers/employees" label="Employee for clearance"
        format={employeeLabel} pick={(row) => { setEmployee(row); setEmployeeId(row?.id); }}
        selected={employee ?? clearance.data?.employee} onExpired={onExpired} />
      {clearance.error && <p role="alert" className="text-sm text-danger">{clearance.error}</p>}
      {clearance.loading && <p role="status" className="text-sm text-muted">Loading clearance…</p>}
      {clearance.data && <ClearanceSummary clearance={clearance.data} open={open} />}
    </div>}
    {dialogOpen && <Dialog title={create ? "New handover" : detail?.code ?? "Equipment handover"} description={detail?.employeeName} onClose={close}>
      {flash}
      {create ? <HandoverForm busy={busy} photos={photos} consumables={consumables} onExpired={onExpired} submit={post} cancel={close} /> : detail && (
        <div className="grid gap-4">
          <p className="text-sm">{detail.employeeCode} · {detail.department} · {detail.postingDate} · Issued by {detail.actor}</p>
          {detail.expectedReturnDate && <p className="text-sm">Expected return {detail.expectedReturnDate}</p>}
          {detail.notes && <p className="text-sm">{detail.notes}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => printHandover(detail)}>Print handover</button>
            <button type="button" className={secondary} onClick={() => printHandover(detail, true)}>Print acknowledgment</button>
            {photos && <button type="button" className={secondary} onClick={() => onAttachment({ type: "handover", id: detail.id, title: detail.code })}>Handover attachments</button>}
            {editable && openLines && !showReturn && <button type="button" className={primary} onClick={() => setShowReturn(true)}>Record return</button>}
          </div>
          <ul aria-label="Handover lines" className="divide-y divide-line rounded-xl border border-line px-4">
            {detail.lines.map((line) => <li key={line.id} className="py-3 text-sm">
              <strong>{line.itemName}</strong>{line.assetCode && <> · {line.assetCode} · {line.serialNumber}</>}
              <span className="block text-muted">{line.quantity} issued · {line.returnable ? line.outstanding + " outstanding" : "Consumable · no return"}</span>
            </li>)}
          </ul>
          {showReturn && openLines && editable && <ReturnForm key={detail.id + ":" + detail.returns.length} handover={detail} photos={photos} busy={busy} submit={post} cancel={() => setShowReturn(false)} />}
          {detail.returns.length > 0 && <section aria-label="Return history">
            <h3 className="font-bold">Return history</h3>
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line px-4">{detail.returns.map((returned) => <li key={returned.id} className="grid gap-1 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><strong>{returned.code}</strong><Badge tone={returned.condition === "good" ? "green" : "amber"}>{returnLabels[returned.condition]}</Badge></div>
              <p>{returned.itemName} · {returned.quantity} · {returned.postingDate} · {returned.actor}</p>
              {returned.notes && <p className="text-muted">{returned.notes}</p>}
              {photos && <div><button type="button" className={secondary} onClick={() => onAttachment({ type: "return", id: returned.id, title: returned.code })}>Return attachments</button></div>}
            </li>)}</ul>
          </section>}
        </div>
      )}
    </Dialog>}
  </section>;
}

function ClearanceSummary({ clearance, open }: { clearance: Clearance; open: (id: string) => void }) {
  const labels = ["Handover", "Item", "Asset", "Issued", "Outstanding", "Expected return"];
  const row = (line: HandoverLine) => [line.handoverCode, line.itemName, line.assetCode ?? "", line.postingDate, line.outstanding, line.expectedReturnDate ?? ""];
  const print = () => printDocument("Asset clearance · " + clearance.employee.code, labels, clearance.outstanding.map(row), [
    employeeLabel(clearance.employee) + " · " + clearance.employee.department,
    clearance.outstanding.length ? "Outstanding equipment remains." : "No outstanding equipment.",
    ...clearance.exceptions.map((entry) => entry.code + " · " + entry.itemName + " · " + returnLabels[entry.condition] + " · " + entry.quantity),
  ]);
  return <section aria-labelledby="clearance-result" className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="clearance-result" className="font-bold">Clearance for {clearance.employee.name}</h3>
      <button className={secondary} type="button" onClick={print}>Print clearance checklist</button>
    </div>
    {clearance.outstanding.length ? <div className="overflow-x-auto">
      <table aria-label="Outstanding equipment" className="w-full min-w-[30rem] text-left text-sm">
        <thead className="border-y border-line bg-canvas text-xs"><tr>{labels.map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{clearance.outstanding.map((line) => <tr key={line.id}>
          <td className="p-2"><button type="button" className="font-bold text-brand hover:underline" onClick={() => open(line.handoverId)}>{line.handoverCode}</button></td>
          {row(line).slice(1).map((value, index) => <td className="p-2" key={index}>{value || "—"}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <p className="text-sm text-muted">No outstanding equipment.</p>}
    {clearance.exceptions.length > 0 && <div className="rounded-lg border border-line p-3 text-sm">
      <h4 className="font-bold">Recorded missing or lost equipment</h4>
      <ul className="mt-1 grid gap-1">{clearance.exceptions.map((entry) => <li key={entry.id}>
        {entry.code} · {entry.itemName} · {returnLabels[entry.condition]} · {entry.quantity}
      </li>)}</ul>
    </div>}
  </section>;
}
