CREATE TABLE "branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizationId" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "branches_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "branches_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizationId" uuid NOT NULL,
	"branchId" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "locations_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
CREATE TABLE "organization_roles" (
	"organizationId" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"permissions" text[] NOT NULL,
	CONSTRAINT "organization_roles_organizationId_key_pk" PRIMARY KEY("organizationId","key")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
INSERT INTO "organizations" ("id", "name") VALUES ('00000000-0000-4000-8000-000000000001', 'Default Organization');
--> statement-breakpoint
INSERT INTO "organization_roles" ("organizationId", "key", "name", "permissions") VALUES
  ('00000000-0000-4000-8000-000000000001', 'super_admin', 'Super Administrator', ARRAY['inventory.read', 'catalogue.write', 'stock.post', 'attachment.write', 'organization.manage', 'audit.read']),
  ('00000000-0000-4000-8000-000000000001', 'hr_manager', 'HR Manager', ARRAY['inventory.read']),
  ('00000000-0000-4000-8000-000000000001', 'hr_officer', 'HR Officer', ARRAY['inventory.read']),
  ('00000000-0000-4000-8000-000000000001', 'inventory_manager', 'Inventory Manager', ARRAY['inventory.read', 'catalogue.write', 'stock.post', 'attachment.write']),
  ('00000000-0000-4000-8000-000000000001', 'procurement_officer', 'Procurement Officer', ARRAY['inventory.read']),
  ('00000000-0000-4000-8000-000000000001', 'finance_manager', 'Finance Manager', ARRAY['inventory.read']),
  ('00000000-0000-4000-8000-000000000001', 'department_manager', 'Department Manager', ARRAY['inventory.read']),
  ('00000000-0000-4000-8000-000000000001', 'viewer', 'Management Viewer', ARRAY['inventory.read']);
--> statement-breakpoint
-- A constant column default scopes existing ledger and audit rows without updating append-only records.
ALTER TABLE "accounts" ADD COLUMN "organizationId" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "organizationId" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD COLUMN "organizationId" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "organizationId" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD COLUMN "organizationId" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "organizationId" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_organizationId_id_unique" UNIQUE("organizationId","id");
--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_organizationId_id_unique" UNIQUE("organizationId","id");
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_organizationId_id_unique" UNIQUE("organizationId","id");
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_organizationId_code_unique" UNIQUE("organizationId","code");
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organizationId_id_unique" UNIQUE("organizationId","id");
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey");
--> statement-breakpoint
ALTER TABLE "inventory_items" DROP CONSTRAINT "inventory_items_code_unique";
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_idempotencyKey_unique";
--> statement-breakpoint
ALTER TABLE "audit_events" DROP CONSTRAINT "audit_events_actorId_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "inventory_categories" DROP CONSTRAINT "inventory_categories_parentId_inventory_categories_id_fk";
--> statement-breakpoint
ALTER TABLE "inventory_items" DROP CONSTRAINT "inventory_items_categoryId_inventory_categories_id_fk";
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachments_itemId_inventory_items_id_fk";
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachments_movementId_stock_movements_id_fk";
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachments_actorId_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_itemId_inventory_items_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_actorId_accounts_id_fk";
--> statement-breakpoint
DROP INDEX "audit_events_created_at_idx";
--> statement-breakpoint
DROP INDEX "inventory_main_category_name";
--> statement-breakpoint
DROP INDEX "inventory_subcategory_name";
--> statement-breakpoint
DROP INDEX "media_attachments_item_idx";
--> statement-breakpoint
DROP INDEX "media_attachments_movement_idx";
--> statement-breakpoint
DROP INDEX "stock_movements_item_idx";
--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "role" SET DATA TYPE text USING "role"::text;
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachments_pkey";
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachments_organizationId_id_pk" PRIMARY KEY("organizationId","id");
--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_branch_scope_fk" FOREIGN KEY ("organizationId","branchId") REFERENCES "public"."branches"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "organization_roles" ADD CONSTRAINT "organization_roles_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "branches_name_per_org" ON "branches" USING btree ("organizationId",lower("name"));
--> statement-breakpoint
CREATE UNIQUE INDEX "locations_name_per_branch" ON "locations" USING btree ("organizationId","branchId",lower("name"));
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_role_scope_fk" FOREIGN KEY ("organizationId","role") REFERENCES "public"."organization_roles"("organizationId","key") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "categories_parent_scope_fk" FOREIGN KEY ("organizationId","parentId") REFERENCES "public"."inventory_categories"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "items_category_scope_fk" FOREIGN KEY ("organizationId","categoryId") REFERENCES "public"."inventory_categories"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachments_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_item_scope_fk" FOREIGN KEY ("organizationId","itemId") REFERENCES "public"."inventory_items"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_movement_scope_fk" FOREIGN KEY ("organizationId","movementId") REFERENCES "public"."stock_movements"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_item_scope_fk" FOREIGN KEY ("organizationId","itemId") REFERENCES "public"."inventory_items"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "audit_events_created_at_idx" ON "audit_events" USING btree ("organizationId","createdAt");
--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_main_category_name" ON "inventory_categories" USING btree ("organizationId","name") WHERE "parentId" is null;
--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_subcategory_name" ON "inventory_categories" USING btree ("organizationId","parentId","name") WHERE "parentId" is not null;
--> statement-breakpoint
CREATE INDEX "media_attachments_item_idx" ON "media_attachments" USING btree ("organizationId","itemId");
--> statement-breakpoint
CREATE INDEX "media_attachments_movement_idx" ON "media_attachments" USING btree ("organizationId","movementId");
--> statement-breakpoint
CREATE INDEX "stock_movements_item_idx" ON "stock_movements" USING btree ("organizationId","itemId");
--> statement-breakpoint
DROP TYPE "public"."account_role";
--> statement-breakpoint
ALTER TABLE "accounts" ALTER COLUMN "organizationId" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "audit_events" ALTER COLUMN "organizationId" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "inventory_categories" ALTER COLUMN "organizationId" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "inventory_items" ALTER COLUMN "organizationId" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "media_attachments" ALTER COLUMN "organizationId" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "organizationId" DROP DEFAULT;
