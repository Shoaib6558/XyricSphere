import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

export const inventoryKind = pgEnum("inventory_kind", ["fixed_asset", "consumable"]);

export const inventoryCategories = pgTable("inventory_categories", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  parentId: uuid().references((): AnyPgColumn => inventoryCategories.id),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex("inventory_main_category_name").on(table.name).where(sql.raw('"parentId" is null')),
  uniqueIndex("inventory_subcategory_name").on(table.parentId, table.name).where(sql.raw('"parentId" is not null')),
]);

export const inventoryItems = pgTable("inventory_items", {
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull().unique(),
  name: text().notNull(),
  categoryId: uuid().notNull().references(() => inventoryCategories.id),
  kind: inventoryKind().notNull(),
  unitCostMinor: bigint({ mode: "number" }),
  currency: text(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("inventory_item_paired_unit_cost", sql.raw('("unitCostMinor" IS NULL AND currency IS NULL) OR ("unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ \'^[A-Z]{3}$\')')),
]);



export const accountRole = pgEnum("account_role", ["super_admin", "hr_manager", "inventory_manager", "viewer"]);

export const accounts = pgTable("accounts", {
  id: uuid().defaultRandom().primaryKey(),
  email: text().notNull().unique(),
  displayName: text().notNull(),
  passwordHash: text().notNull(),
  role: accountRole().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

export const stockMovementKind = pgEnum("stock_movement_kind", ["receipt", "consumable_issue"]);

export const stockMovements = pgTable("stock_movements", {
  id: uuid().defaultRandom().primaryKey(),
  idempotencyKey: uuid().notNull().unique(),
  itemId: uuid().notNull().references(() => inventoryItems.id),
  kind: stockMovementKind().notNull(),
  quantity: integer().notNull(),
  postingDate: date().notNull(),
  reference: text().notNull(),
  unitCostMinor: bigint({ mode: "number" }),
  currency: text(),
  actorId: uuid().notNull().references(() => accounts.id),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("stock_movements_item_idx").on(table.itemId),
  check("stock_movement_positive_quantity", sql.raw("quantity > 0")),
  check("stock_movement_paired_unit_cost", sql.raw('("unitCostMinor" IS NULL AND currency IS NULL) OR (kind = \'receipt\' AND "unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ \'^[A-Z]{3}$\')')),
]);

export const auditEvents = pgTable("audit_events", {
  id: uuid().defaultRandom().primaryKey(),
  actorId: uuid().notNull().references(() => accounts.id),
  action: text().notNull(),
  subjectId: uuid().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("audit_events_created_at_idx").on(table.createdAt)]);



export const mediaAttachments = pgTable("media_attachments", {
  id: uuid().primaryKey(),
  itemId: uuid().references(() => inventoryItems.id),
  movementId: uuid().references(() => stockMovements.id),
  actorId: uuid().notNull().references(() => accounts.id),
  objectKey: text().notNull().unique(),
  filename: text().notNull(),
  mimeType: text().notNull(),
  bytes: integer().notNull(),
  checksum: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("media_attachments_item_idx").on(table.itemId),
  index("media_attachments_movement_idx").on(table.movementId),
  check("media_attachment_single_parent", sql.raw('num_nonnulls("itemId", "movementId") = 1')),
  check("media_attachment_size", sql.raw("bytes BETWEEN 1 AND 5242880")),
]);
