import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { assertPermission, Conflict, nextOrganizationCode, organizationWrite, postingFingerprint, recordOrganizationEvent, RecordUnavailable, type Actor, type Database } from "./live-access.js";
import { availableFromDate } from "./live-stock.js";

const { assetHandovers: handovers, assetHandoverLines: lines, assetReturns: returns, employees, departments,
  designations, inventoryItems: items, individualAssets: assets, stockMovements: stock } = schema;

const quantity = z.number().int().min(1).max(100000);
const notes = z.string().trim().max(1000).nullish().transform((value) => value || null);
const idempotencyKey = z.uuid();

export const handoverInput = z.object({
  employeeId: z.uuid(),
  postingDate: z.iso.date(),
  expectedReturnDate: z.iso.date().nullish().transform((value) => value ?? null),
  acknowledged: z.boolean().default(false),
  notes,
  idempotencyKey,
  lines: z.array(z.object({
    itemId: z.uuid(), assetId: z.uuid().nullish().transform((value) => value ?? null), quantity,
    condition: z.enum(schema.handoverCondition.enumValues).default("good"),
  }).strict().refine((line) => !line.assetId || line.quantity === 1)).min(1).max(24),
}).strict().refine(({ lines, expectedReturnDate, postingDate }) => {
  const assetIds = lines.flatMap((line) => line.assetId ? [line.assetId] : []);
  return new Set(assetIds).size === assetIds.length && (!expectedReturnDate || expectedReturnDate >= postingDate);
});

export const returnInput = z.object({
  lineId: z.uuid(), postingDate: z.iso.date(), quantity, condition: z.enum(schema.returnCondition.enumValues), notes, idempotencyKey,
}).strict();

const returnMovement = { good: "return_good", damaged: "return_damaged", under_repair: "return_repair", missing: "return_missing", lost: "return_lost" } as const;

