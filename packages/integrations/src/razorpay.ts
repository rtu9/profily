import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export interface CheckoutRequest {
  productId: string;
  customerEmail: string;
  customerName?: string;
  returnUrl: string;
  quantity?: number;
  amountMinor: number;
  currency: string;
  billingMode?: "one_time" | "recurring";
  trialPeriodDays?: number;
  totalCount?: number | null;
  metadata?: Record<string, string>;
}

export interface CheckoutResult {
  sessionId: string;
  checkoutUrl: string;
}

export interface RefundableLineItem {
  itemId: string;
  amountMinor: number;
  refundableAmountMinor: number;
  taxMinor: number;
  name?: string | null;
  description?: string | null;
}

export interface RefundRequest {
  paymentId: string;
  items: Array<{ itemId: string; amountMinor: number; taxInclusive?: boolean }>;
  reason?: string;
  metadata?: Record<string, string>;
}

export interface RefundResult {
  refundId: string;
  status: "succeeded" | "failed" | "pending" | "review";
  amountMinor?: number | null;
  currency?: string | null;
}

export interface PaymentProvider {
  createCheckout(input: CheckoutRequest): Promise<CheckoutResult>;
  createRecurringPlan(input: RecurringPlanRequest): Promise<{ productId: string }>;
  retrieveRefundableLineItems(paymentId: string): Promise<RefundableLineItem[]>;
  createRefund(input: RefundRequest): Promise<RefundResult>;
  verifyWebhook(rawBody: string, headers: Record<string, string>): unknown;
}

export interface RecurringPlanRequest {
  name: string;
  description?: string | null;
  amountMinor: number;
  currency: string;
  interval: "Day" | "Week" | "Month" | "Year";
  intervalCount: number;
  metadata?: Record<string, string>;
}

const RazorpayNotes = z
  .preprocess(
    (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {}),
    z.record(z.string(), z.string()),
  )
  .transform((value) => value as Record<string, string>);

const RazorpayPayment = z.object({
  id: z.string().min(1),
  order_id: z.string().nullish(),
  subscription_id: z.string().nullish(),
  status: z.string().nullish(),
  amount: z.number().int().nonnegative(),
  currency: z.string().min(3).max(8),
  email: z.string().nullish(),
  notes: RazorpayNotes,
  amount_refunded: z.number().int().nonnegative().default(0),
});

const RazorpayPaymentLink = z.object({
  id: z.string().min(1),
  payment_id: z.string().nullish(),
  order_id: z.string().nullish(),
  status: z.string().min(1),
  amount: z.number().int().nonnegative(),
  amount_paid: z.number().int().nonnegative().default(0),
  currency: z.string().min(3).max(8),
  notes: RazorpayNotes,
  customer: z.object({ email: z.string().nullish() }).passthrough().nullish(),
  payments: z
    .array(z.object({ payment_id: z.string().min(1), status: z.string().nullish() }))
    .nullish(),
});

const RazorpaySubscription = z.object({
  id: z.string().min(1),
  plan_id: z.string().min(1),
  status: z.string().min(1),
  customer_id: z.string().nullish(),
  current_end: z.number().int().nullish(),
  end_at: z.number().int().nullish(),
  notes: RazorpayNotes,
});

const RazorpayRefund = z.object({
  id: z.string().min(1),
  payment_id: z.string().min(1),
  status: z.string().min(1),
  amount: z.number().int().nonnegative().nullish(),
  currency: z.string().min(3).max(8).nullish(),
  notes: RazorpayNotes,
});

const RazorpayDispute = z.object({
  id: z.string().min(1),
  payment_id: z.string().min(1),
  amount: z.union([z.number(), z.string()]).transform(String),
  currency: z.string().min(3).max(8),
  status: z.string().min(1),
  stage: z.string().nullish(),
  notes: RazorpayNotes,
});

