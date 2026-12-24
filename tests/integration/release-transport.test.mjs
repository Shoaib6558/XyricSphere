import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createServer, request as httpsRequest } from "node:https";
import { test } from "node:test";
import { connectDatabase } from "../../database/dist/index.js";
import { createApp } from "../../backend/dist/app.js";
import { createLiveRedis, liveRouter } from "../../backend/dist/live-router.js";

const { XYRIC_FIXTURE_TLS_CERT: certificate, XYRIC_FIXTURE_TLS_KEY: keyFile } = process.env;

test("the private HTTPS proxy issues and enforces a secure same-origin session", { skip: !certificate || !keyFile }, async (context) => {
  const { DATABASE_URL: url, XYRIC_TEST_REDIS_URL: redisUrl, XYRIC_TEST_ADMIN_EMAIL: email,
    XYRIC_TEST_PASSWORD: password, XYRIC_SESSION_SECRET: secret } = process.env;
  assert.ok(url && redisUrl && email && password && secret);
  const cert = await readFile(certificate);
  const key = await readFile(keyFile);
  const { db, pool } = connectDatabase(url);
  context.after(() => pool.end());
  const redis = createLiveRedis(redisUrl);
  await redis.connect();
  context.after(() => redis.close());
  const app = createApp(async () => true);
  app.set("trust proxy", "loopback");
  const api = app.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve) => api.close(resolve)));
  await once(api, "listening");

  const proxy = createServer({ cert, key, minVersion: "TLSv1.2" }, (request, response) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1", port: api.address().port, method: request.method, path: request.url,
      headers: { ...request.headers, "x-forwarded-proto": "https", "x-forwarded-for": request.socket.remoteAddress },
    }, (incoming) => { response.writeHead(incoming.statusCode, incoming.headers); incoming.pipe(response); });
    upstream.on("error", () => response.writeHead(502).end());
    request.pipe(upstream);
  });
  proxy.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve) => proxy.close(resolve)));
  await once(proxy, "listening");
  const origin = "https://127.0.0.1:" + proxy.address().port;
  app.use("/api/v1/live", liveRouter(db, redis, { secret, origin, secure: true }));

  function send(path, { method = "GET", body, cookie, requestOrigin = origin } = {}) {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const request = httpsRequest(new URL("/api/v1/live" + path, origin), {
        method, ca: cert, timeout: 5000, headers: { origin: requestOrigin, "x-forwarded-proto": "http",
          ...(cookie ? { cookie } : {}), ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}) },
      }, (response) => { response.resume(); response.once("end", () => resolve(response)); });
      request.on("error", reject);
      request.on("timeout", () => request.destroy(new Error("HTTPS fixture timed out.")));
      request.end(payload);
    });
  }

  assert.equal((await send("/session")).statusCode, 401);
  assert.equal((await send("/session", { method: "POST", body: { email, password }, requestOrigin: "https://other.example.test" })).statusCode, 403);
  const login = await send("/session", { method: "POST", body: { email, password } });
  assert.equal(login.statusCode, 200);
  const session = login.headers["set-cookie"][0];
  assert.match(session, /^__Host-xyric[.]sid=/);
  assert.match(session, /; Secure/i);
  assert.match(session, /; HttpOnly/i);
  assert.match(session, /; SameSite=Lax/i);
  assert.match(session, /; Path=\//i);
  const cookie = session.split(";")[0];
  assert.equal((await send("/reports", { cookie })).statusCode, 200);
  assert.equal((await send("/session", { method: "DELETE", body: {}, cookie })).statusCode, 204);
  assert.equal((await send("/reports", { cookie })).statusCode, 401);
});
