import { connectDatabase, defaultOrganizationId, roles, schema } from "@xyric-sphere/db";
import { z } from "zod";
import { createPasswordHash } from "./password.js";
import { initializeRoles } from "./live-organization.js";

class DuplicateEmail extends Error {}

const configuration = z.object({
  DATABASE_URL: z.string().min(1),
  XYRIC_ACCOUNT_EMAIL: z.string().trim().toLowerCase().email().max(254),
  XYRIC_ACCOUNT_NAME: z.string().trim().min(1).max(100),
  XYRIC_ACCOUNT_PASSWORD: z.string().min(15).max(128),
  XYRIC_ACCOUNT_ROLE: z.enum(roles),
  XYRIC_ACCOUNT_ORGANIZATION_ID: z.uuid().optional(),
  XYRIC_NEW_ORGANIZATION_NAME: z.string().trim().min(1).max(100).optional(),
}).refine((input) => !input.XYRIC_NEW_ORGANIZATION_NAME || (!input.XYRIC_ACCOUNT_ORGANIZATION_ID && input.XYRIC_ACCOUNT_ROLE === "super_admin")).safeParse(process.env);

if (!configuration.success) {
  console.error("Provide the XyricSphere database connection, account name, email, role, and a password of 15 to 128 characters. New organizations require a Super Administrator.");
  process.exitCode = 1;
} else {
  const settings = configuration.data;
  const { pool, db } = connectDatabase(settings.DATABASE_URL);
  try {
    const passwordHash = await createPasswordHash(settings.XYRIC_ACCOUNT_PASSWORD);
    const account = await db.transaction(async (tx) => {
      let organizationId = settings.XYRIC_ACCOUNT_ORGANIZATION_ID ?? defaultOrganizationId;
      if (settings.XYRIC_NEW_ORGANIZATION_NAME) {
        const [created] = await tx.insert(schema.organizations).values({ name: settings.XYRIC_NEW_ORGANIZATION_NAME }).returning();
        organizationId = created.id;
        await initializeRoles(tx, organizationId);
      }
      const [created] = await tx.insert(schema.accounts).values({
        organizationId, email: settings.XYRIC_ACCOUNT_EMAIL, displayName: settings.XYRIC_ACCOUNT_NAME,
        passwordHash, role: settings.XYRIC_ACCOUNT_ROLE,
      }).onConflictDoNothing({ target: schema.accounts.email }).returning({ id: schema.accounts.id });
      if (!created) throw new DuplicateEmail();
      await tx.insert(schema.auditEvents).values({ organizationId, actorId: created.id, subjectId: created.id, action: "account.provisioned" });
      return { organizationId };
    });
    console.info("XyricSphere account created in organization " + account.organizationId + ".");

  } catch (error) {
    console.error(error instanceof DuplicateEmail ? "An account already uses that email." : "Account creation failed. Check the organization, database readiness and provisioning role.");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
