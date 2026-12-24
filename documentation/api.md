# API reference

The standalone Express service listens on `http://127.0.0.1:4100` by default. All current routes are under `/api/v1`. The health endpoints are unauthenticated and return JSON with `Cache-Control: no-store`.

| Method and path | Response | Meaning |
| --- | --- | --- |
| `GET /api/v1/health/live` | `200 {"status":"ok"}` | Express can respond. |
| `GET /api/v1/health/ready` | `200 {"status":"ready"}` | The API can query the migrated inventory items table. An empty table passes. |
| `GET /api/v1/health/ready` | `503 {"status":"unavailable"}` | Database configuration is missing or the database query failed. |

The shared workspace endpoints below are available when the API has Redis and session configuration.

## Smoke checks

With the API running in another terminal:

```powershell
curl.exe -i http://127.0.0.1:4100/api/v1/health/live
curl.exe -i http://127.0.0.1:4100/api/v1/health/ready
```

With a dedicated empty database and `DATABASE_URL` set before API startup, expect HTTP 200 from liveness and HTTP 503 from readiness. Run `npm.cmd run db:migrate` with the same connection string. Readiness should then return HTTP 200. Run the migration again and verify it exits successfully.

## Shared workspace endpoints

These routes are enabled when database, Redis, session secret, and web origin are configured. The browser calls them through the same-origin Next.js rewrite. Requests that change data require the configured `Origin` and an `application/json` body. The API uses the session cookie for identity and reads the current organization, account role and permissions for each authenticated request.

| Method and path | Access | Behavior |
| --- | --- | --- |
| `POST /api/v1/live/session` | Public | Sign in with email and password |
| `GET /api/v1/live/session` | Signed in | Read the current account |
| `DELETE /api/v1/live/session` | Session cookie | End the session |
| `GET /api/v1/live/categories` | Inventory read | List catalogue categories and parent IDs |
| `POST /api/v1/live/categories` | Catalogue write | Create a main category from `name`, or include `parentId` to create a subcategory |
| `GET /api/v1/live/valuation` | Inventory read | Return held quantities and value in minor units by category, tracking type, and currency |
| `GET /api/v1/live/items?page=1` | Inventory read | Browse up to 50 items per page with quantity and reference cost. Optional `main` and `sub` parameters take category IDs, `kind` filters tracking type, and `search` matches item codes, names, and categories before pagination. |
| `POST /api/v1/live/items` | Catalogue write | Create an item from `name`, `categoryId`, and `kind`. Optionally include `unitCostMinor` and `currency` together. |
| `GET /api/v1/live/movements` | Inventory read | List the latest 50 posted stock movements |
| `POST /api/v1/live/movements` | Stock post | Post a receipt or consumable issue from `itemId`, `kind`, `quantity`, `postingDate`, `reference`, and a UUID `idempotencyKey` |
| `GET /api/v1/live/accounts` | Administrator | List user accounts and roles |
| `POST /api/v1/live/accounts` | Super Administrator | Create an organization-scoped account using displayName, email, password and role. The response excludes credentials. |
| `PATCH /api/v1/live/accounts/:id/role` | Administrator | Update another account using `role` |
| `GET /api/v1/live/audit` | Audit read | Read the latest 100 audit events |

