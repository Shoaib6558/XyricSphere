import express, { type ErrorRequestHandler, type RequestHandler, type Response } from "express";
import session from "express-session";
import { RedisStore as SessionStore } from "connect-redis";
import { RedisStore as RateStore } from "rate-limit-redis";
import { rateLimit } from "express-rate-limit";
import { createClient } from "redis";
import { asc, eq } from "drizzle-orm";
import { connectDatabase, schema } from "@xyric-sphere/db";
import { z } from "zod";
import { accountView, Conflict, liveCatalog, newCategory, newItem, newMovement, roles } from "./live-catalog.js";
import { liveMedia, mediaTypes } from "./live-media.js";
import type { liveSettings } from "./live-settings.js";
import { checkPassword } from "./password.js";

declare module "express-session" {
  interface SessionData { accountId?: string }
}

type Config = NonNullable<ReturnType<typeof liveSettings>>;
type Database = ReturnType<typeof connectDatabase>["db"];
type Role = typeof roles[number];
const mediaParent = z.object({ type: z.enum(["item", "movement"]), id: z.uuid() });

function problem(response: Response, status: number, title: string) {
  response.status(status).type("application/problem+json").json({ status, title });
}

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
}).strict();

export function createLiveRedis(url: string) {
  return createClient({ url, socket: { connectTimeout: 3000, reconnectStrategy: false } });
}

