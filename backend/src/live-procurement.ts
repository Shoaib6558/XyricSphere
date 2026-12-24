import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { RecordUnavailable, type Database, type Transaction } from "./live-access.js";

const { suppliers, purchaseRequests: requests, purchaseRequestLines: requestLines, purchaseOrders: orders,
  purchaseOrderLines: orderLines, goodsReceipts: receipts, goodsReceiptLines: receiptLines, accounts } = schema;
const pageSize = 25;
const filters = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  search: z.string().trim().max(120).optional(),
});
export const supplierFilters = filters.extend({ active: z.enum(["true", "false"]).optional() });
export const purchaseRequestFilters = filters.extend({ status: z.enum(schema.purchaseRequestStatus.enumValues).optional() });
export const purchaseOrderFilters = filters.extend({ status: z.enum(schema.purchaseOrderStatus.enumValues).optional() });

function pageResult<T>(rows: T[], page: number) {
  return { rows: rows.slice(0, pageSize), page, hasMore: rows.length > pageSize };
}

function matches(search: string | undefined, columns: ReturnType<typeof sql>) {
  return (search?.toLowerCase().split(/\s+/).filter(Boolean) ?? [])
    .map((value) => sql`strpos(lower(${columns}), ${value}) > 0`);
}

export async function hasOpenPurchaseOrder(tx: Transaction, organizationId: string, itemId: string) {
  const [record] = await tx.select({ id: orderLines.id }).from(orderLines)
    .innerJoin(orders, and(eq(orders.organizationId, organizationId), eq(orders.id, orderLines.orderId)))
    .where(and(eq(orderLines.organizationId, organizationId), eq(orderLines.itemId, itemId), eq(orders.status, "open"))).limit(1);
  return Boolean(record);
}

