CREATE TABLE "media_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"itemId" uuid,
	"movementId" uuid,
	"actorId" uuid NOT NULL,
	"objectKey" text NOT NULL,
	"filename" text NOT NULL,
	"mimeType" text NOT NULL,
	"bytes" integer NOT NULL,
	"checksum" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_attachments_objectKey_unique" UNIQUE("objectKey"),
	CONSTRAINT "media_attachment_single_parent" CHECK (num_nonnulls("itemId", "movementId") = 1),
	CONSTRAINT "media_attachment_size" CHECK (bytes BETWEEN 1 AND 5242880)
);
--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachments_itemId_inventory_items_id_fk" FOREIGN KEY ("itemId") REFERENCES "public"."inventory_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachments_movementId_stock_movements_id_fk" FOREIGN KEY ("movementId") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_attachments" ADD CONSTRAINT "media_attachments_actorId_accounts_id_fk" FOREIGN KEY ("actorId") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_attachments_item_idx" ON "media_attachments" USING btree ("itemId");--> statement-breakpoint
CREATE INDEX "media_attachments_movement_idx" ON "media_attachments" USING btree ("movementId");