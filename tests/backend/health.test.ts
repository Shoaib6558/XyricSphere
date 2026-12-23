import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../../backend/src/app.js";

for (const databaseReady of [true, false]) {
  test(`health routes with database ready = ${databaseReady}`, async (context) => {
    const server = createApp(async () => databaseReady).listen(0, "127.0.0.1");
    context.after(() => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }));
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/v1/health`;

    const live = await fetch(`${base}/live`);
    assert.equal(live.status, 200);
    assert.deepEqual(await live.json(), { status: "ok" });

    const ready = await fetch(`${base}/ready`);
    assert.equal(ready.status, databaseReady ? 200 : 503);
    assert.deepEqual(await ready.json(), { status: databaseReady ? "ready" : "unavailable" });
  });
}
