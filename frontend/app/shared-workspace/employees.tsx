import { DataTable } from "./data-table";
import { Archive, ArrowUpRight, Plus, RotateCcw, Users } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FilterToolbar, SearchField } from "../prototype/filter-controls";
import { Badge, card, Dialog, Empty, Field, fieldClass, primary, secondary } from "../prototype/ui";
import { EmployeeProfileForm, EmployeeProfileSummary, EmploymentBadge, EmploymentHistory, employmentLabels,
  type EmployeeHistory, type EmployeeLookups, type EmployeeProfile, type EmployeeRow, type MasterRecord, type Page } from "./employee-profile";
import { request, RequestError } from "./request";

const emptyLookup: EmployeeLookups = { departments: [], designations: [], locations: [] };
const emptyFilters = { search: "", status: "", departmentId: "", designationId: "", locationId: "", archived: "false" };
type Filters = typeof emptyFilters;
type Tab = "employees" | "departments" | "designations";
type ProfileView = { mode: "create" } | { mode: "view" | "edit"; record: EmployeeProfile };
const tabs = { employees: "Directory", departments: "Departments", designations: "Designations" };

function message(error: unknown) {
  return error instanceof Error ? error.message : "The employee service could not complete the request.";
}

export function EmployeeDirectory({ initialTab = "employees", initialStatus = "", canManage, onExpired, onClearance }: { initialTab?: Tab; initialStatus?: string; canManage: boolean; onExpired: () => void; onClearance?: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [lookup, setLookup] = useState(emptyLookup);
  const [directory, setDirectory] = useState<Page<EmployeeRow>>();
  const [filters, setFilters] = useState({ ...emptyFilters, status: initialStatus });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [lookupError, setLookupError] = useState("");
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<ProfileView>();
  const occupied = useRef(false);
  const current = profile && profile.mode !== "create" ? profile.record : undefined;

  useEffect(() => {
    const controller = new AbortController();
    setLookupError("");
    request<EmployeeLookups>("/employee-masters", "GET", undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setLookup(data); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof RequestError && error.status === 401) onExpired();
        setLookup(emptyLookup);
        setLookupError(message(error));
      });
    return () => controller.abort();
  }, [refresh, onExpired]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    setLoading(true);
    setListError("");
    request<Page<EmployeeRow>>("/employees?" + query, "GET", undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setDirectory(data); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof RequestError && error.status === 401) onExpired();
        setDirectory(undefined);
        setListError(message(error));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, page, refresh, onExpired]);

  async function run(action: () => Promise<void>) {
    if (occupied.current) return false;
    occupied.current = true;
    setBusy(true);
    setActionError("");
    setNotice("");
    try { await action(); return true; }
    catch (error) {
      if (error instanceof RequestError && error.status === 401) onExpired();
      setActionError(message(error));
      return false;
    } finally { occupied.current = false; setBusy(false); }
  }

  function filter(key: keyof Filters, value: string) {
    setFilters((currentFilters) => ({ ...currentFilters, [key]: value }));
    setPage(1);
  }

  function openProfile(id: string) {
    void run(async () => setProfile({ mode: "view", record: await request<EmployeeProfile>("/employees/" + id) }));
  }

  function saveProfile(input: object) {
    void run(async () => {
      const saved = await request<EmployeeProfile>(current ? "/employees/" + current.id : "/employees", current ? "PATCH" : "POST", input);
      setProfile({ mode: "view", record: saved });
      setRefresh((value) => value + 1);
      setNotice(current ? "Employee updated." : "Employee created.");
    });
  }

  function archiveProfile(record: EmployeeProfile) {
    void run(async () => {
      const archived = !record.archivedAt;
      const saved = await request<EmployeeProfile>("/employees/" + record.id + "/archive", "PATCH", { archived, revision: record.revision });
      setProfile({ mode: "view", record: saved });
      setRefresh((value) => value + 1);
      setNotice(archived ? "Employee archived." : "Employee restored.");
    });
  }

  function saveMaster(kind: "departments" | "designations", input: object, record?: MasterRecord) {
    return run(async () => {
      await request("/employee-masters/" + kind + (record ? "/" + record.id : ""), record ? "PATCH" : "POST", input);
      setRefresh((value) => value + 1);
      setNotice(kind === "departments" ? "Department saved." : "Designation saved.");
    });
  }

  const filtered = Object.keys(filters).some((key) => filters[key as keyof Filters] !== emptyFilters[key as keyof Filters]);
  const rows = directory?.rows ?? [];
  return (
    <section id="shared-employees" className={card + " min-w-0 overflow-hidden"} aria-labelledby="employee-directory-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-brand"><Users className="size-5" aria-hidden="true" /></span>
          <h2 id="employee-directory-title" className="text-xl font-extrabold tracking-tight">Employee directory</h2>
        </div>
        {canManage && tab === "employees" && <button type="button" className={primary} disabled={busy}
          onClick={() => { setActionError(""); setProfile({ mode: "create" }); }}>
          <Plus className="size-4" aria-hidden="true" /> Add employee
        </button>}
      </header>
      <nav aria-label="Employee workspace" className="flex flex-wrap gap-2 border-b border-line bg-canvas/60 px-5 py-3">
        {(Object.keys(tabs) as Tab[]).map((entry) => <button key={entry} type="button" aria-pressed={tab === entry}
          className={tab === entry ? primary : secondary} onClick={() => { setTab(entry); setActionError(""); setNotice(""); }}>
          {tabs[entry]}
        </button>)}
      </nav>
      {lookupError && <p className="px-5 pt-3 text-sm text-danger" role="alert">{lookupError}</p>}
      {actionError && !profile && <p className="px-5 pt-3 text-sm text-danger" role="alert">{actionError}</p>}
      {notice && !profile && <p className="px-5 pt-3 text-sm text-success" role="status">{notice}</p>}
      {tab === "employees" ? <>
        <FilterToolbar
          search={<form className="flex w-full items-center gap-2 sm:max-w-sm" onSubmit={(event) => { event.preventDefault(); filter("search", search); }}>
            <SearchField label="Search employees" value={search} onChange={setSearch} placeholder="Employee name or code" />
            <button className={secondary}>Search</button>
          </form>}
          summary={loading ? "Loading employees…" : rows.length + (rows.length === 1 ? " employee on this page" : " employees on this page")}
          onReset={filtered || search ? () => { setSearch(""); setFilters(emptyFilters); setPage(1); } : undefined}
          filters={<>
            <Field label="Directory view"><select className={fieldClass} value={filters.archived} onChange={(event) => filter("archived", event.target.value)}>
              <option value="false">Current employees</option><option value="true">Archived employees</option>
            </select></Field>
            <Field label="Employment status"><select className={fieldClass} value={filters.status} onChange={(event) => filter("status", event.target.value)}>
              <option value="">All statuses</option>{Object.entries(employmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></Field>
            <Field label="Department"><select className={fieldClass} value={filters.departmentId} onChange={(event) => filter("departmentId", event.target.value)}>
              <option value="">All departments</option>{lookup.departments.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}
            </select></Field>
            <Field label="Designation"><select className={fieldClass} value={filters.designationId} onChange={(event) => filter("designationId", event.target.value)}>
              <option value="">All designations</option>{lookup.designations.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}
            </select></Field>
            <Field label="Office location"><select className={fieldClass} value={filters.locationId} onChange={(event) => filter("locationId", event.target.value)}>
              <option value="">All locations</option>{lookup.locations.map((location) => <option key={location.id} value={location.id}>{location.branch} / {location.name}</option>)}
            </select></Field>
          </>}
        />
        {listError ? <p className="px-5 pb-4 text-sm text-danger" role="alert">{listError}</p> : (
          <DataTable name="Employees" rows={rows} rowKey={(row) => row.id} loading={loading} customize paged
            empty={filtered ? "No employees match these filters." : "No employees have been added."}
            columns={[
              { label: "Employee", value: (row) => row.name, cell: (row) => <>
                <button type="button" className="flex items-center gap-1.5 text-left font-bold text-brand hover:underline"
                  disabled={busy} onClick={() => openProfile(row.id)}>{row.name}<ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" /></button>
                <span className="text-xs text-muted">{row.code}</span>
              </> },
              { label: "Department", value: (row) => row.department },
              { label: "Designation", value: (row) => row.designation },
              { label: "Status", value: (row) => employmentLabels[row.status], cell: (row) => <EmploymentBadge status={row.status} /> },
              { label: "Office location", value: (row) => [row.branch, row.location].filter(Boolean).join(" / ") || "—" },
            ]} />
        )}
        {(page > 1 || directory?.hasMore) && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line p-4 text-sm">
          <button type="button" className={secondary} aria-label="Previous employee page" disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" className={secondary} aria-label="Next employee page" disabled={loading || !directory?.hasMore} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </> : <MasterDirectory key={tab} kind={tab} records={lookup[tab]} canManage={canManage} busy={busy} onSave={saveMaster} />}
      {profile && <Dialog title={current ? current.name : "Add employee"} onClose={() => { if (!busy) { setProfile(undefined); setActionError(""); } }}>
        {actionError && <p className="mb-4 rounded-lg bg-danger-bg p-3 text-sm text-danger" role="alert">{actionError}</p>}
        {notice && <p className="mb-3 text-sm text-success" role="status">{notice}</p>}
        {profile.mode === "create" || profile.mode === "edit"
          ? <EmployeeProfileForm profile={current} lookup={lookup} busy={busy} submit={saveProfile}
              cancel={() => { setActionError(""); setProfile(current ? { mode: "view", record: current } : undefined); }} />
          : <div className="grid gap-4">
            <EmployeeProfileSummary profile={profile.record} />
            {onClearance && <div><button type="button" className={secondary} onClick={() => onClearance(profile.record.id)}>View employee clearance</button></div>}
            {canManage && <div className="flex flex-wrap gap-2">
              {!profile.record.archivedAt && <button type="button" className={secondary} disabled={busy}
                onClick={() => { setActionError(""); setNotice(""); setProfile({ mode: "edit", record: profile.record }); }}>Edit employee</button>}
              <button type="button" className={secondary} disabled={busy} onClick={() => { if (profile.record.archivedAt || window.confirm("Archive " + profile.record.name + "?")) archiveProfile(profile.record); }}>
                {profile.record.archivedAt ? <><RotateCcw className="size-4" aria-hidden="true" /> Restore employee</> :
                  <><Archive className="size-4" aria-hidden="true" /> Archive employee</>}
              </button>
            </div>}
            <EmployeeHistoryPanel key={profile.record.id + ":" + profile.record.revision} id={profile.record.id} onExpired={onExpired} />
          </div>}
      </Dialog>}
    </section>
  );
}

function EmployeeHistoryPanel({ id, onExpired }: { id: string; onExpired: () => void }) {
  const [history, setHistory] = useState<Page<EmployeeHistory>>();
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request<Page<EmployeeHistory>>("/employees/" + id + "/history?page=" + page, "GET", undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setHistory(data); })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof RequestError && reason.status === 401) onExpired();
        setHistory(undefined);
        setError(message(reason));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, page, onExpired]);
  return <EmploymentHistory history={history} loading={loading} error={error} onPage={setPage} />;
}

