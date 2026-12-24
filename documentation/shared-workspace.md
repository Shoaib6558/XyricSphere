# Shared workspace

The shared workspace is a PostgreSQL-backed slice of XyricSphere. It supports sign-in, main categories and subcategories, inventory catalogue editing, serialized assets, employee handovers and returns, procurement, stock receipts, consumable issues, valuation, organization, branch and location setup, the employee directory, configurable role permissions, and server audit history. Open **Shared workspace** from the demo or visit `/shared-workspace`.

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

3. Apply migrations, build the API, and use an operator shell to create your first administrator. The migrations install default main categories and subcategories for Default Organization. Additional organizations start with an empty catalogue.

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

After provisioning the first administrator, use **Settings → Create user** to add accounts in that organization. Existing installations and accounts stay in the organization named **Default Organization** until an administrator renames it.

- To provision an account in an existing organization, provide its UUID through `XYRIC_ACCOUNT_ORGANIZATION_ID`. Omit this setting to use Default Organization.
- To provision a new organization, provide `XYRIC_NEW_ORGANIZATION_NAME` instead and set `XYRIC_ACCOUNT_ROLE` to `super_admin`. The organization, roles and first account commit together. The command reports the organization UUID.
- Each account has one organization and a globally unique login email. Configure organization details, branches and locations in the web workspace. The operator command provisions the first administrator and new organizations.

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

For hosted environments, keep PostgreSQL and Redis private, terminate HTTPS at your trusted web proxy, and use a dedicated runtime database role without migration ownership. The runtime role needs insert and select access to stock movements and audit entries. Only the deployment role needs schema-change permissions. The migrated API scopes business records to the organization on the current account. Apply the Phase 2 migration before starting the updated service.

## Optional private attachments

Provision a private S3-compatible bucket for XyricSphere before enabling shared photos and PDFs. Supply all five settings to the API.

| Variable | Value |
| --- | --- |
| `XYRIC_S3_ENDPOINT` | S3-compatible HTTPS endpoint, or a loopback HTTP endpoint for local testing |
| `XYRIC_S3_REGION` | Region configured on the storage service |
| `XYRIC_S3_BUCKET` | Dedicated private bucket name |
| `XYRIC_S3_ACCESS_KEY` | Access key supplied through the API secret manager |
| `XYRIC_S3_SECRET_KEY` | Secret key supplied through the API secret manager |

Give the service identity permission to put, read, and clean up objects under the `xyric-sphere/` prefix. Keep the bucket private. The API checks the signed-in role and serves attachments through the same origin. Item records accept JPG, PNG, and WebP. Asset records accept the same image formats. Stock movement records also accept PDF. Each file is limited to 5 MB, with up to five per record. Users can attach a file during creation or open **Attachments** on a saved record.