### Organization and permissions

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /api/v1/live/organization` | Signed in | Read the account's organization and its branch and location directory |
| `PATCH /api/v1/live/organization` | Organization manage | Rename with `{ name }` |
| `POST /api/v1/live/organization/branches` | Organization manage | Create a branch with `{ name }` and allocate a stable code |
| `PATCH /api/v1/live/organization/branches/:id` | Organization manage | Rename a branch in the current organization |
| `POST /api/v1/live/organization/locations` | Organization manage | Create a location with `{ name, branchId }` and allocate a stable code |
| `PATCH /api/v1/live/organization/locations/:id` | Organization manage | Update a location and its branch within the current organization |
| `GET /api/v1/live/roles` | Super Administrator | List the organization's eight roles and configurable permission labels |
| `PATCH /api/v1/live/roles/:key/permissions` | Super Administrator | Replace one role's permission set with `{ permissions: [] }`. Granting an inventory write requires inventory reading. |

The session response includes `organizationId`, `organizationName`, `roleName`, and the current `permissions`. Request bodies never select the organization. Admin role and permission changes are audited. Protected object requests use the caller's organization scope even when the caller supplies a valid UUID.

### Catalogue and serialized assets

| Method and path | Access | Behavior |
| --- | --- | --- |
| `PATCH /api/v1/live/categories/:id` | Catalogue write | Rename a category with `{ name }`. |
| `GET /api/v1/live/items/:id` | Inventory read | Read item details, available quantity and current revision. |
| `PATCH /api/v1/live/items/:id` | Catalogue write | Replace editable fields and supply the current revision and tracking mode. |
| `PATCH /api/v1/live/items/:id/archive` | Catalogue write | Archive or restore with `{ archived, revision }`. Archival requires zero stock. |
| `GET /api/v1/live/assets` | Inventory read | Read up to 40 units per page. Filter by `search`, `itemId`, or `locationId`. |
| `GET /api/v1/live/assets/:id` | Inventory read | Read the individual unit, linked receipt and asset history. |
| `PATCH /api/v1/live/assets/:id` | Catalogue write | Replace `warrantyUntil` and `notes` using the current `revision`. |

The items list includes each product’s SKU and unit of measurement when set. Item profiles can include `serialized`, `sku`, `unit`, `brand`, `model`, `description`, `minimumStock`, and `locationId`. Use `archived=true` to list archived catalogue records. Serial tracking is available for fixed assets and can be changed before stock has been posted. Serial receipts require an array of unique `serialNumbers` matching the posted quantity. Optional receipt fields include `locationId`, `supplierReference` and ISO `warrantyUntil`. Exact retries preserve the original units even if the serials arrive in a different order.

Stock movements accept optional plain-text notes up to 1,000 characters. The API trims surrounding whitespace, treats blank notes as absent and includes notes in retry comparisons. The latest movements list returns the note or null. Apply migration 0010 before starting the updated API.

Stock movement kinds are `receipt` and `consumable_issue`. Receipts can include `unitCostMinor` and `currency` together. The latest priced receipt sets the reference cost, with the catalogue unit cost as fallback. A new stock posting returns HTTP 201. An exact retry returns HTTP 200 with the original record. Insufficient stock and mismatched retries return HTTP 409. A rejected request returns a problem JSON response with `status` and `title`.

### Employee directory

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /api/v1/live/employee-masters` | Employee read | List scoped department, designation and office location choices. |
| `POST /api/v1/live/employee-masters/:kind` | Employee manage | Create a named department or designation and allocate a stable code. |
| `PATCH /api/v1/live/employee-masters/:kind/:id` | Employee manage | Rename with `{ name }` or archive/restore with `{ archived }`. |
| `GET /api/v1/live/employees` | Employee read | List up to 40 employees per page. Optional filters include `search`, `status`, `departmentId`, `designationId`, `locationId` and `archived=true`. |
| `GET /api/v1/live/employees/:id` | Employee read | Read the current profile, including the work contact fields and current revision. |
| `GET /api/v1/live/employees/:id/history` | Employee read | Read employment history newest first, 20 entries per page. |
| `POST /api/v1/live/employees` | Employee manage | Create a profile and generate its code. |
| `PATCH /api/v1/live/employees/:id` | Employee manage | Replace editable profile values with the current `revision`. |
| `PATCH /api/v1/live/employees/:id/archive` | Employee manage | Archive or restore with `{ archived, revision }`. |

The profile accepts `name`, `departmentId`, `designationId`, ISO `joiningDate`, and `status`. Status values are `active`, `on_leave`, `resigned`, and `terminated`. `locationId`, `email` and `phone` are optional. Master kinds are `departments` and `designations`. Employee references and work email uniqueness are scoped to the signed-in organization. Edits and archival with a stale revision return HTTP 409. Profile contacts are omitted from directory rows, audit entries and revision snapshots.

