import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { schema, type Permission } from "@xyric-sphere/db";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { assertPermission, Conflict, type Actor, type Database } from "./live-access.js";

import { linkedToWorkflow } from "./live-stock.js";

const attachment = schema.mediaAttachments;
const publicFields = {
  id: attachment.id, filename: attachment.filename, mimeType: attachment.mimeType, bytes: attachment.bytes, createdAt: attachment.createdAt,
};
export const mediaTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const mediaTargets = ["item", "movement", "asset", "handover", "return", "goods_receipt", "lifecycle_event"] as const;
export type MediaTarget = { type: typeof mediaTargets[number]; id: string };
const allocationMedia = (type: MediaTarget["type"]) => type === "handover" || type === "return";
export const mediaReadPermission = (type: MediaTarget["type"]): Permission => type === "goods_receipt" ? "procurement.read" : allocationMedia(type) ? "assignment.read" : "inventory.read";
export const mediaWritePermission = (type: MediaTarget["type"]): Permission => type === "lifecycle_event" ? "lifecycle.manage" : type === "goods_receipt" ? "stock.post" : allocationMedia(type) ? "assignment.manage" : "attachment.write";

export function mediaClient(env: NodeJS.ProcessEnv) {
  const { XYRIC_S3_BUCKET: bucket, XYRIC_S3_REGION: region, XYRIC_S3_ENDPOINT: endpoint,
    XYRIC_S3_ACCESS_KEY: accessKeyId, XYRIC_S3_SECRET_KEY: secretAccessKey } = env;
  if (!bucket && !region && !endpoint && !accessKeyId && !secretAccessKey) return undefined;
  if (!bucket || !region || !endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("Set all XyricSphere S3 settings to enable private attachments.");
  }
  const url = new URL(endpoint);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash) {
    throw new Error("The XyricSphere S3 endpoint must be a private HTTPS service or loopback test service.");
  }
  const client = new S3Client({ region, endpoint, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey }, maxAttempts: 2 });
  return { bucket, client };
}

