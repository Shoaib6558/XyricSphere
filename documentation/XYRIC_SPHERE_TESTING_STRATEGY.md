# XyricSphere testing strategy

## Current baseline

From the standalone root, run `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build:api` and `npm.cmd run build:web`. The Node test runner covers prototype behavior and API health, configuration and password verification. The automated suite uses representative in-memory prototype records and stubbed readiness callbacks. Phase approval uses the [phase record](PHASE_STATUS.md) for evidence.

## Browser and startup checks

Set `$env:PLAYWRIGHT_SKIP_BROWSER_GC = '1'` in PowerShell before running `npm.cmd exec -- playwright install chromium --only-shell` so the installation preserves cached browsers for other projects. Install Chromium once per development environment and start the built web app with `npm.cmd run start:web`. Run `npm.cmd run test:browser` to verify category navigation, browser persistence, the full-screen report, filter retention, CSV download and the mobile report drawer. Run `npm.cmd run test:smoke` to verify both workspace pages respond. Both commands accept an alternate origin through `XYRIC_TEST_ORIGIN`.

## Organization integration checks

Run `npm.cmd run test:integration` with an empty database named `xyric_sphere_test` or `xyric_sphere_test_<suffix>` and disposable Redis. Supply their URLs through `XYRIC_TEST_DATABASE_URL` and `XYRIC_TEST_REDIS_URL`. The test applies the original schema first, seeds synthetic records, upgrades through Phase 2 and Phase 3, and checks retained values, authorization, cookies, and organization isolation across database and API paths. Handover tests also verify atomic rollback, concurrent custody, partial returns, held value, clearance, and isolated evidence. Employee assertions cover stable codes, scoped lookup validation, current revisions, contact privacy, and append-only history. Attachment tests use an in-memory object client.

For the shared browser test, start the built frontend and API against a separate fresh test database. Provision a Super Administrator and a Management Viewer in the same organization. Set `XYRIC_TEST_ORIGIN`, `XYRIC_TEST_ADMIN_EMAIL`, `XYRIC_TEST_VIEWER_EMAIL`, and `XYRIC_TEST_PASSWORD` for those disposable accounts, then run `npm.cmd run test:browser:shared`. The test changes that organization's name, master records, and viewer permissions. It walks through employee creation, status edits, archive and restore, and checks that a viewer without employee access cannot open the directory.

## Planned release coverage

| Level | Required evidence |
| --- | --- |
| Unit | Lifecycle transitions, inclusive dates, current versus historical balances, missing prices, per-currency totals, custom fields, stock and category invariants |
| Database and API | Fresh and upgrade migrations, server authorization and branch scope, cross-organization isolation, role changes, database constraints, duplicate retries, excess issues, double assignment, partial returns and rollback after a failed line |
| Media | Permission to upload and view, wrong type or size, attachments before and after posting, duplicate upload retries, object and database failure, backup and restored access |
| Browser | Login, protected navigation, category accordion and submenu, report sidebar to full-screen report, keyboard and narrow viewport behavior, date and filter interaction, persisted posts and export parity |
| Operations | Same-origin requests through the real HTTPS proxy, health and logging, migrations before switch-over, backup and isolated restore including an attachment sample, and rollback rehearsal |

Keep current unit coverage when adding Playwright. Use isolated PostgreSQL, Redis and private object storage with synthetic data for integration runs. Capture commands, service versions and known omissions. A passing browser prototype test establishes the browser behavior. Shared release acceptance also requires server authorization, durable writes and database-level integrity evidence.
