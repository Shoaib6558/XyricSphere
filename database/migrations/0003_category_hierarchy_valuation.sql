ALTER TABLE "inventory_categories" DROP CONSTRAINT "inventory_categories_name_unique";--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD COLUMN "parentId" uuid;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "unitCostMinor" bigint;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "unitCostMinor" bigint;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_parentId_inventory_categories_id_fk" FOREIGN KEY ("parentId") REFERENCES "public"."inventory_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_main_category_name" ON "inventory_categories" USING btree ("name") WHERE "parentId" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_subcategory_name" ON "inventory_categories" USING btree ("parentId","name") WHERE "parentId" is not null;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_item_paired_unit_cost" CHECK (("unitCostMinor" IS NULL AND currency IS NULL) OR ("unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ '^[A-Z]{3}$'));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movement_paired_unit_cost" CHECK (("unitCostMinor" IS NULL AND currency IS NULL) OR (kind = 'receipt' AND "unitCostMinor" IS NOT NULL AND "unitCostMinor" BETWEEN 0 AND 9999999999 AND currency IS NOT NULL AND currency ~ '^[A-Z]{3}$'));
--> statement-breakpoint
INSERT INTO "inventory_categories" ("name", "parentId")
SELECT seeds.child, parents.id
FROM (VALUES
  ('IT Equipment', 'Computers & laptops'), ('IT Equipment', 'Monitors'), ('IT Equipment', 'Peripherals'), ('IT Equipment', 'Networking'),
  ('Office Equipment', 'Furniture'), ('Office Equipment', 'Printers & scanners'), ('Office Equipment', 'Meeting equipment'),
  ('Stationery', 'Paper'), ('Stationery', 'Writing supplies'), ('Stationery', 'Notebooks & filing'),
  ('Employee Accessories', 'Welcome kits'), ('Employee Accessories', 'Drinkware'), ('Employee Accessories', 'Identification'),
  ('Other Items', 'Cables & adapters'), ('Other Items', 'General supplies')
) AS seeds(parent, child)
INNER JOIN "inventory_categories" AS parents ON parents."parentId" IS NULL AND parents.name = seeds.parent
ON CONFLICT DO NOTHING;