Upload metadata and audit events commit together. If PostgreSQL fails after an upload, the service checks for a committed reference before cleaning up the object. Configure an operator reconciliation procedure for objects left behind after a process or network failure. See [AWS S3 JavaScript SDK examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html) and the [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

## User accounts and master data

Under **Settings**, open **Create user** and enter a display name, unique work email, role, and password of 15 to 128 characters. The account belongs to the signed-in administrator’s organization. Share its password privately. The administrator can edit another user’s role in the same list. Use **Master data** to open the relevant directory and **Organization setup** to manage branches and locations.

## Role and workflow boundaries

- **Settings** groups user accounts, role permissions, organization setup, audit history, and links to categories, employees, departments, designations, inventory, and suppliers.
- Super Administrators manage account roles and role permissions for their own organization. An administrator can ask a second administrator to change their role. Administrator permissions are fixed.
- Inventory Manager starts with inventory reading, catalogue writing, stock posting, and attachment writing. HR Manager, HR Officer, Procurement Officer, Finance Manager, Department Manager, and Management Viewer start with inventory reading. Organizational management and audit access can be granted independently. Inventory writes require inventory reading.
- Open **Organization setup** in the shared workspace to rename the organization, add or edit branches and locations, and see generated codes. Locations belong to a branch in the same organization. Employee profiles can reference one office location. The current permissions apply at organization level.
- The [valuation guide](categories-and-valuation.md) explains the cost basis and how to export shared quantity and value summaries.
- Audit and stock histories are append-only under the database migration. Stock issues check available quantity inside the posting transaction. An exact retry with the same key returns the original movement.

## Inventory and individual assets

- Open **Inventory** and choose **Add new** in the Products list. Enter a product name, select a main category and choose **Fixed asset by quantity**, **Serialized fixed asset**, or **Consumable**. Add SKU, brand, model, unit, description, minimum stock, default location, and reference cost as needed. Open an item by name to edit it. Use **Catalogue view** to find archived items and restore them. An item with stock on hand stays in the current catalogue.
- Use **Manage main categories and subcategories** to add or rename categories. Renaming keeps existing item links and parent relationships.
- For a serialized receipt, enter one unique serial number per line and match the receipt quantity. Up to 100 serials can be posted per receipt. The system saves the stock movement, individual `AST-` codes and audit records together. Existing fixed stock remains quantity-tracked. Tracking can change before the first stock posting.
- Open **Asset register** to search by asset code, serial number or item and filter by location. Open an asset to see its receipt, warranty, notes and history. Configure private object storage to attach a photo or PDF when posting a receipt and to add photos to the saved asset. Catalogue and asset photos accept JPG, PNG, and WebP.
- An asset keeps the receipt location, or inherits the catalogue item's default location when the receipt omits a location. Item availability and valuation still come from the stock ledger. The asset register identifies the units without adding to stock a second time.

Apply migration 0006 before starting the updated API against an existing shared database.

## Handovers, returns, and clearance

1. Open **Assignments** and choose **New handover**. Pick an employee, record the posting date and expected return date, then add equipment lines. Select the exact asset for a serialized item or specify quantities for a pooled item. Users with stock posting permission can add consumables as one-way issues.
2. Post the handover to save each line and its ledger entry together. The posted record has **Print handover** and **Print acknowledgment** actions. The acknowledgment checkbox records confirmation received by the operator. Signed paperwork can be saved as an attachment.
3. Open **Returns**, choose a handover and select an outstanding line. Enter the actual quantity and condition. A good return restores availability. Damaged and under-repair units remain held and unavailable. Missing and lost units leave the held balance and remain visible as recorded exceptions.
4. Open **Employee clearance** or use **View employee clearance** from the employee profile. The checklist shows outstanding equipment, recorded missing or lost outcomes, and the originating handovers. Employees with outstanding equipment must return it before their profiles can be archived.

When private object storage is configured, both posting forms accept a photo or PDF. Open **Handover attachments** or **Return attachments** to add evidence later. This evidence belongs to the handover or return. The stock movement stores the inventory effect.

Apply migration 0007 before starting the updated API against an existing shared database. HR Managers, HR Officers, and Inventory Managers receive handover permissions by default. The migration preserves existing restrictions on employee or stock access. Administration can configure assignment read and manage grants. Managing handovers requires assignment read and inventory read. Issuing consumables in a handover also requires stock posting permission.

## Procurement and goods receipts

1. Open **Procurement → Suppliers** and add a supplier. The system assigns a stable `SUP-` code. Close all open orders before archiving a supplier.
2. Open **Purchase requests**, select catalogue items and quantities, and submit the request. An approver can approve it or reject it with a reason.
3. Open the approved request and choose **Create purchase order**. Pick an active supplier, enter an order date and currency, and price each approved line. Each request can produce one order.
4. Open the order and choose **Receive delivery**. Enter the delivery reference and quantities. For serialized items, enter one unique serial per unit and optionally record location and warranty. Posting updates the stock ledger and asset register together.
5. The order shows ordered, received, and outstanding quantities, plus ordered and received values. An order closes automatically when fully received. Choose **Close unreceived balance** and record a reason if remaining units are canceled.
6. Under **Catalogue**, choose **Low stock only** in the **Stock level** filter to find items whose available quantity is at or below a positive minimum.

Attach a photo or PDF while receiving or later through **Delivery attachments** when private object storage is configured.

Apply migration 0008 before starting the updated API against an existing shared database. Procurement Officers manage suppliers and orders. Finance Managers decide requests. Inventory Managers can read procurement and post deliveries. Posting and uploading delivery evidence require procurement read and stock posting permission.

## Asset maintenance and lifecycle

Open **Asset register**, select an individual serialized asset, and go to **Asset lifecycle**. Report an issue and record inspection, repair, completion, or an unrepairable outcome. Enter the provider and repair cost when available. Warranty coverage is shown against the expiry date recorded when the event was posted. Only completed repair returns a unit to available stock. Return assigned equipment through **Handovers and returns** before starting maintenance.

Use **Report missing** when the unit leaves accountable stock. **Recover for inspection** restores it as held, damaged, and unavailable until repaired. A missing unit can be confirmed as lost, and a known unit can be disposed of. Each event preserves its history and updates the stock ledger where applicable. With private storage enabled, add a photo or PDF during posting or via **Lifecycle attachments**.

Authorized finance users can set depreciation on a unit with a priced receipt. Choose the in-service date, useful life in full months, and residual value in the receipt currency. The immutable basis uses the original receipt cost. The report calculates straight-line book value through the selected date, capped at the residual value, and stops accruing on confirmed loss or disposal. It is an inventory report calculation.

Apply migration 0009. Inventory Managers can post lifecycle events and Finance Managers can set depreciation basis by default when their roles retain inventory access.

## Shared reports

Choose **Reports** in the sidebar and pick a report from the searchable secondary menu. The preview fills the workspace. **Back to report list** restores the menu. Reports run on shared PostgreSQL records. Choose an as-of date for balances, valuation, allocation, or depreciation. Use a date range for transaction history. Filter by main category, subcategory, or text such as an item code, employee name, department, or serial number where displayed.

The inventory valuation uses the latest priced receipt through the cutoff and the configured item cost as a fallback. Held and available quantities are calculated from separate stock ledger effects. Category labels, item settings, and catalogue fallback prices reflect the current master data. Currency totals are shown separately. Assignment, clearance, and return reports require assignment read access.

**Export CSV** downloads all matching rows up to 10,000 per export. Narrow the filters if the export exceeds that limit. **Print current page** prints the visible page and its date and page reference.

## Employee directory

1. Sign in to the shared workspace and open **Employees**. Create a department and a designation on their respective tabs before adding an employee. HR Manager and HR Officer get employee read and manage permissions by default. A Super Administrator can grant those permissions through **Role permissions**.
2. Add the employee's full name, department, designation, joining date and employment status. Optionally enter work email, contact number and an existing office location. XyricSphere generates the employee code. The work email is unique within the organization when supplied.
3. Use the **Directory** tab to search by employee name or code, apply department, designation, status and location filters, and open the employee's current profile and employment history.
4. Archive profiles to move them to the archived view. Restore returns the same code and previous employment status. A department or designation in use by an unarchived employee must be replaced on those profiles before it can be archived. Restore the referenced masters first if they were archived after the employee.

Apply migration 0005 to an existing shared database before starting the updated API. The shared employee master is owned by XyricSphere. Sample employees in the browser demo remain in the demo store. Employment history records the actor, timestamp, employment details and changed field names. Work email and phone values are kept on the current profile.

Reference implementation guidance comes from the [Express session documentation](https://expressjs.com/en/resources/middleware/session/) the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), and the [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