### Handovers, returns, and employee clearance

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /api/v1/live/handovers/employees` | Assignment read | Search employee names and codes through bounded pages with basic directory fields. |
| `GET /api/v1/live/handovers` | Assignment read | List handovers by `search`, `employeeId`, `open=true`, or `page`. |
| `GET /api/v1/live/handovers/:id` | Assignment read | Read one handover, line quantities, returns, and acknowledgment. |
| `POST /api/v1/live/handovers` | Assignment manage | Post one handover with up to 24 lines and an `idempotencyKey`. |
| `POST /api/v1/live/returns` | Assignment manage | Return part or all of one handover line using an `idempotencyKey`. |
| `GET /api/v1/live/clearance/:employeeId` | Assignment read | Read outstanding equipment and recorded missing or lost outcomes. |

A handover accepts `employeeId`, `postingDate`, optional `expectedReturnDate`, `acknowledged`, `notes`, and `lines` containing `itemId`, optional `assetId`, `quantity`, and `condition`. Serialized lines require an asset ID and quantity one. Consumable lines require stock posting permission. A return accepts `lineId`, `postingDate`, `quantity`, `condition`, and optional `notes`. Conditions are `good`, `damaged`, `under_repair`, `missing`, and `lost`. Exact retries return HTTP 200 and the existing record. A new post returns HTTP 201. Conflicting retries, duplicate custody, historically insufficient stock, and excessive returns return HTTP 409.

Files on `handover` and `return` records require assignment permissions. Inventory file reads use inventory permissions. Evidence for a handover or return belongs on that record, where the assignment access policy applies.

### Procurement

Paths in this table are relative to `/api/v1/live`.

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /procurement/suppliers` | Procurement read | Page suppliers by `search` or `active=true`. |
| `POST /procurement/suppliers` | Procurement manage | Create a supplier with `name` and optional `email`, `phone`, or `notes`. |
| `PATCH /procurement/suppliers/:id` | Procurement manage | Update supplier details with the current `revision`. |
| `PATCH /procurement/suppliers/:id/archive` | Procurement manage | Archive or restore with `archived` and `revision`. |
| `GET /procurement/requests` | Procurement read | Page requests by `search` or `status`. |
| `GET /procurement/requests/:id` | Procurement read | Read request lines, decision, and linked order. |
| `POST /procurement/requests` | Procurement manage | Submit `requestDate`, `idempotencyKey`, optional `notes`, and up to 24 lines with `itemId` and `quantity`. |
| `POST /procurement/requests/:id/decision` | Procurement approve | Record `decision` as `approved` or `rejected`. Supply a `note` for rejection. |
| `GET /procurement/orders` | Procurement read | Page orders by `search` or `status`. |
| `GET /procurement/orders/:id` | Procurement read | Read ordered, received, and outstanding quantities, goods receipts, and totals in minor units. |
| `POST /procurement/orders` | Procurement manage | Issue with `requestId`, `supplierId`, `idempotencyKey`, `orderDate`, `currency`, optional `expectedDate` and `notes`, and `prices` with `requestLineId` and `unitCostMinor`. |
| `POST /procurement/orders/:id/receipts` | Procurement read and stock post | Post `postingDate`, `documentReference`, `idempotencyKey`, optional `notes`, and `lines` with `orderLineId`, `quantity`, and optional `serialNumbers`, `locationId`, and `warrantyUntil`. |
| `POST /procurement/orders/:id/close` | Procurement manage | Close the unreceived balance with a `reason`. |

Dates use ISO calendar format. The receipt cost and currency come from the order. New requests, orders, and receipts return HTTP 201. Exact retries return HTTP 200 with the original record. Over-receipt and conflicting retries return HTTP 409. Catalogue lists accept `lowStock=true` to find items with available quantity at or below a positive minimum.

### Asset lifecycle and shared reports

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /api/v1/live/assets/:id/lifecycle` | Inventory read | Read the scoped asset history, 25 events per page. |
| `POST /api/v1/live/assets/:id/lifecycle` | Inventory read and the applicable lifecycle grant | Post with `idempotencyKey`, `action`, ISO `postingDate`, and `notes`. Operational entries accept optional `provider` and a paired `amountMinor` and `currency`. `depreciation_basis` accepts `usefulLifeMonths` and `residualMinor`. |
| `GET /api/v1/live/reports` | Inventory read | Discover available report keys and whether each uses a snapshot date. |
| `GET /api/v1/live/reports/:report` | Inventory read, plus assignment read for assignment reports | Pass ISO `through`, optional `from`, `main`, `sub`, `search`, and `page`. Use `format=csv` for a matching-row export. |

Lifecycle operations require `lifecycle.manage`. Recording the original depreciation basis requires `lifecycle.depreciation`. Exact lifecycle retries return HTTP 200 and new entries return HTTP 201. Invalid transitions and conflicting retries return HTTP 409. Report totals use currency-specific minor units and return decimal strings for exact arithmetic.

### Private record attachments

With S3 configured, `GET /api/v1/live/capabilities` returns `{"attachments":true}` to a signed-in user. Use `GET /api/v1/live/attachments/:type/:id` to list attachments by `item`, `movement`, `asset`, `handover`, `return`, `goods_receipt`, or `lifecycle_event`. Accounts with the record’s write permission can upload by sending a raw file to the same route with `POST`. Set `Content-Type` to the media type, `X-Attachment-Id` to a UUID for safe retries, and `X-Filename` to the URL-encoded original filename. Accounts with the record’s read permission can retrieve a file at `GET /api/v1/live/attachment-file/:id`. The API serves PDFs as downloads. It verifies the saved length and SHA-256 checksum before serving a file. If a referenced object is missing or fails validation, the API returns HTTP 503.

Inventory attachments use inventory read and attachment write permissions. Handover and return attachments use assignment read and assignment manage permissions. Goods receipt attachments require procurement read to view and stock posting permission to upload.

Lifecycle evidence is readable with inventory access. Uploads also require lifecycle management access.