function MasterDirectory({ kind, records, canManage, busy, onSave }: {
  kind: "departments" | "designations"; records: MasterRecord[]; canManage: boolean; busy: boolean;
  onSave: (kind: "departments" | "designations", input: object, record?: MasterRecord) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<MasterRecord>();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const visible = records.filter((record) => (!status || (status === "archived") === Boolean(record.archivedAt))
    && [record.code, record.name].some((value) => value.toLowerCase().includes(query.trim().toLowerCase())));
  const label = kind === "departments" ? "Department" : "Designation";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const success = await onSave(kind, { name: new FormData(form).get("name") }, editing);
    if (success) { setEditing(undefined); form.reset(); }
  }
  return <div className="grid gap-3 p-5 sm:p-6">
    {canManage && <form aria-label={editing ? "Edit " + label.toLowerCase() : "Add " + label.toLowerCase()}
      key={editing?.id ?? "create"} onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-2">
      <Field label={label + " name"}><input className={fieldClass} name="name" defaultValue={editing?.name} maxLength={100} required /></Field>
      <button className={primary} disabled={busy}>{editing ? "Save changes" : "Add " + label.toLowerCase()}</button>
      {editing && <button type="button" className={secondary} disabled={busy} onClick={() => setEditing(undefined)}>Cancel</button>}
    </form>}
    <div className="flex flex-wrap items-center gap-3">
      <SearchField label={"Search " + kind} value={query} onChange={setQuery} />
      <select className="min-h-10 rounded-lg border border-line px-3 text-sm" aria-label={label + " status"} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All statuses</option><option value="active">Active</option><option value="archived">Archived</option>
      </select>
      {(status || query) && <button className={secondary} onClick={() => { setStatus(""); setQuery(""); }}>Clear filters</button>}
    </div>
    <DataTable name={tabs[kind]} rows={visible} rowKey={(record) => record.id} empty={query || status ? "No matching records." : "No " + kind + " yet."}
      columns={[
        { label: "Code", value: (record) => record.code },
        { label: label, value: (record) => record.name },
        { label: "Status", value: (record) => record.archivedAt ? "Archived" : "Active",
          cell: (record) => <Badge tone={record.archivedAt ? "neutral" : "green"}>{record.archivedAt ? "Archived" : "Active"}</Badge> },
        ...(canManage ? [{ label: "Actions", cell: (record: MasterRecord) => <div className="flex gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => setEditing(record)} aria-label={"Edit " + record.name}>Edit</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => {
            if (record.archivedAt || window.confirm("Archive " + record.name + "?")) void onSave(kind, { archived: !record.archivedAt }, record);
          }} aria-label={(record.archivedAt ? "Restore " : "Archive ") + record.name}>{record.archivedAt ? "Restore" : "Archive"}</button>
        </div> }] : []),
      ]} />
  </div>;
}
