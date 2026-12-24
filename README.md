# XyricSphere

XyricSphere is a standalone HR inventory and office asset management application for equipment, consumables, employee assignments, returns, and stock movements.

The Next.js app currently runs an interactive prototype with sample inventory, employees, posting, stock reports, and photo attachments. Its demo records and photos are stored in this browser through IndexedDB. The independent Express API also supports a shared workspace with Redis login, a PostgreSQL catalogue, serialized asset register, employee handovers and returns, supplier and purchase workflows, lifecycle tracking, protected reports, stock posting, organization setup, an employee directory, configurable permissions, server audit history, and private attachments when S3-compatible storage is configured. See [Shared workspace](documentation/shared-workspace.md) for setup and the workflows available in each mode.

## Test the shared workspace

Run `powershell -NoProfile -File scripts/start-testing.ps1` on Windows with Docker Desktop and the project dependencies installed. Open [XyricSphere on this computer](http://127.0.0.1:13119/shared-workspace) and use the local account in `.env.testing-account`. See the [testing and deployment guide](documentation/DEPLOYMENT_GUIDE.md#local-shared-workspace-testing) for startup and shutdown.

## Phase 0 development directive

Review the [repository assessment and requested folder structure](documentation/XYRIC_SPHERE_ARCHITECTURE.md), the [software requirements](documentation/XYRIC_SPHERE_SRS.md), and the [phase status and approval checklist](documentation/PHASE_STATUS.md). The independent workspace is arranged under `frontend/`, `backend/`, `database/`, `documentation/`, `tests/`, `deployment/`, and `scripts/`. Use the [local Compose setup](documentation/DEPLOYMENT_GUIDE.md#local-compose) to run the demo and protected workspace together.

## Start here

1. Follow the [developer setup guide](documentation/developer-setup.md) to run the web app, API, and an isolated local database.
2. Read the [architecture and data model](documentation/architecture.md) before changing service boundaries or the database.
3. Use the [API reference](documentation/api.md) to check the implemented endpoints.
4. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for development, testing, and pull requests.

## Project references

| Document | Use it for |
| --- | --- |
| [Project brief](PROJECT-BRIEF.md) | Business requirements, roles, and inventory workflows |
| [Roadmap](ROADMAP.md) | Delivery phases, acceptance criteria, and current status |
| [Photo attachments](documentation/photo-attachments.md) | Planned Add Photo behavior and acceptance tests |
| [Search and filters](documentation/search-and-filters.md) | Keyboard shortcuts, record filters, and report results |
| [Categories and valuation](documentation/categories-and-valuation.md) | Category workflows, pricing rules, and report filters |
| [Prototype audit](documentation/prototype-audit.md) | Fixed issues and remaining gaps against the brief |
| [Shared workspace](documentation/shared-workspace.md) | PostgreSQL, Redis, account provisioning, and live workflow setup |
| [Operations runbook](documentation/operations.md) | Build, deployment handoff, migration, and troubleshooting |
