import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { Conflict, nextOrganizationCode, organizationWrite, postingFingerprint, RecordUnavailable, recordOrganizationEvent, type Actor, type Database } from "./live-access.js";
import { availableFromDate } from "./live-stock.js";

const { assetLifecycleEvents: events, individualAssets: assets, inventoryItems: items, stockMovements: movements,
  assetReturns: returns, assetHandoverLines: lines, accounts } = schema;
type Custody = typeof schema.assetCustody.enumValues[number];
type Movement = typeof schema.stockMovementKind.enumValues[number];
type Action = typeof schema.lifecycleAction.enumValues[number];
const basisAction = "depreciation_basis";
const cost = z.number().int().min(0).max(9999999999);
const text = z.string().trim().min(1).max(1000);
const common = { idempotencyKey: z.uuid(), postingDate: z.iso.date(), notes: text };
const operational = z.object({ ...common, action: z.enum(["reported", "inspection", "repair", "repaired", "unrepairable", "missing", "recovered", "lost", "disposed"]),
  provider: z.string().trim().min(1).max(150).optional(), amountMinor: cost.optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(),
}).strict().refine((input) => (input.amountMinor === undefined) === (input.currency === undefined));
const depreciation = z.object({ ...common, action: z.literal(basisAction), usefulLifeMonths: z.number().int().min(1).max(600), residualMinor: cost }).strict();
export const lifecycleInput = z.union([operational, depreciation]);
const activeMaintenance: Action[] = ["reported", "inspection", "repair"];

function transition(action: Action, current: Custody, prior?: Action): { custody: Custody; movement?: Movement } {
  const maintenance = prior && activeMaintenance.includes(prior);
  if (action === basisAction) return { custody: current };
  if (action === "reported" && !maintenance && ["available", "damaged", "under_repair"].includes(current)) {
    return { custody: "under_repair", movement: current === "available" ? "maintenance_out" : undefined };
  }
  if (maintenance && current === "under_repair") {
    if (action === "inspection" && prior === "reported") return { custody: current };
    if (action === "repair" && prior !== "repair") return { custody: current };
    if (action === "repaired") return { custody: "available", movement: "maintenance_in" };
    if (action === "unrepairable") return { custody: "damaged" };
  }
  if (!maintenance && ["available", "damaged", "under_repair"].includes(current)) {
    if (action === "missing") return { custody: "missing", movement: current === "available" ? "asset_missing_out" : "asset_missing_held" };
    if (action === "disposed") return { custody: "disposed", movement: current === "available" ? "asset_disposed_out" : "asset_disposed_held" };
  }
  if (current === "missing" && action === "recovered") return { custody: "damaged", movement: "asset_recovered" };
  if (current === "missing" && action === "lost") return { custody: "lost" };
  throw new Conflict("This event is unavailable for the asset’s current status. Return assigned equipment and complete an open maintenance case first.");
}

