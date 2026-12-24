# XyricSphere phase status

The assessment starts from standalone commit `24541b4`. Status describes delivery of each phase as a whole, including persistent and authorized workflows where applicable.

| Phase | Status | Evidence or gap |
| --- | --- | --- |
| P0 Requirements and architecture | APPROVED | Owner approved the standalone architecture, target layout and delivery phases. |
| P1 UI and design system | APPROVED | Workspace layout, local Compose and browser-verified category and report navigation delivered. |
| P2 Authentication and organization | APPROVED | Organization profiles, branch and location masters, eight roles with configurable grants, and organization isolation for shared workflows. |
| P3 Employee management | APPROVED | Protected employee, department and designation records with scoped search, history, archive and restore. |
| P4 Inventory and asset master | APPROVED | Editable catalogue, serialized receipts and individual assets with scoped media and audit history. |
| P5 Assignments and returns | APPROVED | Atomic employee handovers, partial returns, immutable ledger history, clearance and private evidence. |
| P6 Procurement and stock | APPROVED | Suppliers, purchase approvals and orders, partial goods receipts, early closure, low-stock filtering, and private evidence. |
| P7 Maintenance and lifecycle | APPROVED | Serialized lifecycle events, maintenance and recovery, disposal, evidence, and receipt-based depreciation. |
| P8 Reporting and analytics | APPROVED | Nineteen protected shared reports with date and category filters, CSV export, and print. |
| P9 Testing and private deployment | TESTING | Loopback staging, application rollback, PostgreSQL restore, and paired private S3 recovery verified. Private staging acceptance and final release sign-off are pending. |

Use these status values for future updates. `NOT STARTED`, `IN PROGRESS`, `IMPLEMENTED`, `PARTIALLY IMPLEMENTED`, `TESTING`, `APPROVED`, `BLOCKED`.

## Owner approval

The owner approved the completed development phases through P8 and continuation to private staging. Phase 9 requires verification on the designated host and final release sign-off after those checks.

## Technical risk register

| Priority | Risk | Mitigation and phase |
| --- | --- | --- |
| High | New workflows could expose records if they omit the organization scope. | P2 added scoped keys and queries and tested catalogue, valuation, posting, attachments and audit isolation. Extend these checks to P3?P8 workflows and exports. |
| High | Browser-only workflow guards provide no concurrent integrity for shared assignment and returns. | P4–P7 add transactional stock and lifecycle rules with concurrent assignment, issue and return tests. |
| High | Hosting outside loopback changes the HTTPS cookie and proxy path, and media needs a trusted private HTTPS endpoint. | P2 and P9 verify proxy trust, session cookies, login throttling, and object storage connectivity inside the actual container topology. |
| High | A database restore could leave missing private attachments or orphaned objects. | P4 and P9 align database and object recovery, reconcile references and drill a restore. |
| Medium | Directory moves can break npm workspace resolution, migration paths, open shortcuts and preview startup. | P1 reviews tracked moves and tests root commands, both startup paths and a dedicated database upgrade. Preserve the local web origin. |
| Medium | Historical value totals may diverge between views and exports, especially with unpriced items and multiple currencies. | P8 defines valuation, cutoff, organization timezone and currency rules with fixtures, and compares report output to ledger entries. |
| Medium | The prototype can be mistaken for the shared application. | Keep demo labeling and synthetic data explicit. Route operational users to the protected application during release acceptance. |

## Verification

- `npm.cmd test` passed all 26 existing tests. `npm.cmd run typecheck` and `npm.cmd run build:api` passed.
- `npm.cmd ci --offline --no-audit --no-fund` and `npm.cmd run build:web` passed in an isolated export of the baseline with its own dependencies. The in-place web build encountered a log locked by the running preview.
- The existing preview responded with HTTP 200 for `/` and `/shared-workspace`. These requests verify reachable pages. Database-backed workflow integration and the production recovery drill remain phase gates.

## Phase 0 acceptance

- [x] Assessed the source, dependencies, migrations, tests and operating guides in the standalone repository.
- [x] Recorded the current and target structures and the layout migration approach.
- [x] Recorded requirements, architecture, database relationships, module dependencies, access boundaries and private deployment.
- [x] Recorded P0–P9 dependencies, technical risks, testing strategy and release gates.
- [x] Owner approved Phase 0 and authorized P1.

## Phase 1 verification

- `npm.cmd test` passed 26 tests. `npm.cmd run typecheck`, `npm.cmd run build:web` and `npm.cmd run db:generate` succeeded. Drizzle reported no schema changes.
- `npm.cmd run test:smoke` returned HTTP 200 on both web pages. All three Chromium checks passed against the Compose test origin and again against the new preview on port 3100.
- Local Compose configuration validated and the image built. The isolated stack ran migrations and passed the anonymous denial, login, catalogue read and persisted category checks. The migration replay preserved the existing data and four migration entries.
- Phase 1 covers the repository layout, navigation and local runtime. Protected employee and asset workflows, production HTTPS, private object storage provisioning and release recovery remain on the roadmap.

## Phase 2 acceptance