export function liveRouter(db: Database, redis: ReturnType<typeof createLiveRedis>, config: Config, media?: ReturnType<typeof liveMedia>) {
  const router = express.Router();
  const catalog = liveCatalog(db);
  const cookieName = config.secure ? "__Host-xyric.sid" : "xyric.sid";
  const cookie = { httpOnly: true, secure: config.secure, sameSite: "lax" as const, path: "/" };

  router.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      if (request.get("origin") !== config.origin) {
        problem(response, 403, "Request origin is not permitted.");
        return;
      }
      const binaryUpload = request.method === "POST" && request.path.startsWith("/attachments/") && request.is(mediaTypes);
      if (!binaryUpload && !request.is("application/json")) {
        problem(response, 415, "Use an application/json request.");
        return;
      }
    }
    next();
  });
  router.use(express.json({ limit: "16kb" }));
  router.use(session({
    name: cookieName,
    secret: config.secret,
    store: new SessionStore({ client: redis, prefix: "xyric:session:" }),
    resave: false,
    saveUninitialized: false,
    cookie: { ...cookie, maxAge: 8 * 60 * 60 * 1000 },
  }));

  const limiter = rateLimit({
    limit: 8, windowMs: 10 * 60 * 1000, standardHeaders: "draft-8", legacyHeaders: false,
    store: new RateStore({ sendCommand: (...args) => redis.sendCommand(args), prefix: "xyric:login:" }),
    handler: (_request, response) => problem(response, 429, "Too many sign-in attempts. Try again later."),
  });

  router.post("/session", limiter, async (request, response) => {
    const input = credentials.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a valid email and password."); return; }
    const [account] = await db.select({ ...accountView, passwordHash: schema.accounts.passwordHash })
      .from(schema.accounts).where(eq(schema.accounts.email, input.data.email));
    const valid = await checkPassword(input.data.password, account?.passwordHash);
    if (!valid || !account) { problem(response, 401, "Email or password was not recognized."); return; }
    await new Promise<void>((resolve, reject) => request.session.regenerate((error) => error ? reject(error) : resolve()));
    request.session.accountId = account.id;
    await new Promise<void>((resolve, reject) => request.session.save((error) => error ? reject(error) : resolve()));
    const { passwordHash: _passwordHash, ...publicAccount } = account;
    response.json(publicAccount);
  });

  router.delete("/session", async (request, response) => {
    await new Promise<void>((resolve, reject) => request.session.destroy((error) => error ? reject(error) : resolve()));
    response.clearCookie(cookieName, cookie).status(204).end();
  });

  const access: RequestHandler = async (request, response, next) => {
    const id = request.session.accountId;
    if (!id) { problem(response, 401, "Sign in to continue."); return; }
    const [account] = await db.select(accountView).from(schema.accounts).where(eq(schema.accounts.id, id));
    if (!account) { problem(response, 401, "Sign in to continue."); return; }
    response.locals.account = account;
    next();
  };

  function allows(...allowed: Role[]): RequestHandler {
    return (_request, response, next) => {
      if (!allowed.includes(response.locals.account.role)) { problem(response, 403, "This role cannot perform that action."); return; }
      next();
    };
  }

  const canManageStock = allows("super_admin", "inventory_manager");
  const isAdmin = allows("super_admin");
  router.use(access);
  router.get("/session", (_request, response) => { response.json(response.locals.account); });
  router.get("/categories", async (_request, response) => { response.json(await catalog.categories()); });
  router.post("/categories", canManageStock, async (request, response) => {
    const input = newCategory.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a category name and choose a main category if needed."); return; }
    response.status(201).json(await catalog.addCategory(input.data, response.locals.account.id));
  });
  router.get("/valuation", async (_request, response) => { response.json(await catalog.valuation()); });
  router.get("/items", async (request, response) => {
    const filters = z.object({
      page: z.coerce.number().int().min(1).max(1000).default(1),
      main: z.uuid().optional(),
      sub: z.uuid().optional(),
      search: z.string().trim().max(120).optional(),
      kind: z.enum(schema.inventoryKind.enumValues).optional(),
    }).safeParse(request.query);
    if (!filters.success) { problem(response, 400, "Choose a valid page, search, and catalogue filter."); return; }
    response.json(await catalog.list(filters.data.page, filters.data.main, filters.data.sub, filters.data.search, filters.data.kind));
  });
  router.post("/items", canManageStock, async (request, response) => {
    const input = newItem.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a name, category, and tracking type. Optional cost needs a currency."); return; }
    response.status(201).json(await catalog.add(input.data, response.locals.account.id));
  });
  router.get("/movements", async (_request, response) => { response.json(await catalog.history()); });
  router.post("/movements", canManageStock, async (request, response) => {
    const input = newMovement.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter an item, quantity, date, and reference. Optional receipt cost needs a currency."); return; }
    const value = await catalog.post(input.data, response.locals.account.id);
    response.status(value.replayed ? 200 : 201).json(value.entry);
  });
  router.get("/audit", isAdmin, async (_request, response) => { response.json(await catalog.events()); });
  router.get("/accounts", isAdmin, async (_request, response) => {
    response.json(await db.select(accountView).from(schema.accounts).orderBy(asc(schema.accounts.displayName)).limit(100));
  });
  router.patch("/accounts/:id/role", isAdmin, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = z.object({ role: z.enum(roles) }).strict().safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose a valid account and role."); return; }
    response.json(await catalog.changeRole(response.locals.account.id, id.data, input.data.role));
  });

  router.get("/capabilities", (_request, response) => { response.json({ attachments: Boolean(media) }); });
  if (media) {
    router.get("/attachments/:type/:id", async (request, response) => {
      const target = mediaParent.safeParse(request.params);
      if (!target.success) { problem(response, 400, "Choose a valid attachment record."); return; }
      response.json(await media.list(target.data));
    });
    router.post("/attachments/:type/:id", canManageStock, express.raw({ limit: "5mb", type: mediaTypes }), async (request, response) => {
      const target = mediaParent.safeParse(request.params);
      const id = z.uuid().safeParse(request.get("x-attachment-id"));
      const mimeType = request.get("content-type")?.split(";")[0];
      let filename = "";
      try { filename = decodeURIComponent(request.get("x-filename") ?? "").trim(); } catch { /* Invalid encoding. */ }
      if (!target.success || !id.success || !mimeType || !Buffer.isBuffer(request.body) || !request.body.length
        || !filename || filename.length > 160 || /[\\/\u0000-\u001f\u007f]/.test(filename)) {
        problem(response, 400, "Choose a valid attachment with a filename.");
        return;
      }
      const result = await media.save(target.data, {
        id: id.data, actorId: response.locals.account.id, filename, mimeType, body: request.body,
      });
      response.status(result.replayed ? 200 : 201).json(result.record);
    });
    router.get("/attachment-file/:id", async (request, response) => {
      const key = z.uuid().safeParse(request.params.id);
      const file = key.success ? await media.read(key.data) : undefined;
      if (!file) { problem(response, 404, "This attachment is unavailable."); return; }
      const disposition = file.media.mimeType === "application/pdf" ? "attachment" : "inline";
      response.set("X-Content-Type-Options", "nosniff").set("Content-Security-Policy", "default-src 'none'; sandbox")
        .set("Content-Disposition", disposition + "; filename*=UTF-8''" + encodeURIComponent(file.media.filename).replace(/['()*]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase()))
        .type(file.media.mimeType).send(file.bytes);
    });
  }

  const onError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) { next(error); return; }
    if (error instanceof Conflict) { problem(response, 409, error.message); return; }
    const type = error && typeof error === "object" && "type" in error ? error.type : "";
    if (type === "entity.too.large") { problem(response, 413, "Request body is too large."); return; }
    if (type === "entity.parse.failed") { problem(response, 400, "Request body must be valid JSON."); return; }
    console.error("Shared workspace request failed.");
    problem(response, 503, "The shared workspace is temporarily unavailable.");
  };
  router.use(onError);
  return router;
}
