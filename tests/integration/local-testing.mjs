import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin = "http://127.0.0.1:13119";
const root = "/api/v1/live";
const { XYRIC_WEB_ORIGIN, XYRIC_ACCOUNT_EMAIL: email, XYRIC_ACCOUNT_PASSWORD: password } = process.env;
assert.equal(XYRIC_WEB_ORIGIN, origin);
assert.equal(email, "tester@xyric.test");
assert.ok(password);

async function send(path, { status = 200, method = "GET", cookie, body, file, headers = {} } = {}) {
  const response = await fetch(origin + path, {
    method, redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: file ?? (body ? JSON.stringify(body) : undefined),
  });
  assert.equal(response.status, status, method + " " + path);
  return response;
}

assert.match(await (await send("/shared-workspace")).text(), /XyricSphere/);
await send(root + "/session", { status: 401 });
const login = await send(root + "/session", { method: "POST", body: { email, password } });
const [cookieHeader] = login.headers.getSetCookie();
assert.ok(cookieHeader);
const cookie = cookieHeader.split(";")[0];
const read = async (path) => (await send(root + path, { cookie })).json();
const write = async (path, body) => (await send(root + path, { cookie, body, method: "POST", status: 201 })).json();

try {
  assert.equal((await read("/capabilities")).attachments, true);
  if (process.argv.includes("--sample")) {
    const categoryName = "Testing supplies";
    const itemName = "Sample office paper";
    const filename = "sample-testing-photo.png";
    const today = new Date().toISOString().slice(0, 10);
    const categories = await read("/categories");
    const category = categories.find((entry) => entry.name === categoryName) ?? await write("/categories", { name: categoryName });
    const items = await read("/items?search=Sample+office+paper");
    const item = items.rows.find((entry) => entry.name === itemName && entry.categoryId === category.id)
      ?? await write("/items", { categoryId: category.id, kind: "consumable", name: itemName, minimumStock: 2 });

    if ((await read("/items/" + item.id)).available === 0) {
      await write("/movements", { kind: "receipt", itemId: item.id, idempotencyKey: randomUUID(), quantity: 4,
        postingDate: today, unitCostMinor: 500, currency: "PKR", reference: "Sample testing receipt" });
    }
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFv0AAAAASUVORK5CYII=", "base64");
    const path = "/attachments/item/" + item.id;
    const existing = (await read(path)).find((entry) => entry.filename === filename);
    let fileId = existing?.id;
    if (!fileId) {
      fileId = randomUUID();
      await send(root + path, { method: "POST", status: 201, cookie, file: png,
        headers: { "Content-Type": "image/png", "X-Attachment-Id": fileId, "X-Filename": filename } });
    }
    const file = await send(root + "/attachment-file/" + fileId, { cookie });
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), png);
    await send(root + "/attachment-file/" + fileId, { status: 401 });
    assert.equal((await read("/reports/inventory?through=" + today + "&search=Sample+office+paper")).count, 1);
    console.log("Shared workspace sample receipt, attachment upload and download, and report passed.");
  } else {
    assert.ok((await read("/reports")).length > 0);
    console.log("Shared workspace sign-in, report access, and attachment configuration passed.");
  }
} finally {
  await send(root + "/session", { cookie, method: "DELETE", body: {}, status: 204 });
}
await send(root + "/session", { status: 401, cookie });
