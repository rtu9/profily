ALTER TABLE "discovery_cycles" ALTER COLUMN "portal_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "discovery_cycles" ALTER COLUMN "started_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "job_snapshots" ALTER COLUMN "portal_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job_snapshots" ALTER COLUMN "external_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "portals" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "portals" ALTER COLUMN "base_url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "application_ledger" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "application_ledger" ADD COLUMN "submitted_at" timestamp;--> statement-breakpoint
ALTER TABLE "application_ledger" ADD COLUMN "attempted_at" timestamp;--> statement-breakpoint
ALTER TABLE "discovery_cycles" ADD COLUMN "frozen_at" timestamp;--> statement-breakpoint
ALTER TABLE "discovery_cycles" ADD COLUMN "stats_text" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "cycle_id" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "canonical_url" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "employer_name" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "description_text" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "fingerprint" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "remote_type" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "raw_payload_text" text;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "first_seen_at" timestamp DEFAULT now();--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "last_seen_at" timestamp DEFAULT now();--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "lost_at" timestamp;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "stale_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "domain" text;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "health_status" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "automation_capabilities_text" text;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "policy_notes" text;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "policy_reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "circuit_opened_at" timestamp;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "consecutive_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "portals" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "job_snapshots" ADD CONSTRAINT "job_snapshots_cycle_id_discovery_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."discovery_cycles"("id") ON DELETE cascade ON UPDATE no action;