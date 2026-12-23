# XyricSphere development standards

- Work in the standalone XyricSphere repository. Use XyricSphere fixtures, databases, session secrets, storage buckets and release settings.
- Keep Next.js UI in the frontend, validated REST routes and use cases in the API, and PostgreSQL migrations in the database workspace. Browser code requests data through the versioned API.
- Apply Zod validation at the route boundary. Perform authorization against the current account and organization scope, and record privileged actions. Use bounded reads and consistent problem responses.
- Use stable record codes and domain transactions. Protect mutable balances at posting time and preserve original ledgers and audit history. Use retries and idempotency keys where an operation might be replayed.
- Commit additive Drizzle migrations and metadata together. Test with synthetic records and verify both empty and preceding-release schemas.
- Reuse front-end components and tokens. Provide labeled inputs, focus recovery, keyboard navigation, responsive tables and clear loading, empty and error states. Reports and exports use the same filters and date semantics.
- Keep secrets in process injection or a private secret manager. Use environment templates for variable names and non-secret defaults. Avoid customer data, credentials or file contents in fixture commits or logs.
- Review a focused diff and run the tests, typecheck and relevant production builds. Record evidence and update the phase status for the affected workflow.

See [contribution guidance](../CONTRIBUTING.md) and the [testing strategy](XYRIC_SPHERE_TESTING_STRATEGY.md).
