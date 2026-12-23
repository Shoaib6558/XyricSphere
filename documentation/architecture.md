# Architecture and data model

## Current structure

| Location | Responsibility |
| --- | --- |
| `frontend/app/` | Next.js App Router and Tailwind web UI |
| `backend/src/app.ts` | Express application factory and versioned HTTP routes |
| `backend/src/server.ts` | API process startup, PostgreSQL readiness, and shutdown |
| `tests/backend/` | API tests using the Node.js test runner |
| `database/src/` | PostgreSQL connection and Drizzle schema |
| `database/migrations/` | Versioned SQL migrations and Drizzle metadata |

The Next.js app serves a browser-local prototype and a protected shared workspace. The shared workspace calls Express, which validates requests, enforces permissions and persists records through the database package. Keep PostgreSQL and storage credentials server-side.

XyricSphere has its own repository and database. As infrastructure is added, use dedicated XyricSphere Redis and private object storage configuration. Reuse the technology choices from Nexora ERP while keeping data, deployments, and credentials separate.

## Shared database schema

| Table | Key fields and constraints |
| --- | --- |
| `inventory_categories` | UUID primary key, unique required category name, creation timestamp |
| `inventory_items` | UUID primary key, unique required item code, required name, required category foreign key, required inventory kind, creation timestamp |

`inventory_kind` has two values, `fixed_asset` and `consumable`. UUIDs and timestamps have database defaults. The shared workspace generates item codes, seeds default categories, posts inventory movements and checks account roles. Individual serialized assets remain browser-local. See the [database design](XYRIC_SPHERE_DATABASE_DESIGN.md) for the complete current schema and the target organization model.

## Schema and migration workflow

1. Update the Drizzle definitions in `database/src/schema.ts`.
2. Run `npm.cmd run db:generate` from the root and review the generated SQL and metadata.
3. Apply the migration to an empty development database and to a representative database at the preceding schema version. Test affected API reads and writes.
4. Commit the schema, generated SQL, and Drizzle metadata together. Use a new forward migration for changes to an already applied migration. Coordinate destructive changes, backfills, and compatibility with the deployment owner.

## Planned business invariants

- Persist stock changes and their ledger entries in the same database transaction. Enforce quantity and assignment constraints under concurrent requests.
- Enforce the active-assignment rule for serialized assets at the database or transactional service boundary. Keep consumable issuance quantity-based.
- Make posting safe to retry and retain the original posting history. Handle corrections through explicit workflows with audit history.
- Authorize employee, inventory, and attachment actions on the server. Treat employee records and photos as private data.
- Use Redis for sessions and BullMQ for background jobs. Use PostgreSQL for durable business records and private object storage for attachment bytes.

See the [roadmap](../ROADMAP.md) for sequencing and [photo attachments](photo-attachments.md) for the planned media workflow.
