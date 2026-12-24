import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CreateBucketCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { connectDatabase } from "@xyric-sphere/db";
import { createApp } from "../../backend/dist/app.js";
import { liveMedia, mediaClient } from "../../backend/dist/live-media.js";
import { createLiveRedis, liveRouter } from "../../backend/dist/live-router.js";

const [mode] = process.argv.slice(2);
assert.ok(["capture", "restore"].includes(mode));
const { XYRIC_RECOVERY_DATABASE_URL: databaseUrl, XYRIC_RECOVERY_WORKDIR: directory,
  XYRIC_RECOVERY_REDIS_URL: redisUrl, XYRIC_SESSION_SECRET: secret, XYRIC_TEST_PASSWORD: password } = process.env;
assert.ok(databaseUrl && directory && redisUrl && secret && password);
const target = new URL(databaseUrl);
const expectedDatabase = mode === "capture" ? "/xyric_sphere_test_media" : "/xyric_sphere_test_media_restore";
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.pathname, expectedDatabase);
const storage = mediaClient(process.env);
assert.ok(storage);
assert.equal(storage.bucket, "xyric-fixture-evidence");
const endpoint = new URL(process.env.XYRIC_S3_ENDPOINT);
assert.equal(endpoint.protocol, "https:");
assert.equal(endpoint.hostname, "127.0.0.1");

const { db, pool } = connectDatabase(databaseUrl);
const redis = createLiveRedis(redisUrl);
const app = createApp(async () => true);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const manifestPath = join(directory, "attachment.json");
const objectPath = join(directory, "attachment.bin");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFv0AAAAASUVORK5CYII=", "base64");

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
async function retryStorage() {
  const cutoff = Date.now() + 15000;
  for (;;) {
    try {
      await storage.client.send(new CreateBucketCommand({ Bucket: storage.bucket }), { abortSignal: AbortSignal.timeout(3000) });
      return;
    } catch (error) {
      if (Date.now() >= cutoff) throw error;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}
async function call(path, { expected = 200, cookie, method = "GET", body, file, headers = {} } = {}) {
  const response = await fetch(origin + "/api/v1/live" + path, {
    method, signal: AbortSignal.timeout(8000),
    headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: file ?? (body ? JSON.stringify(body) : undefined),
  });
  assert.equal(response.status, expected, method + " " + path);
  return response;
}
async function login(email) {
  const response = await call("/session", { method: "POST", body: { email, password } });
  const cookie = response.headers.getSetCookie()[0].split(";")[0];
  await response.json();
  return cookie;
}
async function latestStock(cookie, itemId) {
  const response = await call("/items/" + itemId, { cookie });
  const data = await response.json();
  return { held: data.held, available: data.available };
}
async function requirePrivateObject(objectKey) {
  const response = await fetch(new URL("/" + storage.bucket + "/" + objectKey, endpoint), { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 403);
  await response.text();
}
async function put(manifest, bytes) {
  await storage.client.send(new PutObjectCommand({
    Bucket: storage.bucket, Key: manifest.objectKey, ContentType: manifest.mimeType, Body: bytes, CacheControl: "private, no-store",
  }), { abortSignal: AbortSignal.timeout(5000) });
}

try {
  await redis.connect();
  app.use("/api/v1/live", liveRouter(db, redis, { origin, secret, secure: false }, liveMedia(db, storage)));
  await retryStorage();
  const admin = await login("browser-admin@example.test");
  if (mode === "capture") {
    await call("/roles/viewer/permissions", { cookie: admin, method: "PATCH", body: { permissions: [] } });
    const category = await (await call("/categories", { cookie: admin, method: "POST", expected: 201, body: { name: "Recovery fixture" } })).json();
    const item = await (await call("/items", { cookie: admin, method: "POST", expected: 201,
      body: { name: "Recovery fixture asset", categoryId: category.id, kind: "fixed_asset" } })).json();
    await call("/movements", { cookie: admin, method: "POST", expected: 201,
      body: { itemId: item.id, idempotencyKey: randomUUID(), kind: "receipt", quantity: 2, postingDate: "2026-01-02", reference: "Recovery fixture receipt" } });
    const attachmentId = randomUUID();
    await call("/attachments/item/" + item.id, { cookie: admin, method: "POST", expected: 201, file: png,
      headers: { "Content-Type": "image/png", "X-Attachment-Id": attachmentId, "X-Filename": "recovery.png" } });
    const [manifest] = (await pool.query('select id, "objectKey", "mimeType", checksum, bytes from media_attachments where id = $1', [attachmentId])).rows;
    assert.equal(manifest.checksum, digest(png));
    await requirePrivateObject(manifest.objectKey);
    const object = await storage.client.send(new GetObjectCommand({ Bucket: storage.bucket, Key: manifest.objectKey }), { abortSignal: AbortSignal.timeout(5000) });
    const bytes = Buffer.from(await object.Body.transformToByteArray());
    assert.deepEqual(bytes, png);
    await writeFile(objectPath, bytes, { flag: "wx" });
    await writeFile(manifestPath, JSON.stringify({ ...manifest, itemId: item.id, stock: await latestStock(admin, item.id) }), { flag: "wx" });
    console.log("Captured a private S3 object and its matching database metadata.");
  } else {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const bytes = await readFile(objectPath);
    assert.equal(bytes.length, manifest.bytes);
    assert.equal(digest(bytes), manifest.checksum);
    const [record] = (await pool.query('select "objectKey", checksum, bytes from media_attachments where id = $1', [manifest.id])).rows;
    assert.deepEqual(record, { objectKey: manifest.objectKey, checksum: manifest.checksum, bytes: manifest.bytes });
    assert.deepEqual(await latestStock(admin, manifest.itemId), manifest.stock);

    const route = "/attachment-file/" + manifest.id;
    const missing = await call(route, { cookie: admin, expected: 503 });
    assert.equal((await missing.json()).status, 503);
    await put(manifest, bytes);
    await requirePrivateObject(manifest.objectKey);
    const download = await call(route, { cookie: admin });
    assert.equal(download.headers.get("content-type"), "image/png");
    assert.match(download.headers.get("content-disposition"), /recovery[.]png/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
    await call(route, { expected: 401 });
    await call(route, { cookie: await login("browser-viewer@example.test"), expected: 404 });

    const corrupted = Buffer.from(bytes);
    corrupted[corrupted.length - 1] ^= 1;
    await put(manifest, corrupted);
    const invalid = await call(route, { cookie: admin, expected: 503 });
    assert.equal((await invalid.json()).status, 503);
    await put(manifest, bytes);
    assert.deepEqual(Buffer.from(await (await call(route, { cookie: admin })).arrayBuffer()), bytes);
    console.log("Restored the attachment in a separate HTTPS store. Authorized reads, privacy, ledger reconciliation, and corruption detection passed.");
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  if (redis.isOpen) await redis.close();
  await pool.end();
  storage.client.destroy();
}
