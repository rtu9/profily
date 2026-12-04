import { createHash } from "node:crypto";
import DodoPayments from "dodopayments";
import { z } from "zod";

const providerId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const orderSchema = z.object({
  orderId: z.uuid(),
  customerId: providerId,
  productId: providerId,
  amountMinor: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export type IntakeOrder = z.infer<typeof orderSchema>;
export type ReceiptOrder = IntakeOrder & { checkoutSessionId: string };

const verified = Symbol("dodo_verified_webhook");
const eventSchema = z.object({
  business_id: providerId,
  type: z.string().min(1),
  data: z.unknown(),
});
export type VerifiedDodoWebhook = {
  readonly [verified]: true;
  readonly id: string;
  readonly bodyHash: string;
  readonly event: z.infer<typeof eventSchema>;
};

const paymentSchema = z.object({
  payment_id: providerId,
  checkout_session_id: providerId,
  business_id: providerId,
  status: z.literal("succeeded"),
  total_amount: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  customer: z.object({ customer_id: providerId }),
  product_cart: z.tuple([z.object({ product_id: providerId, quantity: z.literal(1) })]),
  metadata: z.object({ intake_order_id: z.uuid() }),
});

function safeHttps(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("invalid_dodo_intake_url");
  }
  return url;
}

export function createDodoTestIntake(
  settings: {
    apiKey: string;
    webhookKey: string;
    businessId: string;
    checkoutOrigin: string;
    returnUrl: string;
    timeoutMs: number;
  },
  fetchImpl: typeof fetch = fetch,
) {
  const businessId = providerId.parse(settings.businessId);
  const checkoutOrigin = safeHttps(settings.checkoutOrigin);
  if (
    checkoutOrigin.origin !== settings.checkoutOrigin.replace(/\/$/, "") ||
    !checkoutOrigin.hostname.endsWith(".dodopayments.com") ||
    checkoutOrigin.port
  ) {
    throw new Error("invalid_dodo_checkout_origin");
  }
  const returnUrl = safeHttps(settings.returnUrl);
  const client = new DodoPayments({
    baseURL: null,
    environment: "test_mode",
    bearerToken: z.string().trim().min(1).parse(settings.apiKey),
    webhookKey: z.string().trim().min(1).parse(settings.webhookKey),
    timeout: z.number().int().positive().max(120_000).parse(settings.timeoutMs),
    maxRetries: 0,
    logLevel: "off",
    fetch: (input, init) => fetchImpl(input, { ...init, redirect: "error" }),
  });

  return {
    // Call only after reserving the order durably. Reconcile an uncertain attempt
    // before creating another checkout.
    async createCheckout(orderInput: IntakeOrder) {
      const order = orderSchema.parse(orderInput);
      try {
        const session = await client.checkoutSessions.create({
          confirm: false,
          product_cart: [{ product_id: order.productId, quantity: 1 }],
          customer: { customer_id: order.customerId },
          return_url: returnUrl.href,
          metadata: { intake_order_id: order.orderId },
        });
        const sessionId = providerId.parse(session.session_id);
        const url = safeHttps(session.checkout_url ?? "");
        if (url.origin !== checkoutOrigin.origin)
          throw new Error("unexpected_dodo_checkout_origin");
        return { status: "checkout_created", sessionId, url: url.href } as const;
      } catch {
        return { status: "uncertain" } as const;
      }
    },

    verifyWebhook(raw: Uint8Array, headers: Headers): VerifiedDodoWebhook {
      if (raw.byteLength === 0 || raw.byteLength > 1024 * 1024)
        throw new Error("invalid_dodo_webhook_size");
      const id = providerId.parse(headers.get("webhook-id"));
      const timestamp = z.string().regex(/^\d+$/).parse(headers.get("webhook-timestamp"));
      const signature = z.string().min(1).max(4096).parse(headers.get("webhook-signature"));
      // Reject invalid UTF-8 and retain any BOM so verification sees the original bytes.
      const body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
      const event = eventSchema.parse(
        client.webhooks.unwrap(body, {
          headers: {
            "webhook-id": id,
            "webhook-timestamp": timestamp,
            "webhook-signature": signature,
          },
        }),
      );
      if (event.business_id !== businessId) throw new Error("dodo_webhook_business_mismatch");
      return {
        [verified]: true,
        id,
        bodyHash: createHash("sha256").update(raw).digest("hex"),
        event,
      };
    },

    // A verified event can be recorded for review even when these checks fail.
    // This function never grants an entitlement or applies a ledger transition.
    reconcilePayment(notification: VerifiedDodoWebhook, order: ReceiptOrder) {
      const { event } = notification;
      if (event.type !== "payment.succeeded" || event.business_id !== businessId)
        return { status: "review" } as const;
      const parsed = paymentSchema.safeParse(event.data);
      if (!parsed.success) return { status: "review" } as const;
      const payment = parsed.data;
      if (
        payment.business_id !== businessId ||
        payment.checkout_session_id !== order.checkoutSessionId ||
        payment.metadata.intake_order_id !== order.orderId ||
        payment.customer.customer_id !== order.customerId ||
        payment.product_cart[0].product_id !== order.productId ||
        payment.total_amount !== order.amountMinor ||
        payment.currency !== order.currency
      )
        return { status: "review" } as const;
      return { status: "matched", paymentId: payment.payment_id } as const;
    },
  };
}
