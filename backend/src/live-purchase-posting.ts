import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { assertPermission, Conflict, nextOrganizationCode, organizationWrite, postingFingerprint, recordOrganizationEvent, RecordUnavailable, type Actor, type Database } from "./live-access.js";
import { lockReceiptCodes, postInventoryMovement } from "./live-catalog.js";
import { serialNumbers } from "./live-assets.js";

const { suppliers, purchaseRequests: requests, purchaseRequestLines: requestLines, purchaseOrders: orders,
  purchaseOrderLines: orderLines, goodsReceipts: receipts, goodsReceiptLines: receiptLines, inventoryItems: items } = schema;
const quantity = z.number().int().min(1).max(100000);
const notes = z.string().trim().max(1000).nullish().transform((value) => value || null);
const key = z.uuid();
const revision = z.number().int().min(1);
const email = z.string().trim().toLowerCase().email().max(254).nullish().transform((value) => value ?? null);
const phone = z.string().trim().max(40).regex(/^[+\d().\s#x-]*$/i).nullish().transform((value) => value || null);
export const supplierInput = z.object({ name: z.string().trim().min(1).max(100), email, phone, notes }).strict();
export const supplierUpdate = supplierInput.extend({ revision });
export const supplierArchive = z.object({ revision, archived: z.boolean() }).strict();
const distinct = (ids: string[]) => new Set(ids).size === ids.length;

export const purchaseRequestInput = z.object({
  idempotencyKey: key, requestDate: z.iso.date(), notes,
  lines: z.array(z.object({ itemId: z.uuid(), quantity }).strict()).min(1).max(24),
}).strict().refine((input) => distinct(input.lines.map((line) => line.itemId)));

export const purchaseDecision = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: notes,
}).strict().refine((input) => input.decision === "approved" || Boolean(input.note));

export const purchaseOrderInput = z.object({
  idempotencyKey: key, requestId: z.uuid(), supplierId: z.uuid(), orderDate: z.iso.date(),
  expectedDate: z.iso.date().nullish().transform((value) => value ?? null),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/), notes,
  prices: z.array(z.object({ requestLineId: z.uuid(), unitCostMinor: z.number().int().min(0).max(9999999999) }).strict()).min(1).max(24),
}).strict().refine((input) => distinct(input.prices.map((price) => price.requestLineId))
  && (!input.expectedDate || input.expectedDate >= input.orderDate));

export const goodsReceiptInput = z.object({
  idempotencyKey: key, postingDate: z.iso.date(), documentReference: z.string().trim().min(1).max(100), notes,
  lines: z.array(z.object({
    orderLineId: z.uuid(), quantity, locationId: z.uuid().optional(), warrantyUntil: z.iso.date().optional(), serialNumbers: serialNumbers.optional(),
  }).strict()).min(1).max(24),
}).strict().refine((input) => {
  const serials = input.lines.flatMap((line) => line.serialNumbers ?? []);
  return distinct(input.lines.map((line) => line.orderLineId)) && serials.length <= 100 && distinct(serials.map((serial) => serial.toLowerCase()));
});

export const orderCloseInput = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

function replay(existing: { actorId: string; id: string; code: string; requestHash: string }, actor: Actor, requestHash: string) {
  if (existing.actorId !== actor.id || existing.requestHash !== requestHash) throw new Conflict("This posting key was already used for a different request.");
  return { id: existing.id, code: existing.code, replay: true };
}

