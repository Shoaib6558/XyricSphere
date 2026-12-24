CREATE TYPE "public"."asset_custody" AS ENUM('available', 'assigned', 'damaged', 'under_repair', 'missing', 'lost');--> statement-breakpoint
CREATE TYPE "public"."asset_handover_condition" AS ENUM('good', 'fair');--> statement-breakpoint
CREATE TYPE "public"."asset_return_condition" AS ENUM('good', 'damaged', 'under_repair', 'missing', 'lost');--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'asset_assignment';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'return_good';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'return_damaged';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'return_repair';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'return_missing';--> statement-breakpoint
ALTER TYPE "public"."stock_movement_kind" ADD VALUE 'return_lost';--> statement-breakpoint
CREATE TABLE "asset_handover_lines" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"handoverId" uuid NOT NULL,
	"position" integer NOT NULL,
	"itemId" uuid NOT NULL,
	"itemCode" text NOT NULL,
	"itemName" text NOT NULL,
	"assetId" uuid,
	"movementId" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"condition" "asset_handover_condition" NOT NULL,
	"returnable" boolean NOT NULL,
	"closedAt" timestamp with time zone,
	CONSTRAINT "asset_handover_lines_organizationId_id_itemId_unique" UNIQUE("organizationId","id","itemId"),
	CONSTRAINT "asset_handover_lines_organizationId_handoverId_position_unique" UNIQUE("organizationId","handoverId","position"),
	CONSTRAINT "asset_handover_lines_organizationId_movementId_unique" UNIQUE("organizationId","movementId"),
	CONSTRAINT "handover_line_quantity" CHECK ("asset_handover_lines"."quantity" > 0 and ("asset_handover_lines"."assetId" is null or ("asset_handover_lines"."quantity" = 1 and "asset_handover_lines"."returnable")))
);
--> statement-breakpoint
CREATE TABLE "asset_handovers" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"idempotencyKey" uuid NOT NULL,
	"requestHash" text NOT NULL,
	"employeeId" uuid NOT NULL,
	"employeeCode" text NOT NULL,
	"employeeName" text NOT NULL,
	"departmentName" text NOT NULL,
	"designationName" text NOT NULL,
	"actorId" uuid NOT NULL,
	"postingDate" date NOT NULL,
	"expectedReturnDate" date,
	"acknowledged" boolean DEFAULT false NOT NULL,
	"notes" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_handovers_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "asset_handovers_organizationId_code_unique" UNIQUE("organizationId","code"),
	CONSTRAINT "asset_handovers_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey"),
	CONSTRAINT "handover_expected_return_date" CHECK ("asset_handovers"."expectedReturnDate" >= "asset_handovers"."postingDate")
);
--> statement-breakpoint
CREATE TABLE "asset_returns" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"idempotencyKey" uuid NOT NULL,
	"requestHash" text NOT NULL,
	"lineId" uuid NOT NULL,
	"itemId" uuid NOT NULL,
	"movementId" uuid NOT NULL,
	"actorId" uuid NOT NULL,
	"postingDate" date NOT NULL,
	"quantity" integer NOT NULL,
	"condition" "asset_return_condition" NOT NULL,
	"notes" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_returns_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "asset_returns_organizationId_code_unique" UNIQUE("organizationId","code"),
	CONSTRAINT "asset_returns_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey"),
	CONSTRAINT "asset_returns_organizationId_movementId_unique" UNIQUE("organizationId","movementId"),
	CONSTRAINT "return_positive_quantity" CHECK ("asset_returns"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachment_single_parent";--> statement-breakpoint
ALTER TABLE "individual_assets" ADD COLUMN "custody" "asset_custody" DEFAULT 'available' NOT NULL;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD COLUMN "handoverId" uuid;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD COLUMN "returnId" uuid;--> statement-breakpoint
ALTER TABLE "asset_handover_lines" ADD CONSTRAINT "asset_handover_lines_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handover_lines" ADD CONSTRAINT "handover_lines_handover_scope_fk" FOREIGN KEY ("organizationId","handoverId") REFERENCES "public"."asset_handovers"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "individual_assets" ADD CONSTRAINT "individual_assets_organizationId_id_itemId_unique" UNIQUE("organizationId","id","itemId");--> statement-breakpoint
ALTER TABLE "asset_handover_lines" ADD CONSTRAINT "handover_lines_asset_scope_fk" FOREIGN KEY ("organizationId","assetId","itemId") REFERENCES "public"."individual_assets"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handover_lines" ADD CONSTRAINT "handover_lines_movement_scope_fk" FOREIGN KEY ("organizationId","movementId","itemId") REFERENCES "public"."stock_movements"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "asset_handovers_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "handovers_employee_scope_fk" FOREIGN KEY ("organizationId","employeeId") REFERENCES "public"."employees"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "handovers_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_returns" ADD CONSTRAINT "asset_returns_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_returns" ADD CONSTRAINT "returns_line_scope_fk" FOREIGN KEY ("organizationId","lineId","itemId") REFERENCES "public"."asset_handover_lines"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_returns" ADD CONSTRAINT "returns_movement_scope_fk" FOREIGN KEY ("organizationId","movementId","itemId") REFERENCES "public"."stock_movements"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_returns" ADD CONSTRAINT "returns_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "handover_open_serialized_asset" ON "asset_handover_lines" USING btree ("organizationId","assetId") WHERE "asset_handover_lines"."assetId" is not null and "asset_handover_lines"."closedAt" is null;--> statement-breakpoint
CREATE INDEX "handovers_employee_idx" ON "asset_handovers" USING btree ("organizationId","employeeId","postingDate");--> statement-breakpoint
CREATE INDEX "handovers_posting_idx" ON "asset_handovers" USING btree ("organizationId","postingDate","id");--> statement-breakpoint
CREATE INDEX "returns_line_idx" ON "asset_returns" USING btree ("organizationId","lineId","postingDate");--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_handover_scope_fk" FOREIGN KEY ("organizationId","handoverId") REFERENCES "public"."asset_handovers"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_return_scope_fk" FOREIGN KEY ("organizationId","returnId") REFERENCES "public"."asset_returns"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_attachments_handover_idx" ON "media_attachments" USING btree ("organizationId","handoverId");--> statement-breakpoint
CREATE INDEX "media_attachments_return_idx" ON "media_attachments" USING btree ("organizationId","returnId");--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachment_single_parent" CHECK (num_nonnulls("itemId", "movementId", "assetId", "handoverId", "returnId") = 1);
--> statement-breakpoint
UPDATE "organization_roles"
SET "permissions" = "permissions" || ARRAY(
  SELECT permission_name
  FROM unnest(ARRAY['assignment.read', 'assignment.manage']) WITH ORDINALITY AS grants(permission_name, position)
  WHERE NOT (permission_name = ANY("organization_roles"."permissions"))
  ORDER BY position
)
WHERE "key" = 'super_admin'
   OR ("key" IN ('hr_manager', 'hr_officer') AND "permissions" @> ARRAY['inventory.read', 'employee.read'])
   OR ("key" = 'inventory_manager' AND "permissions" @> ARRAY['inventory.read', 'stock.post']);
--> statement-breakpoint
CREATE FUNCTION xyric_reject_handover_history_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Posted handovers and returns are append-only.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "handovers_append_only"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "asset_handovers"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_handover_history_changes();
--> statement-breakpoint
CREATE TRIGGER "returns_append_only"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "asset_returns"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_handover_history_changes();
--> statement-breakpoint
CREATE TRIGGER "handover_lines_no_deletion"
  BEFORE DELETE OR TRUNCATE ON "asset_handover_lines"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_handover_history_changes();
--> statement-breakpoint
CREATE FUNCTION xyric_protect_handover_line() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'closedAt') IS DISTINCT FROM (to_jsonb(OLD) - 'closedAt')
    OR OLD."closedAt" IS NOT NULL OR NEW."closedAt" IS NULL THEN
    RAISE EXCEPTION 'Only an open handover line can be closed.';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "handover_line_close_only"
  BEFORE UPDATE ON "asset_handover_lines"
  FOR EACH ROW EXECUTE FUNCTION xyric_protect_handover_line();
