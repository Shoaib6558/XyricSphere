ALTER TABLE "stock_movements" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movement_notes_length" CHECK (char_length(notes) <= 1000);