export function postHandovers(db: Database) {
  return {
    handover(actor: Actor, input: z.infer<typeof handoverInput>) {
      return organizationWrite(db, actor, "assignment.manage", async (tx) => {
        const { organizationId, id: actorId } = actor;
        const requestHash = postingFingerprint(input);
        const [existing] = await tx.select().from(handovers)
          .where(and(eq(handovers.organizationId, organizationId), eq(handovers.idempotencyKey, input.idempotencyKey)));
        if (existing) {
          if (existing.requestHash !== requestHash || existing.actorId !== actorId) throw new Conflict("This handover request has already been used.");
          return { id: existing.id, code: existing.code, replay: true };
        }
        const [employee] = await tx.select({
          id: employees.id, code: employees.code, name: employees.name, status: employees.status,
          department: departments.name, designation: designations.name,
        }).from(employees)
          .innerJoin(departments, and(eq(departments.organizationId, organizationId), eq(departments.id, employees.departmentId)))
          .innerJoin(designations, and(eq(designations.organizationId, organizationId), eq(designations.id, employees.designationId)))
          .where(and(eq(employees.organizationId, organizationId), eq(employees.id, input.employeeId), isNull(employees.archivedAt)));
        if (!employee || employee.status === "resigned" || employee.status === "terminated") throw new Conflict("Choose a current employee.");

        const totals = new Map<string, number>();
        for (const line of input.lines) totals.set(line.itemId, (totals.get(line.itemId) ?? 0) + line.quantity);
        const itemRows = await tx.select().from(items).where(and(eq(items.organizationId, organizationId), inArray(items.id, [...totals.keys()])))
          .orderBy(asc(items.id)).for("update");
        const itemById = new Map(itemRows.map((row) => [row.id, row]));
        if (itemRows.length !== totals.size || itemRows.some((row) => row.archivedAt)) throw new Conflict("Choose items in the current catalogue.");
        if (itemRows.some((row) => row.kind === "consumable")) await assertPermission(tx, actor, "stock.post");
        if (input.lines.some((line) => itemById.get(line.itemId)?.serialized !== Boolean(line.assetId))) {
          throw new Conflict("Select one individual asset for each serialized line. Use quantity for all other items.");
        }

        const ids = input.lines.flatMap((line) => line.assetId ? [line.assetId] : []);
        if (ids.length) {
          const selected = await tx.select({ id: assets.id, itemId: assets.itemId, custody: assets.custody, received: stock.postingDate })
            .from(assets).innerJoin(stock, and(eq(stock.organizationId, organizationId), eq(stock.id, assets.receiptId)))
            .where(and(eq(assets.organizationId, organizationId), inArray(assets.id, ids)));
          const selectedById = new Map(selected.map((row) => [row.id, row]));
          if (input.lines.some((line) => {
            if (!line.assetId) return false;
            const asset = selectedById.get(line.assetId);
            return !asset || asset.itemId !== line.itemId || asset.custody !== "available" || asset.received > input.postingDate;
          })) throw new Conflict("An asset is unavailable or had not been received on the handover date.");
          const [laterReturn] = await tx.select({ id: returns.id }).from(returns)
            .innerJoin(lines, and(eq(lines.organizationId, organizationId), eq(lines.id, returns.lineId)))
            .where(and(eq(returns.organizationId, organizationId), inArray(lines.assetId, ids), sql`${returns.postingDate} > ${input.postingDate}`)).limit(1);
          const [laterEvent] = await tx.select({ id: schema.assetLifecycleEvents.id }).from(schema.assetLifecycleEvents)
            .where(and(eq(schema.assetLifecycleEvents.organizationId, organizationId), inArray(schema.assetLifecycleEvents.assetId, ids),
              sql`${schema.assetLifecycleEvents.action} <> 'depreciation_basis' and ${schema.assetLifecycleEvents.postingDate} > ${input.postingDate}`)).limit(1);
          if (laterEvent) throw new Conflict("Use a handover date on or after the latest lifecycle event.");
          if (laterReturn) throw new Conflict("A serialized asset was returned after the selected handover date.");
        }

        for (const current of itemRows) {
          const balance = await availableFromDate(tx, organizationId, current.id, input.postingDate);
          if ((totals.get(current.id) ?? 0) > balance) {
            throw new Conflict("Available stock from the selected date for " + current.code + " is " + Math.max(0, balance) + " units.");
          }
        }
        const code = await nextOrganizationCode(tx, organizationId, handovers, "HND-");
        const [record] = await tx.insert(handovers).values({
          organizationId, code, requestHash, actorId, employeeId: employee.id, employeeCode: employee.code, employeeName: employee.name,
          departmentName: employee.department, designationName: employee.designation, idempotencyKey: input.idempotencyKey,
          postingDate: input.postingDate, expectedReturnDate: input.expectedReturnDate, acknowledged: input.acknowledged, notes: input.notes,
        }).returning({ id: handovers.id });
        const movementIds = input.lines.map(() => randomUUID());
        await tx.insert(stock).values(input.lines.map((line, index) => ({
          id: movementIds[index],
          organizationId, actorId, itemId: line.itemId, idempotencyKey: randomUUID(), postingDate: input.postingDate,
          kind: itemById.get(line.itemId)?.kind === "consumable" ? "consumable_issue" as const : "asset_assignment" as const,
          quantity: line.quantity, reference: code,
        })));
        await tx.insert(lines).values(input.lines.map((line, index) => {
          const item = itemById.get(line.itemId);
          if (!item) throw new Conflict("Choose an item in the current catalogue.");
          const returnable = item.kind === "fixed_asset";
          return {
            organizationId, handoverId: record.id, position: index + 1, itemId: item.id, itemCode: item.code, itemName: item.name,
            assetId: line.assetId, movementId: movementIds[index], quantity: line.quantity, condition: line.condition,
            returnable, closedAt: returnable ? null : new Date(),
          };
        }));
        if (ids.length) {
          await tx.update(assets).set({ custody: "assigned" }).where(and(eq(assets.organizationId, organizationId), inArray(assets.id, ids)));
          await tx.insert(schema.auditEvents).values(ids.map((subjectId) => ({ organizationId, actorId, subjectId, action: "asset.assigned" })));
        }
        await recordOrganizationEvent(tx, actor, record.id, "handover.posted");
        return { id: record.id, code, replay: false };
      });
    },
    returnEquipment(actor: Actor, input: z.infer<typeof returnInput>) {
      return organizationWrite(db, actor, "assignment.manage", async (tx) => {
        const { organizationId, id: actorId } = actor;
        const requestHash = postingFingerprint(input);
        const [existing] = await tx.select().from(returns)
          .where(and(eq(returns.organizationId, organizationId), eq(returns.idempotencyKey, input.idempotencyKey)));
        if (existing) {
          if (existing.requestHash !== requestHash || existing.actorId !== actorId) throw new Conflict("This return request has already been used.");
          return { id: existing.id, code: existing.code, replay: true };
        }
        const [assignment] = await tx.select({ line: lines, postingDate: handovers.postingDate }).from(lines)
          .innerJoin(handovers, and(eq(handovers.organizationId, organizationId), eq(handovers.id, lines.handoverId)))
          .where(and(eq(lines.organizationId, organizationId), eq(lines.id, input.lineId)));
        if (!assignment) throw new RecordUnavailable("This handover line is unavailable.");
        const { line } = assignment;
        if (!line.returnable || line.closedAt) throw new Conflict("This line has no outstanding returnable stock.");
        if (input.postingDate < assignment.postingDate) throw new Conflict("A return cannot precede its handover date.");
        await tx.select({ id: items.id }).from(items).where(and(eq(items.organizationId, organizationId), eq(items.id, line.itemId))).for("update");
        const [previous] = await tx.select({ total: sql<number>`coalesce(sum(${returns.quantity}), 0)`.mapWith(Number) }).from(returns)
          .where(and(eq(returns.organizationId, organizationId), eq(returns.lineId, line.id)));
        const outstanding = line.quantity - previous.total;
        if (input.quantity > outstanding) throw new Conflict("Only " + outstanding + " unit(s) remain outstanding.");

        const code = await nextOrganizationCode(tx, organizationId, returns, "RTN-");
        const [movement] = await tx.insert(stock).values({
          organizationId, actorId, itemId: line.itemId, idempotencyKey: randomUUID(),
          postingDate: input.postingDate, kind: returnMovement[input.condition], quantity: input.quantity, reference: code,
        }).returning({ id: stock.id });
        const [record] = await tx.insert(returns).values({
          ...input, organizationId, code, requestHash, actorId, itemId: line.itemId, movementId: movement.id,
        }).returning({ id: returns.id });
        if (input.quantity === outstanding) await tx.update(lines).set({ closedAt: new Date() })
          .where(and(eq(lines.organizationId, organizationId), eq(lines.id, line.id)));
        if (line.assetId) {
          await tx.update(assets).set({ custody: input.condition === "good" ? "available" : input.condition })
            .where(and(eq(assets.organizationId, organizationId), eq(assets.id, line.assetId)));
          await recordOrganizationEvent(tx, actor, line.assetId, "asset.returned." + input.condition);
        }
        await recordOrganizationEvent(tx, actor, record.id, "return.posted");
        return { id: record.id, code, replay: false };
      });
    },
  };
}
