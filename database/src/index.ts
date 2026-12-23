import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

export function connectDatabase(connectionString: string) {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 3_000,
    query_timeout: 3_000,
  });

  return { pool, db: drizzle(pool, { schema }) };
}

export { schema };

export * from "./access.js";