- The shared workspace supports organization setup, branches and locations, account role assignment and role permission editing. Organization changes and role changes create audit events.
- Migration 0004 assigns existing accounts and records to Default Organization. Organizations have separate role grants and inventory data. Each account belongs to one organization.
- Branch and location masters are available for the employee and asset phases. Branch-specific operational access follows when those records are linked to their locations.

## Phase 2 verification

- `npm.cmd test` passed 26 tests. Type checking, the API build, and the production web build passed. `npm.cmd run db:generate -- --name verify_phase2` reported no pending schema changes.
- `npm.cmd run test:integration` passed against disposable PostgreSQL and Redis. The suite checked Phase 1 data preservation, repeat migration, permission grants and revocation, organization isolation across catalogue, stock, valuation, attachments and audit, and append-only history.
- A fresh `npm.cmd run db:migrate` succeeded. `npm.cmd run test:browser:shared` passed administrator setup and mobile viewer checks through the built web and API. All three prototype browser checks also passed.

## Phase 3 verification

- All 26 existing tests, type checking, and the API and web builds passed. Drizzle reported no pending schema changes.
- The PostgreSQL and Redis integration suite applied migration 0005 after a provisioned Phase 2 schema and reapplied migrations successfully. It checked retained permissions and inventory history, stable employee codes, organization isolation, stale edits and append-only employment history.
- A fresh database migration passed. The shared workspace browser check verified departments, designations, employee profiles, status edits, and archive and restore. Three prototype browser checks passed. Both local preview pages returned HTTP 200.
- The directory is separate from the browser demo. Automatic asset clearance depends on the protected assignment and return workflows scheduled for P5.

## Phase 4 verification

- Type checking, API and web builds, and the 26 existing tests passed. Drizzle reported no pending schema changes.
- Migration 0006 was tested both after a populated Phase 3 schema and on a fresh database. The API checks covered legacy balances, unique serials, receipt retries, archive rules, concurrent posting, scoped media authorization and asset history. Object storage used the integration fixture.
- Shared-workspace browser coverage exercised catalogue editing, serialized receipt posting, the asset register and details. Employee and demo browser checks passed. Both local preview pages returned HTTP 200.
- Existing pooled fixed stock retains quantity tracking. Assignments and returns are scheduled for P5. Shared photo uploads require private object storage.

## Phase 5 verification

- All 26 existing tests, type checking, and the API and web builds passed. Drizzle reported no pending schema changes.
- PostgreSQL and Redis integration passed for fresh and populated upgrades, atomic rollback, duplicate serialized custody, competing returns, exact retries, partial returns, held value, preserved role restrictions, historical stock, employee clearance, and scoped evidence. Tests used a private object storage fixture.
- The shared browser workflow covered a serialized handover, a damaged return, the clearance checklist, and viewer access. All three demo browser checks passed. Both preview pages responded with HTTP 200.
- Procurement remains scheduled for P6. Maintenance and loss resolution remain scheduled for P7.

## Phase 6 verification

- `npm.cmd test` passed 26 tests. Type checking and the production web and API builds passed. `npm.cmd run db:generate -- --name verify_phase6` found no schema drift.
- `npm.cmd run test:integration` checked a populated upgrade and repeat migration, organization and role isolation, approval, exact retries, competing receipts, receipt valuation, automatic completion, early closure, and private evidence using a storage fixture.
- A fresh `npm.cmd run db:migrate` passed. `npm.cmd run test:browser:shared` covered supplier setup through partial receipt and early closure. The three demo browser checks and `npm.cmd run test:smoke` also passed.

## Phases 7–9 verification

- Lifecycle integration covers role and organization isolation, stock availability, immutable history, duplicate retries, maintenance costs, recovery, disposal, and private evidence through the storage fixture.
- All 19 reports are exercised by the PostgreSQL-backed integration suite. Fixtures compare historical held and available stock, test assignment access, and match depreciation and export values. Chromium exercises the lifecycle workflow, report search, and export.
- The release rehearsal verifies populated and fresh migrations, database backup and restore, HTTPS session behavior through a local reverse proxy, and browser smoke tests. The Docker image built successfully and a fresh Compose instance passed authenticated sign-in and reporting through its web proxy. The rendered proxy template also passed an Nginx configuration check with a temporary certificate. The private attachment rehearsal restored PostgreSQL metadata and file bytes into separate recovery targets using two HTTPS MinIO instances. The normal API served the recovered file only to an authorized account and rejected a same-size corrupted object. The [staging rehearsal](../scripts/verify-staging.ps1) verified real Nginx ingress, trusted TLS, secure sessions, stock posting and export, container recreation, rollback to a locally available previous release image, and reapplying the candidate against the same migrated database. Target-host acceptance requires the actual certificate, object storage, backup schedule, and operating ownership.
- The [local testing workspace](DEPLOYMENT_GUIDE.md#local-shared-workspace-testing) passed sign-in, stock receipt, private image upload and retrieval, and reporting through the web proxy. After recreating the application and storage containers, Chromium opened the persisted item, rendered its image, displayed the inventory report, and signed out.

See the [architecture assessment](XYRIC_SPHERE_ARCHITECTURE.md) and [roadmap](XYRIC_SPHERE_MODULE_ROADMAP.md).
