import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { liveSettings } from "../../backend/src/live-settings.js";
import { checkPassword, createPasswordHash } from "../../backend/src/password.js";

test("live configuration fails closed with missing settings and restricts unencrypted origins to loopback", () => {
  assert.equal(liveSettings({}), undefined);
  assert.throws(() => liveSettings({ XYRIC_WEB_ORIGIN: "http://127.0.0.1:3100" }), /enable the shared workspace/);
  const settings = {
    DATABASE_URL: "database-configured",
    XYRIC_REDIS_URL: "redis-configured",
    XYRIC_SESSION_SECRET: randomUUID(),
    XYRIC_WEB_ORIGIN: "http://127.0.0.1:3100",
  };
  assert.equal(liveSettings(settings)?.secure, false);
  assert.throws(() => liveSettings({ ...settings, XYRIC_WEB_ORIGIN: "http://shared.example.test" }), /canonical HTTPS/);
  assert.equal(liveSettings({ ...settings, XYRIC_WEB_ORIGIN: "https://shared.example.test" })?.secure, true);
});

test("account passwords verify against unique stored hashes", async () => {
  const password = randomUUID();
  const first = await createPasswordHash(password);
  const second = await createPasswordHash(password);
  assert.notEqual(first, second);
  assert.equal(await checkPassword(password, first), true);
  assert.equal(await checkPassword(randomUUID(), first), false);
  assert.equal(await checkPassword(password), false);
});
