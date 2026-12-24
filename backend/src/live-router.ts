import express, { type ErrorRequestHandler, type RequestHandler, type Response } from "express";
import session from "express-session";
import { RedisStore as SessionStore } from "connect-redis";
import { RedisStore as RateStore } from "rate-limit-redis";
import { rateLimit } from "express-rate-limit";
import { createClient } from "redis";
import { eq } from "drizzle-orm";
import { permissionLabels, roles, schema, type Permission } from "@xyric-sphere/db";
import { z } from "zod";
import { itemArchive, itemUpdate, liveCatalog, newCategory, newItem, newMovement } from "./live-catalog.js";
import { reportDefinitions, reportFilters, reportKey, sharedReport } from "./live-reports.js";
import { lifecycleInput, liveLifecycle } from "./live-lifecycle.js";
import { assetFilters, assetUpdate, liveAssets } from "./live-assets.js";
import { liveItemSettings } from "./live-item-settings.js";
import { employeePickerFilters, handoverFilters, liveHandovers } from "./live-handovers.js";
import { handoverInput, postHandovers, returnInput } from "./live-post-handovers.js";
import { liveProcurement, purchaseOrderFilters, purchaseRequestFilters, supplierFilters } from "./live-procurement.js";
import { goodsReceiptInput, orderCloseInput, purchaseDecision, purchaseOrderInput, purchasePosting, purchaseRequestInput, supplierArchive, supplierInput, supplierUpdate } from "./live-purchase-posting.js";
import { liveMedia, mediaReadPermission, mediaTargets, mediaTypes, mediaWritePermission } from "./live-media.js";
import type { liveSettings } from "./live-settings.js";
import { checkPassword } from "./password.js";
import { employeeArchive, employeeHistoryQuery, employeeInput, employeeListQuery, employeeMasterKind, employeeUpdate, liveEmployees, masterUpdate } from "./live-employees.js";
import { accountDirectory, Conflict, Forbidden, RecordUnavailable, sessionAccount, type Database, type SessionAccount } from "./live-access.js";
import { liveOrganization, locationRecord, namedRecord, newAccount, roleGrants } from "./live-organization.js";

declare module "express-session" {
  interface SessionData { accountId?: string }
}

