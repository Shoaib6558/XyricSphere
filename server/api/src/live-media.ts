import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { connectDatabase, schema } from "@xyric-sphere/db";
import { createHash, randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { assertStockWriter, Conflict } from "./live-catalog.js";

type Database = ReturnType<typeof connectDatabase>["db"];
const attachment = schema.mediaAttachments;
const publicFields = {
  id: attachment.id, filename: attachment.filename, mimeType: attachment.mimeType, bytes: attachment.bytes, createdAt: attachment.createdAt,
};
export const mediaTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export type MediaTarget = { type: "item" | "movement"; id: string };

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
  function parent(target: MediaTarget) {
    return target.type === "item" ? eq(attachment.itemId, target.id) : eq(attachment.movementId, target.id);
  }

  return {
    async list(target: MediaTarget) {
      return db.select(publicFields).from(attachment).where(parent(target)).orderBy(asc(attachment.createdAt)).limit(5);
    },
    async save(target: MediaTarget, input: { id: string; actorId: string; filename: string; mimeType: string; body: Buffer }) {
      const { id, actorId, filename, mimeType, body } = input;
      const detected = await fileTypeFromBuffer(body).catch(() => undefined);
      if (!detected || detected.mime !== mimeType || !mediaTypes.includes(mimeType) || (target.type === "item" && mimeType === "application/pdf")) {
        throw new Conflict("Choose a valid JPG, PNG, or WebP photo. Stock records also accept PDF documents.");
      }
      const checksum = createHash("sha256").update(body).digest("hex");
      const objectKey = "xyric-sphere/" + randomUUID();
      let attemptedUpload = false;
      try {
        return await db.transaction(async (tx) => {
          await assertStockWriter(tx, actorId);
          const table = target.type === "item" ? schema.inventoryItems : schema.stockMovements;
          const [linked] = await tx.select({ id: table.id }).from(table).where(eq(table.id, target.id)).for("update");
          if (!linked) throw new Conflict("The linked record is unavailable.");
          const [existing] = await tx.select({
            ...publicFields, itemId: attachment.itemId, movementId: attachment.movementId, checksum: attachment.checksum, actorId: attachment.actorId,
          }).from(attachment).where(eq(attachment.id, id));
          if (existing) {
            const linkedId = target.type === "item" ? existing.itemId : existing.movementId;
            if (linkedId !== target.id || existing.checksum !== checksum || existing.filename !== filename || existing.actorId !== actorId) {
              throw new Conflict("This attachment request has already been used.");
            }
            const { itemId: _item, movementId: _movement, checksum: _checksum, actorId: _actor, ...record } = existing;
            return { record, replayed: true };
          }
          const records = await tx.select({ id: attachment.id }).from(attachment).where(parent(target)).limit(5);
          if (records.length >= 5) throw new Conflict("Each record can have up to five attachments.");
          attemptedUpload = true;
          await client.send(new PutObjectCommand({
            Bucket: bucket, Key: objectKey, Body: body, ContentType: mimeType, CacheControl: "private, no-store",
          }), { abortSignal: AbortSignal.timeout(6000) });
          const [record] = await tx.insert(attachment).values({
            id, objectKey, filename, mimeType, actorId, checksum, bytes: body.length,
            ...(target.type === "item" ? { itemId: target.id } : { movementId: target.id }),
          }).onConflictDoNothing({ target: attachment.id }).returning(publicFields);
          if (!record) throw new Conflict("This attachment request is already in use.");
          await tx.insert(schema.auditEvents).values({ actorId, subjectId: id, action: "attachment.added" });
          return { record, replayed: false };
        });
      } catch (error) {
        if (attemptedUpload) {
          // A connection failure during COMMIT can hide a successful transaction.
          // Only remove the object after confirming it was not registered.
          try {
            const [stored] = await db.select({ id: attachment.id }).from(attachment).where(eq(attachment.objectKey, objectKey));
            if (!stored) await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }), { abortSignal: AbortSignal.timeout(5000) });
          } catch { console.error("An attachment may need object storage reconciliation."); }
        }
        throw error;
      }
    },
    async read(id: string) {
      const [media] = await db.select().from(attachment).where(eq(attachment.id, id));
      if (!media) return undefined;
      const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: media.objectKey }), { abortSignal: AbortSignal.timeout(6000) });
      if (response.ContentLength !== media.bytes || !response.Body) throw new Error("Stored attachment metadata does not match.");
      return { media, bytes: Buffer.from(await response.Body.transformToByteArray()) };
    },
  };
}
