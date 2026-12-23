# XyricSphere

XyricSphere is a standalone HR inventory and office asset management application for equipment, consumables, employee assignments, returns, and stock movements.

The current foundation includes a Next.js web shell, an independent Express API, and a PostgreSQL schema managed by Drizzle. The API currently exposes health checks. See the roadmap for the status of login, inventory forms, posting, and photo attachments.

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
| [Operations runbook](docs/operations.md) | Build, deployment handoff, migration, and troubleshooting |
