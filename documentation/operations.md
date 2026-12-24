# Operations runbook

The demo and shared inventory slice support local development and testing. See [shared workspace setup](shared-workspace.md) for PostgreSQL, Redis, and optional private storage. The release checklist covers the remaining deployment and workflow verification.

## Build and smoke test

Run from the project root:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run typecheck
npm.cmd run build:api
npm.cmd run build:web
```

Build outputs are `frontend/.next/`, `backend/dist/`, and `database/dist/`. From separate terminals, start the built services:

```powershell
# Web
npm.cmd run start:web

# API, after providing DATABASE_URL and applying migrations
npm.cmd run start --workspace @xyric-sphere/api
```

Open the web page and run the [API smoke checks](api.md#smoke-checks). The [developer setup guide](developer-setup.md#runtime-configuration) lists the actual environment variables and defaults.

## Migration and rollback

- In each environment, take or verify a restorable backup appropriate to the change. Review the migration SQL and confirm the target connection is for XyricSphere.
- Run `npm.cmd run db:migrate` as a controlled step before placing a release that depends on the new schema into service. Include the committed migration files and the migration CLI in that job.
- Check the API readiness endpoint and the business workflows touched by the migration. Readiness verifies a database query, so it covers only a subset of release health.
- Roll back the application artifact only when it remains compatible with the applied schema. For a schema or data problem, use a reviewed forward fix or a tested restore procedure. Restore into an isolated environment first when investigating data loss.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Web or API port is already in use | Stop the conflicting local process or use another API port via `API_PORT`. For the web, pass a different port to Next.js directly. |
| Liveness is 200 and readiness is 503 | Confirm `DATABASE_URL` is in the API process environment, PostgreSQL is reachable, and the migration succeeded against the same database. Restart the API after changing the environment. |
| Migration cannot connect | Verify the PostgreSQL host, port, TLS settings, credentials, and migration role permissions. Keep the connection string out of logs. |
| API start cannot find a compiled module | Run `npm.cmd ci` and `npm.cmd run build:api` from the root. Ensure both database and API build outputs are present. |

## Release rehearsal

Use `powershell -NoProfile -File scripts/verify-release.ps1` from a developer checkout with installed npm dependencies, Chromium for Playwright, Docker, and OpenSSL. The script uses disposable PostgreSQL and Redis containers and requires loopback ports 4100 and 13103 to be free for browser testing. It verifies populated upgrades, a fresh migration, secure session behavior through a test TLS proxy, and database backup and restore. The repository includes a [private deployment template and acceptance checklist](DEPLOYMENT_GUIDE.md#https-template-and-release-rehearsal).

Use `-ObjectStoreImage $minioImage` to include the paired database and attachment restore. The script uses two disposable HTTPS MinIO instances and reconciles the restored attachment through the normal API. For target staging, record the database snapshot cutoff, the matching bucket recovery point, and the measured recovery time.

For an isolated rehearsal with the actual Nginx staging topology, run `powershell -NoProfile -File scripts/verify-staging.ps1`. The script uses loopback port `13113` by default and accepts `-Port` when that port is in use. It verifies trusted HTTPS, the secure browser-session contract, protected API and reports, and stock persistence after the application containers are recreated.

## Production release checklist

- Verify login, session protection, role enforcement, request validation, and audit history for each workflow moved into the shared workspace.
- Provision HTTPS and secret injection. Keep PostgreSQL, Redis, and object storage private and scope their service permissions to XyricSphere.
- Establish log redaction, health monitoring, database and attachment retention, and tested backups and restores.
- Verify authorization, concurrent stock actions, idempotent posting, photo access and upload failures, and operational recovery with synthetic data.
- Define the production hosting, deployment pipeline, and on-call ownership with the project owner. These are pending.
