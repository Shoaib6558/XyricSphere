# XyricSphere architecture

## Phase 0 decision

Keep XyricSphere as one independent product and repository. The Next.js web application and Express API run as two processes in one coordinated release. Organize the API as a modular monolith with one PostgreSQL transaction boundary. Retain the existing npm workspace and Drizzle migrations. The repository reviewed is `E:/XS/Xyric Sphere`, with baseline commit `24541b4` and no configured Git remote.

## Existing stack and code assessment

| Layer | Repository evidence | Phase 0 decision |
| --- | --- | --- |
| Web | Next.js 16.5.3, React, TypeScript, Tailwind 4, Manrope, Lucide and custom UI in `app/` | Keep the app. Evaluate Shadcn UI for reusable controls during P1 and migrate incrementally if adopted. |
| API | Express 5, TypeScript and Zod in `server/api/` | Keep the versioned API and same-origin rewrite. Grow business modules behind the API. |
| Data | PostgreSQL, Drizzle and four applied-schema versions in `packages/db/` | Keep the migration history. Prisma is a greenfield option in the directive. |
| Sessions and evidence | Redis-backed cookies and login throttling, optional private S3-compatible storage | Use dedicated services. Support a self-hosted S3-compatible endpoint. |
| Analytics | Prototype charts, CSV and Excel exports, and browser print to PDF. Shared inventory valuation endpoint. | Keep current outputs and assess Recharts for future chart work. |
| Testing | Node test runner with tsx, TypeScript checks, and builds | Preserve the existing runner. Add Playwright coverage for multi-user workflows in the appropriate phases. |
| Delivery | Local scripts and operations runbook | Plan Docker Compose with a private data network and HTTPS. |

The prototype at `/` uses IndexedDB for demonstration records and photos. The shared workspace uses PostgreSQL for categories, item creation, receipts, consumable issues, valuation, account roles, audit events and optional private attachments. Shared employee master, serialized assets, assignment and return posting, procurement, maintenance and historical reports are delivery gaps. Prototype records have no automatic route into the shared workspace. Inventory movement and audit writes for supported postings already share a database transaction.

## Requested target structure

The outer tree describes product ownership. This plan uses the existing standalone checkout as the source until the approved layout change. Package manifests, the lockfile and shared TypeScript configuration also belong at the product root.

```text
XYRIC-SOLUTIONS/
├── Nexora-ERP/
└── XYRIC-SPHERE/
    ├── frontend/
    ├── backend/
    ├── database/
    ├── documentation/
    ├── tests/
    ├── deployment/
    ├── scripts/
    ├── .env.example
    ├── docker-compose.yml
    └── README.md
```

| Target | Planned source or contents |
| --- | --- |
| `frontend/` | `app/`, Next and PostCSS configuration, frontend TypeScript project and workspace package |
| `backend/` | `server/api/`, versioned routes, authorization, domain services and operator entry points |
| `database/` | `packages/db/`, Drizzle schema and all existing migrations and metadata |
| `documentation/` | Phase 0 documents plus relevant developer and operations guides from `docs/` |
| `tests/` | Existing feature and API tests, followed by integration and Playwright suites |
| `deployment/` | Docker builds, reverse proxy templates and operator assets |
| `scripts/` | Repeatable development, migration verification and operations tasks |
| Root templates | `.env.example` with variable names and safe defaults, and `docker-compose.yml` for independent hosting |

Place the layout migration at the start of P1, after approval. Use tracked moves and preserve the root npm commands, migration ordering, database package identity and API paths. Keep the local preview on the same origin where practicable because IndexedDB is origin-scoped. If the owner wants a physical directory rename, confirm the destination before cutover and check existing launch scripts.

## Module dependencies

```mermaid
flowchart TD
  UI[Web app] --> API[Same-origin REST API]
  API --> AUTH[Sessions and authorization]
  AUTH --> ORG[Organizations, locations and roles]
  ORG --> HR[Employee master]
  ORG --> CAT[Catalogue and serialized assets]
  HR --> ISSUE[Assignments and returns]
  CAT --> ISSUE
  CAT --> PROC[Suppliers, purchasing and receipts]
  CAT --> MAINT[Maintenance and lifecycle]
  ISSUE --> LEDGER[Stock ledger]
  PROC --> LEDGER
  MAINT --> LEDGER
  CAT --> REPORT[Reports and valuation]
  HR --> REPORT
  LEDGER --> REPORT
  API --> MEDIA[Record evidence]
  MEDIA --> STORE[Private object storage]
  ORG --> PG[(Dedicated PostgreSQL)]
  LEDGER --> PG
  MEDIA --> PG
  AUTH --> REDIS[(Dedicated Redis)]
```

## Security architecture

- Browser requests go through the HTTPS origin. Session cookies use the existing server-side Redis model. The API validates the browser origin for writes and applies request limits and server-side authorization.
- The current account-role enum scopes permissions for one deployment. Add organization membership, configurable role grants and branch scope before enabling multiple organizations. Scope service queries, exports, and attachment lookups to that context and test denial across organizations.
- Use distinct operator, migration, runtime and storage identities. Record privileged actions in the audit trail. Keep personal details and attachment data out of application logs.
- Keep attachment bytes private. Validate allowed types and size, associate uploads with an authorized parent, record the uploader, and serve through authenticated routes. Add cross-scope access checks and reconciliation as media coverage grows.
- Keep employee data, authentication, reporting, deployments and backups independent. The browser accesses business records through the API.

See the [database design](XYRIC_SPHERE_DATABASE_DESIGN.md), [deployment guide](DEPLOYMENT_GUIDE.md) and [phase status](PHASE_STATUS.md).