export function purchasePosting(db: Database) {
  return {
    saveSupplier: (actor: Actor, input: z.infer<typeof supplierInput>, id?: string, revision?: number) =>
      organizationWrite(db, actor, "procurement.manage", async (tx) => {
        const { organizationId } = actor;
        const scope = eq(suppliers.organizationId, organizationId);
        if (id) {
          const [current] = await tx.select().from(suppliers).where(and(scope, eq(suppliers.id, id)));
          if (!current) throw new RecordUnavailable("This supplier is unavailable.");
          if (current.revision !== revision) throw new Conflict("This supplier changed. Reopen it before saving.");
        }
        const [duplicate] = await tx.select({ id: suppliers.id }).from(suppliers).where(and(scope,
          sql`lower(${suppliers.name}) = lower(${input.name})`, id ? ne(suppliers.id, id) : undefined));
        if (duplicate) throw new Conflict("A supplier with that name already exists.");
        const [saved] = id
          ? await tx.update(suppliers).set({ ...input, revision: (revision ?? 0) + 1 }).where(and(scope, eq(suppliers.id, id))).returning()
          : await tx.insert(suppliers).values({ ...input, organizationId, code: await nextOrganizationCode(tx, organizationId, suppliers, "SUP-") }).returning();
        await recordOrganizationEvent(tx, actor, saved.id, id ? "supplier.updated" : "supplier.created");
        return saved;
      }),
    archiveSupplier: (actor: Actor, id: string, input: z.infer<typeof supplierArchive>) =>
      organizationWrite(db, actor, "procurement.manage", async (tx) => {
        const { organizationId } = actor;
        const scope = and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, id));
        const [current] = await tx.select().from(suppliers).where(scope);
        if (!current) throw new RecordUnavailable("This supplier is unavailable.");
        if (current.revision !== input.revision) throw new Conflict("This supplier changed. Reopen it before saving.");
        if (input.archived === Boolean(current.archivedAt)) return current;
        if (input.archived) {
          const [open] = await tx.select({ id: orders.id }).from(orders).where(and(
            eq(orders.organizationId, organizationId), eq(orders.supplierId, id), eq(orders.status, "open"),
          )).limit(1);
          if (open) throw new Conflict("Complete or close this supplier's open orders before archiving it.");
        }
        const [saved] = await tx.update(suppliers).set({
          archivedAt: input.archived ? new Date() : null, revision: current.revision + 1,
        }).where(scope).returning();
        await recordOrganizationEvent(tx, actor, id, input.archived ? "supplier.archived" : "supplier.restored");
        return saved;
      }),

    submitRequest: (actor: Actor, { lines, ...input }: z.infer<typeof purchaseRequestInput>) =>
      organizationWrite(db, actor, "procurement.manage", async (tx) => {
        const { organizationId, id: actorId } = actor;
        const requestHash = postingFingerprint({ ...input, lines });
        const [existing] = await tx.select().from(requests).where(and(eq(requests.organizationId, organizationId), eq(requests.idempotencyKey, input.idempotencyKey)));
        if (existing) return replay(existing, actor, requestHash);
        const catalogue = await tx.select({ id: items.id, code: items.code, name: items.name }).from(items).where(and(
          eq(items.organizationId, organizationId), isNull(items.archivedAt), inArray(items.id, lines.map((line) => line.itemId)),
        ));
        if (catalogue.length !== lines.length) throw new Conflict("Choose items in the current catalogue.");
        const byId = new Map(catalogue.map((item) => [item.id, item]));
        const code = await nextOrganizationCode(tx, organizationId, requests, "PR-");
        const [record] = await tx.insert(requests).values({ ...input, organizationId, code, requestHash, actorId }).returning({ id: requests.id });
        await tx.insert(requestLines).values(lines.map((line) => {
          const item = byId.get(line.itemId);
          if (!item) throw new Conflict("Choose items in the current catalogue.");
          return { ...line, organizationId, requestId: record.id, itemCode: item.code, itemName: item.name };
        }));
        await recordOrganizationEvent(tx, actor, record.id, "purchase.requested");
        return { id: record.id, code, replay: false };
      }),

    decide: (actor: Actor, id: string, input: z.infer<typeof purchaseDecision>) =>
      organizationWrite(db, actor, "procurement.approve", async (tx) => {
        const scope = and(eq(requests.organizationId, actor.organizationId), eq(requests.id, id));
        const [current] = await tx.select().from(requests).where(scope);
        if (!current) throw new RecordUnavailable("This purchase request is unavailable.");
        if (current.status === input.decision && current.decidedBy === actor.id && current.decisionNote === input.note) return { id };
        if (current.status !== "submitted") throw new Conflict("This request already has a decision.");
        await tx.update(requests).set({ status: input.decision, decidedAt: new Date(), decidedBy: actor.id, decisionNote: input.note }).where(scope);
        await recordOrganizationEvent(tx, actor, id, "purchase." + input.decision);
        return { id };
      }),

    issueOrder: (actor: Actor, { prices, ...input }: z.infer<typeof purchaseOrderInput>) =>
      organizationWrite(db, actor, "procurement.manage", async (tx) => {
        const { organizationId, id: actorId } = actor;
        const requestHash = postingFingerprint({ ...input, prices });
        const orgScope = eq(orders.organizationId, organizationId);
        const [existing] = await tx.select().from(orders).where(and(orgScope, eq(orders.idempotencyKey, input.idempotencyKey)));
        if (existing) return replay(existing, actor, requestHash);
        const [request] = await tx.select().from(requests).where(and(eq(requests.organizationId, organizationId), eq(requests.id, input.requestId)));
        if (!request) throw new RecordUnavailable("This purchase request is unavailable.");
        if (request.status !== "approved") throw new Conflict("Approve the purchase request before issuing the order.");
        if (input.orderDate < request.requestDate) throw new Conflict("The order date cannot precede the request date.");
        const [previous] = await tx.select({ id: orders.id }).from(orders).where(and(orgScope, eq(orders.requestId, request.id)));
        if (previous) throw new Conflict("This purchase request already has an order.");
        const [supplier] = await tx.select().from(suppliers).where(and(
          eq(suppliers.organizationId, organizationId), eq(suppliers.id, input.supplierId), isNull(suppliers.archivedAt),
        ));
        if (!supplier) throw new Conflict("Choose an active supplier in your organization.");
        const lines = await tx.select().from(requestLines).where(and(eq(requestLines.organizationId, organizationId), eq(requestLines.requestId, request.id)));
        const priceById = new Map(prices.map((price) => [price.requestLineId, price.unitCostMinor]));
        if (!lines.length || lines.length !== prices.length || lines.some((line) => !priceById.has(line.id))) {
          throw new Conflict("Enter a unit price for every line on this request.");
        }
        const catalogue = await tx.select({ id: items.id, serialized: items.serialized }).from(items)
          .where(and(eq(items.organizationId, organizationId), isNull(items.archivedAt), inArray(items.id, lines.map((line) => line.itemId))))
          .orderBy(asc(items.id)).for("update");
        const byId = new Map(catalogue.map((row) => [row.id, row]));
        if (catalogue.length !== lines.length) throw new Conflict("Restore archived catalogue items before issuing this order.");
        const code = await nextOrganizationCode(tx, organizationId, orders, "PO-");
        const [order] = await tx.insert(orders).values({ ...input, organizationId, actorId, supplierName: supplier.name, code, requestHash }).returning({ id: orders.id });
        await tx.insert(orderLines).values(lines.map((line) => {
          const item = byId.get(line.itemId);
          const price = priceById.get(line.id);
          if (!item || price === undefined) throw new Conflict("Enter valid prices and items.");
          return { organizationId, orderId: order.id, requestId: request.id, requestLineId: line.id, itemId: line.itemId,
            itemCode: line.itemCode, itemName: line.itemName, quantity: line.quantity, serialized: item.serialized, unitCostMinor: price };
        }));
        await recordOrganizationEvent(tx, actor, order.id, "purchase.ordered");
        return { id: order.id, code, replay: false };
      }),

    receive: (actor: Actor, orderId: string, { lines, ...input }: z.infer<typeof goodsReceiptInput>) =>
      organizationWrite(db, actor, "stock.post", async (tx) => {
        await assertPermission(tx, actor, "procurement.read");
        const { organizationId, id: actorId } = actor;
        const requestHash = postingFingerprint({ orderId, ...input, lines });
        const [existing] = await tx.select().from(receipts).where(and(eq(receipts.organizationId, organizationId), eq(receipts.idempotencyKey, input.idempotencyKey)));
        if (existing) return replay(existing, actor, requestHash);
        const orderScope = and(eq(orders.organizationId, organizationId), eq(orders.id, orderId));
        const [order] = await tx.select().from(orders).where(orderScope);
        if (!order) throw new RecordUnavailable("This purchase order is unavailable.");
        if (order.status !== "open") throw new Conflict("This purchase order no longer accepts deliveries.");
        if (input.postingDate < order.orderDate) throw new Conflict("A receipt cannot precede its purchase order.");
        const all = await tx.select({
          line: orderLines,
          received: sql<number>`coalesce(sum(${receiptLines.quantity}), 0)`.mapWith(Number),
        }).from(orderLines).leftJoin(receiptLines, and(
          eq(receiptLines.organizationId, organizationId), eq(receiptLines.orderLineId, orderLines.id),
        )).where(and(eq(orderLines.organizationId, organizationId), eq(orderLines.orderId, order.id))).groupBy(orderLines.id);
        const byId = new Map(all.map((row) => [row.line.id, row]));
        const quantities = new Map(lines.map((line) => [line.orderLineId, line.quantity]));
        const delivery = lines.map((row) => {
          const current = byId.get(row.orderLineId);
          if (!current) throw new Conflict("Choose a line from this purchase order.");
          const { line, received } = current;
          if (row.quantity > line.quantity - received) throw new Conflict("Only " + (line.quantity - received) + " unit(s) remain on " + line.itemCode + ".");
          if (line.serialized !== Boolean(row.serialNumbers) || (row.serialNumbers && row.serialNumbers.length !== row.quantity)) {
            throw new Conflict("Enter one serial number per serialized unit. Quantity-tracked items use no serials.");
          }
          return { ...row, line };
        }).sort((a, b) => a.line.itemId.localeCompare(b.line.itemId));
        // Acquire the same lock as manual serialized receipts before acquiring any item row locks.
        if (delivery.some((row) => row.serialNumbers)) await lockReceiptCodes(tx, organizationId);
        const code = await nextOrganizationCode(tx, organizationId, receipts, "GRN-");
        const [receipt] = await tx.insert(receipts).values({ ...input, organizationId, actorId, code, orderId, requestHash }).returning({ id: receipts.id });
        const links: (typeof receiptLines.$inferInsert)[] = [];
        for (const row of delivery) {
          const { entry } = await postInventoryMovement(tx, actor, {
            kind: "receipt", idempotencyKey: randomUUID(), itemId: row.line.itemId, quantity: row.quantity, postingDate: input.postingDate,
            reference: code, supplierReference: input.documentReference, unitCostMinor: row.line.unitCostMinor, currency: order.currency,
            locationId: row.locationId, serialNumbers: row.serialNumbers, warrantyUntil: row.warrantyUntil,
          });
          links.push({ organizationId, orderId, receiptId: receipt.id, orderLineId: row.line.id,
            itemId: row.line.itemId, movementId: entry.id, quantity: row.quantity });
        }
        await tx.insert(receiptLines).values(links);
        if (all.every(({ line, received }) => received + (quantities.get(line.id) ?? 0) === line.quantity)) {
          await tx.update(orders).set({ status: "complete", closedAt: new Date() }).where(orderScope);
          await recordOrganizationEvent(tx, actor, order.id, "purchase.fully_received");
        }
        await recordOrganizationEvent(tx, actor, receipt.id, "purchase.received");
        return { id: receipt.id, code, replay: false };
      }),

    closeOrder: (actor: Actor, id: string, input: z.infer<typeof orderCloseInput>) =>
      organizationWrite(db, actor, "procurement.manage", async (tx) => {
        const scope = and(eq(orders.organizationId, actor.organizationId), eq(orders.id, id));
        const [current] = await tx.select().from(orders).where(scope);
        if (!current) throw new RecordUnavailable("This purchase order is unavailable.");
        if (current.status === "closed" && current.closeReason === input.reason) return { id };
        if (current.status !== "open") throw new Conflict("Only an open purchase order can be closed early.");
        await tx.update(orders).set({ status: "closed", closedAt: new Date(), closeReason: input.reason }).where(scope);
        await recordOrganizationEvent(tx, actor, id, "purchase.closed");
        return { id };
      }),
  };
}
