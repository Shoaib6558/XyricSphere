# API reference

The standalone Express service listens on `http://127.0.0.1:4100` by default. All current routes are under `/api/v1`. The health endpoints are unauthenticated and return JSON with `Cache-Control: no-store`.

| Method and path | Response | Meaning |
| --- | --- | --- |
| `GET /api/v1/health/live` | `200 {"status":"ok"}` | Express can respond. |
| `GET /api/v1/health/ready` | `200 {"status":"ready"}` | The API can query the migrated inventory items table. An empty table passes. |
| `GET /api/v1/health/ready` | `503 {"status":"unavailable"}` | Database configuration is missing or the database query failed. |

Business endpoints and authentication are planned. Add their request schemas, response bodies, permissions, error cases, and examples to this reference when routes ship.

## Smoke checks

With the API running in another terminal:

```powershell
curl.exe -i http://127.0.0.1:4100/api/v1/health/live
curl.exe -i http://127.0.0.1:4100/api/v1/health/ready
```

With a dedicated empty database and `DATABASE_URL` set before API startup, expect HTTP 200 from liveness and HTTP 503 from readiness. Run `npm.cmd run db:migrate` with the same connection string. Readiness should then return HTTP 200. Run the migration again and verify it exits successfully.
