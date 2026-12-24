import { liveMedia, mediaClient } from "./live-media.js";
import { createLiveRedis, liveRouter } from "./live-router.js";
import { liveSettings } from "./live-settings.js";
import { connectDatabase } from "@xyric-sphere/db";
import { createApp } from "./app.js";

const url = process.env.DATABASE_URL;
const database = url ? connectDatabase(url) : undefined;
const port = Number(process.env.API_PORT ?? 4100);
const host = process.env.API_HOST ?? "127.0.0.1";

const config = liveSettings(process.env);
const storage = config ? mediaClient(process.env) : undefined;
const redis = config ? createLiveRedis(config.redisUrl) : undefined;
if (redis) {
  redis.on("error", () => console.error("XyricSphere Redis connection is unavailable."));
  try { await redis.connect(); }
  catch { throw new Error("Could not connect to the XyricSphere Redis service."); }
}

const app = createApp(async () => {
  if (!database) return false;

  try {
    await database.db.query.inventoryItems.findFirst({ columns: { id: true } });
    if (redis) {
      await database.db.query.organizationRoles.findFirst({ columns: { organizationId: true } });
      await database.db.query.assetLifecycleEvents.findFirst({ columns: { id: true } });
      await database.db.query.goodsReceipts.findFirst({ columns: { id: true } });
      await database.db.query.stockMovements.findFirst({ columns: { notes: true } });
      await redis.ping();
    }
    return true;
  } catch {
    return false;
  }
});

if (config && database && redis) {
  app.set("trust proxy", "loopback");
  app.use("/api/v1/live", liveRouter(database.db, redis, config, storage ? liveMedia(database.db, storage) : undefined));
}

const server = app.listen(port, host, () => {
  console.info(`XyricSphere API listening on ${host}:${port}`);
});

function shutdown() {
  server.close(async () => {
    await database?.pool.end();
    if (redis?.isOpen) await redis.close();
    storage?.client.destroy();
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
