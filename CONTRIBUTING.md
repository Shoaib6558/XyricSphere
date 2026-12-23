# Contributing to XyricSphere

Start from the [developer setup guide](documentation/developer-setup.md). Check the [roadmap](ROADMAP.md) for the phase you are working on and the [project brief](PROJECT-BRIEF.md) for the workflow requirements.

## Make a change

1. Create a focused branch from `main` and inspect the relevant implementation, tests, and documented behavior.
2. Follow the [architecture boundaries](documentation/architecture.md). Keep business validation and permissions in Express. Keep reusable UI primitives in the web app and use Tailwind with the existing theme tokens.
3. When behavior changes, add or update focused tests. Include invalid inputs, role restrictions, state transitions, and retries where the workflow depends on them.
4. Update the relevant developer docs when you change an API, database schema, configuration, or operational procedure. Update the roadmap when a phase milestone is verified.

## Run the checks

From the project root in PowerShell:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build:web
git diff --check
```

`typecheck` checks the web TypeScript and compiles the database and API workspaces. Run `npm.cmd run build:api` when verifying the API build on its own. The current automated tests cover Express health endpoints and prototype inventory, return, and attachment rules. Run the [API smoke checks](documentation/api.md#smoke-checks) with a dedicated PostgreSQL database for migration or readiness changes.

For UI work, verify desktop and narrow widths, keyboard focus, field labels, and loading, empty, error, and success states where applicable. Changes to posting, returns, or stock movements need database-backed tests for duplicate submissions, concurrent requests, and transaction rollback. Attachment changes need the [photo acceptance checks](documentation/photo-attachments.md#acceptance-checks).

## Submit the change

In the pull request, describe the workflow change, commands run and results, and any migration or deployment steps. Include screenshots for material UI changes. Use synthetic test data and keep credentials, employee data, invoices, and private images out of commits and review artifacts.
