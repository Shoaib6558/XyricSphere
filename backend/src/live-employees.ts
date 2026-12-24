import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { Conflict, nextOrganizationCode, organizationWrite, recordOrganizationEvent, RecordUnavailable, type Actor, type Database, type Transaction } from "./live-access.js";
import { namedRecord } from "./live-organization.js";
import { hasOutstandingEquipment } from "./live-handovers.js";

const { departments, designations, employees, employeeHistory, locations, branches, accounts } = schema;
const masters = {
  departments: { table: departments, prefix: "DEPT-", label: "department", relation: employees.departmentId },
  designations: { table: designations, prefix: "DSG-", label: "designation", relation: employees.designationId },
};
export const employeeMasterKind = z.enum(["departments", "designations"]);
type MasterKind = z.infer<typeof employeeMasterKind>;
const employmentStatus = z.enum(schema.employmentStatus.enumValues);
const revision = z.number().int().min(1).max(2147483647);
const pageNumber = z.coerce.number().int().min(1).max(10000).default(1);
export const employeeListQuery = z.object({
  page: pageNumber,
  search: z.string().trim().max(120).optional(),
  status: employmentStatus.optional(),
  departmentId: z.uuid().optional(),
  designationId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  archived: z.enum(["true", "false"]).default("false"),
}).strict();
export const employeeHistoryQuery = z.object({ page: pageNumber }).strict();

export const employeeInput = z.object({
  name: z.string().trim().min(1).max(140),
  departmentId: z.uuid(),
  designationId: z.uuid(),
  locationId: z.uuid().nullish().transform((value) => value ?? null),
  joiningDate: z.iso.date(),
  status: employmentStatus,
  email: z.email().max(254).nullish().transform((value) => value?.toLowerCase() ?? null),
  phone: z.string().trim().min(1).max(40).regex(/^[+\d().\s#x-]+$/i).refine((value) => value.replace(/\D/g, "").length >= 3).nullish().transform((value) => value ?? null),
}).strict();
export const employeeUpdate = employeeInput.extend({ revision });
export const employeeArchive = z.object({ archived: z.boolean(), revision }).strict();
export const masterUpdate = z.union([namedRecord, z.object({ archived: z.boolean() }).strict()]);

type ProfileInput = z.infer<typeof employeeInput>;
type Employee = typeof employees.$inferSelect;
type Action = typeof employeeHistory.$inferInsert.action;
const profileFields = ["name", "departmentId", "designationId", "locationId", "joiningDate", "status", "email", "phone"] as const;

function withReferences(db: Database | Transaction, organizationId: string) {
  return db.select({
    id: employees.id, code: employees.code, name: employees.name, departmentId: employees.departmentId, department: departments.name,
    designationId: employees.designationId, designation: designations.name, locationId: employees.locationId,
    location: locations.name, branch: branches.name, joiningDate: employees.joiningDate, status: employees.status,
    email: employees.email, phone: employees.phone, revision: employees.revision, archivedAt: employees.archivedAt,
  }).from(employees)
    .innerJoin(departments, and(eq(departments.organizationId, organizationId), eq(departments.id, employees.departmentId)))
    .innerJoin(designations, and(eq(designations.organizationId, organizationId), eq(designations.id, employees.designationId)))
    .leftJoin(locations, and(eq(locations.organizationId, organizationId), eq(locations.id, employees.locationId)))
    .leftJoin(branches, and(eq(branches.organizationId, organizationId), eq(branches.id, locations.branchId)));
}

async function validateProfile(tx: Transaction, organizationId: string, profile: ProfileInput, id?: string) {
  const [department] = await tx.select({ id: departments.id }).from(departments)
    .where(and(eq(departments.organizationId, organizationId), eq(departments.id, profile.departmentId), isNull(departments.archivedAt)));
  if (!department) throw new Conflict("Choose an active department in your organization.");
  const [designation] = await tx.select({ id: designations.id }).from(designations)
    .where(and(eq(designations.organizationId, organizationId), eq(designations.id, profile.designationId), isNull(designations.archivedAt)));
  if (!designation) throw new Conflict("Choose an active designation in your organization.");
  if (profile.locationId) {
    const [location] = await tx.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.organizationId, organizationId), eq(locations.id, profile.locationId)));
    if (!location) throw new Conflict("Choose an office location in your organization.");
  }
  if (profile.email) {
    const [duplicate] = await tx.select({ id: employees.id }).from(employees)
      .where(and(eq(employees.organizationId, organizationId), sql`lower(${employees.email}) = ${profile.email}`, id ? ne(employees.id, id) : undefined));
    if (duplicate) throw new Conflict("That work email is already assigned to an employee.");
  }
}