type Config = NonNullable<ReturnType<typeof liveSettings>>;
declare global {
  namespace Express {
    interface Locals { account: SessionAccount }
  }
}
const mediaParent = z.object({ type: z.enum(mediaTargets), id: z.uuid() });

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
  const organization = liveOrganization(db);
  const employees = liveEmployees(db);
  const posting = postHandovers(db);
  const purchase = purchasePosting(db);
  const procurement = (response: Response) => liveProcurement(db, response.locals.account.organizationId);
  const handovers = (response: Response) => liveHandovers(db, response.locals.account.organizationId);
  const catalog = (response: Response) => liveCatalog(db, response.locals.account.organizationId);
  const itemSettings = (response: Response) => liveItemSettings(db, response.locals.account.organizationId);
  const assets = (response: Response) => liveAssets(db, response.locals.account.organizationId);
  const canManageCatalogue = allows("catalogue.write");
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
    const [account] = await accountDirectory(db).where(eq(schema.accounts.email, input.data.email));
    const valid = await checkPassword(input.data.password, account?.passwordHash);
    if (!valid || !account) { problem(response, 401, "Email or password was not recognized."); return; }
    await new Promise<void>((resolve, reject) => request.session.regenerate((error) => error ? reject(error) : resolve()));
    request.session.accountId = account.id;
    await new Promise<void>((resolve, reject) => request.session.save((error) => error ? reject(error) : resolve()));
    response.json(sessionAccount(account));
  });

  router.delete("/session", async (request, response) => {
    await new Promise<void>((resolve, reject) => request.session.destroy((error) => error ? reject(error) : resolve()));
    response.clearCookie(cookieName, cookie).status(204).end();
  });

  const access: RequestHandler = async (request, response, next) => {
    const id = request.session.accountId;
    if (!id) { problem(response, 401, "Sign in to continue."); return; }
    const [account] = await accountDirectory(db).where(eq(schema.accounts.id, id));
    if (!account) { problem(response, 401, "Sign in to continue."); return; }
    response.locals.account = sessionAccount(account);
    next();
  };

  function allows(permission: Permission | "access.manage"): RequestHandler {
    return (_request, response, next) => {
      const account = response.locals.account;
      const permitted = permission === "access.manage" ? account.role === "super_admin" : account.permissions.includes(permission);
      if (!permitted) { problem(response, 403, "This role cannot perform that action."); return; }
      next();
    };
  }

  const canReadInventory = allows("inventory.read");
  const canManageOrganization = allows("organization.manage");
  const canReadProcurement = allows("procurement.read");
  const canManageProcurement = allows("procurement.manage");
  const canReadAssignments = allows("assignment.read");
  const canPostAssignments = allows("assignment.manage");
  const canReadEmployees = allows("employee.read");
  const canManageEmployees = allows("employee.manage");
  const isAdmin = allows("access.manage");
  router.use(access);
  router.get("/session", (_request, response) => { response.json(response.locals.account); });
  router.get("/categories", canReadInventory, async (_request, response) => { response.json(await catalog(response).categories()); });
  router.post("/categories", canManageCatalogue, async (request, response) => {
    const input = newCategory.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a category name and choose a main category if needed."); return; }
    response.status(201).json(await catalog(response).addCategory(input.data, response.locals.account));
  });
  router.get("/valuation", canReadInventory, async (_request, response) => { response.json(await catalog(response).valuation()); });
  router.get("/items", canReadInventory, async (request, response) => {
    const filters = z.object({
      page: z.coerce.number().int().min(1).max(1000).default(1),
      main: z.uuid().optional(),
      sub: z.uuid().optional(),
      search: z.string().trim().max(120).optional(),
      kind: z.enum(schema.inventoryKind.enumValues).optional(),
      archived: z.enum(["true", "false"]).optional(),
      lowStock: z.enum(["true", "false"]).optional(),
    }).safeParse(request.query);
    if (!filters.success) { problem(response, 400, "Choose a valid page, search, and catalogue filter."); return; }
    response.json(await catalog(response).list(filters.data.page, filters.data.main, filters.data.sub, filters.data.search, filters.data.kind, filters.data.archived === "true", filters.data.lowStock === "true"));
  });
  router.post("/items", canManageCatalogue, async (request, response) => {
    const input = newItem.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a name, category, and tracking type. Optional cost needs a currency."); return; }
    response.status(201).json(await catalog(response).add(input.data, response.locals.account));
  });
  router.patch("/categories/:id", canManageCatalogue, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = z.object({ name: z.string().trim().min(1).max(90) }).strict().safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Enter a valid category name."); return; }
    response.json(await itemSettings(response).renameCategory(id.data, input.data.name, response.locals.account));
  });
  router.get("/items/:id", canReadInventory, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) { problem(response, 400, "Choose a valid item."); return; }
    response.json(await itemSettings(response).get(id.data));
  });
  router.patch("/items/:id", canManageCatalogue, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = itemUpdate.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Enter valid item details and a current revision."); return; }
    response.json(await itemSettings(response).update(id.data, input.data, response.locals.account));
  });
  router.patch("/items/:id/archive", canManageCatalogue, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = itemArchive.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose an item and a current revision."); return; }
    response.json(await itemSettings(response).archive(id.data, input.data, response.locals.account));
  });
  router.get("/assets", canReadInventory, async (request, response) => {
    const filters = assetFilters.safeParse(request.query);
    if (!filters.success) { problem(response, 400, "Choose valid asset filters."); return; }
    response.json(await assets(response).list(filters.data));
  });
  router.get("/assets/:id/lifecycle", canReadInventory, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const page = z.coerce.number().int().min(1).max(1000).default(1).safeParse(request.query.page);
    if (!id.success || !page.success) return problem(response, 400, "Invalid asset or page.");
    response.json(await liveLifecycle(db, response.locals.account.organizationId).list(id.data, page.data));
  });
  router.post("/assets/:id/lifecycle", canReadInventory, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = lifecycleInput.safeParse(request.body);
    if (!id.success || !input.success) return problem(response, 400, "Invalid lifecycle event.");
    const actor = response.locals.account;
    const result = await liveLifecycle(db, actor.organizationId).post(id.data, input.data, actor);
    response.status(result.replay ? 200 : 201).json(result);
  });
  router.get("/assets/:id", canReadInventory, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) { problem(response, 400, "Choose a valid asset."); return; }
    response.json(await assets(response).get(id.data));
  });
  router.patch("/assets/:id", canManageCatalogue, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = assetUpdate.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Enter valid asset details and a current revision."); return; }
    response.json(await assets(response).update(id.data, input.data, response.locals.account));
  });
  router.get("/movements", canReadInventory, async (_request, response) => { response.json(await catalog(response).history()); });
  router.post("/movements", allows("stock.post"), async (request, response) => {
    const input = newMovement.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter valid stock details. Use unique serial numbers and pair receipt cost with currency."); return; }
    const value = await catalog(response).post(input.data, response.locals.account);
    response.status(value.replayed ? 200 : 201).json(value.entry);
  });
  router.get("/audit", allows("audit.read"), async (_request, response) => { response.json(await catalog(response).events()); });
  router.get("/accounts", isAdmin, async (_request, response) => {
    response.json(await organization.listAccounts(response.locals.account.organizationId));
  });
  router.post("/accounts", isAdmin, async (request, response) => {
    const input = newAccount.safeParse(request.body);
    if (!input.success) return problem(response, 400, "Enter a name, work email, role, and password of 15 to 128 characters.");
    response.status(201).json(await organization.createAccount(response.locals.account, input.data));
  });
  router.patch("/accounts/:id/role", isAdmin, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = z.object({ role: z.enum(roles) }).strict().safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose a valid account and role."); return; }
    response.json(await organization.changeRole(response.locals.account, id.data, input.data.role));
  });

  router.get("/organization", async (_request, response) => {
    response.json(await organization.details(response.locals.account.organizationId));
  });
  router.patch("/organization", canManageOrganization, async (request, response) => {
    const input = namedRecord.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter an organization name."); return; }
    response.json(await organization.rename(response.locals.account, input.data.name));
  });
  for (const method of ["post", "patch"] as const) {
    const suffix = method === "patch" ? "/:id" : "";
    router[method]("/organization/branches" + suffix, canManageOrganization, async (request, response) => {
      const id = z.uuid().optional().safeParse(request.params.id);
      const input = namedRecord.safeParse(request.body);
      if (!id.success || !input.success) { problem(response, 400, "Enter a valid branch name."); return; }
      response.status(method === "post" ? 201 : 200).json(await organization.saveBranch(response.locals.account, input.data, id.data));
    });
    router[method]("/organization/locations" + suffix, canManageOrganization, async (request, response) => {
      const id = z.uuid().optional().safeParse(request.params.id);
      const input = locationRecord.safeParse(request.body);
      if (!id.success || !input.success) { problem(response, 400, "Enter a valid location name and branch."); return; }
      response.status(method === "post" ? 201 : 200).json(await organization.saveLocation(response.locals.account, input.data, id.data));
    });
  }
  router.get("/roles", isAdmin, async (_request, response) => {
    response.json({ roles: await organization.listRoles(response.locals.account.organizationId), permissionLabels });
  });
  router.patch("/roles/:key/permissions", isAdmin, async (request, response) => {
    const key = z.enum(roles).safeParse(request.params.key);
    const input = roleGrants.safeParse(request.body);
    if (!key.success || !input.success) {
      problem(response, 400, "Choose valid permissions. Changes require the corresponding read permissions. Handovers also require inventory access.");
      return;
    }
    response.json(await organization.changeGrants(response.locals.account, key.data, input.data.permissions));
  });

  router.get("/employee-masters", canReadEmployees, async (_request, response) => {
    response.json(await employees.lookups(response.locals.account.organizationId));
  });
  router.post("/employee-masters/:kind", canManageEmployees, async (request, response) => {
    const kind = employeeMasterKind.safeParse(request.params.kind);
    const input = namedRecord.safeParse(request.body);
    if (!kind.success || !input.success) { problem(response, 400, "Enter a department or designation name."); return; }
    response.status(201).json(await employees.saveMaster(response.locals.account, kind.data, input.data));
  });
  router.patch("/employee-masters/:kind/:id", canManageEmployees, async (request, response) => {
    const kind = employeeMasterKind.safeParse(request.params.kind);
    const id = z.uuid().safeParse(request.params.id);
    const input = masterUpdate.safeParse(request.body);
    if (!kind.success || !id.success || !input.success) { problem(response, 400, "Choose a valid department or designation and change."); return; }
    response.json(await employees.saveMaster(response.locals.account, kind.data, input.data, id.data));
  });
  router.get("/employees", canReadEmployees, async (request, response) => {
    const filters = employeeListQuery.safeParse(request.query);
    if (!filters.success) { problem(response, 400, "Choose valid employee filters and page."); return; }
    response.json(await employees.list(response.locals.account.organizationId, filters.data));
  });
  router.get("/employees/:id", canReadEmployees, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) { problem(response, 400, "Choose a valid employee."); return; }
    response.json(await employees.get(response.locals.account.organizationId, id.data));
  });
  router.get("/employees/:id/history", canReadEmployees, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const query = employeeHistoryQuery.safeParse(request.query);
    if (!id.success || !query.success) { problem(response, 400, "Choose a valid employee and history page."); return; }
    response.json(await employees.history(response.locals.account.organizationId, id.data, query.data.page));
  });
  router.post("/employees", canManageEmployees, async (request, response) => {
    const input = employeeInput.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a valid employee profile, employment date, and contact details."); return; }
    response.status(201).json(await employees.create(response.locals.account, input.data));
  });
  router.patch("/employees/:id", canManageEmployees, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = employeeUpdate.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Enter a valid employee profile and current revision."); return; }
    response.json(await employees.update(response.locals.account, id.data, input.data));
  });
  router.patch("/employees/:id/archive", canManageEmployees, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = employeeArchive.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose a valid employee and current revision."); return; }
    response.json(await employees.archive(response.locals.account, id.data, input.data));
  });

  router.get("/handovers/employees", canReadAssignments, async (request, response) => {
    const input = employeePickerFilters.safeParse(request.query);
    if (!input.success) { problem(response, 400, "Choose valid employee filters."); return; }
    response.json(await handovers(response).people(input.data));
  });
  router.get("/handovers", canReadAssignments, async (request, response) => {
    const input = handoverFilters.safeParse(request.query);
    if (!input.success) { problem(response, 400, "Choose valid handover filters."); return; }
    response.json(await handovers(response).list(input.data));
  });
  router.get("/handovers/:id", canReadAssignments, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) { problem(response, 400, "Choose a valid handover."); return; }
    response.json(await handovers(response).detail(id.data));
  });
  router.get("/clearance/:employeeId", canReadAssignments, async (request, response) => {
    const id = z.uuid().safeParse(request.params.employeeId);
    if (!id.success) { problem(response, 400, "Choose a valid employee."); return; }
    response.json(await handovers(response).clearance(id.data));
  });
  router.post("/handovers", canPostAssignments, async (request, response) => {
    const input = handoverInput.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a valid employee, posting date, and equipment lines."); return; }
    const result = await posting.handover(response.locals.account, input.data);
    response.status(result.replay ? 200 : 201).json(result);
  });
  router.post("/returns", canPostAssignments, async (request, response) => {
    const input = returnInput.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a valid handover line, return date, quantity, and condition."); return; }
    const result = await posting.returnEquipment(response.locals.account, input.data);
    response.status(result.replay ? 200 : 201).json(result);
  });


  router.get("/procurement/suppliers", canReadProcurement, async (request, response) => {
    const query = supplierFilters.safeParse(request.query);
    if (!query.success) { problem(response, 400, "Choose valid supplier filters."); return; }
    response.json(await procurement(response).suppliers(query.data));
  });
  router.post("/procurement/suppliers", canManageProcurement, async (request, response) => {
    const input = supplierInput.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter valid supplier details."); return; }
    response.status(201).json(await purchase.saveSupplier(response.locals.account, input.data));
  });
  router.patch("/procurement/suppliers/:id", canManageProcurement, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = supplierUpdate.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose valid supplier details and its current revision."); return; }
    const { revision, ...fields } = input.data;
    response.json(await purchase.saveSupplier(response.locals.account, fields, id.data, revision));
  });
  router.patch("/procurement/suppliers/:id/archive", canManageProcurement, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = supplierArchive.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose a supplier and its current revision."); return; }
    response.json(await purchase.archiveSupplier(response.locals.account, id.data, input.data));
  });
  router.get("/procurement/requests", canReadProcurement, async (request, response) => {
    const query = purchaseRequestFilters.safeParse(request.query);
    if (!query.success) { problem(response, 400, "Choose valid purchase request filters."); return; }
    response.json(await procurement(response).requests(query.data));
  });
  router.get("/procurement/requests/:id", canReadProcurement, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) { problem(response, 400, "Choose a valid purchase request."); return; }
    response.json(await procurement(response).request(id.data));
  });
  router.post("/procurement/requests", canManageProcurement, async (request, response) => {
    const input = purchaseRequestInput.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter a request date and unique items with positive quantities."); return; }
    const record = await purchase.submitRequest(response.locals.account, input.data);
    response.status(record.replay ? 200 : 201).json(record);
  });
  router.post("/procurement/requests/:id/decision", allows("procurement.approve"), async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = purchaseDecision.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose a decision and enter a reason if rejecting the request."); return; }
    response.json(await purchase.decide(response.locals.account, id.data, input.data));
  });
  router.get("/procurement/orders", canReadProcurement, async (request, response) => {
    const query = purchaseOrderFilters.safeParse(request.query);
    if (!query.success) { problem(response, 400, "Choose valid purchase order filters."); return; }
    response.json(await procurement(response).orders(query.data));
  });
  router.get("/procurement/orders/:id", canReadProcurement, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) { problem(response, 400, "Choose a valid purchase order."); return; }
    response.json(await procurement(response).order(id.data));
  });
  router.post("/procurement/orders", canManageProcurement, async (request, response) => {
    const input = purchaseOrderInput.safeParse(request.body);
    if (!input.success) { problem(response, 400, "Enter the approved request, supplier, currency, dates, and line prices."); return; }
    const record = await purchase.issueOrder(response.locals.account, input.data);
    response.status(record.replay ? 200 : 201).json(record);
  });
  router.post("/procurement/orders/:id/receipts", canReadProcurement, allows("stock.post"), async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = goodsReceiptInput.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Enter valid receipt quantities, dates, document reference and serial numbers."); return; }
    const record = await purchase.receive(response.locals.account, id.data, input.data);
    response.status(record.replay ? 200 : 201).json(record);
  });
  router.post("/procurement/orders/:id/close", canManageProcurement, async (request, response) => {
    const id = z.uuid().safeParse(request.params.id);
    const input = orderCloseInput.safeParse(request.body);
    if (!id.success || !input.success) { problem(response, 400, "Choose an order and enter a reason for closing its balance."); return; }
    response.json(await purchase.closeOrder(response.locals.account, id.data, input.data));
  });

  router.get("/reports", canReadInventory, (_request, response) => {
    const hasAssignments = response.locals.account.permissions.includes("assignment.read");
    response.json(Object.entries(reportDefinitions).filter(([, report]) => !("assignment" in report) || hasAssignments)
      .map(([key, report]) => ({ key, label: report.label, snapshot: report.snapshot })));
  });
  router.get("/reports/:report", canReadInventory, async (request, response) => {
    const kind = reportKey.safeParse(request.params.report);
    const filters = reportFilters.safeParse(request.query);
    if (!kind.success || !filters.success) return problem(response, 400, "Choose a report and a valid date or filter.");
    const actor = response.locals.account;
    const report = reportDefinitions[kind.data];
    if ("assignment" in report && !actor.permissions.includes("assignment.read")) return problem(response, 403, "This role cannot access assignment reports.");
    const result = await sharedReport(db, actor.organizationId, kind.data, filters.data, {
      procurement: actor.permissions.includes("procurement.read"), assignments: actor.permissions.includes("assignment.read"),
    });
    if (typeof result === "string") {
      response.set("Content-Disposition", "attachment; filename=xyric-" + kind.data + ".csv").type("text/csv").send(result);
    } else { response.json(result); }
  });

  router.get("/capabilities", (_request, response) => { response.json({ attachments: Boolean(media) }); });
  if (media) {
    router.get("/attachments/:type/:id", async (request, response) => {
      const target = mediaParent.safeParse(request.params);
      if (!target.success) { problem(response, 400, "Choose a valid attachment record."); return; }
      const permission = mediaReadPermission(target.data.type);
      if (!response.locals.account.permissions.includes(permission)) { problem(response, 403, "This role cannot view these attachments."); return; }
      response.json(await media.list(response.locals.account.organizationId, target.data));
    });
    router.post("/attachments/:type/:id", express.raw({ limit: "5mb", type: mediaTypes }), async (request, response) => {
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
      const permission = mediaWritePermission(target.data.type);
      if (!response.locals.account.permissions.includes(permission)) { problem(response, 403, "This role cannot add these attachments."); return; }
      const result = await media.save(target.data, {
        id: id.data, actor: response.locals.account, filename, mimeType, body: request.body,
      });
      response.status(result.replayed ? 200 : 201).json(result.record);
    });
    router.get("/attachment-file/:id", async (request, response) => {
      const key = z.uuid().safeParse(request.params.id);
      const account = response.locals.account;
      const file = key.success ? await media.read(account.organizationId, key.data, account.permissions) : undefined;
      if (!file) { problem(response, 404, "This attachment is unavailable."); return; }
      const disposition = file.media.mimeType === "application/pdf" ? "attachment" : "inline";
      response.set("X-Content-Type-Options", "nosniff").set("Content-Security-Policy", "default-src 'none'; sandbox")
        .set("Content-Disposition", disposition + "; filename*=UTF-8''" + encodeURIComponent(file.media.filename).replace(/['()*]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase()))
        .type(file.media.mimeType).send(file.bytes);
    });
  }

  const onError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) { next(error); return; }
    if (error instanceof Forbidden) { problem(response, 403, error.message); return; }
    if (error instanceof RecordUnavailable) { problem(response, 404, error.message); return; }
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
