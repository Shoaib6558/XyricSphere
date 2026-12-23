# XyricSphere development roadmap

XyricSphere is a standalone npm workspace with the same technology choices as Nexora ERP. Next.js, React, TypeScript, Tailwind CSS, and shadcn/ui support the frontend. An independent Express API owns business logic and access control. PostgreSQL with Drizzle owns business records. Redis stores sessions, BullMQ handles background jobs, and private S3-compatible storage holds images and documents. Recharts supports the reporting UI.

| Phase | Scope and acceptance criteria | Status |
| --- | --- | --- |
| 1. Foundation | Start the web and API independently. Apply the first Drizzle migration to a dedicated database. Verify readiness and production builds. | Complete |
| 2. Identity and employees | Add login, Redis sessions, role permissions, employee and department records, and audit logging. | In progress. Login, role administration, and server audit are implemented. |
| 3. Inventory and photos | Add category masters, serialized assets, consumables, filters, and item forms. | In progress. Shared catalogue creation, default categories, and private attachments on items and stock movements are implemented. |
| 4. Assignments and returns | Add handover forms, employee allocation history, assignment and return photos, and disposition tracking. Verify that concurrent requests cannot double-assign an asset or over-return an item. | Planned |
| 5. Receipts and consumption | Add purchase receipts, consumable issuance, stock movements, and low-stock notifications. | In progress. Shared receipts and basic consumable issues use transactional, idempotent posting. |
| 6. Maintenance and clearance | Add maintenance history, employee clearance, and photo evidence. Verify asset availability follows its lifecycle. | Planned |
| 7. Reporting and release | Add live dashboards, charting, exports, backups, and deployment checks. Use background jobs for long-running imports, exports, and notifications. | Planned |

## Interactive prototype

The web app includes sample data and browser-local workflows for catalogue items, employees, receipts, assignments, returns, consumables, maintenance, and entry photos. The phase statuses above track delivery of the protected, server-backed application.

## Architecture

- `app/` owns the Next.js web application.
- `server/api/` owns the versioned Express API. The web app will access business data through this service.
- `packages/db/` owns Drizzle schemas, migration history, and PostgreSQL connections.
- XyricSphere will have its own database, session configuration, and private storage. Its source and data are independent of Nexora ERP.

## Data model

The first migration covers inventory categories and catalogue items and distinguishes fixed assets from consumables. Later migrations add individual serialized assets, employee and department records, users and roles, assignments and assignment lines, returns, receipts, suppliers, maintenance records, stock movements, audit events, and entry attachments. The stock ledger will preserve posting history. Photos will reference their specific record with the uploader and upload time.

Add Photo will be available during posting and from a saved entry. Photos added after posting will leave the stock movement intact. The implementation will enforce parent-record permissions on uploads and viewing, validate file contents and size, and handle partial failures between object storage and PostgreSQL.
