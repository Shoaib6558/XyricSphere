import { sql } from "drizzle-orm";
import { bigint, check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

import type { Permission, Role } from "./access.js";

export const organizations = pgTable("organizations", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
});

const organizationId = () => uuid().notNull().references(() => organizations.id);

export const branches = pgTable("branches", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  code: text().notNull(),
  name: text().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  uniqueIndex("branches_name_per_org").on(table.organizationId, sql`lower(${table.name})`),
]);

export const locations = pgTable("locations", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  branchId: uuid().notNull(),
  code: text().notNull(),
  name: text().notNull(),
}, (table) => [
  scopeReference("locations_branch_scope_fk", table.organizationId, table.branchId, branches),
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  uniqueIndex("locations_name_per_branch").on(table.organizationId, table.branchId, sql`lower(${table.name})`),
]);

export const organizationRoles = pgTable("organization_roles", {
  organizationId: organizationId(),
  key: text().$type<Role>().notNull(),
  name: text().notNull(),
  permissions: text().array().$type<Permission[]>().notNull(),
}, (table) => [primaryKey({ columns: [table.organizationId, table.key] })]);

function scopeReference(name: string, scope: AnyPgColumn, id: AnyPgColumn, target: { organizationId: AnyPgColumn; id: AnyPgColumn }) {
  return foreignKey({ name, columns: [scope, id], foreignColumns: [target.organizationId, target.id] });
}

export const inventoryKind = pgEnum("inventory_kind", ["fixed_asset", "consumable"]);

export const inventoryCategories = pgTable("inventory_categories", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  parentId: uuid(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  foreignKey({ name: "categories_parent_scope_fk", columns: [table.organizationId, table.parentId], foreignColumns: [table.organizationId, table.id] }),
  uniqueIndex("inventory_main_category_name").on(table.organizationId, table.name).where(sql.raw('"parentId" is null')),
  uniqueIndex("inventory_subcategory_name").on(table.organizationId, table.parentId, table.name).where(sql.raw('"parentId" is not null')),
]);

export const inventoryItems = pgTable("inventory_items", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull(),
  name: text().notNull(),
  categoryId: uuid().notNull(),
  kind: inventoryKind().notNull(),
  unitCostMinor: bigint({ mode: "number" }),
  currency: text(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  scopeReference("items_category_scope_fk", table.organizationId, table.categoryId, inventoryCategories),
  check("inventory_item_paired_unit_cost", sql.raw('("unitCostMinor" IS NULL AND currency IS NULL) OR ("unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ \'^[A-Z]{3}$\')')),
]);



export const accounts = pgTable("accounts", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  email: text().notNull().unique(),
  displayName: text().notNull(),
  passwordHash: text().notNull(),
  role: text().$type<Role>().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  foreignKey({ name: "accounts_role_scope_fk", columns: [table.organizationId, table.role], foreignColumns: [organizationRoles.organizationId, organizationRoles.key] }),
]);

export const stockMovementKind = pgEnum("stock_movement_kind", ["receipt", "consumable_issue"]);

export const stockMovements = pgTable("stock_movements", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  idempotencyKey: uuid().notNull(),
  itemId: uuid().notNull(),
  kind: stockMovementKind().notNull(),
  quantity: integer().notNull(),
  postingDate: date().notNull(),
  reference: text().notNull(),
  unitCostMinor: bigint({ mode: "number" }),
  currency: text(),
  actorId: uuid().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.idempotencyKey),
  scopeReference("stock_item_scope_fk", table.organizationId, table.itemId, inventoryItems),
  scopeReference("stock_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("stock_movements_item_idx").on(table.organizationId, table.itemId),
  check("stock_movement_positive_quantity", sql.raw("quantity > 0")),
  check("stock_movement_paired_unit_cost", sql.raw('("unitCostMinor" IS NULL AND currency IS NULL) OR (kind = \'receipt\' AND "unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ \'^[A-Z]{3}$\')')),
]);

export const auditEvents = pgTable("audit_events", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  actorId: uuid().notNull(),
  action: text().notNull(),
  subjectId: uuid().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  scopeReference("audit_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("audit_events_created_at_idx").on(table.organizationId, table.createdAt),
]);



export const mediaAttachments = pgTable("media_attachments", {
  organizationId: organizationId(),
  id: uuid().notNull(),
  itemId: uuid(),
  movementId: uuid(),
  actorId: uuid().notNull(),
  objectKey: text().notNull().unique(),
  filename: text().notNull(),
  mimeType: text().notNull(),
  bytes: integer().notNull(),
  checksum: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.organizationId, table.id] }),
  scopeReference("media_item_scope_fk", table.organizationId, table.itemId, inventoryItems),
  scopeReference("media_movement_scope_fk", table.organizationId, table.movementId, stockMovements),
  scopeReference("media_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("media_attachments_item_idx").on(table.organizationId, table.itemId),
  index("media_attachments_movement_idx").on(table.organizationId, table.movementId),
  check("media_attachment_single_parent", sql.raw('num_nonnulls("itemId", "movementId") = 1')),
  check("media_attachment_size", sql.raw("bytes BETWEEN 1 AND 5242880")),
]);

export const employmentStatus = pgEnum("employment_status", ["active", "on_leave", "resigned", "terminated"]);

export const departments = pgTable("departments", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  code: text().notNull(),
  name: text().notNull(),
  archivedAt: timestamp({ withTimezone: true }),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  uniqueIndex("departments_name_per_org").on(table.organizationId, sql`lower(${table.name})`),
]);

export const designations = pgTable("designations", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  code: text().notNull(),
  name: text().notNull(),
  archivedAt: timestamp({ withTimezone: true }),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  uniqueIndex("designations_name_per_org").on(table.organizationId, sql`lower(${table.name})`),
]);

export const employees = pgTable("employees", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: organizationId(),
  code: text().notNull(),
  name: text().notNull(),
  departmentId: uuid().notNull(),
  designationId: uuid().notNull(),
  locationId: uuid(),
  joiningDate: date().notNull(),
  status: employmentStatus().notNull(),
  email: text(),
  phone: text(),
  revision: integer().notNull().default(1),
  archivedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  uniqueIndex("employees_email_per_org").on(table.organizationId, sql`lower(${table.email})`).where(sql`${table.email} is not null`),
  scopeReference("employees_department_scope_fk", table.organizationId, table.departmentId, departments),
  scopeReference("employees_designation_scope_fk", table.organizationId, table.designationId, designations),
  scopeReference("employees_location_scope_fk", table.organizationId, table.locationId, locations),
  index("employees_directory_idx").on(table.organizationId, table.archivedAt, table.name, table.id),
  index("employees_department_idx").on(table.organizationId, table.departmentId),
  index("employees_designation_idx").on(table.organizationId, table.designationId),
]);

type EmploymentSnapshot = {
  department: string;
  designation: string;
  location: string | null;
  status: typeof employmentStatus.enumValues[number];
  joiningDate: string;
};

export const employeeHistory = pgTable("employee_history", {
  organizationId: organizationId(),
  employeeId: uuid().notNull(),
  revision: integer().notNull(),
  actorId: uuid().notNull(),
  action: text().$type<"created" | "updated" | "archived" | "restored">().notNull(),
  snapshot: jsonb().$type<EmploymentSnapshot>().notNull(),
  changedFields: text().array().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.organizationId, table.employeeId, table.revision] }),
  scopeReference("employee_history_employee_scope_fk", table.organizationId, table.employeeId, employees),
  scopeReference("employee_history_actor_scope_fk", table.organizationId, table.actorId, accounts),
]);
