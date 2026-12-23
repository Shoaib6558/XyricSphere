# XyricSphere

XyricSphere is a standalone HR inventory and office asset management application for equipment, consumables, employee assignments, returns, and stock movements.

The Next.js app currently runs an interactive prototype with sample inventory, employees, posting, stock reports, and photo attachments. Its demo records and photos are stored in this browser through IndexedDB. The separate Express API exposes health checks, backed by the initial PostgreSQL and Drizzle foundation. Production authentication, database-backed business records, and private photo storage remain in the roadmap.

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
| [Prototype audit](docs/prototype-audit.md) | Available record details and gaps against the brief |
| [Operations runbook](docs/operations.md) | Build, deployment handoff, migration, and troubleshooting |