function signatureMatches(rawBody: string, signature: string | undefined, secret: string): boolean {
  if (!signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function metadata(values: Record<string, unknown>): Record<string, string> {
  const entries = Object.entries(values);
  if (entries.some(([, value]) => typeof value !== "string"))
    throw new Error("razorpay_metadata_values_must_be_strings");
  return Object.fromEntries(entries) as Record<string, string>;
}

function eventTimestamp(body: Record<string, unknown>): Date {
  const createdAt = typeof body.created_at === "number" ? body.created_at * 1000 : Date.now();
  return new Date(createdAt);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("razorpay_webhook_object_expected");
  return value as Record<string, unknown>;
}

function unwrapEntity(body: Record<string, unknown>, name: string): Record<string, unknown> {
  const payload = asRecord(body.payload);
  const entity = asRecord(payload[name]).entity;
  if (!entity || typeof entity !== "object") throw new Error("razorpay_webhook_entity_missing");
  return asRecord(entity);
}

function normalizedPaymentLink(entity: Record<string, unknown>) {
  const link = RazorpayPaymentLink.parse(entity);
  const paymentId =
    link.payment_id ?? link.payments?.find((item) => item.status !== "failed")?.payment_id;
  if (!paymentId) throw new Error("razorpay_webhook_payment_link_payment_missing");
  return {
    id: paymentId,
    order_id: link.order_id,
    subscription_id: null,
    status: "captured",
    amount: link.amount_paid || link.amount,
    currency: link.currency,
    email: link.customer?.email ?? null,
    notes: link.notes,
    amount_refunded: 0,
  };
}

function subscriptionEventData(subscription: z.infer<typeof RazorpaySubscription>) {
  return {
    subscription_id: subscription.id,
    status: subscription.status,
    product_id: subscription.plan_id,
    next_billing_date: null,
    expires_at: subscription.end_at
      ? new Date(subscription.end_at * 1000)
      : subscription.current_end
        ? new Date(subscription.current_end * 1000)
        : null,
    cancel_at_next_billing_date: subscription.status === "cancelled",
    metadata: metadata(subscription.notes),
  };
}

export class RazorpayPaymentProvider implements PaymentProvider {
  private readonly baseUrl: string;

  constructor(
    private readonly config: {
      keyId: string;
      keySecret: string;
      webhookSecret: string;
      baseUrl: string;
    },
  ) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.config.keyId}:${this.config.keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      throw new Error("razorpay_response_invalid_json");
    }
    if (!response.ok) throw new Error(`razorpay_http_${response.status}`);
    return body as T;
  }

  async createCheckout(input: CheckoutRequest): Promise<CheckoutResult> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)
      throw new Error("razorpay_checkout_amount_invalid");
    if (input.billingMode === "recurring") {
      const result = await this.request<{ id: string; short_url?: string | null }>(
        "/v1/subscriptions",
        {
          method: "POST",
          body: JSON.stringify({
            plan_id: input.productId,
            customer_notify: 1,
            ...(input.totalCount === null || input.totalCount === undefined
              ? {}
              : { total_count: input.totalCount }),
            ...(input.trialPeriodDays && input.trialPeriodDays > 0
              ? { start_at: Math.floor(Date.now() / 1000) + input.trialPeriodDays * 86_400 }
              : {}),
            notes: input.metadata ?? {},
          }),
        },
      );
      if (!result.id || !result.short_url)
        throw new Error("razorpay_subscription_checkout_response_incomplete");
      return { sessionId: result.id, checkoutUrl: result.short_url };
    }
    const result = await this.request<{ id: string; short_url: string }>("/v1/payment_links", {
      method: "POST",
      body: JSON.stringify({
        amount: input.amountMinor,
        currency: input.currency.toUpperCase(),
        accept_partial: false,
        reference_id: input.productId,
        description: input.productId,
        customer: { name: input.customerName, email: input.customerEmail },
        notify: { sms: false, email: false },
        reminder_enable: false,
        callback_url: input.returnUrl,
        callback_method: "get",
        notes: input.metadata ?? {},
      }),
    });
    if (!result.id || !result.short_url) throw new Error("razorpay_checkout_response_incomplete");
    return { sessionId: result.id, checkoutUrl: result.short_url };
  }

  async createRecurringPlan(input: RecurringPlanRequest): Promise<{ productId: string }> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)
      throw new Error("razorpay_plan_amount_invalid");
    if (!Number.isSafeInteger(input.intervalCount) || input.intervalCount <= 0)
      throw new Error("razorpay_plan_interval_invalid");
    const period = {
      Day: "daily",
      Week: "weekly",
      Month: "monthly",
      Year: "yearly",
    }[input.interval];
    if (input.interval === "Day" && input.intervalCount < 7)
      throw new Error("razorpay_daily_plan_requires_at_least_seven_days");
    const result = await this.request<{ id: string }>("/v1/plans", {
      method: "POST",
      body: JSON.stringify({
        period,
        interval: input.intervalCount,
        item: {
          name: input.name,
          amount: input.amountMinor,
          currency: input.currency.toUpperCase(),
          description: input.description ?? undefined,
        },
        notes: input.metadata ?? {},
      }),
    });
    if (!result.id) throw new Error("razorpay_plan_response_incomplete");
    return { productId: result.id };
  }

  async retrieveRefundableLineItems(paymentId: string): Promise<RefundableLineItem[]> {
    const payment = await this.request<{
      id: string;
      amount: number;
      amount_refunded: number;
      currency: string;
    }>(`/v1/payments/${encodeURIComponent(paymentId)}`);
    return [
      {
        itemId: payment.id,
        amountMinor: payment.amount,
        refundableAmountMinor: Math.max(0, payment.amount - payment.amount_refunded),
        taxMinor: 0,
        name: null,
        description: null,
      },
    ];
  }

  async createRefund(input: RefundRequest): Promise<RefundResult> {
    if (input.items.length !== 1 || input.items[0]?.itemId !== input.paymentId)
      throw new Error("razorpay_refund_line_must_match_payment");
    const item = input.items[0];
    if (!item || !Number.isSafeInteger(item.amountMinor) || item.amountMinor <= 0)
      throw new Error("razorpay_refund_amount_invalid");
    const result = await this.request<{
      id: string;
      status: string;
      amount?: number;
      currency?: string;
    }>(`/v1/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      method: "POST",
      body: JSON.stringify({
        amount: item.amountMinor,
        notes: input.metadata ?? {},
        receipt: input.reason?.slice(0, 40),
      }),
    });
    const status =
      result.status === "processed"
        ? "succeeded"
        : result.status === "failed"
          ? "failed"
          : "pending";
    return {
      refundId: result.id,
      status,
      amountMinor: result.amount ?? null,
      currency: result.currency ?? null,
    };
  }

  verifyWebhook(rawBody: string, headers: Record<string, string>): unknown {
    if (!signatureMatches(rawBody, headers["x-razorpay-signature"], this.config.webhookSecret))
      throw new Error("razorpay_webhook_signature_invalid");
    const body = asRecord(JSON.parse(rawBody));
    const type = z.string().min(1).parse(body.event);
    if (
      type === "payment.captured" ||
      type === "payment.authorized" ||
      type === "payment.failed" ||
      type === "payment_link.paid"
    ) {
      const payment =
        type === "payment_link.paid"
          ? normalizedPaymentLink(unwrapEntity(body, "payment_link"))
          : RazorpayPayment.parse(unwrapEntity(body, "payment"));
      return {
        type: type === "payment_link.paid" ? "payment.captured" : type,
        timestamp: eventTimestamp(body),
        data: {
          payment_id: payment.id,
          checkout_session_id: payment.order_id,
          subscription_id: payment.subscription_id,
          status: payment.status,
          total_amount: payment.amount,
          currency: payment.currency,
          tax: null,
          settlement_amount: null,
          settlement_currency: null,
          updated_at: eventTimestamp(body),
          metadata: metadata(payment.notes),
          customer: { customer_id: payment.email },
        },
      };
    }
    if (type.startsWith("subscription.")) {
      const subscription = RazorpaySubscription.parse(unwrapEntity(body, "subscription"));
      if (type === "subscription.charged") {
        const paymentEntity = asRecord(asRecord(body.payload).payment);
        if (!paymentEntity.entity) throw new Error("razorpay_subscription_payment_missing");
        const payment = RazorpayPayment.parse(asRecord(paymentEntity.entity));
        return {
          type: "payment.captured",
          timestamp: eventTimestamp(body),
          data: {
            payment_id: payment.id,
            checkout_session_id: payment.order_id,
            subscription_id: subscription.id,
            status: "captured",
            total_amount: payment.amount,
            currency: payment.currency,
            tax: null,
            settlement_amount: null,
            settlement_currency: null,
            updated_at: eventTimestamp(body),
            metadata: { ...subscription.notes, ...payment.notes },
            customer: { customer_id: subscription.customer_id ?? payment.email },
          },
        };
      }
      return {
        type,
        timestamp: eventTimestamp(body),
        data: subscriptionEventData(subscription),
      };
    }
    if (type.startsWith("refund.")) {
      const refund = RazorpayRefund.parse(unwrapEntity(body, "refund"));
      return {
        type,
        timestamp: eventTimestamp(body),
        data: {
          refund_id: refund.id,
          payment_id: refund.payment_id,
          status: refund.status,
          amount: refund.amount ?? null,
          currency: refund.currency ?? null,
          reason: null,
          metadata: metadata(refund.notes),
        },
      };
    }
    if (type.startsWith("dispute.")) {
      const dispute = RazorpayDispute.parse(unwrapEntity(body, "dispute"));
      return {
        type,
        timestamp: eventTimestamp(body),
        data: {
          dispute_id: dispute.id,
          payment_id: dispute.payment_id,
          dispute_status: dispute.status,
          dispute_stage: dispute.stage ?? null,
          amount: dispute.amount,
          currency: dispute.currency,
          remarks: null,
        },
      };
    }
    throw new Error("razorpay_webhook_event_unsupported");
  }
}

export interface VerifierDisbursementRequest {
  recipientReference: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  description?: string;
  metadata?: Record<string, string>;
}

export interface VerifierDisbursementResult {
  providerPayoutId: string;
  status: "submitted" | "processing" | "succeeded";
  rawStatus?: string;
}

export interface VerifierDisbursementWebhookEvent {
  type:
    | "payout.processed"
    | "payout.failed"
    | "payout.reversed"
    | "payout.cancelled"
    | "payout.queued"
    | "payout.pending"
    | "payout.processing";
  timestamp: Date;
  data: {
    payout_id: string;
    status: string;
    amount: number;
    currency: string;
    metadata: Record<string, string>;
  };
}

export interface VerifierDisbursementProvider {
  provider: "razorpayx";
  submit(input: VerifierDisbursementRequest): Promise<VerifierDisbursementResult>;
  verifyWebhook(rawBody: string, headers: Record<string, string>): VerifierDisbursementWebhookEvent;
}

export class RazorpayXPayoutProvider implements VerifierDisbursementProvider {
  readonly provider = "razorpayx" as const;
  private readonly baseUrl: string;

  constructor(
    private readonly config: {
      keyId: string;
      keySecret: string;
      webhookSecret: string;
      accountNumber: string;
      baseUrl: string;
    },
  ) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
  }

  async submit(input: VerifierDisbursementRequest): Promise<VerifierDisbursementResult> {
    if (input.currency.toUpperCase() !== "INR")
      throw new Error("razorpayx_only_supports_inr_payouts");
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)
      throw new Error("razorpayx_payout_amount_invalid");
    const response = await fetch(`${this.baseUrl}/v1/payouts`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.config.keyId}:${this.config.keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
        "X-Payout-Idempotency": input.idempotencyKey,
      },
      body: JSON.stringify({
        account_number: this.config.accountNumber,
        fund_account_id: input.recipientReference,
        amount: input.amountMinor,
        currency: "INR",
        mode: "IMPS",
        purpose: "vendor bill",
        queue_if_low_balance: true,
        notes: input.metadata ?? {},
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`razorpayx_http_${response.status}`);
    const body = z
      .object({ id: z.string().min(1), status: z.string().min(1) })
      .parse(await response.json());
    const status =
      body.status === "processed"
        ? "succeeded"
        : body.status === "queued" || body.status === "pending"
          ? "submitted"
          : "processing";
    return { providerPayoutId: body.id, status, rawStatus: body.status };
  }

  verifyWebhook(
    rawBody: string,
    headers: Record<string, string>,
  ): VerifierDisbursementWebhookEvent {
    if (!signatureMatches(rawBody, headers["x-razorpay-signature"], this.config.webhookSecret))
      throw new Error("razorpayx_webhook_signature_invalid");
    const body = asRecord(JSON.parse(rawBody));
    const type = z
      .enum([
        "payout.processed",
        "payout.failed",
        "payout.reversed",
        "payout.cancelled",
        "payout.queued",
        "payout.pending",
        "payout.processing",
      ])
      .parse(body.event);
    const payout = z
      .object({
        id: z.string().min(1),
        status: z.string().min(1),
        amount: z.number().int().nonnegative(),
        currency: z.string().length(3),
        notes: RazorpayNotes,
      })
      .parse(unwrapEntity(body, "payout"));
    return {
      type,
      timestamp: eventTimestamp(body),
      data: {
        payout_id: payout.id,
        status: payout.status,
        amount: payout.amount,
        currency: payout.currency,
        metadata: metadata(payout.notes),
      },
    };
  }
}
