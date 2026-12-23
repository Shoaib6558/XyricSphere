import { pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const inventoryKind = pgEnum("inventory_kind", ["fixed_asset", "consumable"]);

export const inventoryCategories = pgTable("inventory_categories", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

export const inventoryItems = pgTable("inventory_items", {
  id: uuid().defaultRandom().primaryKey(),
  code: text().notNull().unique(),
  name: text().notNull(),
  categoryId: uuid().notNull().references(() => inventoryCategories.id),
  kind: inventoryKind().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
