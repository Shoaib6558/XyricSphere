import { and, asc, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { assertPermission, Conflict, type Actor, type Database, type Transaction } from "./live-access.js";
import { z } from "zod";
import { availableDelta, availableFromDate, heldDelta, linkedToWorkflow } from "./live-stock.js";
import { matchingSerials, registerAssets, serialNumbers } from "./live-assets.js";

const item = schema.inventoryItems;
const category = schema.inventoryCategories;
const movement = schema.stockMovements;
const audit = schema.auditEvents;

const unitCostFields = {
  unitCostMinor: z.number().int().min(0).max(9999999999).optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
};
const pairedCost = (input: { unitCostMinor?: number; currency?: string }) => (input.unitCostMinor === undefined) === (input.currency === undefined);

export const newCategory = z.object({
  name: z.string().trim().min(1).max(90),
  parentId: z.uuid().optional(),
}).strict();

const optionalText = (limit: number) => z.string().trim().max(limit).nullish().transform((value) => value || null);
const itemFields = z.object({
  name: z.string().trim().min(1).max(100),
  categoryId: z.uuid(),
  kind: z.enum(schema.inventoryKind.enumValues),
  serialized: z.boolean().default(false),
  description: optionalText(1000), brand: optionalText(100), model: optionalText(100), sku: optionalText(80), unit: optionalText(40),
  minimumStock: z.number().int().min(0).max(100000).default(0),
  locationId: z.uuid().nullish().transform((value) => value ?? null),
  ...unitCostFields,
}).strict();

function validItem(input: z.infer<typeof itemFields>) {
  return pairedCost(input) && (!input.serialized || input.kind === "fixed_asset");
}
const revision = z.number().int().min(1);
export const newItem = itemFields.refine(validItem);
export const itemUpdate = itemFields.extend({ revision, serialized: z.boolean() }).refine(validItem);
export const itemArchive = z.object({ archived: z.boolean(), revision }).strict();

export async function checkInventoryLocation(tx: Transaction, organizationId: string, id: string | null | undefined) {
  if (!id) return;
  const { locations } = schema;
  const [record] = await tx.select({ id: locations.id }).from(locations)
    .where(and(eq(locations.organizationId, organizationId), eq(locations.id, id)));
  if (!record) throw new Conflict("Choose a storage location in your organization.");
}

export const newMovement = z.object({
  itemId: z.uuid(),
  idempotencyKey: z.uuid(),
  kind: z.enum(["receipt", "consumable_issue"]),
  quantity: z.number().int().min(1).max(100000),
  postingDate: z.iso.date(),
  reference: z.string().trim().min(1).max(100),
  locationId: z.uuid().optional(),
  notes: z.string().trim().max(1000).transform((value) => value || undefined).optional(),
  supplierReference: z.string().trim().min(1).max(100).optional(),
  warrantyUntil: z.iso.date().optional(),
  serialNumbers: serialNumbers.optional(),
  ...unitCostFields,
}).strict().refine(pairedCost).refine((input) => input.kind === "receipt" || (!input.serialNumbers && !input.locationId && !input.supplierReference && !input.warrantyUntil && input.unitCostMinor === undefined));

export function lockReceiptCodes(tx: Transaction, organizationId: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(802459, hashtext(${organizationId}))`);
}

export async function postInventoryMovement(tx: Transaction, actor: Actor, input: z.infer<typeof newMovement>) {
  const { organizationId } = actor;
  const scope = (table: typeof item | typeof movement) => eq(table.organizationId, organizationId);
  await assertPermission(tx, actor, "stock.post");
  if (input.serialNumbers) await lockReceiptCodes(tx, organizationId);
  const [current] = await tx.select().from(item)
    .where(and(scope(item), eq(item.id, input.itemId))).for("update");
  if (!current) throw new Conflict("Choose an existing inventory item.");
  const [existing] = await tx.select().from(movement).where(and(scope(movement), eq(movement.idempotencyKey, input.idempotencyKey)));
  if (existing) {
    if (existing.itemId !== input.itemId || existing.actorId !== actor.id || existing.kind !== input.kind
      || existing.quantity !== input.quantity || existing.postingDate !== input.postingDate || existing.reference !== input.reference
      || (existing.unitCostMinor ?? undefined) !== input.unitCostMinor || (existing.currency ?? undefined) !== input.currency
      || (existing.locationId ?? undefined) !== input.locationId || (existing.warrantyUntil ?? undefined) !== input.warrantyUntil
      || (existing.notes ?? undefined) !== input.notes
      || (existing.supplierReference ?? undefined) !== input.supplierReference
      || !await matchingSerials(tx, organizationId, existing.id, input.serialNumbers ?? [])) {
      throw new Conflict("This posting reference has already been used for a different request.");
    }
    return { entry: existing, replayed: true };
  }
  if (current.archivedAt) throw new Conflict("Restore this item before posting stock.");
  if (current.serialized && input.kind === "receipt" && input.serialNumbers?.length !== input.quantity) {
    throw new Conflict("Enter one unique serial number for each received unit.");
  }
  if (!current.serialized && input.serialNumbers) throw new Conflict("Choose a serialized item to register individual units.");
  await checkInventoryLocation(tx, organizationId, input.locationId);
  if (input.kind === "consumable_issue") {
    if (current.kind !== "consumable") throw new Conflict("Choose a consumable item.");
    const balance = await availableFromDate(tx, organizationId, input.itemId, input.postingDate);
    if (input.quantity > balance) throw new Conflict("Available stock is " + Math.max(0, balance) + " units.");
  }
  const { serialNumbers: serials, ...posting } = input;
  const [entry] = await tx.insert(movement).values({ ...posting, organizationId, actorId: actor.id }).onConflictDoNothing({
    target: [movement.organizationId, movement.idempotencyKey],
  }).returning();
  if (!entry) throw new Conflict("This posting reference is already in use.");
  if (serials) await registerAssets(tx, actor, entry, serials, current.locationId);
  await tx.insert(audit).values({ organizationId, actorId: actor.id, subjectId: entry.id, action: "stock." + entry.kind });
  return { entry, replayed: false };
}

export function liveCatalog(db: Database, organizationId: string) {
  const scope = (table: typeof item | typeof category | typeof movement | typeof audit) => eq(table.organizationId, organizationId);
  const costedReceipt = sql`from ${movement} as priced where priced."itemId" = ${item.id} and priced."organizationId" = ${item.organizationId}
    and priced.kind = 'receipt' and priced."unitCostMinor" is not null
    order by priced."postingDate" desc, priced."createdAt" desc, priced.id desc limit 1`;
  const available = sql<number>`coalesce(sum(${availableDelta}), 0)`;
  const unitCost = sql<number>`coalesce((select priced."unitCostMinor" ${costedReceipt}), ${item.unitCostMinor})`;
  const currency = sql<string>`coalesce((select priced.currency ${costedReceipt}), ${item.currency})`;

  return {
    categories: () => db.select({ id: category.id, name: category.name, parentId: category.parentId })
      .from(category).where(scope(category)).orderBy(asc(category.name)).limit(1000),
    async addCategory(input: z.infer<typeof newCategory>, actor: Actor) {
      return db.transaction(async (tx) => {
        await assertPermission(tx, actor, "catalogue.write");
        await tx.execute(sql`select pg_advisory_xact_lock(802459, hashtext(${organizationId}))`);
        if (input.parentId) {
          const [parent] = await tx.select({ id: category.id }).from(category)
            .where(and(scope(category), eq(category.id, input.parentId), isNull(category.parentId)));
          if (!parent) throw new Conflict("Choose a main category.");
        }
        const [duplicate] = await tx.select({ id: category.id }).from(category).where(and(
          scope(category),
          sql`lower(${category.name}) = lower(${input.name})`,
          input.parentId ? eq(category.parentId, input.parentId) : isNull(category.parentId),
        ));
        if (duplicate) throw new Conflict("A category with that name already exists at this level.");
        const [created] = await tx.insert(category).values({ ...input, organizationId }).returning();
        await tx.insert(audit).values({ organizationId, actorId: actor.id, subjectId: created.id, action: "category.created" });
        return created;
      });
    },
    async valuation() {
      const stock = db.select({
        categoryId: item.categoryId, kind: item.kind,
        currency: currency.as("valuation_currency"), unitCost: unitCost.as("valuation_unit_cost"), available: sql<string>`coalesce(sum(${heldDelta}), 0)`.as("valuation_available"),
      }).from(item).leftJoin(movement, and(scope(movement), eq(movement.itemId, item.id))).where(scope(item)).groupBy(item.id).as("current_inventory");
      return db.select({
        categoryId: stock.categoryId, kind: stock.kind, currency: stock.currency,
        units: sql<string>`sum(${stock.available})::text`,
        valueMinor: sql<string | null>`sum(${stock.available}::numeric * ${stock.unitCost})::text`,
      }).from(stock).where(sql`${stock.available} > 0`)
        .groupBy(stock.categoryId, stock.kind, stock.currency).orderBy(stock.categoryId, stock.kind, stock.currency);
    },
    async list(page: number, main?: string, sub?: string, search?: string, kind?: typeof schema.inventoryKind.enumValues[number], archived = false, lowStock = false) {
      const pageSize = 50;
      const terms = search?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
      const lookup = sql`lower(concat_ws(' ', ${item.name}, ${item.code}, ${item.sku}, ${item.brand}, ${item.model}, ${category.name},
        (select root.name from inventory_categories as root where root.id = ${category.parentId} and root."organizationId" = ${category.organizationId})))`;
      const searchConditions = terms.map((term) => sql`strpos(${lookup}, ${term}) > 0`);
      const rows = await db.select({
        id: item.id, code: item.code, name: item.name, kind: item.kind, category: category.name, categoryId: item.categoryId,
        serialized: item.serialized, archivedAt: item.archivedAt, minimumStock: item.minimumStock, sku: item.sku, unit: item.unit,
        available: available.mapWith(Number), unitCostMinor: unitCost.mapWith(Number), currency,
      }).from(item).innerJoin(category, and(scope(category), eq(item.categoryId, category.id)))
        .leftJoin(movement, and(scope(movement), eq(movement.itemId, item.id)))
        .where(and(
          scope(item),
          archived ? isNotNull(item.archivedAt) : isNull(item.archivedAt),
          main ? or(eq(category.id, main), eq(category.parentId, main)) : undefined,
          sub ? eq(category.id, sub) : undefined,
          kind ? eq(item.kind, kind) : undefined,
          ...searchConditions,
        ))
        .groupBy(item.id, category.name)
        .having(lowStock ? sql`${item.minimumStock} > 0 and ${available} <= ${item.minimumStock}` : undefined)
        .orderBy(asc(item.code))
        .offset((page - 1) * pageSize).limit(pageSize + 1);
      return { rows: rows.slice(0, pageSize), page, hasMore: rows.length > pageSize };
    },
    async add(input: z.infer<typeof newItem>, actor: Actor) {
      return db.transaction(async (tx) => {
        await assertPermission(tx, actor, "catalogue.write");
        await tx.execute(sql`select pg_advisory_xact_lock(802459, hashtext(${organizationId}))`);
        const [validCategory] = await tx.select({ id: category.id }).from(category).where(and(scope(category), eq(category.id, input.categoryId)));
        if (!validCategory) throw new Conflict("Choose an existing category.");
        await checkInventoryLocation(tx, organizationId, input.locationId);
        const [last] = await tx.select({
          next: sql<string>`(coalesce(max(substring(${item.code} from 5)::numeric) filter (where ${item.code} ~ '^ITM-[0-9]+$'), 0) + 1)::text`,
        }).from(item).where(scope(item));
        const [created] = await tx.insert(item).values({ ...input, organizationId, code: "ITM-" + last.next.padStart(3, "0") }).returning();
        await tx.insert(audit).values({ organizationId, actorId: actor.id, subjectId: created.id, action: "inventory.created" });
        return created;
      });
    },
    post: (input: z.infer<typeof newMovement>, actor: Actor) => db.transaction((tx) => postInventoryMovement(tx, actor, input)),
    history: () => db.select({
      id: movement.id, code: item.code, item: item.name, action: movement.kind,
      quantity: movement.quantity, postingDate: movement.postingDate, reference: movement.reference, notes: movement.notes, workflowEvidence: linkedToWorkflow,
    }).from(movement).innerJoin(item, and(scope(item), eq(item.id, movement.itemId))).where(scope(movement))
      .orderBy(desc(movement.createdAt)).limit(50),
    events: () => db.select({
      id: audit.id, action: audit.action, subjectId: audit.subjectId, createdAt: audit.createdAt,
      actor: schema.accounts.displayName,
    }).from(audit).innerJoin(schema.accounts, and(eq(schema.accounts.organizationId, organizationId), eq(audit.actorId, schema.accounts.id)))
      .where(scope(audit)).orderBy(desc(audit.createdAt)).limit(100),
  };
}
