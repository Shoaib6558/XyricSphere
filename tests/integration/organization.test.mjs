import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { connectDatabase, defaultOrganizationId, defaultRoles } from "@xyric-sphere/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createApp } from "../../backend/dist/app.js";
import { createLiveRedis, liveRouter } from "../../backend/dist/live-router.js";
import { liveMedia } from "../../backend/dist/live-media.js";
import { createPasswordHash } from "../../backend/dist/password.js";

const migrationsFolder = "database/migrations";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFv0AAAAASUVORK5CYII=", "base64");

async function migrateThrough(db, count) {
  const folder = await mkdtemp(join(tmpdir(), "xyric-phase1-migrations-"));
  try {
    await mkdir(join(folder, "meta"));
    const journal = JSON.parse(await readFile(join(migrationsFolder, "meta/_journal.json"), "utf8"));
    journal.entries = journal.entries.slice(0, count);
    await writeFile(join(folder, "meta/_journal.json"), JSON.stringify(journal));
    for (const { tag } of journal.entries) await copyFile(join(migrationsFolder, tag + ".sql"), join(folder, tag + ".sql"));
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

function fixtureObjectStorage() {
  const objects = new Map();
  return {
    bucket: "test",
    client: {
      async send({ constructor: { name }, input }) {
        if (name === "PutObjectCommand") { objects.set(input.Key, input.Body); return; }
        if (name === "DeleteObjectCommand") { objects.delete(input.Key); return; }
        assert.equal(name, "GetObjectCommand");
        const bytes = objects.get(input.Key);
        assert.ok(bytes, "Object lookup must use an existing fixture key.");
        return { ContentLength: bytes.length, Body: { transformToByteArray: () => bytes } };
      },
    },
  };
}

test("Phase 1 upgrade preserves records and the API isolates organization data and permissions", { timeout: 90_000 }, async (context) => {
  const databaseUrl = process.env.XYRIC_TEST_DATABASE_URL;
  const redisUrl = process.env.XYRIC_TEST_REDIS_URL;
  assert.ok(databaseUrl && redisUrl, "Provide disposable PostgreSQL and Redis services through XYRIC_TEST_DATABASE_URL and XYRIC_TEST_REDIS_URL.");
  assert.match(new URL(databaseUrl).pathname, /^\/xyric_sphere_test(?:_[a-z0-9]+)?$/, "Use a dedicated, empty test database.");
  const { db, pool } = connectDatabase(databaseUrl);
  context.after(() => pool.end());
  const { rows: [initial] } = await pool.query("select to_regclass('public.accounts') as accounts");
  assert.equal(initial.accounts, null, "The test database must be empty.");
  await migrateThrough(db, 4);
  const secret = randomUUID() + randomUUID();
  const hash = await createPasswordHash(secret);
  const admin = randomUUID();
  const viewer = randomUUID();
  const oldCategory = randomUUID();
  const oldItem = randomUUID();
  const oldMovement = randomUUID();
  const oldAudit = randomUUID();
  const oldAttachment = randomUUID();
  await pool.query("insert into accounts (id,email,\"displayName\",\"passwordHash\",role) values ($1,$2,'Legacy Admin',$5,'super_admin'),($3,$4,'Legacy Viewer',$5,'viewer')",
    [admin, "admin@legacy.example.test", viewer, "viewer@legacy.example.test", hash]);
  await pool.query("insert into inventory_categories (id,name) values ($1,'Legacy unique category')", [oldCategory]);
  await pool.query("insert into inventory_items (id,code,name,\"categoryId\",kind) values ($1,'ITM-950','Legacy inventory',$2,'consumable')", [oldItem, oldCategory]);
  await pool.query("insert into stock_movements (id,\"idempotencyKey\",\"itemId\",kind,quantity,\"postingDate\",reference,\"actorId\") values ($1,$2,$3,'receipt',7,'2026-01-01','legacy receipt',$4)",
    [oldMovement, randomUUID(), oldItem, admin]);
  await pool.query("insert into audit_events (id,\"actorId\",action,\"subjectId\") values ($1,$2,'legacy.audit',$3)", [oldAudit, admin, oldItem]);
  await pool.query("insert into media_attachments (id,\"itemId\",\"actorId\",\"objectKey\",filename,\"mimeType\",bytes,checksum) values ($1,$2,$3,'legacy-fixture','old.png','image/png',5,'legacy checksum')",
    [oldAttachment, oldItem, admin]);
  await migrateThrough(db, 5);
  await pool.query("update organization_roles set permissions = array_append(permissions, 'audit.read') where \"organizationId\" = $1 and key = 'hr_officer'", [defaultOrganizationId]);
  await migrateThrough(db, 6);
  const pooledItem = randomUUID();
  await pool.query("insert into inventory_items (id,\"organizationId\",code,name,\"categoryId\",kind) values ($1,$2,'ITM-951','Existing pooled equipment',$3,'fixed_asset')",
    [pooledItem, defaultOrganizationId, oldCategory]);
  await pool.query("insert into stock_movements (\"organizationId\",\"idempotencyKey\",\"itemId\",kind,quantity,\"postingDate\",reference,\"actorId\") values ($1,$2,$3,'receipt',2,'2026-01-01','Legacy pooled receipt',$4)",
    [defaultOrganizationId, randomUUID(), pooledItem, admin]);
  await migrateThrough(db, 7);
  await pool.query("update organization_roles set permissions = array['inventory.read'] where \"organizationId\" = $1 and key = 'hr_manager'", [defaultOrganizationId]);
  await migrateThrough(db, 8);
  await migrateThrough(db, 9);
  await migrate(db, { migrationsFolder });
  await migrate(db, { migrationsFolder });

  const scoped = await pool.query("select \"organizationId\", quantity from stock_movements where id = $1", [oldMovement]);
  assert.deepEqual(scoped.rows, [{ organizationId: defaultOrganizationId, quantity: 7 }]);
  const history = await pool.query("select action,\"organizationId\" from audit_events where id = $1", [oldAudit]);
  assert.deepEqual(history.rows, [{ action: "legacy.audit", organizationId: defaultOrganizationId }]);
  await assert.rejects(pool.query("update stock_movements set quantity = 9 where id = $1", [oldMovement]), /append-only/);
  const backfilled = await pool.query("select key, permissions from organization_roles where \"organizationId\" = $1", [defaultOrganizationId]);
  assert.deepEqual(Object.fromEntries(backfilled.rows.map((role) => [role.key, role.permissions])),
    Object.fromEntries(Object.entries(defaultRoles).map(([key, role]) => [key, key === "hr_officer"
      ? ["inventory.read", "audit.read", "employee.read", "employee.manage", "assignment.read", "assignment.manage"]
      : key === "hr_manager" ? ["inventory.read"] : role.permissions])));

  const newEmail = "admin@second.example.test";
  execFileSync(process.execPath, ["backend/dist/provision-account.js"], {
    env: {
      ...process.env, DATABASE_URL: databaseUrl, XYRIC_ACCOUNT_EMAIL: newEmail, XYRIC_ACCOUNT_NAME: "Second Admin",
      XYRIC_ACCOUNT_PASSWORD: secret, XYRIC_ACCOUNT_ROLE: "super_admin", XYRIC_NEW_ORGANIZATION_NAME: "Second Test Organization",
    },
  });

  const redis = createLiveRedis(redisUrl);
  await redis.connect();
  context.after(() => redis.close());
  const app = createApp(async () => true);
  const server = app.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  app.use("/api/v1/live", liveRouter(db, redis, { secret, origin, secure: false }, liveMedia(db, fixtureObjectStorage())));

  async function send(path, expected, { cookie, method = "GET", body, headers = {} } = {}) {
    const binary = Buffer.isBuffer(body);
    const response = await fetch(origin + "/api/v1/live" + path, {
      method, signal: AbortSignal.timeout(10_000),
      headers: { origin, ...(cookie ? { cookie } : {}), ...(body && !binary ? { "Content-Type": "application/json" } : {}), ...headers },
      ...(body ? { body: binary ? body : JSON.stringify(body) } : {}),
    });
    assert.equal(response.status, expected, method + " " + path + " returned " + response.status + " expected " + expected);
    return response;
  }

  async function login(email) {
    const response = await send("/session", 200, { method: "POST", body: { email, password: secret } });
    const session = await response.json();
    const header = response.headers.getSetCookie()[0];
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Lax/i);
    assert.equal("passwordHash" in session, false);
    return { cookie: header.split(";")[0], session };
  }

  const first = await login("admin@legacy.example.test");
  const second = await login(newEmail);
  const readOnly = await login("viewer@legacy.example.test");
  const request = (who, path, status = 200, method = "GET", body) => send(path, status, { cookie: who.cookie, method, body });
  assert.equal(first.session.organizationId, defaultOrganizationId);
  assert.notEqual(first.session.organizationId, second.session.organizationId);
  assert.equal(second.session.organizationName, "Second Test Organization");
  await send("/organization", 401);
  await send("/organization", 403, { cookie: first.cookie, method: "PATCH", body: { name: "Rejected" }, headers: { origin: "http://127.0.0.1:1" } });

  const change = (who, path, status, body) => request(who, path, status, "PATCH", body);
  const create = async (who, path, body, status = 201) => (await request(who, path, status, "POST", body)).json();
  const list = async (who, path) => (await request(who, path)).json();

  await change(first, "/organization", 200, { name: "Legacy Organization" });
  await change(first, "/organization", 400, { name: "Rejected", organizationId: second.session.organizationId });
  await change(readOnly, "/organization", 403, { name: "Rejected" });
  const branch = await create(first, "/organization/branches", { name: "Head Office" });
  const secondBranch = await create(second, "/organization/branches", { name: "Head Office" });
  assert.equal(branch.code, "BR-001");
  assert.equal(secondBranch.code, "BR-001");
  await create(first, "/organization/branches", { name: "head office" }, 409);
  const location = await create(first, "/organization/locations", { branchId: branch.id, name: "Store Room" });
  assert.equal(location.code, "LOC-001");
  await change(first, "/organization/branches/" + branch.id, 200, { name: "Main Office" });
  await change(first, "/organization/locations/" + location.id, 200, { name: "Records Room", branchId: branch.id });
  await create(second, "/organization/locations", { branchId: branch.id, name: "Rejected" }, 409);
  await change(second, "/organization/branches/" + branch.id, 409, { name: "Rejected" });
  const firstDetails = await list(first, "/organization");
  assert.equal(firstDetails.name, "Legacy Organization");
  assert.equal(firstDetails.branches[0].name, "Main Office");
  assert.equal(firstDetails.locations[0].name, "Records Room");
  assert.equal((await list(second, "/organization")).locations.length, 0);
  assert.equal((await list(second, "/accounts")).length, 1);
  const newUser = { displayName: "Test workspace user", email: "Create.User@example.test", role: "viewer", password: secret };
  await send("/accounts", 401, { method: "POST", body: newUser });
  await create(readOnly, "/accounts", newUser, 403);
  await create(first, "/accounts", { ...newUser, organizationId: second.session.organizationId }, 400);
  await create(first, "/accounts", { ...newUser, password: "short" }, 400);
  const createdUser = await create(first, "/accounts", newUser);
  assert.equal(createdUser.email, newUser.email.toLowerCase());
  assert.equal(createdUser.organizationId, first.session.organizationId);
  assert.equal("passwordHash" in createdUser || "password" in createdUser, false);
  await create(second, "/accounts", { ...newUser, email: createdUser.email }, 409);
  assert.equal((await list(second, "/accounts")).length, 1);
  assert.ok((await list(first, "/audit")).some((event) => event.action === "account.provisioned" && event.subjectId === createdUser.id));
  const added = await login(createdUser.email);
  assert.equal(added.session.role, "viewer");
  await request(added, "/accounts", 403);
  await request(added, "/session", 204, "DELETE", {});
  await change(second, "/accounts/" + viewer + "/role", 409, { role: "inventory_manager" });
  await change(first, "/accounts/" + admin + "/role", 409, { role: "viewer" });
  await change(first, "/accounts/" + viewer + "/role", 200, { role: "hr_officer" });
  assert.equal((await list(readOnly, "/session")).role, "hr_officer");
  await change(first, "/accounts/" + viewer + "/role", 200, { role: "viewer" });
  await change(first, "/roles/super_admin/permissions", 409, { permissions: [] });

  const roles = await list(first, "/roles");
  assert.equal(roles.roles.length, 8);
  await request(readOnly, "/roles", 403);
  await change(first, "/roles/viewer/permissions", 400, { permissions: ["stock.post"] });
  await change(first, "/roles/viewer/permissions", 200, { permissions: ["inventory.read", "catalogue.write"] });
  assert.deepEqual((await list(readOnly, "/session")).permissions, ["inventory.read", "catalogue.write"]);
  await create(readOnly, "/categories", { name: "Viewer allowed while grant is active" });
  await change(first, "/roles/viewer/permissions", 200, { permissions: [] });
  await request(readOnly, "/categories", 403);
  await create(readOnly, "/categories", { name: "Rejected after revocation" }, 403);
  assert.deepEqual((await list(second, "/roles")).roles.find((role) => role.key === "viewer").permissions, ["inventory.read"]);

  const legacyCatalogue = await list(first, "/items?search=Legacy");
  assert.equal(legacyCatalogue.rows[0].available, 7);
  assert.equal((await list(second, "/items")).rows.length, 0);
  assert.equal((await list(second, "/valuation")).length, 0);
  assert.equal((await list(second, "/movements")).length, 0);
  await create(second, "/categories", { name: "Rejected", parentId: oldCategory }, 409);
  await create(second, "/items", { name: "Rejected", categoryId: oldCategory, kind: "consumable" }, 409);
  const secondCategory = await create(second, "/categories", { name: "Legacy unique category" });
  const secondItem = await create(second, "/items", { name: "Second item", categoryId: secondCategory.id, kind: "consumable" });
  assert.equal(secondItem.code, "ITM-001");
  const stockBody = { idempotencyKey: randomUUID(), itemId: oldItem, kind: "receipt", quantity: 3, postingDate: "2026-01-02", reference: "Scoped test receipt" };
  await create(second, "/movements", stockBody, 409);
  await create(first, "/movements", { ...stockBody, notes: "a".repeat(1001) }, 400);
  const movement = await create(first, "/movements", { ...stockBody, notes: "  Checked by receiving  " });
  assert.equal((await list(first, "/movements")).find((row) => row.id === movement.id).notes, "Checked by receiving");
  await create(first, "/movements", { ...stockBody, notes: "Changed" }, 409);
  assert.equal((await create(first, "/movements", { ...stockBody, notes: "Checked by receiving" }, 200)).id, movement.id);
  await create(second, "/movements", { ...stockBody, itemId: secondItem.id });
  assert.equal((await list(second, "/movements"))[0].notes, null);
  assert.equal((await list(first, "/items?search=Legacy")).rows[0].available, 10);
  assert.equal((await list(second, "/items")).rows[0].available, 3);

  assert.equal((await list(first, "/attachments/item/" + oldItem))[0].id, oldAttachment);
  assert.deepEqual(await list(second, "/attachments/item/" + oldItem), []);
  await request(second, "/attachment-file/" + oldAttachment, 404);
  const attachmentId = randomUUID();
  const headers = { "Content-Type": "image/png", "X-Attachment-Id": attachmentId, "X-Filename": "fixture.png" };
  await send("/attachments/item/" + oldItem, 409, { cookie: second.cookie, method: "POST", headers, body: png });
  await send("/attachments/item/" + oldItem, 201, { cookie: first.cookie, method: "POST", headers, body: png });
  const attachmentFile = await request(first, "/attachment-file/" + attachmentId);
  assert.deepEqual(Buffer.from(await attachmentFile.arrayBuffer()), png);
  await request(second, "/attachment-file/" + attachmentId, 404);
  assert.ok((await list(first, "/audit")).some((event) => event.action === "permissions.updated.viewer"));
  assert.ok(!(await list(second, "/audit")).some((event) => event.action === "permissions.updated.viewer"));

  await assert.rejects(pool.query("insert into locations (\"organizationId\",\"branchId\",code,name) values ($1,$2,'LOC-999','Cross scope')",
    [second.session.organizationId, branch.id]), { code: "23503" });

  await context.test("the employee directory keeps scoped master records and immutable employment history", async () => {
    await send("/employees", 401);
    await request(readOnly, "/employees", 403);
    await change(first, "/roles/viewer/permissions", 400, { permissions: ["employee.manage"] });
    await change(first, "/roles/viewer/permissions", 200, { permissions: ["employee.read"] });

    const department = await create(first, "/employee-masters/departments", { name: "Operations" });
    const secondDepartment = await create(second, "/employee-masters/departments", { name: "Operations" });
    const designation = await create(first, "/employee-masters/designations", { name: "Coordinator" });
    assert.equal(department.code, "DEPT-001");
    assert.equal(secondDepartment.code, "DEPT-001");
    assert.equal(designation.code, "DSG-001");
    await create(first, "/employee-masters/departments", { name: "operations" }, 409);
    await change(second, "/employee-masters/departments/" + department.id, 404, { name: "Rejected" });
    const profile = {
      name: "Sam Test Employee", departmentId: department.id, designationId: designation.id,
      locationId: location.id, joiningDate: "2025-02-01", status: "active",
      email: "employee@example.test", phone: "+1 555 0100",
    };
    await create(readOnly, "/employees", profile, 403);
    await create(second, "/employees", profile, 409);
    await create(first, "/employees", { ...profile, departmentId: secondDepartment.id }, 409);
    await create(first, "/employees", { ...profile, joiningDate: "2025-02-30" }, 400);
    const employee = await create(first, "/employees", profile);
    assert.equal(employee.code, "EMP-001");
    assert.equal(employee.revision, 1);
    assert.equal(employee.location, "Records Room");
    await create(first, "/employees", { ...profile, email: "EMPLOYEE@EXAMPLE.TEST" }, 409);
    const everyone = await list(readOnly, "/employees?search=Sam+EMP-001&status=active");
    assert.equal(everyone.rows[0].id, employee.id);
    assert.equal("email" in everyone.rows[0], false);
    assert.equal((await list(readOnly, "/employees/" + employee.id)).email, profile.email);
    assert.equal((await list(second, "/employees")).rows.length, 0);
    await request(second, "/employees/" + employee.id, 404);
    await request(second, "/employees/" + employee.id + "/history", 404);
    await change(second, "/employees/" + employee.id, 404, { ...profile, revision: 1 });

    await change(first, "/employee-masters/departments/" + department.id, 409, { archived: true });
    await change(first, "/employee-masters/departments/" + department.id, 200, { name: "Office Operations" });
    const path = "/employees/" + employee.id;
    const updated = await (await change(first, path, 200, { ...profile, revision: 1, status: "on_leave" })).json();
    assert.equal(updated.revision, 2);
    await change(first, path, 409, { ...profile, revision: 1, status: "terminated" });
    const history = await list(readOnly, path + "/history");
    assert.deepEqual(history.rows.map((event) => event.snapshot.department), ["Office Operations", "Operations"]);
    assert.deepEqual(history.rows[0].changedFields, ["status"]);
    assert.equal(JSON.stringify(history).includes(profile.email), false);
    await assert.rejects(pool.query("delete from employee_history where \"employeeId\" = $1", [employee.id]), /append-only/);

    await change(first, path + "/archive", 200, { archived: true, revision: 2 });
    assert.equal((await list(first, "/employees")).rows.length, 0);
    assert.equal((await list(first, "/employees?archived=true")).rows[0].code, "EMP-001");
    await change(first, "/employee-masters/departments/" + department.id, 200, { archived: true });
    await change(first, path + "/archive", 409, { archived: false, revision: 3 });
    await change(first, "/employee-masters/departments/" + department.id, 200, { archived: false });
    await change(first, path + "/archive", 200, { archived: false, revision: 3 });
    const restored = await list(first, path);
    assert.equal(restored.code, "EMP-001");
    assert.equal(restored.status, "on_leave");
    assert.deepEqual((await list(first, path + "/history")).rows.map((event) => event.action), ["restored", "archived", "updated", "created"]);
    await change(first, "/roles/viewer/permissions", 200, { permissions: [] });
    await request(readOnly, path, 403);
  });


  await context.test("serialized receipts reconcile to the ledger and keep asset media within the organization", async () => {
    const existing = await list(first, "/items/" + pooledItem);
    assert.equal(existing.serialized, false);
    assert.equal(existing.available, 2);
    await change(first, "/items/" + pooledItem, 409, {
      name: existing.name, categoryId: oldCategory, kind: "fixed_asset", serialized: true, revision: existing.revision,
    });
    const data = {
      categoryId: oldCategory, name: "Portable test equipment", kind: "fixed_asset", serialized: true,
      description: "Fixture", brand: "Example", model: "V1", sku: "PART-100", unit: "Each", minimumStock: 2, locationId: location.id,
    };
    await create(readOnly, "/items", data, 403);
    await create(first, "/items", { ...data, kind: "consumable" }, 400);
    const item = await create(first, "/items", data);
    const partnerItem = await create(second, "/items", { ...data, categoryId: secondCategory.id, locationId: null });
    await request(second, "/items/" + item.id, 404);
    const renamed = await (await change(first, "/categories/" + oldCategory, 200, { name: "Legacy unique category renamed" })).json();
    assert.equal(renamed.id, oldCategory);
    await change(second, "/categories/" + oldCategory, 404, { name: "Rejected" });

    const updated = await (await change(first, "/items/" + item.id, 200, { ...data, revision: item.revision, model: "V2" })).json();
    assert.equal(updated.code, item.code);
    assert.equal((await list(first, "/items?search=PART-100")).rows[0].id, item.id);
    await change(first, "/items/" + item.id, 409, { ...data, revision: item.revision });
    await change(first, "/items/" + item.id + "/archive", 200, { revision: updated.revision, archived: true });
    assert.equal((await list(first, "/items?archived=true")).rows[0].id, item.id);
    assert.equal((await list(first, "/items?search=PART-100")).rows.length, 0);
    const serialized = {
      idempotencyKey: randomUUID(), itemId: item.id, kind: "receipt", quantity: 2, postingDate: "2026-01-02",
      reference: "Serialized fixture", supplierReference: "Supplier document 2", warrantyUntil: "2027-01-02",
    };
    await create(first, "/movements", { ...serialized, serialNumbers: ["SER-001", "SER-002"] }, 409);
    await change(first, "/items/" + item.id + "/archive", 200, { revision: updated.revision + 1, archived: false });
    await create(first, "/movements", serialized, 409);
    await create(first, "/movements", { ...serialized, serialNumbers: ["SER-001"] }, 409);
    await create(first, "/movements", { ...serialized, serialNumbers: ["SER-001", "ser-001"] }, 400);
    const receipt = await create(first, "/movements", { ...serialized, serialNumbers: ["SER-001", "SER-002"] });
    const replay = await create(first, "/movements", { ...serialized, serialNumbers: ["ser-002", "ser-001"] }, 200);
    assert.equal(replay.id, receipt.id);
    await create(first, "/movements", { ...serialized, serialNumbers: ["SER-001", "SER-X"] }, 409);
    const duplicate = { ...serialized, idempotencyKey: randomUUID(), reference: "Reject duplicate", serialNumbers: ["ser-001", "SER-X"] };
    await create(first, "/movements", duplicate, 409);
    const [firstAsset, nextAsset] = (await list(first, "/assets?itemId=" + item.id)).rows;
    assert.equal(firstAsset.code, "AST-001");
    assert.equal(nextAsset.serialNumber, "SER-002");
    assert.equal(firstAsset.location, "Records Room");
    assert.equal(firstAsset.warrantyUntil, "2027-01-02");
    assert.equal((await list(first, "/items/" + item.id)).available, 2);
    assert.equal((await list(first, "/movements")).filter((row) => row.reference === duplicate.reference).length, 0);
    assert.equal((await list(first, "/assets?search=ser-001")).rows.length, 1);
    await change(first, "/items/" + item.id + "/archive", 409, { revision: updated.revision + 2, archived: true });
    await create(first, "/movements", { ...serialized, idempotencyKey: randomUUID(), itemId: oldItem, serialNumbers: ["New-A", "New-B"] }, 409);
    await create(second, "/movements", { ...serialized, itemId: partnerItem.id, serialNumbers: ["SER-001", "SER-002"] });
    assert.equal((await list(second, "/assets")).rows[0].code, "AST-001");
    await request(second, "/assets/" + firstAsset.id, 404);
    await change(second, "/assets/" + firstAsset.id, 404, { revision: 1, warrantyUntil: null, notes: "Denied" });
    await change(first, "/assets/" + firstAsset.id, 200, { revision: 1, warrantyUntil: "2028-01-02", notes: "Supporting details" });
    await change(first, "/assets/" + firstAsset.id, 409, { revision: 1, warrantyUntil: null, notes: null });
    const detail = await list(first, "/assets/" + firstAsset.id);
    assert.equal(detail.notes, "Supporting details");
    assert.deepEqual(detail.history.map((event) => event.action), ["asset.updated", "asset.registered"]);

    const race = await Promise.all(["SER-RACE", "ser-race"].map((serial) =>
      fetch(origin + "/api/v1/live/movements", {
        method: "POST", headers: { origin, cookie: first.cookie, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ ...serialized, idempotencyKey: randomUUID(), quantity: 1, serialNumbers: [serial] }),
      })));
    assert.deepEqual(race.map((result) => result.status).sort(), [201, 409]);
    const raceAssets = (await list(first, "/assets?search=ser-race")).rows;
    assert.equal(raceAssets.length, 1);
    assert.equal(raceAssets[0].code, "AST-003");
    assert.equal((await list(first, "/items/" + item.id)).available, 3);

    for (const target of ["movement/" + receipt.id, "asset/" + firstAsset.id]) {
      const id = randomUUID();
      const options = { method: "POST", headers: { "Content-Type": "image/png", "X-Attachment-Id": id, "X-Filename": "fixture.png" }, body: png };
      await send("/attachments/" + target, 201, { ...options, cookie: first.cookie });
      assert.equal((await list(first, "/attachments/" + target))[0].id, id);
      await request(second, "/attachment-file/" + id, 404);
      assert.deepEqual(Buffer.from(await (await request(first, "/attachment-file/" + id)).arrayBuffer()), png);
    }
  });



  await context.test("atomic handovers, partial returns and clearance preserve custody, value and evidence", async () => {
    await send("/handovers", 401);
    await request(readOnly, "/handovers", 403);
    await change(first, "/roles/viewer/permissions", 400, { permissions: ["assignment.manage"] });
    await change(first, "/roles/viewer/permissions", 200, { permissions: ["assignment.read"] });

    const department = await create(first, "/employee-masters/departments", { name: "Handover Test Department" });
    const designation = await create(first, "/employee-masters/designations", { name: "Handover Test Designation" });
    const employeeInput = { name: "Handover Recipient", departmentId: department.id, designationId: designation.id, joiningDate: "2026-01-01", status: "active" };
    const employee = await create(first, "/employees", employeeInput);
    const other = await create(first, "/employees", { ...employeeInput, name: "Another Handover Recipient" });
    const choices = await list(readOnly, "/handovers/employees?search=Handover");
    assert.ok(choices.rows.some((row) => row.id === employee.id && !("email" in row)));
    const category = await create(first, "/categories", { name: "Handover fixture category" });
    const pooled = await create(first, "/items", { categoryId: category.id, name: "Pooled test equipment", kind: "fixed_asset", unitCostMinor: 100, currency: "PKR" });
    const serial = await create(first, "/items", { categoryId: category.id, name: "Serialized test equipment", kind: "fixed_asset", serialized: true });
    const supply = await create(first, "/items", { categoryId: category.id, name: "Handover supplies", kind: "consumable" });
    const receive = (itemId, quantity, serialNumbers) => create(first, "/movements", {
      idempotencyKey: randomUUID(), itemId, kind: "receipt", quantity, postingDate: "2026-02-02", reference: "Handover test receipt", serialNumbers,
    });
    await receive(pooled.id, 4);
    await receive(serial.id, 3, ["P5-GOOD", "P5-DAMAGED", "P5-RACE"]);
    await receive(supply.id, 5);
    const registered = (await list(first, "/assets?itemId=" + serial.id)).rows;
    const good = registered.find((asset) => asset.serialNumber === "P5-GOOD");
    const damaged = registered.find((asset) => asset.serialNumber === "P5-DAMAGED");
    const race = registered.find((asset) => asset.serialNumber === "P5-RACE");
    const draft = {
      employeeId: employee.id, postingDate: "2026-02-03", expectedReturnDate: "2026-02-15", idempotencyKey: randomUUID(), acknowledged: true,
      lines: [{ itemId: pooled.id, quantity: 3 }, { itemId: serial.id, assetId: good.id, quantity: 1 },
        { itemId: serial.id, assetId: damaged.id, quantity: 1 }, { itemId: supply.id, quantity: 2 }],
    };
    await create(readOnly, "/handovers", draft, 403);
    await create(second, "/handovers", draft, 409);
    await create(first, "/handovers", { ...draft, expectedReturnDate: "2026-02-01" }, 400);
    await create(first, "/handovers", { ...draft, postingDate: "2026-02-01" }, 409);
    await create(first, "/handovers", { ...draft, lines: [...draft.lines, { itemId: pooled.id, quantity: 2 }] }, 409);
    assert.equal((await list(first, "/items/" + pooled.id)).available, 4);
    assert.equal((await list(first, "/handovers?employeeId=" + employee.id)).rows.length, 0);
    const posted = await create(first, "/handovers", draft);
    assert.equal(posted.code, "HND-001");
    assert.equal((await create(first, "/handovers", draft, 200)).id, posted.id);
    await create(first, "/handovers", { ...draft, notes: "Changed retry" }, 409);
    const handoverPath = "/handovers/" + posted.id;
    const detail = await list(readOnly, handoverPath);
    const open = await list(readOnly, "/handovers?open=true");
    assert.ok(open.rows.some((record) => record.id === posted.id && record.open));
    assert.equal(detail.lines.length, 4);
    assert.equal(detail.acknowledged, true);
    assert.deepEqual(detail.lines.map((line) => line.outstanding), [3, 1, 1, 0]);
    assert.equal((await list(first, "/items/" + pooled.id)).held, 4);
    assert.equal((await list(first, "/items/" + pooled.id)).available, 1);
    const pricedValue = async () => (await list(first, "/valuation")).find((row) => row.categoryId === category.id && row.currency === "PKR")?.valueMinor;
    assert.equal(await pricedValue(), "400");
    assert.equal((await list(first, "/items/" + supply.id)).held, 3);
    assert.equal((await list(first, "/assets/" + good.id)).custody, "assigned");
    await request(second, handoverPath, 404);
    await request(second, "/clearance/" + employee.id, 404);
    await change(first, "/employees/" + employee.id + "/archive", 409, { revision: employee.revision, archived: true });
    await change(first, "/items/" + pooled.id + "/archive", 409, { revision: pooled.revision, archived: true });
    await create(first, "/movements", { itemId: pooled.id, idempotencyKey: randomUUID(), kind: "asset_assignment", quantity: 1,
      postingDate: "2026-02-03", reference: "Direct ledger mutation" }, 400);
    await assert.rejects(pool.query("delete from asset_handovers where id = $1", [posted.id]), /append-only/);

    const raceResponses = await Promise.all([employee.id, other.id].map((employeeId) => fetch(origin + "/api/v1/live/handovers", {
      method: "POST", headers: { origin, cookie: first.cookie, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ employeeId, postingDate: "2026-02-03", idempotencyKey: randomUUID(), lines: [{ itemId: serial.id, assetId: race.id, quantity: 1 }] }),
    })));
    assert.deepEqual(raceResponses.map((response) => response.status).sort(), [201, 409]);
    const raceRecord = await raceResponses.find((response) => response.status === 201).json();
    const raceDetail = await list(first, "/handovers/" + raceRecord.id);
    await create(first, "/returns", { lineId: raceDetail.lines[0].id, quantity: 1, condition: "good", postingDate: "2026-02-04", idempotencyKey: randomUUID() });

    const base = { lineId: detail.lines[0].id, quantity: 1, postingDate: "2026-02-05", idempotencyKey: randomUUID(), condition: "good" };
    await create(first, "/returns", { ...base, postingDate: "2026-02-01" }, 409);
    await create(first, "/returns", { ...base, quantity: 4 }, 409);
    await create(second, "/returns", base, 404);
    const partial = await create(first, "/returns", base);
    assert.equal(partial.code, "RTN-002");
    assert.equal((await create(first, "/returns", base, 200)).id, partial.id);
    assert.equal((await list(first, "/items/" + pooled.id)).available, 2);
    assert.equal((await list(first, handoverPath)).lines[0].outstanding, 2);
    const returnsRace = await Promise.all(["damaged", "missing"].map((condition) => fetch(origin + "/api/v1/live/returns", {
      method: "POST", headers: { origin, cookie: first.cookie, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ ...base, quantity: 2, condition, idempotencyKey: randomUUID() }),
    })));
    assert.deepEqual(returnsRace.map((response) => response.status).sort(), [201, 409]);
    const pooledReturn = (await list(first, handoverPath)).returns.find((entry) => entry.quantity === 2);
    const pooledAfter = await list(first, "/items/" + pooled.id);
    assert.equal(pooledAfter.available, 2);
    assert.equal(pooledAfter.held, pooledReturn.condition === "missing" ? 2 : 4);
    assert.equal(await pricedValue(), pooledReturn.condition === "missing" ? "200" : "400");

    await change(first, "/employees/" + employee.id, 200, { ...employeeInput, status: "resigned", revision: employee.revision });
    await create(first, "/handovers", { ...draft, idempotencyKey: randomUUID(), lines: [{ itemId: pooled.id, quantity: 1 }] }, 409);
    await create(first, "/returns", { ...base, lineId: detail.lines[1].id, quantity: 1, idempotencyKey: randomUUID() });
    await create(first, "/returns", { ...base, lineId: detail.lines[2].id, condition: "damaged", quantity: 1, idempotencyKey: randomUUID() });
    await create(first, "/returns", { ...base, lineId: detail.lines[3].id, quantity: 1, idempotencyKey: randomUUID() }, 409);
    assert.equal((await list(first, "/assets/" + good.id)).custody, "available");
    assert.equal((await list(first, "/assets/" + damaged.id)).custody, "damaged");
    const allocation = { employeeId: other.id, postingDate: "2026-02-04", idempotencyKey: randomUUID(), lines: [{ itemId: serial.id, assetId: good.id, quantity: 1 }] };
    await create(first, "/handovers", allocation, 409);
    await create(first, "/handovers", { ...allocation, postingDate: "2026-02-06", lines: [{ itemId: serial.id, assetId: damaged.id, quantity: 1 }] }, 409);
    const reassigned = await create(first, "/handovers", { ...allocation, postingDate: "2026-02-06" });
    const secondDetail = await list(first, "/handovers/" + reassigned.id);
    await create(first, "/returns", { ...base, lineId: secondDetail.lines[0].id, postingDate: "2026-02-07", condition: "lost", quantity: 1, idempotencyKey: randomUUID() });
    assert.equal((await list(first, "/assets/" + good.id)).custody, "lost");
    assert.equal((await list(first, "/items/" + serial.id)).held, 2);
    assert.equal((await list(first, "/clearance/" + other.id)).exceptions[0].condition, "lost");
    assert.equal((await list(readOnly, "/clearance/" + employee.id)).outstanding.length, 0);
    await change(first, "/employees/" + employee.id + "/archive", 200, { revision: employee.revision + 1, archived: true });

    const internalMovement = (await pool.query("select \"movementId\" from asset_handover_lines where id = $1", [detail.lines[0].id])).rows[0].movementId;
    await send("/attachments/movement/" + internalMovement, 409, { method: "POST", cookie: first.cookie,
      headers: { "Content-Type": "image/png", "X-Attachment-Id": randomUUID(), "X-Filename": "misplaced.png" }, body: png });
    for (const target of ["handover/" + posted.id, "return/" + partial.id]) {
      const id = randomUUID();
      await send("/attachments/" + target, 201, { method: "POST", cookie: first.cookie,
        headers: { "Content-Type": "image/png", "X-Attachment-Id": id, "X-Filename": "handover.png" }, body: png });
      assert.equal((await list(readOnly, "/attachments/" + target))[0].id, id);
      assert.deepEqual(Buffer.from(await (await request(readOnly, "/attachment-file/" + id)).arrayBuffer()), png);
      await request(second, "/attachment-file/" + id, 404);
      await change(first, "/roles/viewer/permissions", 200, { permissions: ["inventory.read"] });
      await request(readOnly, "/attachment-file/" + id, 404);
      await change(first, "/roles/viewer/permissions", 200, { permissions: ["assignment.read"] });
    }
  });

  await context.test("procurement receipts reconcile partial deliveries, stock, evidence and permissions", async () => {
    const root = "/procurement";
    await send(root + "/orders", 401);
    await request(readOnly, root + "/orders", 403);
    await change(first, "/roles/viewer/permissions", 200, { permissions: ["procurement.read"] });
    assert.equal((await list(readOnly, root + "/orders")).rows.length, 0);
    const supplier = await create(first, root + "/suppliers", { name: "Office Supply Partner" });
    assert.equal(supplier.code, "SUP-001");
    await create(first, root + "/suppliers", { name: "office supply partner" }, 409);
    await create(readOnly, root + "/suppliers", { name: "Unauthorized" }, 403);
    assert.equal((await list(second, root + "/suppliers")).rows.length, 0);
    const serial = await create(first, "/items", { categoryId: oldCategory, name: "Procured laptop", kind: "fixed_asset", serialized: true });
    const supply = await create(first, "/items", { categoryId: oldCategory, name: "Procured supplies", kind: "consumable", minimumStock: 1 });
    assert.ok((await list(first, "/items?search=Procured&lowStock=true")).rows.some((row) => row.id === supply.id));
    const draft = { idempotencyKey: randomUUID(), requestDate: "2026-03-01", lines: [{ itemId: serial.id, quantity: 2 }, { itemId: supply.id, quantity: 4 }] };
    await create(second, root + "/requests", draft, 409);
    const submitted = await create(first, root + "/requests", draft);
    assert.equal(submitted.code, "PR-001");
    assert.equal((await create(first, root + "/requests", draft, 200)).id, submitted.id);
    const requestPath = root + "/requests/" + submitted.id;
    await request(second, requestPath, 404);
    const submittedDetail = await list(first, requestPath);
    const orderInput = { idempotencyKey: randomUUID(), requestId: submitted.id, supplierId: supplier.id, orderDate: "2026-03-02", currency: "PKR",
      prices: submittedDetail.lines.map((line) => ({ requestLineId: line.id, unitCostMinor: line.itemId === serial.id ? 1200 : 100 })) };
    await create(first, root + "/orders", orderInput, 409);
    await create(readOnly, requestPath + "/decision", { decision: "approved" }, 403);
    await create(first, requestPath + "/decision", { decision: "rejected" }, 400);
    await create(first, requestPath + "/decision", { decision: "approved" }, 200);
    const ordered = await create(first, root + "/orders", orderInput);
    assert.equal(ordered.code, "PO-001");
    assert.equal((await create(first, root + "/orders", orderInput, 200)).id, ordered.id);
    await create(first, root + "/orders", { ...orderInput, idempotencyKey: randomUUID() }, 409);
    await change(first, root + "/suppliers/" + supplier.id + "/archive", 409, { revision: supplier.revision, archived: true });
    await change(first, "/items/" + supply.id + "/archive", 409, { revision: supply.revision, archived: true });
    const orderPath = root + "/orders/" + ordered.id;
    await request(second, orderPath, 404);
    const opened = await list(readOnly, orderPath);
    assert.equal(opened.orderedValueMinor, "2800");
    const serialLine = opened.lines.find((line) => line.itemId === serial.id);
    const supplyLine = opened.lines.find((line) => line.itemId === supply.id);
    const delivery = { idempotencyKey: randomUUID(), postingDate: "2026-03-03", documentReference: "DEL-1",
      lines: [{ orderLineId: serialLine.id, quantity: 1, serialNumbers: ["P6-TEST-001"], locationId: location.id }, { orderLineId: supplyLine.id, quantity: 2 }] };
    const receiptPath = orderPath + "/receipts";
    await create(readOnly, receiptPath, delivery, 403);
    await create(first, receiptPath, { ...delivery, lines: [delivery.lines[0], { ...delivery.lines[1], quantity: 5 }] }, 409);
    assert.equal((await list(first, "/items/" + serial.id)).available, 0);
    const received = await create(first, receiptPath, delivery);
    assert.equal(received.code, "GRN-001");
    assert.equal((await create(first, receiptPath, delivery, 200)).id, received.id);
    assert.equal((await list(first, "/items/" + serial.id)).available, 1);
    assert.equal((await list(first, "/items/" + supply.id)).available, 2);
    assert.equal((await list(first, "/items?search=Procured&lowStock=true")).rows.length, 0);
    assert.equal((await list(first, orderPath)).receivedValueMinor, "1400");
    await assert.rejects(pool.query("delete from goods_receipts where id = $1", [received.id]), /append-only/);
    const attachment = randomUUID();
    const target = "/attachments/goods_receipt/" + received.id;
    const headers = { "Content-Type": "image/png", "X-Attachment-Id": attachment, "X-Filename": "delivery.png" };
    await send(target, 201, { method: "POST", cookie: first.cookie, headers, body: png });
    assert.equal((await list(readOnly, target))[0].id, attachment);
    await request(second, "/attachment-file/" + attachment, 404);
    const movement = (await pool.query('select "movementId" from goods_receipt_lines where "receiptId" = $1 limit 1', [received.id])).rows[0].movementId;
    await send("/attachments/movement/" + movement, 409, { method: "POST", cookie: first.cookie, headers: { ...headers, "X-Attachment-Id": randomUUID() }, body: png });
    const race = await Promise.all(["DEL-2", "DEL-3"].map((documentReference) => fetch(origin + "/api/v1/live" + receiptPath, {
      method: "POST", signal: AbortSignal.timeout(10_000), headers: { origin, cookie: first.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ ...delivery, idempotencyKey: randomUUID(), documentReference, lines: [delivery.lines[1]] }),
    })));
    assert.deepEqual(race.map((response) => response.status).sort(), [201, 409]);
    await Promise.all(race.map((response) => response.json()));
    const partial = await list(first, orderPath);
    assert.equal(partial.status, "open");
    assert.equal(partial.lines.find((line) => line.id === supplyLine.id).remaining, 0);
    await create(first, orderPath + "/close", { reason: "Supplier canceled the final unit." }, 200);
    const closed = await list(first, orderPath);
    assert.equal(closed.status, "closed");
    assert.equal(closed.receivedValueMinor, "1600");
    assert.equal(closed.lines.find((line) => line.id === serialLine.id).remaining, 1);
    await create(first, receiptPath, { ...delivery, idempotencyKey: randomUUID() }, 409);
    const replenishment = await create(first, root + "/requests", { ...draft, idempotencyKey: randomUUID(), lines: [{ itemId: supply.id, quantity: 1 }] });
    const replenishmentPath = root + "/requests/" + replenishment.id;
    await create(first, replenishmentPath + "/decision", { decision: "approved" }, 200);
    const replenishmentRequest = await list(first, replenishmentPath);
    const replenishmentOrder = await create(first, root + "/orders", { ...orderInput, idempotencyKey: randomUUID(), requestId: replenishment.id,
      prices: [{ requestLineId: replenishmentRequest.lines[0].id, unitCostMinor: 100 }] });
    const replenishmentOrderPath = root + "/orders/" + replenishmentOrder.id;
    const replenishmentDetail = await list(first, replenishmentOrderPath);
    await create(first, replenishmentOrderPath + "/receipts", { ...delivery, idempotencyKey: randomUUID(), documentReference: "DEL-4",
      lines: [{ orderLineId: replenishmentDetail.lines[0].id, quantity: 1 }] });
    const completed = await list(first, replenishmentOrderPath);
    assert.equal(completed.status, "complete");
    assert.equal(completed.orderedValueMinor, completed.receivedValueMinor);
    assert.equal(completed.lines[0].remaining, 0);
    const issues = await Promise.all(["ISSUE-1", "ISSUE-2"].map((reference) => fetch(origin + "/api/v1/live/movements", {
      method: "POST", signal: AbortSignal.timeout(10_000), headers: { origin, cookie: first.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "consumable_issue", idempotencyKey: randomUUID(), itemId: supply.id, quantity: 4, postingDate: "2026-03-04", reference }),
    })));
    assert.deepEqual(issues.map((response) => response.status).sort(), [201, 409]);
    await Promise.all(issues.map((response) => response.json()));
    assert.equal((await list(first, "/items/" + supply.id)).available, 1);
    assert.equal((await list(first, replenishmentOrderPath)).receivedValueMinor, "100");
    await change(first, root + "/suppliers/" + supplier.id + "/archive", 200, { revision: supplier.revision, archived: true });
  });

  await context.test("lifecycle transitions reconcile stock and protected reports at the cutoff", async () => {
    const item = await create(first, "/items", { categoryId: oldCategory, name: "Lifecycle fixture", kind: "fixed_asset", serialized: true, minimumStock: 1 });
    await create(first, "/movements", { itemId: item.id, idempotencyKey: randomUUID(), kind: "receipt", quantity: 1,
      postingDate: "2026-04-01", reference: "Lifecycle priced receipt", serialNumbers: ["P7-FIXTURE"], unitCostMinor: 12000, currency: "PKR" });
    const [asset] = (await list(first, "/assets?search=P7-FIXTURE")).rows;
    const path = "/assets/" + asset.id + "/lifecycle";
    await request(second, path, 404);
    await change(first, "/roles/viewer/permissions", 200, { permissions: ["inventory.read"] });
    const event = (action, postingDate, fields = {}) => ({ action, postingDate, notes: "Lifecycle test", idempotencyKey: randomUUID(), ...fields });
    const service = event("reported", "2026-05-05");
    await create(readOnly, path, service, 403);
    await create(first, path, event("repaired", "2026-05-04"), 409);
    await create(first, path, event("depreciation_basis", "2026-04-01", { usefulLifeMonths: 12, residualMinor: 0 }));
    await create(first, path, event("depreciation_basis", "2026-04-01", { usefulLifeMonths: 12, residualMinor: 0 }), 409);
    const opened = await create(first, path, service);
    assert.equal((await create(first, path, service, 200)).id, opened.id);
    assert.equal((await list(first, "/items/" + item.id)).available, 0);
    assert.equal((await list(first, "/items/" + item.id)).held, 1);
    await create(first, path, event("disposed", "2026-05-05"), 409);
    await create(first, path, event("inspection", "2026-05-06"));
    await create(first, path, event("repair", "2026-05-07"));
    await create(first, path, event("repaired", "2026-05-08", { amountMinor: 500, currency: "PKR" }));
    assert.equal((await list(first, "/items/" + item.id)).available, 1);
    await create(first, path, event("missing", "2026-05-09"));
    assert.equal((await list(first, "/items/" + item.id)).held, 0);
    await create(first, path, event("recovered", "2026-05-10"));
    const recovered = await list(first, "/items/" + item.id);
    assert.equal(recovered.held, 1);
    assert.equal(recovered.available, 0);
    await create(first, path, event("disposed", "2026-05-11"));
    assert.equal((await list(first, "/items/" + item.id)).held, 0);
    assert.equal((await list(first, "/assets/" + asset.id)).custody, "disposed");
    await create(first, path, event("reported", "2026-05-12"), 409);
    const attachmentId = randomUUID();
    await send("/attachments/lifecycle_event/" + opened.id, 201, { method: "POST", cookie: first.cookie, body: png,
      headers: { "Content-Type": "image/png", "X-Attachment-Id": attachmentId, "X-Filename": "repair.png" } });
    assert.equal((await list(readOnly, "/attachments/lifecycle_event/" + opened.id))[0].id, attachmentId);
    await request(second, "/attachment-file/" + attachmentId, 404);
    await assert.rejects(pool.query("delete from asset_lifecycle_events where id = $1", [opened.id]), /append-only/);
    const reports = await list(first, "/reports");
    assert.equal(reports.length, 19);
    assert.ok(!(await list(readOnly, "/reports")).some((report) => report.key === "employee"));
    await request(readOnly, "/reports/employee?through=2026-05-12", 403);
    await request(first, "/reports/inventory?from=2026-05-12&through=2026-05-11", 400);
    for (const report of reports) await list(first, "/reports/" + report.key + "?through=2026-05-12");
    const maintenance = await list(first, "/reports/maintenance?from=2026-05-06&through=2026-05-08&search=Lifecycle+fixture");
    assert.equal(maintenance.count, 3);
    assert.deepEqual(maintenance.totals, [{ currency: "PKR", amount: "500" }]);
    assert.equal((await list(second, "/reports/maintenance?through=2026-05-12&search=Lifecycle+fixture")).count, 0);
    const inventory = await list(first, "/reports/inventory?through=2026-05-06&search=Lifecycle+fixture");
    assert.equal(inventory.rows[0].quantity, "0");
    assert.equal(inventory.rows[0].amount, "12000");
    const balances = await list(first, "/reports/balances?through=2026-05-06&search=Lifecycle+fixture");
    assert.equal(balances.rows[0].detail, "Received 1 / Held 1 / Unavailable 1");
    const valuation = await list(first, "/reports/valuation?through=2026-05-06&search=Lifecycle+fixture");
    assert.equal(valuation.rows[0].quantity, "1");
    assert.equal(valuation.rows[0].amount, "12000");
    await request(readOnly, "/reports/employeeValue?through=2026-05-06", 403);
    const depreciation = await list(first, "/reports/depreciation?through=2026-12-01&search=P7-FIXTURE");
    assert.equal(depreciation.rows[0].amount, "11000");
    assert.equal(depreciation.rows[0].state, "Stopped");
    const csv = await request(first, "/reports/depreciation?through=2026-12-01&search=P7-FIXTURE&format=csv");
    assert.match(csv.headers.get("content-disposition"), /xyric-depreciation[.]csv/);
    assert.match(await csv.text(), /"11000","PKR"/);
  });

  await request(first, "/session", 204, "DELETE", {});
  await request(first, "/session", 401);
});
