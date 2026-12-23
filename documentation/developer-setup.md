# Developer setup

## Prerequisites

- Node.js 24 and npm 11. The project records npm 11.13.0 in `package.json`.
- Git and an individual PostgreSQL database for XyricSphere development. A local PostgreSQL 18 container is one option.
- The npm lockfile is committed. Install with `npm ci` from the XyricSphere project root.

On Windows, these commands work from PowerShell. Run each service in its own terminal.

```powershell
Set-Location -LiteralPath 'E:\XS\Xyric Sphere'
node --version
npm.cmd --version
npm.cmd ci
```

## Start the web app

```powershell
npm.cmd run dev:web
```

For a production-mode local preview, run `npm.cmd run build:web` and then `npm.cmd run start:web`. Both web commands use the same loopback origin for browser-local records.

To run the full local stack in containers, follow [Local Compose](DEPLOYMENT_GUIDE.md#local-compose).

Open [the local web app](http://127.0.0.1:3100). The prototype runs without an API or database connection. It uses sample data and keeps your changes and photos in IndexedDB in the current browser.

## Start the API with PostgreSQL

Provide a XyricSphere database connection string as `DATABASE_URL` in the same terminal used for migration and API startup. The following PowerShell prompt masks input and avoids placing the connection string in command history.

```powershell
$xyricDatabaseInput = Read-Host 'XyricSphere PostgreSQL connection string' -AsSecureString
$env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $xyricDatabaseInput).Password
npm.cmd run db:migrate
# Start the API once the migration succeeds.
npm.cmd run dev:api
```

Check [API readiness](http://127.0.0.1:4100/api/v1/health/ready). Expect HTTP 200 with `{"status":"ready"}`. See [API smoke checks](api.md#smoke-checks) for PowerShell verification commands.

### Optional disposable PostgreSQL instance

With Docker running, use the commands below in the API terminal instead of providing an existing connection string. They start a development database on loopback port `55461` with a generated password. Keep the terminal open because the connection string is scoped to that shell and its child processes.

```powershell
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
docker run --detach --rm --name xyric-sphere-dev-db --publish 127.0.0.1:55461:5432 --env POSTGRES_PASSWORD --env POSTGRES_DB=xyric_sphere_dev postgres:18.7-alpine
$env:DATABASE_URL = 'postgresql://postgres:{0}@127.0.0.1:55461/xyric_sphere_dev' -f $env:POSTGRES_PASSWORD
Remove-Item Env:POSTGRES_PASSWORD
docker exec xyric-sphere-dev-db pg_isready -h 127.0.0.1 -U postgres -d xyric_sphere_dev
```

Wait for `pg_isready` to report that PostgreSQL is accepting connections, then run `npm.cmd run db:migrate` and `npm.cmd run dev:api`. Stopping this disposable container with `docker stop xyric-sphere-dev-db` removes the container and its development data. Use a dedicated persistent database for work you need to keep.

## Runtime configuration

| Environment variable | Default | Used by |
| --- | --- | --- |
| `DATABASE_URL` | Unset | Drizzle migration command and the Express database connection. Without it the API can start, and readiness returns HTTP 503. |
| `API_HOST` | `127.0.0.1` | Express listen address |
| `API_PORT` | `4100` | Express listen port |

The API and Drizzle CLI read these values from the process environment. The repository does not load a local `.env` file for them. Inject secrets into the process through your local shell or deployment secret manager. See [shared workspace setup](shared-workspace.md) for the Redis and session configuration. The API supports optional private S3-compatible storage. Background job processing is planned.
