import { and, asc, eq, ne, sql } from "drizzle-orm";
import { defaultRoles, permissions, roles, schema, type Permission, type Role } from "@xyric-sphere/db";
import { createPasswordHash } from "./password.js";
import { z } from "zod";
import { accountView, Conflict, nextOrganizationCode, organizationWrite, recordOrganizationEvent, type Actor, type Database, type Transaction } from "./live-access.js";

const { organizations, organizationRoles, branches, locations, accounts } = schema;
const name = z.string().trim().min(1).max(100);
export const newAccount = z.object({
  displayName: name, email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(15).max(128), role: z.enum(roles),
}).strict();
export const namedRecord = z.object({ name }).strict();
export const locationRecord = z.object({ name, branchId: z.uuid() }).strict();
const inventoryWrites = ["catalogue.write", "stock.post", "attachment.write", "lifecycle.manage", "lifecycle.depreciation"] as const;
export const roleGrants = z.object({
  permissions: z.array(z.enum(permissions)).max(permissions.length),
}).strict().refine(({ permissions: grants }) =>
  new Set(grants).size === grants.length
  && (!inventoryWrites.some((permission) => grants.includes(permission)) || grants.includes("inventory.read"))
  && (!grants.includes("employee.manage") || grants.includes("employee.read"))
  && (!grants.includes("assignment.manage") || (grants.includes("assignment.read") && grants.includes("inventory.read")))
    && (!grants.includes("procurement.manage") || (grants.includes("procurement.read") && grants.includes("inventory.read")))
    && (!grants.includes("procurement.approve") || grants.includes("procurement.read")));

export function initializeRoles(tx: Transaction, organizationId: string) {
  return tx.insert(organizationRoles).values(Object.entries(defaultRoles).map(([key, role]) => ({
    organizationId, key: key as Role, ...role,
  })));
}

export function liveOrganization(db: Database) {
  return {
    async details(organizationId: string) {
      const [organization, branchRows, locationRows] = await Promise.all([
        db.select({ id: organizations.id, name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId)),
        db.select().from(branches).where(eq(branches.organizationId, organizationId)).orderBy(asc(branches.code)).limit(500),
        db.select().from(locations).where(eq(locations.organizationId, organizationId)).orderBy(asc(locations.code)).limit(1000),
      ]);
      return { ...organization[0], branches: branchRows, locations: locationRows };
    },
    listAccounts: (organizationId: string) => db.select(accountView).from(accounts)
      .where(eq(accounts.organizationId, organizationId)).orderBy(asc(accounts.displayName), asc(accounts.id)).limit(100),
    listRoles: (organizationId: string) => db.select().from(organizationRoles)
      .where(eq(organizationRoles.organizationId, organizationId)).orderBy(asc(organizationRoles.name)),
    rename: (actor: Actor, name: string) => organizationWrite(db, actor, "organization.manage", async (tx) => {
      const [record] = await tx.update(organizations).set({ name }).where(eq(organizations.id, actor.organizationId)).returning();
      await recordOrganizationEvent(tx, actor, record.id, "organization.updated");
      return record;
    }),
    saveBranch: (actor: Actor, input: z.infer<typeof namedRecord>, id?: string) => organizationWrite(db, actor, "organization.manage", async (tx) => {
      const scope = eq(branches.organizationId, actor.organizationId);
      const [duplicate] = await tx.select({ id: branches.id }).from(branches).where(and(scope,
        sql`lower(${branches.name}) = lower(${input.name})`, id ? ne(branches.id, id) : undefined));
      if (duplicate) throw new Conflict("A branch with that name already exists.");
      const [record] = id
        ? await tx.update(branches).set(input).where(and(scope, eq(branches.id, id))).returning()
        : await tx.insert(branches).values({ ...input, organizationId: actor.organizationId,
          code: await nextOrganizationCode(tx, actor.organizationId, branches, "BR-") }).returning();
      if (!record) throw new Conflict("This branch is unavailable.");
      await recordOrganizationEvent(tx, actor, record.id, id ? "branch.updated" : "branch.created");
      return record;
    }),
    saveLocation: (actor: Actor, input: z.infer<typeof locationRecord>, id?: string) => organizationWrite(db, actor, "organization.manage", async (tx) => {
      const [branch] = await tx.select({ id: branches.id }).from(branches)
        .where(and(eq(branches.organizationId, actor.organizationId), eq(branches.id, input.branchId)));
      if (!branch) throw new Conflict("Choose a branch in your organization.");
      const [duplicate] = await tx.select({ id: locations.id }).from(locations).where(and(
        eq(locations.organizationId, actor.organizationId), eq(locations.branchId, input.branchId),
        sql`lower(${locations.name}) = lower(${input.name})`, id ? ne(locations.id, id) : undefined));
      if (duplicate) throw new Conflict("A location with that name already exists in this branch.");
      const [record] = id
        ? await tx.update(locations).set(input).where(and(eq(locations.organizationId, actor.organizationId), eq(locations.id, id))).returning()
        : await tx.insert(locations).values({ ...input, organizationId: actor.organizationId,
          code: await nextOrganizationCode(tx, actor.organizationId, locations, "LOC-") }).returning();
      if (!record) throw new Conflict("This location is unavailable.");
      await recordOrganizationEvent(tx, actor, record.id, id ? "location.updated" : "location.created");
      return record;
    }),
    async createAccount(actor: Actor, { password, ...profile }: z.infer<typeof newAccount>) {
      const passwordHash = await createPasswordHash(password);
      return organizationWrite(db, actor, "access.manage", async (tx) => {
        const [subject] = await tx.insert(accounts).values({ ...profile, organizationId: actor.organizationId, passwordHash })
          .onConflictDoNothing({ target: accounts.email }).returning(accountView);
        if (!subject) throw new Conflict("That email is unavailable. Use another work email.");
        await recordOrganizationEvent(tx, actor, subject.id, "account.provisioned");
        return subject;
      });
    },
    changeRole: (actor: Actor, subjectId: string, role: Role) => organizationWrite(db, actor, "access.manage", async (tx) => {
      if (actor.id === subjectId) throw new Conflict("Ask another administrator to update your own role.");
      const [subject] = await tx.update(accounts).set({ role })
        .where(and(eq(accounts.organizationId, actor.organizationId), eq(accounts.id, subjectId))).returning(accountView);
      if (!subject) throw new Conflict("This account is unavailable.");
      await recordOrganizationEvent(tx, actor, subjectId, "account.role." + role);
      return subject;
    }),
    changeGrants: (actor: Actor, key: Role, grants: Permission[]) => organizationWrite(db, actor, "access.manage", async (tx) => {
      if (key === "super_admin") throw new Conflict("Super Administrator permissions are fixed.");
      const [role] = await tx.update(organizationRoles).set({ permissions: grants })
        .where(and(eq(organizationRoles.organizationId, actor.organizationId), eq(organizationRoles.key, key))).returning();
      await recordOrganizationEvent(tx, actor, actor.organizationId, "permissions.updated." + key);
      return role;
    }),
  };
}
