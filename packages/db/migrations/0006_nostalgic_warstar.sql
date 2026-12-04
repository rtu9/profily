CREATE TABLE "dodo_test_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"identity_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"customer_id" text NOT NULL,
	"product_id" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"status" text NOT NULL,
	"checkout_session_id" text,
	"checkout_url" text,
	"payment_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "dodo_test_orders_checkout_session_id_unique" UNIQUE("checkout_session_id"),
	CONSTRAINT "dodo_test_orders_payment_id_unique" UNIQUE("payment_id")
);
--> statement-breakpoint
CREATE TABLE "dodo_test_webhook_ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"body_hash" text NOT NULL,
	"event_type" text NOT NULL,
	"outcome" text NOT NULL,
	"order_id" text,
	"received_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dodo_test_orders" ADD CONSTRAINT "dodo_test_orders_identity_id_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."identities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dodo_test_webhook_ledger" ADD CONSTRAINT "dodo_test_webhook_ledger_order_id_dodo_test_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."dodo_test_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dodo_test_orders_identity_key" ON "dodo_test_orders" USING btree ("identity_id","idempotency_key");