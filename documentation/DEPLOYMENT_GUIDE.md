# XyricSphere private deployment plan

The production topology and release checks follow the local Compose setup. The [developer guide](developer-setup.md), [shared workspace guide](shared-workspace.md) and [operations runbook](operations.md) cover the individual services.

## Local Compose

Copy `.env.example` to an ignored `.env` and set a random URL-safe PostgreSQL password and a distinct session secret of at least 32 bytes. The PostgreSQL password becomes part of a connection URL. A hex-encoded random value requires no URL escaping. If the existing preview occupies port 3100, set `XYRIC_WEB_PORT` to an available port and set `XYRIC_WEB_ORIGIN` to the matching loopback URL. A different port uses a separate browser demo store.

```powershell
docker compose config --quiet
docker compose build frontend
docker compose up --no-build --detach --wait
npm.cmd run test:smoke
```

If you changed the port, export `XYRIC_TEST_ORIGIN` in the test terminal to match. The migration service runs before the backend starts. Only the web port is published, on loopback. PostgreSQL data persists in the Compose volume. Provision the first account with the [shared workspace instructions](shared-workspace.md#local-setup), using `docker compose exec backend` to run the API workspace account command with securely supplied environment variables.

Run `docker compose down` to stop the application and retain the PostgreSQL volume. Local Compose starts without private attachment storage. Use the private deployment template and acceptance checklist below for HTTPS, storage, and backup verification.

## Private production topology

```mermaid
flowchart LR
  USERS[Authorized users] -->|HTTPS| PROXY[Nginx or Traefik]
  PROXY --> WEB[Next.js]
  WEB -->|Internal same-origin rewrite| BACKEND[Express API]
  BACKEND --> DATA[(Dedicated PostgreSQL)]
  BACKEND --> CACHE[(Dedicated Redis)]
  BACKEND --> FILES[(Private S3-compatible storage)]
  JOB[Controlled migration job] --> DATA
  DATA --> BACKUP[Encrypted backups]
  FILES --> BACKUP
```

- Use a distinct Compose project, private data services, persistent volumes and deployed secrets. Expose the HTTPS reverse proxy to users and keep datastore and API ports on internal networks. Host the registry and S3-compatible service privately if required.
- Define template values for the current process variables documented in the shared workspace guide. Keep secrets out of the repository and container build arguments. Use separate runtime and migration database credentials and a scoped storage identity.
- Validate container routing before release. The API currently trusts loopback as a proxy. Verify proxy trust with the selected topology, forwarded protocol handling, secure session cookies, and client-specific login throttling. The S3 configuration requires HTTPS outside loopback. Test certificate trust from the API container.
- Include separate liveness and readiness, sanitized application logs, and a deployment check that confirms configured dependencies and expected schema version. Current readiness checks PostgreSQL and Redis when the latter is enabled. Test media separately.
- Automate database and object backups. Store encrypted backups in a separate failure domain and restrict restore access. Agree retention, recovery point and recovery time objectives before release.
- Restore into isolated services, recover database metadata and private object versions from a consistent recovery point, check migration version, reconcile ledger balances, and read representative attachments through the restored app. Record recovery time before approving a release.
- Run migrations as a controlled pre-release step. Use a compatible application rollback or a reviewed forward fix. Use database restore only through the recovery procedure with an approved cutoff.

## HTTPS template and release rehearsal

The [Nginx template](../deployment/nginx.conf.template) targets a same-host deployment. Run Express on loopback port 4100 and Next.js on loopback port 3100. Install the deployment certificate and key at the configured paths. Render only `XYRIC_HOST` when preparing the template so Nginx can resolve its own variables, then run `nginx -t` before reloading. Set the API’s `XYRIC_WEB_ORIGIN` to the same HTTPS origin. Nginx replaces forwarded client and protocol headers on both routes. Apply migration 0009 before admitting traffic.

From the repository root, run the [release rehearsal](../scripts/verify-release.ps1) in a dedicated PowerShell process with Node, Docker, OpenSSL, and the installed Playwright browser. It provisions disposable PostgreSQL and Redis, upgrades a populated database, restores a PostgreSQL dump into a separate test database, checks the HTTPS session through a test reverse proxy, and runs the shared and demo browser flows.

To include private attachment recovery, pass `-ObjectStoreImage $minioImage` to the rehearsal script, with `$minioImage` set to the MinIO fixture image tag or digest. The script starts two disposable HTTPS object stores and takes a database dump and object copy after a fixture upload. It restores the database and object into separate targets, checks the recovered ledger and attachment bytes through the API, and verifies that anonymous and unauthorized reads are blocked. It also checks the response to a missing or corrupted object.

Before release, repeat the acceptance checks on the target staging origin. Confirm the real proxy certificate and browser login, scoped private object uploads and reads, and successful restore of both database and bucket objects from the same recovery point. Record owners and the agreed backup schedule, retention, RPO, RTO, and rollback cutoff. Obtain owner approval before admitting production users.
