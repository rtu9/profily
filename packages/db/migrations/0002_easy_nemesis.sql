ALTER TABLE "verification_tickets" ALTER COLUMN "candidate_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_tickets" ALTER COLUMN "status" SET DEFAULT 'draft';--> statement-breakpoint
ALTER TABLE "verifier_offerings" ALTER COLUMN "field_definition_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "consent_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "consented_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "consent_withdrawn_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "verification_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "outcome_reason" text;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "completed_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "base_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "commission_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "verifier_payable_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "refund_amount_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "financial_status" text DEFAULT 'quoted' NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "verifier_payable_status" text DEFAULT 'not_earned' NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_ticket_candidates" ADD COLUMN "verifier_payable_earned_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "requester_identity_id" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "offering_id" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "commission_policy_id" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "categories_text" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "quoted_unit_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "quoted_quantity" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "verifier_subtotal_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "commission_bps" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "commission_fixed_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "commission_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "verifier_payable_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "total_before_tax_minor" integer;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "quoted_currency" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "quote_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "deadline_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "consented_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "closed_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "access_revoked_at" timestamp;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "payment_reference_id" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "payment_status" text DEFAULT 'not_started' NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "provider_checkout_session_id" text;--> statement-breakpoint
ALTER TABLE "verification_tickets" ADD COLUMN "provider_payment_id" text;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "supported_locations_text" text;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "supported_categories_text" text;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "unit_price_minor" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "currency" text DEFAULT 'INR';--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "sla_hours" integer;--> statement-breakpoint
ALTER TABLE "verifier_offerings" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;