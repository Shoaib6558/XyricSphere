# XyricSphere testing strategy

## Current baseline

From the standalone root, run `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build:api` and `npm.cmd run build:web`. The Node test runner covers prototype behavior and API health, configuration and password verification. The automated suite uses representative in-memory prototype records and stubbed readiness callbacks. Phase approval uses the [phase record](PHASE_STATUS.md) for evidence.

## Planned release coverage

| Level | Required evidence |
| --- | --- |
| Unit | Lifecycle transitions, inclusive dates, current versus historical balances, missing prices, per-currency totals, custom fields, stock and category invariants |
| Database and API | Fresh and upgrade migrations, server authorization and branch scope, cross-organization isolation, role changes, database constraints, duplicate retries, excess issues, double assignment, partial returns and rollback after a failed line |
| Media | Permission to upload and view, wrong type or size, attachments before and after posting, duplicate upload retries, object and database failure, backup and restored access |
| Browser | Login, protected navigation, category accordion and submenu, report sidebar to full-screen report, keyboard and narrow viewport behavior, date and filter interaction, persisted posts and export parity |
| Operations | Same-origin requests through the real HTTPS proxy, health and logging, migrations before switch-over, backup and isolated restore including an attachment sample, and rollback rehearsal |

Keep current unit coverage when adding Playwright. Use isolated PostgreSQL, Redis and private object storage with synthetic data for integration runs. Capture commands, service versions and known omissions. A passing browser prototype test establishes the browser behavior. Shared release acceptance also requires server authorization, durable writes and database-level integrity evidence.
