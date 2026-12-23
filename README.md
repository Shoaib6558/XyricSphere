# XyricSphere

XyricSphere is a standalone HR inventory and office asset management application for equipment, consumables, employee assignments, returns, and stock movements.

The Next.js app currently runs an interactive prototype with sample inventory, employees, posting, stock reports, and photo attachments. Its demo records and photos are stored in this browser through IndexedDB. The independent Express API also supports a shared workspace with Redis login, a PostgreSQL catalogue, stock posting, server audit history, and private attachments when S3-compatible storage is configured. See [Shared workspace](docs/shared-workspace.md) for setup and the workflows available in each mode.

## Phase 0 development directive

Review the [repository assessment and requested folder structure](documentation/XYRIC_SPHERE_ARCHITECTURE.md), the [software requirements](documentation/XYRIC_SPHERE_SRS.md), and the [phase status and approval checklist](documentation/PHASE_STATUS.md). The requested repository layout is planned for P1, after Phase 0 approval.

## Start here

1. Follow the [developer setup guide](docs/developer-setup.md) to run the web app, API, and an isolated local database.
2. Read the [architecture and data model](docs/architecture.md) before changing service boundaries or the database.
3. Use the [API reference](docs/api.md) to check the implemented endpoints.
4. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for development, testing, and pull requests.

## Project references

| Document | Use it for |
| --- | --- |
| [Project brief](PROJECT-BRIEF.md) | Business requirements, roles, and inventory workflows |
| [Roadmap](ROADMAP.md) | Delivery phases, acceptance criteria, and current status |
| [Photo attachments](docs/photo-attachments.md) | Planned Add Photo behavior and acceptance tests |
| [Search and filters](docs/search-and-filters.md) | Keyboard shortcuts, record filters, and report results |
| [Categories and valuation](docs/categories-and-valuation.md) | Category workflows, pricing rules, and report filters |
| [Prototype audit](docs/prototype-audit.md) | Fixed issues and remaining gaps against the brief |
| [Shared workspace](docs/shared-workspace.md) | PostgreSQL, Redis, account provisioning, and live workflow setup |
| [Operations runbook](docs/operations.md) | Build, deployment handoff, migration, and troubleshooting |
