import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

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
  serialized: boolean().notNull().default(false),
  description: text(),
  brand: text(),
  model: text(),
  sku: text(),
  unit: text(),
  minimumStock: integer().notNull().default(0),
  locationId: uuid(),
  archivedAt: timestamp({ withTimezone: true }),
  revision: integer().notNull().default(1),
  unitCostMinor: bigint({ mode: "number" }),
  currency: text(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  scopeReference("items_category_scope_fk", table.organizationId, table.categoryId, inventoryCategories),
  scopeReference("items_location_scope_fk", table.organizationId, table.locationId, locations),
  index("inventory_items_directory_idx").on(table.organizationId, table.archivedAt, table.code),
  check("inventory_serialized_fixed_asset", sql`${table.serialized} = false or ${table.kind} = 'fixed_asset'`),
  check("inventory_minimum_stock_nonnegative", sql`${table.minimumStock} >= 0`),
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

export const stockMovementKind = pgEnum("stock_movement_kind", ["receipt", "consumable_issue", "asset_assignment", "return_good", "return_damaged", "return_repair", "return_missing", "return_lost"]);

export const stockMovements = pgTable("stock_movements", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  idempotencyKey: uuid().notNull(),
  itemId: uuid().notNull(),
  kind: stockMovementKind().notNull(),
  quantity: integer().notNull(),
  postingDate: date().notNull(),
  reference: text().notNull(),
  locationId: uuid(),
  supplierReference: text(),
  warrantyUntil: date(),
  unitCostMinor: bigint({ mode: "number" }),
  currency: text(),
  actorId: uuid().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.idempotencyKey),
  unique().on(table.organizationId, table.id, table.itemId),
  scopeReference("stock_location_scope_fk", table.organizationId, table.locationId, locations),
  scopeReference("stock_item_scope_fk", table.organizationId, table.itemId, inventoryItems),
  scopeReference("stock_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("stock_movements_item_idx").on(table.organizationId, table.itemId),
  check("stock_movement_positive_quantity", sql.raw("quantity > 0")),
  check("stock_movement_paired_unit_cost", sql.raw('("unitCostMinor" IS NULL AND currency IS NULL) OR (kind = \'receipt\' AND "unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ \'^[A-Z]{3}$\')')),
]);

export const assetCustody = pgEnum("asset_custody", ["available", "assigned", "damaged", "under_repair", "missing", "lost"]);

