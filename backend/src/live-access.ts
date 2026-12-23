import { and, eq } from "drizzle-orm";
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