export function liveLifecycle(db: Database, organizationId: string) {
  return {
    async list(assetId: string, page: number) {
      const [asset] = await db.select({ id: assets.id }).from(assets).where(and(eq(assets.organizationId, organizationId), eq(assets.id, assetId)));
      if (!asset) throw new RecordUnavailable("This asset is unavailable.");
      const rows = await db.select({ id: events.id, code: events.code, action: events.action, postingDate: events.postingDate,
        priorCustody: events.priorCustody, nextCustody: events.nextCustody, notes: events.notes, provider: events.provider,
        amountMinor: events.amountMinor, currency: events.currency, warrantyUntil: events.warrantyUntil, usefulLifeMonths: events.usefulLifeMonths,
        residualMinor: events.residualMinor, inventoryBasisMinor: events.inventoryBasisMinor, actor: accounts.displayName,
      }).from(events).innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, events.actorId)))
        .where(and(eq(events.organizationId, organizationId), eq(events.assetId, assetId)))
        .orderBy(desc(events.postingDate), desc(events.createdAt), desc(events.id)).limit(26).offset((page - 1) * 25);
      return { rows: rows.slice(0, 25), page, hasMore: rows.length > 25 };
    },
    post: (assetId: string, input: z.infer<typeof lifecycleInput>, actor: Actor) =>
      organizationWrite(db, actor, input.action === basisAction ? "lifecycle.depreciation" : "lifecycle.manage", async (tx) => {
        const inputHash = postingFingerprint({ assetId, ...input });
        const eventScope = eq(events.organizationId, organizationId);
        const [replay] = await tx.select().from(events).where(and(eventScope, eq(events.idempotencyKey, input.idempotencyKey)));
        if (replay) {
          if (replay.requestHash !== inputHash || replay.actorId !== actor.id) throw new Conflict("This posting key was used by another request.");
          return { id: replay.id, code: replay.code, replay: true };
        }
        const scope = and(eq(assets.organizationId, organizationId), eq(assets.id, assetId));
        const [record] = await tx.select({ asset: assets, receipt: movements }).from(assets)
          .innerJoin(movements, and(eq(movements.organizationId, organizationId), eq(movements.id, assets.receiptId)))
          .where(scope).for("update", { of: assets });
        if (!record) throw new RecordUnavailable("This asset is unavailable.");
        const { asset, receipt } = record;
        const [item] = await tx.select({ archivedAt: items.archivedAt }).from(items)
          .where(and(eq(items.organizationId, organizationId), eq(items.id, asset.itemId))).for("update");
        if (input.postingDate < receipt.postingDate) throw new Conflict("This event cannot precede the asset receipt.");
        const base = input.action === basisAction;
        const [latest] = await tx.select({ action: events.action, postingDate: events.postingDate }).from(events)
          .where(and(eventScope, eq(events.assetId, assetId), sql`${events.action} <> 'depreciation_basis'`))
          .orderBy(desc(events.postingDate), desc(events.createdAt)).limit(1);
        if (!base) {
          const [laterReturn] = await tx.select({ id: returns.id }).from(returns)
            .innerJoin(lines, and(eq(lines.organizationId, organizationId), eq(lines.id, returns.lineId)))
            .where(and(eq(returns.organizationId, organizationId), eq(lines.assetId, assetId), sql`${returns.postingDate} > ${input.postingDate}`)).limit(1);
          if (laterReturn || (latest && input.postingDate < latest.postingDate)) throw new Conflict("Use a date on or after the latest asset event.");
          if (item.archivedAt) throw new Conflict("Restore the catalogue item before posting a lifecycle event.");
        }
        const next = transition(input.action, asset.custody, latest?.action);
        if (next.movement && asset.custody === "available" && await availableFromDate(tx, organizationId, asset.itemId, input.postingDate) < 1) {
          throw new Conflict("There is no available stock at the selected date.");
        }

        let financial: { currency?: string; usefulLifeMonths?: number; residualMinor?: number; inventoryBasisMinor?: number; amountMinor?: number; provider?: string };
        if (input.action === basisAction) {
          const [existing] = await tx.select({ id: events.id }).from(events)
            .where(and(eventScope, eq(events.assetId, assetId), eq(events.action, basisAction)));
          if (existing) throw new Conflict("The depreciation basis has already been recorded.");
          if (receipt.unitCostMinor === null || !receipt.currency || input.residualMinor > receipt.unitCostMinor) {
            throw new Conflict("A priced receipt is required, and residual value cannot exceed the receipt cost.");
          }
          if (["lost", "disposed", "missing"].includes(asset.custody)) throw new Conflict("Record depreciation before loss or disposal.");
          financial = { currency: receipt.currency, inventoryBasisMinor: receipt.unitCostMinor, usefulLifeMonths: input.usefulLifeMonths, residualMinor: input.residualMinor };
        } else {
          financial = { currency: input.currency, amountMinor: input.amountMinor, provider: input.provider };
        }

        const code = await nextOrganizationCode(tx, organizationId, events, "LFC-");
        let movementId: string | undefined;
        if (next.movement) {
          const [movement] = await tx.insert(movements).values({ organizationId, actorId: actor.id, idempotencyKey: randomUUID(),
            itemId: asset.itemId, quantity: 1, kind: next.movement, postingDate: input.postingDate, reference: code,
          }).returning({ id: movements.id });
          movementId = movement.id;
        }
        const [event] = await tx.insert(events).values({
          organizationId, actorId: actor.id, assetId, itemId: asset.itemId, movementId, code, action: input.action,
          priorCustody: asset.custody, nextCustody: next.custody, postingDate: input.postingDate, notes: input.notes,
          warrantyUntil: asset.warrantyUntil, idempotencyKey: input.idempotencyKey, requestHash: inputHash, createdAt: sql`clock_timestamp()`, ...financial,
        }).returning({ id: events.id });
        if (next.custody !== asset.custody) await tx.update(assets).set({ custody: next.custody, revision: asset.revision + 1 }).where(scope);
        await recordOrganizationEvent(tx, actor, assetId, "asset.lifecycle." + input.action);
        return { id: event.id, code, replay: false };
      }),
  };
}
