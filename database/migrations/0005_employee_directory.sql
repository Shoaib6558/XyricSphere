CREATE TYPE "public"."employment_status" AS ENUM('active', 'on_leave', 'resigned', 'terminated');--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizationId" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"archivedAt" timestamp with time zone,
	CONSTRAINT "departments_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "departments_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
CREATE TABLE "designations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizationId" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"archivedAt" timestamp with time zone,
	CONSTRAINT "designations_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "designations_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
CREATE TABLE "employee_history" (
	"organizationId" uuid NOT NULL,
	"employeeId" uuid NOT NULL,
	"revision" integer NOT NULL,
	"actorId" uuid NOT NULL,
	"action" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"changedFields" text[] NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_history_organizationId_employeeId_revision_pk" PRIMARY KEY("organizationId","employeeId","revision")
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizationId" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"departmentId" uuid NOT NULL,
	"designationId" uuid NOT NULL,
	"locationId" uuid,
	"joiningDate" date NOT NULL,
	"status" "employment_status" NOT NULL,
	"email" text,
	"phone" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"archivedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_organizationId_id_unique" UNIQUE("organizationId","id"),
	CONSTRAINT "employees_organizationId_code_unique" UNIQUE("organizationId","code")
);
--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "designations" ADD CONSTRAINT "designations_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_history" ADD CONSTRAINT "employee_history_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_history" ADD CONSTRAINT "employee_history_employee_scope_fk" FOREIGN KEY ("organizationId","employeeId") REFERENCES "public"."employees"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_history" ADD CONSTRAINT "employee_history_actor_scope_fk" FOREIGN KEY ("organizationId","actorId") REFERENCES "public"."accounts"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_scope_fk" FOREIGN KEY ("organizationId","departmentId") REFERENCES "public"."departments"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_designation_scope_fk" FOREIGN KEY ("organizationId","designationId") REFERENCES "public"."designations"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_organizationId_id_unique" UNIQUE("organizationId","id");--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_location_scope_fk" FOREIGN KEY ("organizationId","locationId") REFERENCES "public"."locations"("organizationId","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "departments_name_per_org" ON "departments" USING btree ("organizationId",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "designations_name_per_org" ON "designations" USING btree ("organizationId",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "employees_email_per_org" ON "employees" USING btree ("organizationId",lower("email")) WHERE "employees"."email" is not null;--> statement-breakpoint
CREATE INDEX "employees_directory_idx" ON "employees" USING btree ("organizationId","archivedAt","name","id");--> statement-breakpoint
CREATE INDEX "employees_department_idx" ON "employees" USING btree ("organizationId","departmentId");--> statement-breakpoint
CREATE INDEX "employees_designation_idx" ON "employees" USING btree ("organizationId","designationId");
--> statement-breakpoint
UPDATE "organization_roles"
SET "permissions" = "permissions" || ARRAY(
  SELECT grant_name
  FROM unnest(ARRAY['employee.read', 'employee.manage']) WITH ORDINALITY AS grants(grant_name, position)
  WHERE NOT (grant_name = ANY("organization_roles"."permissions"))
  ORDER BY position
)
WHERE "key" IN ('super_admin', 'hr_manager', 'hr_officer');
--> statement-breakpoint
CREATE FUNCTION xyric_reject_employee_history_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Employee history is append-only.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "employee_history_append_only"
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "employee_history"
  FOR EACH STATEMENT EXECUTE FUNCTION xyric_reject_employee_history_changes();
