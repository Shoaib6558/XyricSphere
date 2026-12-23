# Shared workspace

The shared workspace is a PostgreSQL-backed slice of XyricSphere. It supports sign-in, main categories and subcategories, inventory catalogue creation, stock receipts, consumable issues, valuation, role administration, and server audit history. Open **Shared workspace** from the demo or visit `/shared-workspace`.

The demo at `/` keeps its workflow and photos in IndexedDB. Demo records are separate from shared records.

## Local setup

1. Provision a dedicated XyricSphere PostgreSQL database and export its `DATABASE_URL`. Follow [developer setup](developer-setup.md) for the tools and project directory.
2. Provide a dedicated Redis connection string as `XYRIC_REDIS_URL`. For temporary loopback development, the following starts a disposable Redis service.

```powershell
docker run --detach --rm --name xyric-sphere-dev-redis --publish 127.0.0.1:56391:6379 redis:8.4-alpine
$env:XYRIC_REDIS_URL = 'redis://127.0.0.1:56391'
$env:XYRIC_WEB_ORIGIN = 'http://127.0.0.1:3100'
$xyricSessionInput = Read-Host 'XyricSphere session secret' -AsSecureString
$env:XYRIC_SESSION_SECRET = [System.Net.NetworkCredential]::new('', $xyricSessionInput).Password
```

Use a randomly generated secret of at least 32 bytes from your secret manager. Session configuration and database credentials belong in the API terminal.

3. Apply migrations, build the API, and use an operator shell to create your first administrator. The migrations install the default main categories and subcategories.

```powershell
npm.cmd run db:migrate
npm.cmd run build:api
$env:XYRIC_ACCOUNT_EMAIL = Read-Host 'Administrator work email'
$env:XYRIC_ACCOUNT_NAME = Read-Host 'Administrator display name'
$env:XYRIC_ACCOUNT_ROLE = 'super_admin'
$xyricPasswordInput = Read-Host 'Administrator password (at least 15 characters)' -AsSecureString
$env:XYRIC_ACCOUNT_PASSWORD = [System.Net.NetworkCredential]::new('', $xyricPasswordInput).Password
npm.cmd run account:create --workspace @xyric-sphere/api
Remove-Item Env:XYRIC_ACCOUNT_PASSWORD
```

Use the same command with another email and role to create more accounts. Existing email addresses are rejected.

4. In the API terminal, run `npm.cmd run dev:api`. In a second terminal, run `npm.cmd run dev:web`. Sign in at [the shared workspace](http://127.0.0.1:3100/shared-workspace).

## Configuration

| Variable | Used by | Effect |
| --- | --- | --- |
| `DATABASE_URL` | API, migrations, provisioning | Dedicated XyricSphere PostgreSQL connection |
| `XYRIC_REDIS_URL` | API | Dedicated Redis connection for sessions and login limits |
| `XYRIC_SESSION_SECRET` | API | Secret used by the session middleware |
| `XYRIC_WEB_ORIGIN` | API | Exact allowed browser origin for write requests, with HTTPS required outside loopback |
| `XYRIC_API_ORIGIN` | Next.js configuration | Destination of the same-origin API rewrite. Defaults to `http://127.0.0.1:4100`. Set before a web build or development startup. |
| `API_HOST`, `API_PORT` | API | Default listen address and port are `127.0.0.1` and `4100` |

For hosted environments, keep PostgreSQL and Redis private, terminate HTTPS at your trusted web proxy, and use a dedicated runtime database role without migration ownership. The runtime role needs insert and select access to stock movements and audit entries. Only the deployment role needs schema-change permissions. The current configuration models a single organization per deployment.

## Optional private attachments

Provision a private S3-compatible bucket for XyricSphere before enabling shared photos and PDFs. Supply all five settings to the API.

| Variable | Value |
| --- | --- |
| `XYRIC_S3_ENDPOINT` | S3-compatible HTTPS endpoint, or a loopback HTTP endpoint for local testing |
| `XYRIC_S3_REGION` | Region configured on the storage service |
| `XYRIC_S3_BUCKET` | Dedicated private bucket name |
| `XYRIC_S3_ACCESS_KEY` | Access key supplied through the API secret manager |
| `XYRIC_S3_SECRET_KEY` | Secret key supplied through the API secret manager |

Give the service identity permission to put, read, and clean up objects under the `xyric-sphere/` prefix. Keep the bucket private. The API checks the signed-in role and serves attachments through the same origin. Item records accept JPG, PNG, and WebP. Stock movement records also accept PDF. Each file is limited to 5 MB, with up to five per record. Users can attach a file during creation or open **Attachments** on a saved record.

Upload metadata and audit events commit together. If PostgreSQL fails after an upload, the service checks for a committed reference before cleaning up the object. Configure an operator reconciliation procedure for objects left behind after a process or network failure. See [AWS S3 JavaScript SDK examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html) and the [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

## Role and workflow boundaries

- Super administrators manage account roles and read server audit history. Provision new accounts from the operator CLI.
- Inventory managers and super administrators can create categories and catalogue items, post receipts, and post consumable issues.
- The [valuation guide](categories-and-valuation.md) explains the cost basis and how to export shared quantity and value summaries.
- HR managers and viewers can read the shared catalogue and recent stock movements.
- Audit and stock histories are append-only under the database migration. Stock issues check available quantity inside the posting transaction. An exact retry with the same key returns the original movement.
- Shared employee records, asset assignments and returns, maintenance, and private attachments on those future records remain pending. The demo supports those workflows with browser-local data.

Reference implementation guidance comes from the [Express session documentation](https://expressjs.com/en/resources/middleware/session/) and the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
