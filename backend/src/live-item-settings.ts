import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import type { z } from "zod";
import { assertPermission, Conflict, RecordUnavailable, recordOrganizationEvent, type Actor, type Database, type Transaction } from "./live-access.js";
import { hasOpenPurchaseOrder } from "./live-procurement.js";
import { availableDelta, heldDelta } from "./live-stock.js";
import { checkInventoryLocation, type itemArchive, type itemUpdate } from "./live-catalog.js";

const { inventoryItems: items, inventoryCategories: categories, stockMovements: stock, locations } = schema;
const quantity = sql<number>`coalesce(sum(${availableDelta}), 0)`.mapWith(Number);
const heldQuantity = sql<number>`coalesce(sum(${heldDelta}), 0)`.mapWith(Number);

export function liveItemSettings(db: Database, organizationId: string) {
  const itemScope = eq(items.organizationId, organizationId);
  const stockScope = eq(stock.organizationId, organizationId);
  const categoryScope = eq(categories.organizationId, organizationId);

  async function lockItem(tx: Transaction, id: string, revision: number) {
    const [record] = await tx.select().from(items).where(and(itemScope, eq(items.id, id))).for("update");
    if (!record) throw new RecordUnavailable("This inventory item is unavailable.");
    if (record.revision !== revision) throw new Conflict("This item changed since you opened it. Reopen it before saving.");
    return record;
  }

  return {
    async get(id: string) {
      const [record] = await db.select({
        item: items, available: quantity, held: heldQuantity, hasMovements: sql<boolean>`count(${stock.id}) > 0`, location: locations.name,
      }).from(items)
        .leftJoin(stock, and(stockScope, eq(stock.itemId, items.id)))
        .leftJoin(locations, and(eq(locations.organizationId, organizationId), eq(locations.id, items.locationId)))
        .where(and(itemScope, eq(items.id, id))).groupBy(items.id, locations.name);
      if (!record) throw new RecordUnavailable("This inventory item is unavailable.");
      return { ...record.item, available: record.available, held: record.held, hasMovements: record.hasMovements, location: record.location };
    },
    async update(id: string, { revision, ...input }: z.infer<typeof itemUpdate>, actor: Actor) {
      return db.transaction(async (tx) => {
        await assertPermission(tx, actor, "catalogue.write");
        const current = await lockItem(tx, id, revision);
        if (current.archivedAt) throw new Conflict("Restore this item before editing it.");
        if (current.kind !== input.kind || current.serialized !== input.serialized) {
          if (await hasOpenPurchaseOrder(tx, organizationId, id)) throw new Conflict("Complete or close open purchase orders before changing tracking.");
          const [posted] = await tx.select({ id: stock.id }).from(stock).where(and(stockScope, eq(stock.itemId, id))).limit(1);
          if (posted) throw new Conflict("Tracking cannot change after stock has been posted.");
        }
        const [category] = await tx.select({ id: categories.id }).from(categories)
          .where(and(categoryScope, eq(categories.id, input.categoryId)));
        if (!category) throw new Conflict("Choose an existing category.");
        await checkInventoryLocation(tx, organizationId, input.locationId);
        const [saved] = await tx.update(items).set({
          ...input, unitCostMinor: input.unitCostMinor ?? null, currency: input.currency ?? null, revision: revision + 1,
        }).where(and(itemScope, eq(items.id, id))).returning();
        await recordOrganizationEvent(tx, actor, id, "inventory.updated");
        return saved;
      });
    },
    async archive(id: string, { revision, archived }: z.infer<typeof itemArchive>, actor: Actor) {
      return db.transaction(async (tx) => {
        await assertPermission(tx, actor, "catalogue.write");
        const current = await lockItem(tx, id, revision);
        if (archived === Boolean(current.archivedAt)) return current;
        if (archived) {
          if (await hasOpenPurchaseOrder(tx, organizationId, id)) throw new Conflict("Complete or close open purchase orders before archiving this item.");
          const [balance] = await tx.select({ quantity: heldQuantity }).from(stock).where(and(stockScope, eq(stock.itemId, id)));
          if (balance.quantity !== 0) throw new Conflict("An item with stock on hand cannot be archived.");
        }
        const [saved] = await tx.update(items).set({ archivedAt: archived ? new Date() : null, revision: revision + 1 })
          .where(and(itemScope, eq(items.id, id))).returning();
        await recordOrganizationEvent(tx, actor, id, archived ? "inventory.archived" : "inventory.restored");
        return saved;
      });
    },
    async renameCategory(id: string, name: string, actor: Actor) {
      return db.transaction(async (tx) => {
        await assertPermission(tx, actor, "catalogue.write");
        await tx.execute(sql`select pg_advisory_xact_lock(802459, hashtext(${organizationId}))`);
        const [current] = await tx.select().from(categories).where(and(categoryScope, eq(categories.id, id)));
        if (!current) throw new RecordUnavailable("This category is unavailable.");
        const [duplicate] = await tx.select({ id: categories.id }).from(categories).where(and(
          categoryScope, ne(categories.id, id), sql`lower(${categories.name}) = lower(${name})`,
          current.parentId ? eq(categories.parentId, current.parentId) : isNull(categories.parentId),
        ));
        if (duplicate) throw new Conflict("A category with that name already exists at this level.");
        const [saved] = await tx.update(categories).set({ name }).where(and(categoryScope, eq(categories.id, id))).returning();
        await recordOrganizationEvent(tx, actor, id, "category.updated");
        return saved;
      });
    },
  };
}
