CREATE TABLE "individual_assets" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"serialNumber" text NOT NULL,
	"itemId" uuid NOT NULL,
	"receiptId" uuid NOT NULL,
	"locationId" uuid,
	"warrantyUntil" date,
	"notes" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "individual_assets_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "individual_assets_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachment_single_parent";--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "serialized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "brand" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "sku" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "minimumStock" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "locationId" uuid;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "archivedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD COLUMN "assetId" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "locationId" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "supplierReference" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "warrantyUntil" date;--> statement-breakpoint
ALTER TABLE "individual_assets" ADD CONSTRAINT "individual_assets_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "individual_assets" ADD CONSTRAINT "assets_item_scope_fk" FOREIGN KEY ("organizationId","itemId") REFERENCES "public"."inventory_items"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "individual_assets" ADD CONSTRAINT "assets_location_scope_fk" FOREIGN KEY ("organizationId","locationId") REFERENCES "public"."locations"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organizationId_id_itemId_unique" UNIQUE("organizationId","id","itemId");--> statement-breakpoint
ALTER TABLE "individual_assets" ADD CONSTRAINT "assets_receipt_item_scope_fk" FOREIGN KEY ("organizationId","receiptId","itemId") REFERENCES "public"."stock_movements"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "individual_assets_serial_per_org" ON "individual_assets" USING btree ("organizationId",lower("serialNumber"));--> statement-breakpoint
CREATE INDEX "individual_assets_item_idx" ON "individual_assets" USING btree ("organizationId","itemId","code");--> statement-breakpoint
CREATE INDEX "individual_assets_receipt_idx" ON "individual_assets" USING btree ("organizationId","receiptId");--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "items_location_scope_fk" FOREIGN KEY ("organizationId","locationId") REFERENCES "public"."locations"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_asset_scope_fk" FOREIGN KEY ("organizationId","assetId") REFERENCES "public"."individual_assets"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_location_scope_fk" FOREIGN KEY ("organizationId","locationId") REFERENCES "public"."locations"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_items_directory_idx" ON "inventory_items" USING btree ("organizationId","archivedAt","code");--> statement-breakpoint
CREATE INDEX "media_attachments_asset_idx" ON "media_attachments" USING btree ("organizationId","assetId");--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_serialized_fixed_asset" CHECK ("inventory_items"."serialized" = false or "inventory_items"."kind" = 'fixed_asset');--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_minimum_stock_nonnegative" CHECK ("inventory_items"."minimumStock" >= 0);--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachment_single_parent" CHECK (num_nonnulls("itemId", "movementId", "assetId") = 1);