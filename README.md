# XyricSphere

Standalone HR inventory and office asset management. The first development batch provides a Next.js web shell, an independent Express API, and a PostgreSQL/Drizzle migration for the initial inventory catalogue. The protected business workflows are planned in [ROADMAP.md](ROADMAP.md).

## Local development

Use Node.js 24, npm 11, and a dedicated PostgreSQL database for XyricSphere.

```powershell
npm ci
npm run dev:web
```

Open http://127.0.0.1:3100. In a second terminal, supply the dedicated database connection string as `DATABASE_URL` in the process environment, then run:

```powershell
npm run db:migrate
npm run dev:api
```

The API listens on http://127.0.0.1:4100 by default. `/api/v1/health/live` indicates the process is running. `/api/v1/health/ready` checks that PostgreSQL and the migrated inventory table are accessible.

```powershell
npm test
npm run typecheck
npm run build:web
```
