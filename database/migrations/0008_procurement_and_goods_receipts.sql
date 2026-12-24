CREATE TYPE "public"."purchase_order_status" AS ENUM('open', 'complete', 'closed');--> statement-breakpoint
CREATE TYPE "public"."purchase_request_status" AS ENUM('submitted', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "goods_receipt_lines" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receiptId" uuid NOT NULL,
	"orderId" uuid NOT NULL,
	"orderLineId" uuid NOT NULL,
	"itemId" uuid NOT NULL,
	"movementId" uuid NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "goods_receipt_lines_organizationId_receiptId_orderLineId_unique" UNIQUE("organizationId","receiptId","orderLineId"),
	CONSTRAINT "goods_receipt_lines_organizationId_movementId_unique" UNIQUE("organizationId","movementId"),
	CONSTRAINT "goods_receipt_line_qty_positive" CHECK ("goods_receipt_lines"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "goods_receipts" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"orderId" uuid NOT NULL,
	"actorId" uuid NOT NULL,
	"idempotencyKey" uuid NOT NULL,
	"requestHash" text NOT NULL,
	"postingDate" date NOT NULL,
	"documentReference" text NOT NULL,
	"notes" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goods_receipts_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "goods_receipts_organizationId_id_orderId_unique" UNIQUE("organizationId","id","orderId"),
	CONSTRAINT "goods_receipts_organizationId_code_unique" UNIQUE("organizationId","code"),
	CONSTRAINT "goods_receipts_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey")
);
--> statement-breakpoint
CREATE TABLE "purchase_order_lines" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"orderId" uuid NOT NULL,
	"requestId" uuid NOT NULL,
	"requestLineId" uuid NOT NULL,
	"itemId" uuid NOT NULL,
	"itemCode" text NOT NULL,
	"itemName" text NOT NULL,
	"serialized" boolean NOT NULL,
	"quantity" integer NOT NULL,
	"unitCostMinor" bigint NOT NULL,
	CONSTRAINT "purchase_order_lines_organizationId_orderId_itemId_unique" UNIQUE("organizationId","orderId","itemId"),
	CONSTRAINT "purchase_order_lines_organizationId_id_orderId_itemId_unique" UNIQUE("organizationId","id","orderId","itemId"),
	CONSTRAINT "purchase_order_line_qty_positive" CHECK ("purchase_order_lines"."quantity" > 0),
	CONSTRAINT "purchase_order_line_cost_range" CHECK ("purchase_order_lines"."unitCostMinor" between 0 and 9999999999)
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"idempotencyKey" uuid NOT NULL,
	"requestHash" text NOT NULL,
	"requestId" uuid NOT NULL,
	"supplierId" uuid NOT NULL,
	"supplierName" text NOT NULL,
	"actorId" uuid NOT NULL,
	"orderDate" date NOT NULL,
	"expectedDate" date,
	"currency" text NOT NULL,
	"notes" text,
	"status" "purchase_order_status" DEFAULT 'open' NOT NULL,
	"closedAt" timestamp with time zone,
	"closeReason" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "purchase_orders_organizationId_id_requestId_unique" UNIQUE("organizationId","id","requestId"),
	CONSTRAINT "purchase_orders_organizationId_code_unique" UNIQUE("organizationId","code"),
	CONSTRAINT "purchase_orders_organizationId_requestId_unique" UNIQUE("organizationId","requestId"),
	CONSTRAINT "purchase_orders_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey"),
	CONSTRAINT "purchase_order_currency_format" CHECK ("purchase_orders"."currency" similar to '[A-Z]{3}'),
	CONSTRAINT "purchase_order_expected_date" CHECK ("purchase_orders"."expectedDate" >= "purchase_orders"."orderDate"),
	CONSTRAINT "purchase_order_close_status" CHECK (("purchase_orders"."status" = 'open') = ("purchase_orders"."closedAt" is null))
);
--> statement-breakpoint
CREATE TABLE "purchase_request_lines" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requestId" uuid NOT NULL,
	"itemId" uuid NOT NULL,
	"itemCode" text NOT NULL,
	"itemName" text NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "purchase_request_lines_organizationId_requestId_itemId_unique" UNIQUE("organizationId","requestId","itemId"),
	CONSTRAINT "purchase_request_lines_organizationId_id_requestId_itemId_unique" UNIQUE("organizationId","id","requestId","itemId"),
	CONSTRAINT "purchase_request_qty_positive" CHECK ("purchase_request_lines"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_requests" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"idempotencyKey" uuid NOT NULL,
	"requestHash" text NOT NULL,
	"actorId" uuid NOT NULL,
	"requestDate" date NOT NULL,
	"notes" text,
	"status" "purchase_request_status" DEFAULT 'submitted' NOT NULL,
	"decidedBy" uuid,
	"decidedAt" timestamp with time zone,
	"decisionNote" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_requests_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "purchase_requests_organizationId_code_unique" UNIQUE("organizationId","code"),
	CONSTRAINT "purchase_requests_organizationId_idempotencyKey_unique" UNIQUE("organizationId","idempotencyKey"),
	CONSTRAINT "purchase_request_decision_required" CHECK (("purchase_requests"."status" = 'submitted' and "purchase_requests"."decidedAt" is null and "purchase_requests"."decidedBy" is null)
    or ("purchase_requests"."status" <> 'submitted' and "purchase_requests"."decidedAt" is not null and "purchase_requests"."decidedBy" is not null))
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"organizationId" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"notes" text,
	"archivedAt" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "suppliers_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "suppliers_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
ALTER TABLE "media_attachments" DROP CONSTRAINT "media_attachment_single_parent";--> statement-breakpoint
ALTER TABLE "media_attachments" ADD COLUMN "goodsReceiptId" uuid;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_receipt_scope_fk" FOREIGN KEY ("organizationId","receiptId","orderId") REFERENCES "public"."goods_receipts"("organizationId","id","orderId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_order_scope_fk" FOREIGN KEY ("organizationId","orderLineId","orderId","itemId") REFERENCES "public"."purchase_order_lines"("organizationId","id","orderId","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_stock_scope_fk" FOREIGN KEY ("organizationId","movementId","itemId") REFERENCES "public"."stock_movements"("organizationId","id","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_order_scope_fk" FOREIGN KEY ("organizationId","orderId") REFERENCES "public"."purchase_orders"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_order_scope_fk" FOREIGN KEY ("organizationId","orderId","requestId") REFERENCES "public"."purchase_orders"("organizationId","id","requestId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_request_scope_fk" FOREIGN KEY ("organizationId","requestLineId","requestId","itemId") REFERENCES "public"."purchase_request_lines"("organizationId","id","requestId","itemId") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_request_scope_fk" FOREIGN KEY ("organizationId","requestId") REFERENCES "public"."purchase_requests"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_scope_fk" FOREIGN KEY ("organizationId","supplierId") REFERENCES "public"."suppliers"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_request_lines" ADD CONSTRAINT "purchase_request_lines_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_request_lines" ADD CONSTRAINT "purchase_request_lines_request_scope_fk" FOREIGN KEY ("organizationId","requestId") REFERENCES "public"."purchase_requests"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_request_lines" ADD CONSTRAINT "purchase_request_lines_item_scope_fk" FOREIGN KEY ("organizationId","itemId") REFERENCES "public"."inventory_items"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_approver_scope_fk" FOREIGN KEY ("organizationId","decidedBy") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goods_receipt_lines_order_line_idx" ON "goods_receipt_lines" USING btree ("organizationId","orderLineId");--> statement-breakpoint
CREATE INDEX "goods_receipts_order_idx" ON "goods_receipts" USING btree ("organizationId","orderId");--> statement-breakpoint
CREATE INDEX "purchase_order_lines_item_idx" ON "purchase_order_lines" USING btree ("organizationId","itemId");--> statement-breakpoint
CREATE INDEX "purchase_order_supplier_idx" ON "purchase_orders" USING btree ("organizationId","supplierId","status");--> statement-breakpoint
CREATE INDEX "purchase_orders_directory_idx" ON "purchase_orders" USING btree ("organizationId","status","orderDate","id");--> statement-breakpoint
CREATE INDEX "purchase_requests_directory_idx" ON "purchase_requests" USING btree ("organizationId","status","requestDate","id");--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_org_name" ON "suppliers" USING btree ("organizationId",lower("name"));--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_goods_receipt_scope_fk" FOREIGN KEY ("organizationId","goodsReceiptId") REFERENCES "public"."goods_receipts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_attachments_goods_receipt_idx" ON "media_attachments" USING btree ("organizationId","goodsReceiptId");--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachment_single_parent" CHECK (num_nonnulls("itemId", "movementId", "assetId", "handoverId", "returnId", "goodsReceiptId") = 1);
--> statement-breakpoint
UPDATE organization_roles
SET permissions = permissions || ARRAY(
  SELECT grant_name FROM unnest(CASE key
    WHEN 'super_admin' THEN ARRAY['procurement.read', 'procurement.manage', 'procurement.approve']
    WHEN 'procurement_officer' THEN ARRAY['procurement.read', 'procurement.manage']
    WHEN 'finance_manager' THEN ARRAY['procurement.read', 'procurement.approve']
    ELSE ARRAY['procurement.read']
  END) WITH ORDINALITY AS grants(grant_name, ordinal)
  WHERE NOT (grant_name = ANY(organization_roles.permissions)) ORDER BY ordinal
)
WHERE key = 'super_admin'
   OR (key IN ('procurement_officer', 'finance_manager') AND 'inventory.read' = ANY(permissions))
   OR (key = 'inventory_manager' AND permissions @> ARRAY['inventory.read', 'stock.post']);
--> statement-breakpoint
CREATE FUNCTION xyric_reject_procurement_history_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Posted procurement records are append-only.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "purchase_requests_history"
  BEFORE DELETE OR TRUNCATE ON "purchase_requests"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_procurement_history_changes();
--> statement-breakpoint
CREATE TRIGGER "purchase_request_lines_history"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "purchase_request_lines"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_procurement_history_changes();
--> statement-breakpoint
CREATE TRIGGER "purchase_orders_history"
  BEFORE DELETE OR TRUNCATE ON "purchase_orders"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_procurement_history_changes();
--> statement-breakpoint
CREATE TRIGGER "purchase_order_lines_history"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "purchase_order_lines"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_procurement_history_changes();
--> statement-breakpoint
CREATE TRIGGER "goods_receipts_history"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "goods_receipts"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_procurement_history_changes();
--> statement-breakpoint
CREATE TRIGGER "goods_receipt_lines_history"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "goods_receipt_lines"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_procurement_history_changes();
