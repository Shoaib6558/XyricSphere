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

Run `docker compose down` to stop the application and retain the PostgreSQL volume. Local Compose starts without private attachment storage. The production phase covers the HTTPS proxy, storage service, backups and restore drill.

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

Production proxy configuration, a backup schedule and a restore drill remain P9 deliverables.
