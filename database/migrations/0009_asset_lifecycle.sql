CREATE TYPE "public"."lifecycle_action" AS ENUM('reported', 'inspection', 'repair', 'repaired', 'unrepairable', 'missing', 'recovered', 'lost', 'disposed', 'depreciation_basis');--> statement-breakpoint
ALTER TYPE "public"."asset_custody" ADD VALUE 'disposed';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'maintenance_out';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'maintenance_in';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'asset_missing_out';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'asset_missing_held';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'asset_recovered';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'asset_disposed_out';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'asset_disposed_held';--> statement-breakpoint
CREATE TABLE "asset_lifecycle_events" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"assetId" uuid NOT NULL,
	"itemId" uuid NOT NULL,
	"actorId" uuid NOT NULL,
	"movementId" uuid,
	"postingDate" date NOT NULL,
	"action" "lifecycle_action" NOT NULL,
	"priorCustody" "asset_custody" NOT NULL,
	"nextCustody" "asset_custody" NOT NULL,
	"notes" text NOT NULL,
	"provider" text,
	"amountMinor" bigint,
	"currency" text,
	"usefulLifeMonths" integer,
	"residualMinor" bigint,
	"inventoryBasisMinor" bigint,
	"warrantyUntil" date,
	"idempotencyKey" uuid NOT NULL,
	"requestHash" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_lifecycle_events_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "asset_lifecycle_events_organizationId_code_unique" UNIQUE("organizationId","code"),
	CONSTRAINT "asset_lifecycle_events_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey"),
	CONSTRAINT "asset_lifecycle_events_organizationId_movementId_unique" UNIQUE("organizationId","movementId")
);
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachment_single_parent";--> statement-breakpoint
ALTER TABLE "media_attachments" ADD COLUMN "lifecycleEventId" uuid;--> statement-breakpoint
ALTER TABLE "asset_lifecycle_events" ADD CONSTRAINT "asset_lifecycle_events_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_lifecycle_events" ADD CONSTRAINT "asset_lifecycle_actor_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_lifecycle_events" ADD CONSTRAINT "asset_lifecycle_asset_fk" FOREIGN KEY ("organizationId","assetId","itemId") REFERENCES "public"."individual_assets"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_lifecycle_events" ADD CONSTRAINT "asset_lifecycle_movement_fk" FOREIGN KEY ("organizationId","movementId","itemId") REFERENCES "public"."stock_movements"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "asset_lifecycle_basis_idx" ON "asset_lifecycle_events" USING btree ("organizationId","assetId") WHERE action = 'depreciation_basis';--> statement-breakpoint
CREATE INDEX "asset_lifecycle_timeline_idx" ON "asset_lifecycle_events" USING btree ("organizationId","assetId","postingDate","createdAt");--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_lifecycle_event_scope_fk" FOREIGN KEY ("organizationId","lifecycleEventId") REFERENCES "public"."asset_lifecycle_events"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_attachments_lifecycle_event_idx" ON "media_attachments" USING btree ("organizationId","lifecycleEventId");--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachment_single_parent" CHECK (num_nonnulls("itemId", "movementId", "assetId", "handoverId", "returnId", "goodsReceiptId", "lifecycleEventId") = 1);
--> statement-breakpoint
UPDATE organization_roles
SET permissions = permissions || CASE key
  WHEN 'super_admin' THEN ARRAY['lifecycle.manage', 'lifecycle.depreciation']
  WHEN 'finance_manager' THEN ARRAY['lifecycle.depreciation']
  ELSE ARRAY['lifecycle.manage'] END
WHERE key = 'super_admin'
  OR (key = 'finance_manager' AND 'inventory.read' = ANY(permissions))
  OR (key = 'inventory_manager' AND permissions @> ARRAY['inventory.read', 'stock.post']);
--> statement-breakpoint
CREATE FUNCTION xyric_reject_lifecycle_history_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Asset lifecycle history is append-only.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER asset_lifecycle_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON asset_lifecycle_events
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_lifecycle_history_changes();
