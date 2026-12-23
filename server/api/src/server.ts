import { connectDatabase } from "@xyric-sphere/db";
import { createApp } from "./app.js";

const url = process.env.DATABASE_URL;
const database = url ? connectDatabase(url) : undefined;
const port = Number(process.env.API_PORT ?? 4100);
const host = process.env.API_HOST ?? "127.0.0.1";

const app = createApp(async () => {
  if (!database) return false;

  try {
    await database.db.query.inventoryItems.findFirst({ columns: { id: true } });
    return true;
  } catch {
    return false;
  }
});

const server = app.listen(port, host, () => {
  console.info(`XyricSphere API listening on ${host}:${port}`);
});

function shutdown() {
  server.close(async () => {
    await database?.pool.end();
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
