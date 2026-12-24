"use client";

import type { FormEvent } from "react";
import { Badge, Empty, Field, fieldClass, formFooter, primary, secondary } from "../prototype/ui";

export const employmentLabels = { active: "Active", on_leave: "On leave", resigned: "Resigned", terminated: "Terminated" };
export type EmploymentStatus = keyof typeof employmentLabels;
export type MasterRecord = { id: string; code: string; name: string; archivedAt: string | null };
export type EmployeeLookups = {
  departments: MasterRecord[];
  designations: MasterRecord[];
  locations: { id: string; name: string; branch: string }[];
};
export type EmployeeRow = {
  id: string; code: string; name: string; departmentId: string; department: string; designationId: string; designation: string;
  locationId: string | null; location: string | null; branch: string | null; joiningDate: string; status: EmploymentStatus;
  archivedAt: string | null; revision: number;
};
export type EmployeeProfile = EmployeeRow & { email: string | null; phone: string | null };
export type EmployeeHistory = {
  revision: number; action: "created" | "updated" | "archived" | "restored"; actor: string; createdAt: string;
  changedFields: string[]; snapshot: { department: string; designation: string; location: string | null; status: EmploymentStatus; joiningDate: string };
};
export type Page<T> = { rows: T[]; page: number; hasMore: boolean };

const changeLabels: Record<string, string> = {
  name: "Full name", departmentId: "Department", designationId: "Designation", locationId: "Office location",
  joiningDate: "Joining date", status: "Employment status", email: "Work email", phone: "Contact number",
};
const actions = { created: "Profile created", updated: "Profile updated", archived: "Archived", restored: "Restored" };

export function EmploymentBadge({ status }: { status: EmploymentStatus }) {
  return <Badge tone={status === "active" ? "green" : status === "on_leave" ? "amber" : "neutral"}>{employmentLabels[status]}</Badge>;
}

export function EmployeeProfileForm({ lookup, profile, busy, submit, cancel }: {
  lookup: EmployeeLookups; profile?: EmployeeProfile; busy: boolean;
  submit: (input: object) => void; cancel: () => void;
}) {
  const departments = lookup.departments.filter((record) => !record.archivedAt);
  const designations = lookup.designations.filter((record) => !record.archivedAt);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    submit({
      name: values.get("name"), departmentId: values.get("departmentId"), designationId: values.get("designationId"),
      locationId: values.get("locationId") || null, joiningDate: values.get("joiningDate"), status: values.get("status"),
      email: String(values.get("email") ?? "").trim() || null, phone: String(values.get("phone") ?? "").trim() || null,
      ...(profile ? { revision: profile.revision } : {}),
    });
  }
  return (
    <form onSubmit={save} className="grid gap-4">
      <h3 className="text-sm font-bold text-muted">Personal details</h3>
      <Field label="Full name"><input className={fieldClass} name="name" defaultValue={profile?.name} required maxLength={140} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Department"><select className={fieldClass} defaultValue={profile?.departmentId ?? ""} name="departmentId" required>
          <option value="">Choose a department</option>
          {departments.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}
        </select></Field>
        <Field label="Designation"><select className={fieldClass} defaultValue={profile?.designationId ?? ""} name="designationId" required>
          <option value="">Choose a designation</option>
          {designations.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}
        </select></Field>
        <Field label="Joining date"><input className={fieldClass} type="date" name="joiningDate" defaultValue={profile?.joiningDate} required /></Field>
        <Field label="Employment status"><select className={fieldClass} name="status" defaultValue={profile?.status ?? "active"}>
          {Object.entries(employmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <Field label="Work email"><input className={fieldClass} type="email" name="email" defaultValue={profile?.email ?? ""} maxLength={254} /></Field>
        <Field label="Contact number"><input className={fieldClass} type="tel" name="phone" defaultValue={profile?.phone ?? ""} maxLength={40} /></Field>
      </div>
      <Field label="Office location"><select className={fieldClass} defaultValue={profile?.locationId ?? ""} name="locationId">
        <option value="">No office location selected</option>
        {lookup.locations.map((location) => <option key={location.id} value={location.id}>{location.branch} / {location.name}</option>)}
      </select></Field>
      {(!departments.length || !designations.length) && <p className="text-sm text-muted">Add an active department and designation before saving an employee.</p>}
      <div className={formFooter}>
        <button type="button" className={secondary} onClick={cancel} disabled={busy}>Cancel</button>
        <button className={primary} disabled={busy || !departments.length || !designations.length}>{busy ? "Saving…" : "Save employee"}</button>
      </div>
    </form>
  );
}

export function EmployeeProfileSummary({ profile }: { profile: EmployeeProfile }) {
  const values = [
    ["Employee code", profile.code], ["Department", profile.department], ["Designation", profile.designation],
    ["Joining date", profile.joiningDate], ["Office location", [profile.branch, profile.location].filter(Boolean).join(" / ")],
    ["Work email", profile.email], ["Contact number", profile.phone],
  ];
  return <>
    <div className="mb-3 flex flex-wrap gap-2"><EmploymentBadge status={profile.status} />
      {profile.archivedAt && <Badge tone="neutral">Archived</Badge>}</div>
    <dl className="grid gap-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
      {values.map(([label, value]) => <div key={label}>
        <dt className="font-semibold text-muted">{label}</dt>
        <dd className="mt-0.5 break-words">{value || "—"}</dd>
      </div>)}
    </dl>
  </>;
}

export function EmploymentHistory({ history, loading, error, onPage }: {
  history?: Page<EmployeeHistory>; loading: boolean; error: string; onPage: (page: number) => void;
}) {
  return <section aria-labelledby="employment-history-title" className="grid gap-3 border-t border-line pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="employment-history-title" className="font-bold">Employment history</h3>
      {history && (history.page > 1 || history.hasMore) && <div className="flex items-center gap-2">
        <button type="button" className={secondary} disabled={loading || history.page === 1} onClick={() => onPage(history.page - 1)}>Previous</button>
        <button type="button" className={secondary} disabled={loading || !history.hasMore} onClick={() => onPage(history.page + 1)}>Next</button>
      </div>}
    </div>
    {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    {!history && loading && <p className="text-sm text-muted" role="status">Loading employment history…</p>}
    {history?.rows.length ? <ol className="divide-y divide-line rounded-xl border border-line px-4">
      {history.rows.map((entry) => <li key={entry.revision} className="py-3 text-sm">
        <div className="flex flex-wrap items-center gap-2"><strong>{actions[entry.action]}</strong><EmploymentBadge status={entry.snapshot.status} /></div>
        <p className="mt-1 break-words">{entry.snapshot.department} · {entry.snapshot.designation}{entry.snapshot.location ? " · " + entry.snapshot.location : ""}</p>
        <p className="mt-1 text-xs text-muted">{entry.actor} · {new Date(entry.createdAt).toLocaleString()}</p>
        {entry.changedFields.length > 0 && <p className="mt-1 text-xs text-muted">Changed {entry.changedFields.map((field) => changeLabels[field] ?? field).join(", ")}</p>}
      </li>)}
    </ol> : history && <Empty>No recorded changes.</Empty>}
  </section>;
}
