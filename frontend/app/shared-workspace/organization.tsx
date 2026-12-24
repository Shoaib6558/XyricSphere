"use client";

import { SearchField } from "../prototype/filter-controls";
import { matchesQuery } from "../prototype/search";
import { useState, type FormEvent } from "react";
import { Badge, card, Empty, Field, fieldClass, primary, secondary } from "../prototype/ui";

type Branch = { id: string; name: string; code: string };
type Location = Branch & { branchId: string };
export type Organization = { id: string; name: string; branches: Branch[]; locations: Location[] };
export type RoleDirectory = { roles: { key: string; name: string; permissions: string[] }[]; permissionLabels: Record<string, string> };
type Save = (path: string, method: "POST" | "PATCH", data: object, message: string) => Promise<boolean>;

export function OrganizationSettings({ organization, editable, busy, save }: {
  organization: Organization; editable: boolean; busy: boolean; save: Save;
}) {
  const [query, setQuery] = useState("");
  const branchNames = new Map(organization.branches.map((branch) => [branch.id, branch.name]));

  const branches = organization.branches.filter((branch) => matchesQuery(query, branch.name, branch.code));
  const locations = organization.locations.filter((location) => matchesQuery(query, location.name, location.code, branchNames.get(location.branchId) ?? ""));

  async function submit(event: FormEvent<HTMLFormElement>, path: string, method: "POST" | "PATCH", message: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (await save(path, method, body, message)) {
      delete form.dataset.dirty;
      if (method === "POST") form.reset();
    }
  }

  return (
    <section className={card + " p-5"}>
      <div className="grid gap-5">
        {editable && (
          <form aria-label="Organization profile" className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => void submit(event, "/organization", "PATCH", "Organization name saved.")}>
            <Field label="Organization name"><input key={organization.name} name="name" defaultValue={organization.name} className={fieldClass} required maxLength={100} /></Field>
            <button className={secondary} disabled={busy}>Save organization</button>
          </form>
        )}
        <SearchField label="Search branches and locations" value={query} onChange={setQuery} />
        <div className="grid gap-5 2xl:grid-cols-2">
          <section className="rounded-xl border border-line p-4" aria-labelledby="branch-heading">
            <h3 id="branch-heading" className="mb-3 font-bold">Branches</h3>
            {editable && (
              <form aria-label="Add branch" className="mb-3 flex flex-wrap items-end gap-2"
                onSubmit={(event) => void submit(event, "/organization/branches", "POST", "Branch added.")}>
                <Field label="Branch name"><input name="name" className={fieldClass} required maxLength={100} /></Field>
                <button className={primary} disabled={busy}>Add branch</button>
              </form>
            )}
            {branches.length ? <ul className="divide-y divide-line">
              {branches.map((branch) => <li key={branch.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 wrap-break-word">{branch.name}</span><Badge tone="neutral">{branch.code}</Badge>
                {editable && <details className="w-full">
                  <summary className="cursor-pointer text-xs font-semibold text-brand">Edit {branch.name}</summary>
                  <form aria-label={"Edit branch " + branch.code} className="mt-2 flex flex-wrap items-end gap-2"
                    onSubmit={(event) => void submit(event, "/organization/branches/" + branch.id, "PATCH", "Branch saved.")}>
                    <Field label="Branch name"><input key={branch.name} name="name" className={fieldClass} defaultValue={branch.name} required maxLength={100} /></Field>
                    <button className={secondary} disabled={busy}>Save branch</button>
                  </form>
                </details>}
              </li>)}
            </ul> : <Empty>{query ? "No matching branches." : "No branches yet."}</Empty>}
          </section>
          <section className="rounded-xl border border-line p-4" aria-labelledby="location-heading">
            <h3 id="location-heading" className="mb-3 font-bold">Locations</h3>
            {editable && organization.branches.length > 0 && (
              <form aria-label="Add location" className="mb-3 flex flex-wrap items-end gap-2"
                onSubmit={(event) => void submit(event, "/organization/locations", "POST", "Location added.")}>
                <Field label="Location name"><input name="name" className={fieldClass} required maxLength={100} /></Field>
                <BranchField branches={organization.branches} />
                <button className={primary} disabled={busy}>Add location</button>
              </form>
            )}
            {locations.length ? <ul className="divide-y divide-line">
              {locations.map((location) => <li key={location.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 wrap-break-word"><span>{location.name}</span><span className="ml-2 text-xs text-muted">{branchNames.get(location.branchId)}</span></span>
                <Badge tone="neutral">{location.code}</Badge>
                {editable && <details className="w-full">
                  <summary className="cursor-pointer text-xs font-semibold text-brand">Edit {location.name}</summary>
                  <form aria-label={"Edit location " + location.code} className="mt-2 flex flex-wrap items-end gap-2"
                    onSubmit={(event) => void submit(event, "/organization/locations/" + location.id, "PATCH", "Location saved.")}>
                    <Field label="Location name"><input key={location.name} name="name" className={fieldClass} defaultValue={location.name} required maxLength={100} /></Field>
                    <BranchField key={location.branchId} branches={organization.branches} selected={location.branchId} />
                    <button className={secondary} disabled={busy}>Save location</button>
                  </form>
                </details>}
              </li>)}
            </ul> : <Empty>{query ? "No matching locations." : organization.branches.length ? "No locations yet." : "Add a branch to create its locations."}</Empty>}
          </section>
        </div>
      </div>
    </section>
  );
}

function BranchField({ branches, selected = "" }: { branches: Branch[]; selected?: string }) {
  return <Field label="Branch"><select name="branchId" className={fieldClass} defaultValue={selected} required>
    <option value="" disabled>Choose a branch</option>
    {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
  </select></Field>;
}

export function RolePermissions({ directory, busy, save }: { directory: RoleDirectory; busy: boolean; save: Save }) {
  const [key, setKey] = useState("viewer");
  const role = directory.roles.find((entry) => entry.key === key);
  if (!role) return null;
  const locked = role.key === "super_admin";

  return (
    <section className={card + " p-5"}>
      <p className="text-sm text-muted">Changes apply to all users assigned to the selected role.</p>
      <form aria-label="Role permissions" key={role.key + role.permissions.join(",")} className="mt-4 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const permissions = new FormData(event.currentTarget).getAll("permission");
          const form = event.currentTarget;
          void save("/roles/" + role.key + "/permissions", "PATCH", { permissions }, "Role permissions saved.")
            .then((saved) => { if (saved) delete form.dataset.dirty; });
        }}>
        <Field label="Configure role"><select className={fieldClass} value={key} onChange={(event) => {
          if (!event.currentTarget.form?.hasAttribute("data-dirty") || window.confirm("Discard unsaved changes?")) setKey(event.target.value);
        }}>
          {directory.roles.map((entry) => <option key={entry.key} value={entry.key}>{entry.name}</option>)}
        </select></Field>
        <fieldset className="grid gap-2 sm:grid-cols-2" disabled={busy || locked}>
          <legend className="mb-2 text-sm font-bold">Allowed actions</legend>
          {Object.entries(directory.permissionLabels).map(([permission, label]) => (
            <label key={permission} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
              <input type="checkbox" name="permission" value={permission} defaultChecked={role.permissions.includes(permission)} className="size-4 accent-brand" />
              {label}
            </label>
          ))}
        </fieldset>
        {locked ? <p className="text-sm text-muted">Super Administrator permissions are fixed.</p>
          : <footer className="flex flex-wrap justify-end gap-2"><button className={secondary} type="reset" disabled={busy}>Reset changes</button><button className={primary} disabled={busy}>Save permissions</button></footer>}
      </form>
    </section>
  );
}
