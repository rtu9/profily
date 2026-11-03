ALTER TABLE "plan_definitions" DROP CONSTRAINT "plan_definitions_name_unique";--> statement-breakpoint
ALTER TABLE "plan_definitions" DROP CONSTRAINT "plan_definitions_slug_unique";--> statement-breakpoint
ALTER TABLE "plan_definitions" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ALTER COLUMN "slug" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ALTER COLUMN "plan_definition_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ALTER COLUMN "amount_minor_units" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "plan_versions" ALTER COLUMN "amount_minor_units" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ALTER COLUMN "billing_cadence" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD COLUMN "key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD COLUMN "audience" text DEFAULT 'candidate' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD COLUMN "display_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD COLUMN "state" text DEFAULT 'disabled' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD COLUMN "is_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "plan_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "billing_mode" text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "amount_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "interval_unit" text;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "interval_count" integer;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "trial_period_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "access_duration_days" integer;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "entitlements_text" text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "provider" text DEFAULT 'razorpay' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "external_product_id" text;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "provider_sync_status" text DEFAULT 'not_required' NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "provider_sync_error" text;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "purchasable_at" timestamp;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD COLUMN "retired_at" timestamp;--> statement-breakpoint
ALTER TABLE "plan_versions" ADD CONSTRAINT "plan_versions_plan_id_plan_definitions_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_definitions" ADD CONSTRAINT "plan_definitions_key_unique" UNIQUE("key");