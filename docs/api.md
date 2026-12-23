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

These routes are enabled when database, Redis, session secret, and web origin are configured. The browser calls them through the same-origin Next.js rewrite. Requests that change data require the configured `Origin` and an `application/json` body. The API uses the session cookie for identity and reads the current account role for authorization.

| Method and path | Access | Behavior |
| --- | --- | --- |
| `POST /api/v1/live/session` | Public | Sign in with email and password |
| `GET /api/v1/live/session` | Signed in | Read the current account |
| `DELETE /api/v1/live/session` | Session cookie | End the session |
| `GET /api/v1/live/categories` | Signed in | List catalogue categories and parent IDs |
| `POST /api/v1/live/categories` | Inventory manager or administrator | Create a main category from `name`, or include `parentId` to create a subcategory |
| `GET /api/v1/live/valuation` | Signed in | Return held quantities and value in minor units by category, tracking type, and currency |
| `GET /api/v1/live/items?page=1` | Signed in | Browse up to 50 items per page with quantity and reference cost. Optional `main` and `sub` parameters take category IDs, `kind` filters tracking type, and `search` matches item codes, names, and categories before pagination. |
| `POST /api/v1/live/items` | Inventory manager or administrator | Create an item from `name`, `categoryId`, and `kind`. Optionally include `unitCostMinor` and `currency` together. |
| `GET /api/v1/live/movements` | Signed in | List the latest 50 posted stock movements |
| `POST /api/v1/live/movements` | Inventory manager or administrator | Post a receipt or consumable issue from `itemId`, `kind`, `quantity`, `postingDate`, `reference`, and a UUID `idempotencyKey` |
| `GET /api/v1/live/accounts` | Administrator | List user accounts and roles |
| `PATCH /api/v1/live/accounts/:id/role` | Administrator | Update another account using `role` |
| `GET /api/v1/live/audit` | Administrator | Read the latest 100 audit events |

Stock movement kinds are `receipt` and `consumable_issue`. Receipts can include `unitCostMinor` and `currency` together. The latest priced receipt sets the reference cost, with the catalogue unit cost as fallback. A new stock posting returns HTTP 201. An exact retry returns HTTP 200 with the original record. Insufficient stock and mismatched retries return HTTP 409. A rejected request returns a problem JSON response with `status` and `title`.

### Private record attachments

With S3 configured, `GET /api/v1/live/capabilities` returns `{"attachments":true}` to a signed-in user. Use `GET /api/v1/live/attachments/:type/:id` to list attachments by `item` or `movement`. Inventory managers and administrators can upload by sending a raw file to the same route with `POST`. Set `Content-Type` to the media type, `X-Attachment-Id` to a UUID for safe retries, and `X-Filename` to the URL-encoded original filename. Signed-in roles can retrieve a file at `GET /api/v1/live/attachment-file/:id`. The API serves PDFs as downloads.
