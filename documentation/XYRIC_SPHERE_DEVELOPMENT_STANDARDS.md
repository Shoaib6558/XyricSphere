# XyricSphere development standards

- Work in the standalone XyricSphere repository. Use XyricSphere fixtures, databases, session secrets, storage buckets and release settings.
- Keep Next.js UI in the frontend, validated REST routes and use cases in the API, and PostgreSQL migrations in the database workspace. Browser code requests data through the versioned API.
- Apply Zod validation at the route boundary. Perform authorization against the current account and organization scope, and record privileged actions. Use bounded reads and consistent problem responses.
- Use stable record codes and domain transactions. Protect mutable balances at posting time and preserve original ledgers and audit history. Use retries and idempotency keys where an operation might be replayed.
- Commit additive Drizzle migrations and metadata together. Test with synthetic records and verify both empty and preceding-release schemas.
- Reuse front-end components and tokens. Provide labeled inputs, focus recovery, keyboard navigation, responsive tables and clear loading, empty and error states. Reports and exports use the same filters and date semantics.
- Keep secrets in process injection or a private secret manager. Use environment templates for variable names and non-secret defaults. Avoid customer data, credentials or file contents in fixture commits or logs.
- Review a focused diff and run the tests, typecheck and relevant production builds. Record evidence and update the phase status for the affected workflow.

## UI system

- Use the Manrope typography, navy shell, semantic colors and focus rules in [globals.css](../frontend/app/globals.css). Reuse the [buttons, fields, dialogs and status badges](../frontend/app/prototype/ui.tsx) before adding new primitives.
- Reuse the [search and filter controls](../frontend/app/prototype/filter-controls.tsx). A report title, date scope, actions and filters precede the table. Wrap controls on narrow screens and keep horizontal scrolling inside the table.
- Preserve native category disclosures and the keyboard interaction of the secondary report sidebar and mobile report drawer. Focus the report search when its list opens and the report when a user selects it.

See [contribution guidance](../CONTRIBUTING.md) and the [testing strategy](XYRIC_SPHERE_TESTING_STRATEGY.md).
