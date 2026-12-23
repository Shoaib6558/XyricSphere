# XyricSphere private deployment plan

Phase 0 defines the topology and release checks. Current local setup uses the [developer guide](../docs/developer-setup.md), [shared workspace guide](../docs/shared-workspace.md) and [operations runbook](../docs/operations.md).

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

Dockerfiles, Compose, proxy configuration, a backup schedule and a restore drill are tracked for delivery after Phase 0 approval.
