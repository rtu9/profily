ALTER TABLE "outreach_runs" ADD COLUMN "lease_token" text;--> statement-breakpoint
ALTER TABLE "outreach_runs" ADD COLUMN "lease_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "outreach_runs" ADD COLUMN "attempt_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "outreach_runs" ADD COLUMN "checkpoint_data" text;--> statement-breakpoint
ALTER TABLE "outreach_runs" ADD COLUMN "dead_lettered_at" timestamp;--> statement-breakpoint
ALTER TABLE "user_prompt_contexts" ADD COLUMN "next_eligible_run_at" timestamp;--> statement-breakpoint
ALTER TABLE "user_prompt_contexts" ADD COLUMN "last_run_at" timestamp;--> statement-breakpoint
ALTER TABLE "user_prompt_contexts" ADD COLUMN "consecutive_failures" integer DEFAULT 0 NOT NULL;