export const individualAssets = pgTable("individual_assets", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull(),
  serialNumber: text().notNull(),
  custody: assetCustody().notNull().default("available"),
  itemId: uuid().notNull(),
  receiptId: uuid().notNull(),
  locationId: uuid(),
  warrantyUntil: date(),
  notes: text(),
  revision: integer().notNull().default(1),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  unique().on(table.organizationId, table.id, table.itemId),
  uniqueIndex("individual_assets_serial_per_org").on(table.organizationId, sql`lower(${table.serialNumber})`),
  scopeReference("assets_item_scope_fk", table.organizationId, table.itemId, inventoryItems),
  scopeReference("assets_location_scope_fk", table.organizationId, table.locationId, locations),
  foreignKey({ name: "assets_receipt_item_scope_fk", columns: [table.organizationId, table.receiptId, table.itemId],
    foreignColumns: [stockMovements.organizationId, stockMovements.id, stockMovements.itemId] }),
  index("individual_assets_item_idx").on(table.organizationId, table.itemId, table.code),
  index("individual_assets_receipt_idx").on(table.organizationId, table.receiptId),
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
  assetId: uuid(),
  handoverId: uuid(),
  returnId: uuid(),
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
  scopeReference("media_asset_scope_fk", table.organizationId, table.assetId, individualAssets),
  scopeReference("media_handover_scope_fk", table.organizationId, table.handoverId, assetHandovers),
  scopeReference("media_return_scope_fk", table.organizationId, table.returnId, assetReturns),
  scopeReference("media_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("media_attachments_item_idx").on(table.organizationId, table.itemId),
  index("media_attachments_movement_idx").on(table.organizationId, table.movementId),
  index("media_attachments_asset_idx").on(table.organizationId, table.assetId),
  index("media_attachments_handover_idx").on(table.organizationId, table.handoverId),
  index("media_attachments_return_idx").on(table.organizationId, table.returnId),
  check("media_attachment_single_parent", sql.raw('num_nonnulls("itemId", "movementId", "assetId", "handoverId", "returnId") = 1')),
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

export const returnCondition = pgEnum("asset_return_condition", ["good", "damaged", "under_repair", "missing", "lost"]);
export const handoverCondition = pgEnum("asset_handover_condition", ["good", "fair"]);

export const assetHandovers = pgTable("asset_handovers", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull(),
  idempotencyKey: uuid().notNull(),
  requestHash: text().notNull(),
  employeeId: uuid().notNull(),
  employeeCode: text().notNull(),
  employeeName: text().notNull(),
  departmentName: text().notNull(),
  designationName: text().notNull(),
  actorId: uuid().notNull(),
  postingDate: date().notNull(),
  expectedReturnDate: date(),
  acknowledged: boolean().notNull().default(false),
  notes: text(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  unique().on(table.organizationId, table.idempotencyKey),
  scopeReference("handovers_employee_scope_fk", table.organizationId, table.employeeId, employees),
  scopeReference("handovers_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("handovers_employee_idx").on(table.organizationId, table.employeeId, table.postingDate),
  index("handovers_posting_idx").on(table.organizationId, table.postingDate, table.id),
  check("handover_expected_return_date", sql`${table.expectedReturnDate} >= ${table.postingDate}`),
]);

export const assetHandoverLines = pgTable("asset_handover_lines", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  handoverId: uuid().notNull(),
  position: integer().notNull(),
  itemId: uuid().notNull(),
  itemCode: text().notNull(),
  itemName: text().notNull(),
  assetId: uuid(),
  movementId: uuid().notNull(),
  quantity: integer().notNull(),
  condition: handoverCondition().notNull(),
  returnable: boolean().notNull(),
  closedAt: timestamp({ withTimezone: true }),
}, (table) => [
  unique().on(table.organizationId, table.id, table.itemId),
  unique().on(table.organizationId, table.handoverId, table.position),
  unique().on(table.organizationId, table.movementId),
  scopeReference("handover_lines_handover_scope_fk", table.organizationId, table.handoverId, assetHandovers),
  foreignKey({ name: "handover_lines_asset_scope_fk", columns: [table.organizationId, table.assetId, table.itemId],
    foreignColumns: [individualAssets.organizationId, individualAssets.id, individualAssets.itemId] }),
  foreignKey({ name: "handover_lines_movement_scope_fk", columns: [table.organizationId, table.movementId, table.itemId],
    foreignColumns: [stockMovements.organizationId, stockMovements.id, stockMovements.itemId] }),
  uniqueIndex("handover_open_serialized_asset").on(table.organizationId, table.assetId)
    .where(sql`${table.assetId} is not null and ${table.closedAt} is null`),
  check("handover_line_quantity", sql`${table.quantity} > 0 and (${table.assetId} is null or (${table.quantity} = 1 and ${table.returnable}))`),
]);

export const assetReturns = pgTable("asset_returns", {
  organizationId: organizationId(),
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull(),
  idempotencyKey: uuid().notNull(),
  requestHash: text().notNull(),
  lineId: uuid().notNull(),
  itemId: uuid().notNull(),
  movementId: uuid().notNull(),
  actorId: uuid().notNull(),
  postingDate: date().notNull(),
  quantity: integer().notNull(),
  condition: returnCondition().notNull(),
  notes: text(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.organizationId, table.id),
  unique().on(table.organizationId, table.code),
  unique().on(table.organizationId, table.idempotencyKey),
  unique().on(table.organizationId, table.movementId),
  foreignKey({ name: "returns_line_scope_fk", columns: [table.organizationId, table.lineId, table.itemId],
    foreignColumns: [assetHandoverLines.organizationId, assetHandoverLines.id, assetHandoverLines.itemId] }),
  foreignKey({ name: "returns_movement_scope_fk", columns: [table.organizationId, table.movementId, table.itemId],
    foreignColumns: [stockMovements.organizationId, stockMovements.id, stockMovements.itemId] }),
  scopeReference("returns_actor_scope_fk", table.organizationId, table.actorId, accounts),
  index("returns_line_idx").on(table.organizationId, table.lineId, table.postingDate),
  check("return_positive_quantity", sql`${table.quantity} > 0`),
]);
