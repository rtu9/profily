import { randomUUID } from "node:crypto";
import { getDatabase } from "@app/db";
import { createDodoTestIntake, type IntakeOrder } from "@app/integrations";
import { z } from "zod";

type Provider = ReturnType<typeof createDodoTestIntake>;
type OrderStatus = "starting" | "checkout_created" | "uncertain" | "paid";
type OrderRow = {
  id: string;
  customer_id: string;
  product_id: string;
  amount_minor: number;
  currency: string;
  status: OrderStatus;
  checkout_session_id: string | null;
  payment_id: string | null;
};

/** Internal TEST boundary. The public Functions registry does not import it. */
export function createDodoTestIntakeService(
  provider: Provider,
  approved: { identityId: string; offer: Omit<IntakeOrder, "orderId"> },
) {
  if (process.env.APP_MODE !== "test") throw new Error("dodo_intake_requires_isolated_test_mode");

  return {
    async startCheckout(identityId: string, key: string) {
      if (identityId !== approved.identityId) throw new Error("dodo_test_identity_not_approved");
      const idempotencyKey = z
        .string()
        .regex(/^[A-Za-z0-9_-]{8,128}$/)
        .parse(key);
      const pool = getDatabase().pool;
      const orderId = randomUUID();
      const { offer } = approved;
      const reserved = await pool.query<{ id: string }>(
        `INSERT INTO dodo_test_orders
           (id,identity_id,idempotency_key,customer_id,product_id,amount_minor,currency,status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'starting')
         ON CONFLICT (identity_id,idempotency_key) DO NOTHING RETURNING id`,
        [
          orderId,
          identityId,
          idempotencyKey,
          offer.customerId,
          offer.productId,
          offer.amountMinor,
          offer.currency,
        ],
      );
      if (!reserved.rows[0]) {
        const existing = await pool.query<OrderRow & { checkout_url: string | null }>(
          `SELECT * FROM dodo_test_orders WHERE identity_id=$1 AND idempotency_key=$2`,
          [identityId, idempotencyKey],
        );
        const row = existing.rows[0];
        if (
          !row ||
          row.product_id !== offer.productId ||
          row.customer_id !== offer.customerId ||
          row.amount_minor !== offer.amountMinor ||
          row.currency !== offer.currency
        )
          throw new Error("dodo_checkout_idempotency_conflict");
        return {
          orderId: row.id,
          status: row.status,
          checkoutUrl: row.status === "checkout_created" ? row.checkout_url : null,
        };
      }
      const result = await provider.createCheckout({ ...offer, orderId });
      const session = result.status === "checkout_created" ? result : null;
      await pool.query(
        `UPDATE dodo_test_orders SET status=$3,checkout_session_id=$4,checkout_url=$5,updated_at=now()
         WHERE id=$1 AND identity_id=$2 AND status='starting'`,
        [orderId, identityId, result.status, session?.sessionId ?? null, session?.url ?? null],
      );
      return { orderId, status: result.status, checkoutUrl: session?.url ?? null };
    },

    async receiveWebhook(raw: Uint8Array, headers: Headers) {
      const notification = provider.verifyWebhook(raw, headers);
      const { event, bodyHash, id } = notification;
      const client = await getDatabase().pool.connect();
      try {
        await client.query("BEGIN");
        const incoming = await client.query(
          `INSERT INTO dodo_test_webhook_ledger (id,body_hash,event_type,outcome)
           VALUES ($1,$2,$3,'review') ON CONFLICT (id) DO NOTHING RETURNING id`,
          [id, bodyHash, event.type],
        );
        if (!incoming.rowCount) {
          const previous = await client.query<{ body_hash: string }>(
            "SELECT body_hash FROM dodo_test_webhook_ledger WHERE id=$1",
            [id],
          );
          if (previous.rows[0]?.body_hash !== bodyHash)
            throw new Error("dodo_webhook_id_body_conflict");
          await client.query("COMMIT");
          return "duplicate";
        }

        const metadata = z
          .object({
            metadata: z.object({ intake_order_id: z.uuid() }),
          })
          .safeParse(event.data);
        let outcome: "matched" | "review" = "review";
        if (event.type === "payment.succeeded" && metadata.success) {
          const orderId = metadata.data.metadata.intake_order_id;
          const order = await client.query<OrderRow>(
            "SELECT * FROM dodo_test_orders WHERE id=$1 AND identity_id=$2 FOR UPDATE",
            [orderId, approved.identityId],
          );
          const row = order.rows[0];
          // A delivery racing checkout persistence can be retried after the
          // initiating operation writes the session. Roll back its receipt.
          if (row?.status === "starting") throw new Error("dodo_checkout_not_persisted");
          if (row?.checkout_session_id) {
            const receipt = provider.reconcilePayment(notification, {
              orderId: row.id,
              checkoutSessionId: row.checkout_session_id,
              customerId: row.customer_id,
              productId: row.product_id,
              amountMinor: row.amount_minor,
              currency: row.currency,
            });
            if (receipt.status === "matched") {
              await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
                "dodo-test-payment:" + receipt.paymentId,
              ]);
              const used = await client.query(
                "SELECT 1 FROM dodo_test_orders WHERE payment_id=$1 AND id<>$2",
                [receipt.paymentId, row.id],
              );
              if (!used.rowCount && (!row.payment_id || row.payment_id === receipt.paymentId)) {
                await client.query(
                  `UPDATE dodo_test_orders SET status='paid',payment_id=$2,updated_at=now(),
                     checkout_url=NULL WHERE id=$1`,
                  [row.id, receipt.paymentId],
                );
                outcome = "matched";
              }
            }
          }
          if (row)
            await client.query(
              "UPDATE dodo_test_webhook_ledger SET order_id=$2,outcome=$3 WHERE id=$1",
              [id, row.id, outcome],
            );
        }
        await client.query("COMMIT");
        return outcome;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
