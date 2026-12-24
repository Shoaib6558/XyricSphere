import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { request } from "node:https";

const [mode] = process.argv.slice(2);
assert.ok(mode === "write" || mode === "read");
const { XYRIC_STAGING_TEST_ORIGIN: target, XYRIC_STAGING_TEST_CA: caFile, XYRIC_ACCOUNT_EMAIL: email,
  XYRIC_ACCOUNT_PASSWORD: password } = process.env;
assert.ok(target && caFile && email && password);
const origin = new URL(target);
assert.equal(origin.origin, target);
assert.equal(origin.protocol, "https:");
assert.equal(origin.hostname, "127.0.0.1");
const ca = await readFile(caFile);
const root = "/api/v1/live";

function send(path, { status = 200, method = "GET", cookie, body, requestOrigin = target, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request(new URL(path, origin), {
      ca, method, timeout: 5000, headers: { origin: requestOrigin, ...(cookie ? { cookie } : {}),
        ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}), ...headers },
    }, (response) => {
      response.setEncoding("utf8");
      let text = "";
      response.on("data", (chunk) => { text += chunk; });
      response.once("error", reject);
      response.once("end", () => {
        try {
          assert.equal(response.statusCode, status, method + " " + path);
          resolve({ headers: response.headers, text, json: () => JSON.parse(text) });
        } catch (error) { reject(error); }
      });
    });
    req.once("timeout", () => req.destroy(new Error("The staging ingress did not respond.")));
    req.once("error", reject);
    req.end(payload);
  });
}

for (const path of ["/", "/shared-workspace"]) {
  assert.match((await send(path)).text, /XyricSphere/);
}
assert.equal((await send("/api/v1/health/ready")).json().status, "ready");
await send(root + "/reports", { status: 401 });

const credentials = { email, password };
await send(root + "/session", { status: 403, method: "POST", body: credentials, requestOrigin: "https://other.example.test" });
const login = await send(root + "/session", { method: "POST", body: credentials, headers: { "X-Forwarded-Proto": "http" } });
const [cookieHeader] = login.headers["set-cookie"] ?? [];
assert.match(cookieHeader ?? "", /^__Host-xyric[.]sid=/);
assert.match(cookieHeader, /; Secure/i);
assert.match(cookieHeader, /; HttpOnly/i);
assert.match(cookieHeader, /; SameSite=Lax/i);
assert.match(cookieHeader, /; Path=\//i);
const cookie = cookieHeader.split(";")[0];

const marker = "Staging fixture paper";
if (mode === "write") {
  const category = await send(root + "/categories", { status: 201, method: "POST", cookie, body: { name: "Staging fixture" } });
  const item = await send(root + "/items", { status: 201, method: "POST", cookie, body: { categoryId: category.json().id, kind: "consumable", name: marker } });
  await send(root + "/movements", { status: 201, method: "POST", cookie, body: { itemId: item.json().id, idempotencyKey: randomUUID(),
    kind: "receipt", quantity: 4, postingDate: "2026-01-02", unitCostMinor: 500, currency: "PKR", reference: "Staging fixture delivery" } });
}
const rows = await send(root + "/reports/inventory?through=2026-12-31&search=Staging+fixture+paper", { cookie });
assert.equal(rows.json().count, 1);
assert.equal(rows.json().rows[0].item, marker);
assert.equal(rows.json().rows[0].quantity, "4");
assert.equal(rows.json().rows[0].amount, "2000");
const csv = await send(root + "/reports/inventory?through=2026-12-31&search=Staging+fixture+paper&format=csv", { cookie });
assert.match(csv.headers["content-disposition"], /xyric-inventory[.]csv/);
assert.match(csv.text, /"Staging fixture paper"/);
await send(root + "/session", { method: "DELETE", status: 204, cookie, body: {} });
await send(root + "/reports", { status: 401, cookie });

console.log(mode === "write" ? "Nginx TLS, web and API routes, secure session, stock posting and report export passed."
  : "The staged stock and report survived a full application restart.");
