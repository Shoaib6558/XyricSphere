import { connectDatabase, schema } from "@xyric-sphere/db";
import { z } from "zod";
import { createPasswordHash } from "./password.js";

const configuration = z.object({
  DATABASE_URL: z.string().min(1),
  XYRIC_ACCOUNT_EMAIL: z.string().trim().toLowerCase().email().max(254),
  XYRIC_ACCOUNT_NAME: z.string().trim().min(1).max(100),
  XYRIC_ACCOUNT_PASSWORD: z.string().min(15).max(128),
  XYRIC_ACCOUNT_ROLE: z.enum(schema.accountRole.enumValues),
}).safeParse(process.env);

if (!configuration.success) {
  console.error("Provide the XyricSphere database connection, account name, email, role, and a password of 15 to 128 characters.");
  process.exitCode = 1;
} else {
  const settings = configuration.data;
  const { pool, db } = connectDatabase(settings.DATABASE_URL);
  try {
    const passwordHash = await createPasswordHash(settings.XYRIC_ACCOUNT_PASSWORD);
    const result = await db.insert(schema.accounts).values({
      email: settings.XYRIC_ACCOUNT_EMAIL, displayName: settings.XYRIC_ACCOUNT_NAME,
      passwordHash, role: settings.XYRIC_ACCOUNT_ROLE,
    }).onConflictDoNothing({ target: schema.accounts.email }).returning({ id: schema.accounts.id });
    if (!result.length) {
      console.error("An account already uses that email.");
      process.exitCode = 1;
    } else console.info("XyricSphere account created.");
  } catch {
    console.error("Account creation failed. Check database readiness and the provisioning role.");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