export function liveMedia(db: Database, { bucket, client }: NonNullable<ReturnType<typeof mediaClient>>) {
  const parents = {
    item: { table: schema.inventoryItems, column: attachment.itemId, key: "itemId" },
    movement: { table: schema.stockMovements, column: attachment.movementId, key: "movementId" },
    asset: { table: schema.individualAssets, column: attachment.assetId, key: "assetId" },
    handover: { table: schema.assetHandovers, column: attachment.handoverId, key: "handoverId" },
    return: { table: schema.assetReturns, column: attachment.returnId, key: "returnId" },
    lifecycle_event: { table: schema.assetLifecycleEvents, column: attachment.lifecycleEventId, key: "lifecycleEventId" },
    goods_receipt: { table: schema.goodsReceipts, column: attachment.goodsReceiptId, key: "goodsReceiptId" },
  } as const;
  const parent = (target: MediaTarget) => eq(parents[target.type].column, target.id);

  return {
    async list(organizationId: string, target: MediaTarget) {
      return db.select(publicFields).from(attachment).where(and(eq(attachment.organizationId, organizationId), parent(target))).orderBy(asc(attachment.createdAt)).limit(5);
    },
    async save(target: MediaTarget, input: { id: string; actor: Actor; filename: string; mimeType: string; body: Buffer }) {
      const { id, actor, filename, mimeType, body } = input;
      const { organizationId, id: actorId } = actor;
      const detected = await fileTypeFromBuffer(body).catch(() => undefined);
      if (!detected || detected.mime !== mimeType || !mediaTypes.includes(mimeType) || ((target.type === "item" || target.type === "asset") && mimeType === "application/pdf")) {
        throw new Conflict("Choose a valid JPG, PNG, or WebP photo. Stock records and workflow evidence also accept PDF documents.");
      }
      const checksum = createHash("sha256").update(body).digest("hex");
      const objectKey = "xyric-sphere/" + randomUUID();
      let attemptedUpload = false;
      try {
        return await db.transaction(async (tx) => {
          await assertPermission(tx, actor, mediaWritePermission(target.type));
          if (target.type === "lifecycle_event") await assertPermission(tx, actor, "inventory.read");
          if (target.type === "goods_receipt") await assertPermission(tx, actor, "procurement.read");
          const { table, key } = parents[target.type];
          const [linked] = await tx.select({ id: table.id }).from(table).where(and(eq(table.organizationId, organizationId), eq(table.id, target.id))).for("update");
          if (!linked) throw new Conflict("The linked record is unavailable.");
          if (target.type === "movement") {
            const movement = schema.stockMovements;
            const [workflow] = await tx.select({ linked: linkedToWorkflow }).from(movement)
              .where(and(eq(movement.organizationId, organizationId), eq(movement.id, target.id)));
            if (workflow?.linked) throw new Conflict("Attach evidence to the source workflow record.");
          }
          const [existing] = await tx.select({
            ...publicFields, itemId: attachment.itemId, movementId: attachment.movementId, assetId: attachment.assetId, handoverId: attachment.handoverId, returnId: attachment.returnId, goodsReceiptId: attachment.goodsReceiptId, lifecycleEventId: attachment.lifecycleEventId, checksum: attachment.checksum, actorId: attachment.actorId,
          }).from(attachment).where(and(eq(attachment.organizationId, organizationId), eq(attachment.id, id)));
          if (existing) {
            const linkedId = existing[key];
            if (linkedId !== target.id || existing.checksum !== checksum || existing.filename !== filename || existing.actorId !== actorId) {
              throw new Conflict("This attachment request has already been used.");
            }
            const { itemId: _item, movementId: _movement, assetId: _asset, handoverId: _handover, returnId: _return, goodsReceiptId: _receipt, lifecycleEventId: _event, checksum: _checksum, actorId: _actor, ...record } = existing;
            return { record, replayed: true };
          }
          const records = await tx.select({ id: attachment.id }).from(attachment).where(and(eq(attachment.organizationId, organizationId), parent(target))).limit(5);
          if (records.length >= 5) throw new Conflict("Each record can have up to five attachments.");
          attemptedUpload = true;
          await client.send(new PutObjectCommand({
            Bucket: bucket, Key: objectKey, Body: body, ContentType: mimeType, CacheControl: "private, no-store",
          }), { abortSignal: AbortSignal.timeout(6000) });
          const [record] = await tx.insert(attachment).values({
            id, organizationId, objectKey, filename, mimeType, actorId, checksum, bytes: body.length,
            [key]: target.id,
          }).onConflictDoNothing({ target: [attachment.organizationId, attachment.id] }).returning(publicFields);
          if (!record) throw new Conflict("This attachment request is already in use.");
          await tx.insert(schema.auditEvents).values({ organizationId, actorId, subjectId: id, action: "attachment.added" });
          return { record, replayed: false };
        });
      } catch (error) {
        if (attemptedUpload) {
          // A connection failure during COMMIT can hide a successful transaction.
          // Only remove the object after confirming it was not registered.
          try {
            const [stored] = await db.select({ id: attachment.id }).from(attachment).where(and(eq(attachment.organizationId, organizationId), eq(attachment.objectKey, objectKey)));
            if (!stored) await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }), { abortSignal: AbortSignal.timeout(5000) });
          } catch { console.error("An attachment may need object storage reconciliation."); }
        }
        throw error;
      }
    },
    async read(organizationId: string, id: string, permissions: Permission[]) {
      const [media] = await db.select().from(attachment).where(and(eq(attachment.organizationId, organizationId), eq(attachment.id, id)));
      if (!media || !permissions.includes(media.goodsReceiptId ? "procurement.read" : media.handoverId || media.returnId ? "assignment.read" : "inventory.read")) return undefined;
      const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: media.objectKey }), { abortSignal: AbortSignal.timeout(6000) });
      if (response.ContentLength !== media.bytes || !response.Body) throw new Error("Stored attachment metadata does not match.");
      const bytes = Buffer.from(await response.Body.transformToByteArray());
      if (bytes.length !== media.bytes || createHash("sha256").update(bytes).digest("hex") !== media.checksum) {
        throw new Error("Stored attachment content does not match.");
      }
      return { media, bytes };
    },
  };
}
