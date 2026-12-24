import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { assertPermission, Conflict, nextOrganizationCode, RecordUnavailable, recordOrganizationEvent, type Actor, type Database, type Transaction } from "./live-access.js";

const { individualAssets: assets, inventoryItems: items, stockMovements: movements, locations, accounts, auditEvents } = schema;
const orderSerials = (serials: readonly string[]) => serials.map((serial) => serial.toLowerCase()).sort();

export const serialNumbers = z.array(z.string().trim().min(1).max(100).regex(/^[^\p{C}]+$/u)).min(1).max(100)
  .refine((serials) => new Set(orderSerials(serials)).size === serials.length);

export const assetUpdate = z.object({
  revision: z.number().int().min(1),
  warrantyUntil: z.iso.date().nullable(),
  notes: z.string().trim().max(1000).nullable().transform((value) => value || null),
}).strict();

export const assetFilters = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  itemId: z.uuid().optional(),
  custody: z.enum(schema.assetCustody.enumValues).optional(),
  locationId: z.uuid().optional(),
  search: z.string().trim().max(120).optional(),
});

export async function matchingSerials(tx: Transaction, organizationId: string, receiptId: string, serials: string[]) {
  const rows = await tx.select({ serial: assets.serialNumber }).from(assets)
    .where(and(eq(assets.organizationId, organizationId), eq(assets.receiptId, receiptId)));
  return JSON.stringify(orderSerials(rows.map((row) => row.serial))) === JSON.stringify(orderSerials(serials));
}

// The caller holds the catalogue advisory lock for the organization.
export async function registerAssets(tx: Transaction, actor: Actor, receipt: typeof movements.$inferSelect, serials: string[], defaultLocation: string | null) {
  const { organizationId } = actor;
  const [duplicate] = await tx.select({ id: assets.id }).from(assets).where(and(
    eq(assets.organizationId, organizationId), inArray(sql`lower(${assets.serialNumber})`, orderSerials(serials)),
  )).limit(1);
  if (duplicate) throw new Conflict("A serial number is already registered in this organization.");
  const prefix = "AST-";
  const next = BigInt((await nextOrganizationCode(tx, organizationId, assets, prefix)).slice(prefix.length));
  const registered = await tx.insert(assets).values(serials.map((serialNumber, offset) => ({
    organizationId, serialNumber, code: prefix + (next + BigInt(offset)).toString().padStart(3, "0"),
    itemId: receipt.itemId, receiptId: receipt.id, locationId: receipt.locationId ?? defaultLocation, warrantyUntil: receipt.warrantyUntil,
  }))).returning({ id: assets.id });
  await tx.insert(auditEvents).values(registered.map(({ id }) => ({
    organizationId, actorId: actor.id, action: "asset.registered", subjectId: id,
  })));
}

export function liveAssets(db: Database, organizationId: string) {
  function records() {
    return db.select({
      id: assets.id, code: assets.code, custody: assets.custody, serialNumber: assets.serialNumber, itemId: assets.itemId, item: items.name, itemCode: items.code,
      receiptId: assets.receiptId, receiptReference: movements.reference, postingDate: movements.postingDate,
      supplierReference: movements.supplierReference, location: locations.name, warrantyUntil: assets.warrantyUntil,
      notes: assets.notes, revision: assets.revision,
    }).from(assets)
      .innerJoin(items, and(eq(items.organizationId, organizationId), eq(items.id, assets.itemId)))
      .innerJoin(movements, and(eq(movements.organizationId, organizationId), eq(movements.id, assets.receiptId)))
      .leftJoin(locations, and(eq(locations.organizationId, organizationId), eq(locations.id, assets.locationId)));
  }
  const scope = eq(assets.organizationId, organizationId);
  return {
    async list(filters: z.infer<typeof assetFilters>) {
      const pageSize = 40;
      const terms = filters.search?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
      const rows = await records().where(and(
        scope, filters.itemId ? eq(assets.itemId, filters.itemId) : undefined,
        filters.custody ? eq(assets.custody, filters.custody) : undefined,
        filters.locationId ? eq(assets.locationId, filters.locationId) : undefined,
        ...terms.map((term) => sql`strpos(lower(concat_ws(' ', ${assets.code}, ${assets.serialNumber}, ${items.name}, ${items.code})), ${term}) > 0`),
      )).orderBy(asc(assets.code), asc(assets.id)).offset((filters.page - 1) * pageSize).limit(pageSize + 1);
      return { rows: rows.slice(0, pageSize), page: filters.page, hasMore: rows.length > pageSize };
    },
    async get(id: string) {
      const [record] = await records().where(and(scope, eq(assets.id, id)));
      if (!record) throw new RecordUnavailable("This asset is unavailable.");
      const history = await db.select({ id: auditEvents.id, action: auditEvents.action, createdAt: auditEvents.createdAt, actor: accounts.displayName })
        .from(auditEvents).innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, auditEvents.actorId)))
        .where(and(eq(auditEvents.organizationId, organizationId), eq(auditEvents.subjectId, id),
          or(inArray(auditEvents.action, ["asset.registered", "asset.updated", "asset.assigned"]), sql`starts_with(${auditEvents.action}, 'asset.returned.') OR starts_with(${auditEvents.action}, 'asset.lifecycle.')`)))
        .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id)).limit(50);
      return { ...record, history };
    },
    async update(id: string, { revision, ...update }: z.infer<typeof assetUpdate>, actor: Actor) {
      return db.transaction(async (tx) => {
        await assertPermission(tx, actor, "catalogue.write");
        const [current] = await tx.select().from(assets).where(and(scope, eq(assets.id, id))).for("update");
        if (!current) throw new RecordUnavailable("This asset is unavailable.");
        if (current.revision !== revision) throw new Conflict("This asset changed since you opened it. Reopen the asset before saving.");
        const [record] = await tx.update(assets).set({ ...update, revision: revision + 1 })
          .where(and(scope, eq(assets.id, id))).returning();
        await recordOrganizationEvent(tx, actor, id, "asset.updated");
        return record;
      });
    },
  };
}