async function recordRevision(tx: Transaction, actor: Actor, employee: Employee, action: Action, changedFields: string[]) {
  const [current] = await withReferences(tx, actor.organizationId)
    .where(and(eq(employees.organizationId, actor.organizationId), eq(employees.id, employee.id)));
  await tx.insert(employeeHistory).values({
    organizationId: actor.organizationId, actorId: actor.id, employeeId: employee.id, revision: current.revision,
    action, changedFields,
    snapshot: {
      department: current.department, designation: current.designation,
      location: current.location && current.branch ? current.branch + " / " + current.location : current.location,
      status: current.status, joiningDate: current.joiningDate,
    },
  });
  await recordOrganizationEvent(tx, actor, employee.id, "employee." + action);
  return current;
}

async function currentEmployee(tx: Transaction, actor: Actor, id: string, expectedRevision: number) {
  const [current] = await tx.select().from(employees)
    .where(and(eq(employees.organizationId, actor.organizationId), eq(employees.id, id))).for("update");
  if (!current) throw new RecordUnavailable("This employee is unavailable.");
  if (current.revision !== expectedRevision) throw new Conflict("This employee changed since you opened it. Reload the profile before saving.");
  return current;
}

export function liveEmployees(db: Database) {
  return {
    async lookups(organizationId: string) {
      const [departmentRows, designationRows, locationRows] = await Promise.all([
        db.select().from(departments).where(eq(departments.organizationId, organizationId)).orderBy(asc(departments.name)),
        db.select().from(designations).where(eq(designations.organizationId, organizationId)).orderBy(asc(designations.name)),
        db.select({ id: locations.id, name: locations.name, branch: branches.name }).from(locations)
          .innerJoin(branches, and(eq(branches.organizationId, organizationId), eq(branches.id, locations.branchId)))
          .where(eq(locations.organizationId, organizationId)).orderBy(asc(branches.name), asc(locations.name)),
      ]);
      return { departments: departmentRows, designations: designationRows, locations: locationRows };
    },
    async list(organizationId: string, filters: z.infer<typeof employeeListQuery>) {
      const pageSize = 40;
      const terms = filters.search?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
      const rows = await withReferences(db, organizationId).where(and(
        eq(employees.organizationId, organizationId),
        filters.archived === "true" ? isNotNull(employees.archivedAt) : isNull(employees.archivedAt),
        filters.status ? eq(employees.status, filters.status) : undefined,
        filters.departmentId ? eq(employees.departmentId, filters.departmentId) : undefined,
        filters.designationId ? eq(employees.designationId, filters.designationId) : undefined,
        filters.locationId ? eq(employees.locationId, filters.locationId) : undefined,
        ...terms.map((term) => sql`strpos(lower(concat_ws(' ', ${employees.name}, ${employees.code})), ${term}) > 0`),
      )).orderBy(asc(employees.name), asc(employees.id)).offset((filters.page - 1) * pageSize).limit(pageSize + 1);
      return {
        rows: rows.slice(0, pageSize).map(({ email: _email, phone: _phone, ...row }) => row),
        page: filters.page, hasMore: rows.length > pageSize,
      };
    },
    async get(organizationId: string, id: string) {
      const [profile] = await withReferences(db, organizationId)
        .where(and(eq(employees.organizationId, organizationId), eq(employees.id, id)));
      if (!profile) throw new RecordUnavailable("This employee is unavailable.");
      return profile;
    },
    async history(organizationId: string, id: string, page: number) {
      const [profile] = await db.select({ id: employees.id }).from(employees)
        .where(and(eq(employees.organizationId, organizationId), eq(employees.id, id)));
      if (!profile) throw new RecordUnavailable("This employee is unavailable.");
      const pageSize = 20;
      const rows = await db.select({
        revision: employeeHistory.revision, action: employeeHistory.action, snapshot: employeeHistory.snapshot,
        changedFields: employeeHistory.changedFields, createdAt: employeeHistory.createdAt, actor: accounts.displayName,
      }).from(employeeHistory)
        .innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, employeeHistory.actorId)))
        .where(and(eq(employeeHistory.organizationId, organizationId), eq(employeeHistory.employeeId, id)))
        .orderBy(desc(employeeHistory.revision)).offset((page - 1) * pageSize).limit(pageSize + 1);
      return { rows: rows.slice(0, pageSize), page, hasMore: rows.length > pageSize };
    },
    create: (actor: Actor, input: ProfileInput) => organizationWrite(db, actor, "employee.manage", async (tx) => {
      const { organizationId } = actor;
      await validateProfile(tx, organizationId, input);
      const code = await nextOrganizationCode(tx, organizationId, employees, "EMP-");
      const [created] = await tx.insert(employees).values({ ...input, organizationId, code }).returning();
      return recordRevision(tx, actor, created, "created", []);
    }),
    update: (actor: Actor, id: string, { revision: storedRevision, ...input }: z.infer<typeof employeeUpdate>) =>
      organizationWrite(db, actor, "employee.manage", async (tx) => {
        const current = await currentEmployee(tx, actor, id, storedRevision);
        if (current.archivedAt) throw new Conflict("Restore this employee before editing the profile.");
        const changes = profileFields.filter((field) => input[field] !== current[field]);
        if (!changes.length) {
          const [profile] = await withReferences(tx, actor.organizationId)
            .where(and(eq(employees.organizationId, actor.organizationId), eq(employees.id, id)));
          return profile;
        }
        await validateProfile(tx, actor.organizationId, input, id);
        const [updated] = await tx.update(employees).set({ ...input, revision: current.revision + 1 })
          .where(and(eq(employees.organizationId, actor.organizationId), eq(employees.id, id))).returning();
        return recordRevision(tx, actor, updated, "updated", changes);
      }),
    archive: (actor: Actor, id: string, input: z.infer<typeof employeeArchive>) =>
      organizationWrite(db, actor, "employee.manage", async (tx) => {
        const current = await currentEmployee(tx, actor, id, input.revision);
        if (input.archived === Boolean(current.archivedAt)) throw new Conflict(input.archived ? "This employee is already archived." : "This employee is already in the directory.");
        if (input.archived && await hasOutstandingEquipment(tx, actor.organizationId, id)) {
          throw new Conflict("Return outstanding equipment before archiving this employee.");
        }
        if (!input.archived) await validateProfile(tx, actor.organizationId, current, id);
        const [updated] = await tx.update(employees).set({ archivedAt: input.archived ? new Date() : null, revision: current.revision + 1 })
          .where(and(eq(employees.organizationId, actor.organizationId), eq(employees.id, id))).returning();
        return recordRevision(tx, actor, updated, input.archived ? "archived" : "restored", []);
      }),
    saveMaster: (actor: Actor, kind: MasterKind, input: z.infer<typeof masterUpdate>, id?: string) =>
      organizationWrite(db, actor, "employee.manage", async (tx) => {
        const { organizationId } = actor;
        const { table, prefix, label, relation } = masters[kind];
        const scope = eq(table.organizationId, organizationId);
        const [current] = id ? await tx.select().from(table).where(and(scope, eq(table.id, id))) : [];
        if (id && !current) throw new RecordUnavailable("This " + label + " is unavailable.");
        if ("name" in input) {
          const [duplicate] = await tx.select({ id: table.id }).from(table).where(and(
            scope, sql`lower(${table.name}) = lower(${input.name})`, id ? ne(table.id, id) : undefined,
          ));
          if (duplicate) throw new Conflict("A " + label + " with that name already exists.");
          const [record] = id
            ? await tx.update(table).set(input).where(and(scope, eq(table.id, id))).returning()
            : await tx.insert(table).values({ ...input, organizationId, code: await nextOrganizationCode(tx, organizationId, table, prefix) }).returning();
          await recordOrganizationEvent(tx, actor, record.id, label + (id ? ".updated" : ".created"));
          return record;
        }
        if (!current) throw new RecordUnavailable("This " + label + " is unavailable.");
        if (input.archived === Boolean(current.archivedAt)) return current;
        if (input.archived) {
          const [employee] = await tx.select({ id: employees.id }).from(employees)
            .where(and(eq(employees.organizationId, organizationId), eq(relation, current.id), isNull(employees.archivedAt))).limit(1);
          if (employee) throw new Conflict("Move employees to another " + label + " or archive their profiles first.");
        }
        const [record] = await tx.update(table).set({ archivedAt: input.archived ? new Date() : null })
          .where(and(scope, eq(table.id, current.id))).returning();
        await recordOrganizationEvent(tx, actor, record.id, label + (input.archived ? ".archived" : ".restored"));
        return record;
      }),
  };
}
