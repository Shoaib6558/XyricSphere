import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { connectDatabase, permissions, schema, type Permission } from "@xyric-sphere/db";

export type Database = ReturnType<typeof connectDatabase>["db"];
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Actor = { id: string; organizationId: string };

export const accountView = {
  id: schema.accounts.id,
  email: schema.accounts.email,
  displayName: schema.accounts.displayName,
  organizationId: schema.accounts.organizationId,
  role: schema.accounts.role,
};

const accounts = schema.accounts;
const roles = schema.organizationRoles;
const organizations = schema.organizations;

export function accountDirectory(db: Database) {
  return db.select({
    ...accountView, passwordHash: accounts.passwordHash,
    organizationName: organizations.name, roleName: roles.name, permissions: roles.permissions,
  }).from(accounts)
    .innerJoin(organizations, eq(organizations.id, accounts.organizationId))
    .innerJoin(roles, and(eq(roles.organizationId, accounts.organizationId), eq(roles.key, accounts.role)))
    .$dynamic();
}

type DirectoryAccount = Awaited<ReturnType<typeof accountDirectory>>[number];

export function sessionAccount({ passwordHash: _passwordHash, ...account }: DirectoryAccount) {
  return { ...account, permissions: account.role === "super_admin" ? permissions : account.permissions };
}

export type SessionAccount = ReturnType<typeof sessionAccount>;
export class Forbidden extends Error {}
export class Conflict extends Error {}

export async function assertPermission(tx: Transaction, actor: Actor, permission: Permission | "access.manage") {
  const [account] = await tx.select({ role: accounts.role }).from(accounts)
    .where(and(eq(accounts.id, actor.id), eq(accounts.organizationId, actor.organizationId))).for("share");
  if (account?.role === "super_admin") return;
  if (account && permission !== "access.manage") {
    const [role] = await tx.select({ permissions: roles.permissions }).from(roles)
      .where(and(eq(roles.organizationId, actor.organizationId), eq(roles.key, account.role))).for("share");
    if (role?.permissions.includes(permission)) return;
  }
  throw new Forbidden("This role cannot perform that action.");
}

export function organizationWrite<T>(db: Database, actor: Actor, permission: Permission | "access.manage", apply: (tx: Transaction) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.select({ id: organizations.id }).from(organizations)
      .where(eq(organizations.id, actor.organizationId)).for("no key update");
    await assertPermission(tx, actor, permission);
    return apply(tx);
  });
}

export async function recordOrganizationEvent(tx: Transaction, actor: Actor, subjectId: string, action: string) {
  await tx.insert(schema.auditEvents).values({ organizationId: actor.organizationId, actorId: actor.id, subjectId, action });
}

type CodedMaster = typeof schema.branches | typeof schema.locations | typeof schema.departments | typeof schema.designations | typeof schema.employees
  | typeof schema.inventoryItems | typeof schema.individualAssets | typeof schema.assetHandovers | typeof schema.assetReturns
  | typeof schema.suppliers | typeof schema.purchaseRequests | typeof schema.purchaseOrders | typeof schema.goodsReceipts | typeof schema.assetLifecycleEvents;

export async function nextOrganizationCode(tx: Transaction, organizationId: string, table: CodedMaster, prefix: string) {
  const [value] = await tx.select({
    next: sql<string>`(coalesce(max(substring(${table.code} from ${prefix.length + 1}::integer)::numeric), 0) + 1)::text`,
  }).from(table).where(eq(table.organizationId, organizationId));
  return prefix + value.next.padStart(3, "0");
}

export class RecordUnavailable extends Error {}

export function postingFingerprint(input: object) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