export function liveProcurement(db: Database, organizationId: string) {
  const supplierScope = eq(suppliers.organizationId, organizationId);
  const requestScope = eq(requests.organizationId, organizationId);
  const orderScope = eq(orders.organizationId, organizationId);

  return {
    async suppliers(query: z.infer<typeof supplierFilters>) {
      const rows = await db.select().from(suppliers).where(and(supplierScope,
        query.active === "true" ? isNull(suppliers.archivedAt) : undefined,
        ...matches(query.search, sql`concat_ws(' ', ${suppliers.code}, ${suppliers.name})`),
      )).orderBy(asc(suppliers.name), asc(suppliers.id)).limit(pageSize + 1).offset((query.page - 1) * pageSize);
      return pageResult(rows, query.page);
    },
    async requests(query: z.infer<typeof purchaseRequestFilters>) {
      const rows = await db.select({
        id: requests.id, code: requests.code, requestDate: requests.requestDate, status: requests.status, actor: accounts.displayName,
        orderId: orders.id, orderCode: orders.code,
      }).from(requests).innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, requests.actorId)))
        .leftJoin(orders, and(orderScope, eq(orders.requestId, requests.id))).where(and(requestScope,
          query.status ? eq(requests.status, query.status) : undefined,
          ...matches(query.search, sql`concat_ws(' ', ${requests.code}, ${requests.notes}, ${accounts.displayName})`),
        )).orderBy(desc(requests.requestDate), desc(requests.createdAt), desc(requests.id)).limit(pageSize + 1).offset((query.page - 1) * pageSize);
      return pageResult(rows, query.page);
    },
    async request(id: string) {
      const [header] = await db.select({
        id: requests.id, code: requests.code, requestDate: requests.requestDate, status: requests.status,
        notes: requests.notes, decisionNote: requests.decisionNote, decidedAt: requests.decidedAt, actor: accounts.displayName,
        orderId: orders.id, orderCode: orders.code,
      }).from(requests).innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, requests.actorId)))
        .leftJoin(orders, and(orderScope, eq(orders.requestId, requests.id))).where(and(requestScope, eq(requests.id, id)));
      if (!header) throw new RecordUnavailable("This purchase request is unavailable.");
      const lines = await db.select({
        id: requestLines.id, itemId: requestLines.itemId, itemCode: requestLines.itemCode, itemName: requestLines.itemName, quantity: requestLines.quantity,
      }).from(requestLines).where(and(eq(requestLines.organizationId, organizationId), eq(requestLines.requestId, id))).orderBy(asc(requestLines.itemCode));
      return { ...header, lines };
    },
    async orders(query: z.infer<typeof purchaseOrderFilters>) {
      const rows = await db.select({
        id: orders.id, code: orders.code, requestCode: requests.code, supplierName: orders.supplierName, status: orders.status,
        orderDate: orders.orderDate, expectedDate: orders.expectedDate, currency: orders.currency,
      }).from(orders).innerJoin(requests, and(requestScope, eq(requests.id, orders.requestId))).where(and(orderScope,
        query.status ? eq(orders.status, query.status) : undefined,
        ...matches(query.search, sql`concat_ws(' ', ${orders.code}, ${orders.supplierName}, ${requests.code})`),
      )).orderBy(desc(orders.orderDate), desc(orders.createdAt), desc(orders.id)).limit(pageSize + 1).offset((query.page - 1) * pageSize);
      return pageResult(rows, query.page);
    },
    order: (id: string) => db.transaction(async (tx) => {
      const [header] = await tx.select({
        id: orders.id, code: orders.code, requestCode: requests.code, requestId: requests.id, supplierName: orders.supplierName,
        status: orders.status, orderDate: orders.orderDate, expectedDate: orders.expectedDate,
        currency: orders.currency, notes: orders.notes, closeReason: orders.closeReason, actor: accounts.displayName,
      }).from(orders).innerJoin(requests, and(requestScope, eq(requests.id, orders.requestId)))
        .innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, orders.actorId)))
        .where(and(orderScope, eq(orders.id, id)));
      if (!header) throw new RecordUnavailable("This purchase order is unavailable.");
      const lines = await tx.select({
        id: orderLines.id, itemId: orderLines.itemId, itemCode: orderLines.itemCode, itemName: orderLines.itemName,
        serialized: orderLines.serialized, ordered: orderLines.quantity, unitCostMinor: orderLines.unitCostMinor,
        received: sql<number>`coalesce(sum(${receiptLines.quantity}), 0)`.mapWith(Number),
      }).from(orderLines).leftJoin(receiptLines, and(eq(receiptLines.organizationId, organizationId), eq(receiptLines.orderLineId, orderLines.id)))
        .where(and(eq(orderLines.organizationId, organizationId), eq(orderLines.orderId, id))).groupBy(orderLines.id).orderBy(asc(orderLines.itemCode));
      const deliveries = await tx.select({
        id: receipts.id, code: receipts.code, postingDate: receipts.postingDate, documentReference: receipts.documentReference,
        notes: receipts.notes, actor: accounts.displayName,
        quantity: sql<number>`sum(${receiptLines.quantity})`.mapWith(Number),
      }).from(receipts).innerJoin(receiptLines, and(eq(receiptLines.organizationId, organizationId), eq(receiptLines.receiptId, receipts.id)))
        .innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, receipts.actorId)))
        .where(and(eq(receipts.organizationId, organizationId), eq(receipts.orderId, id)))
        .groupBy(receipts.id, accounts.displayName).orderBy(desc(receipts.postingDate), desc(receipts.createdAt));
      const orderedValue = lines.reduce((total, line) => total + BigInt(line.ordered) * BigInt(line.unitCostMinor), 0n);
      const receivedValue = lines.reduce((total, line) => total + BigInt(line.received) * BigInt(line.unitCostMinor), 0n);
      return { ...header, lines: lines.map((line) => ({ ...line, remaining: line.ordered - line.received })), deliveries,
        orderedValueMinor: orderedValue.toString(), receivedValueMinor: receivedValue.toString() };
    }, { isolationLevel: "repeatable read", accessMode: "read only" }),
  };
}
