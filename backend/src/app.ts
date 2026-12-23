import express from "express";

export function createApp(isDatabaseReady: () => Promise<boolean>) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/v1/health/live", (_request, response) => {
    response.set("Cache-Control", "no-store").json({ status: "ok" });
  });

  app.get("/api/v1/health/ready", async (_request, response) => {
    response.set("Cache-Control", "no-store");
    const ready = await isDatabaseReady();
    if (!ready) {
      response.status(503).json({ status: "unavailable" });
      return;
    }
    response.json({ status: "ready" });
  });

  return app;
}
