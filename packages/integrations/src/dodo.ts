import type { BillingInterval, BillingMode } from "@app/domain";
import DodoPayments from "dodopayments";
import { z } from "zod";

export interface CheckoutRequest {
  productId: string;
  customerEmail: string;
  customerName?: string;
  returnUrl: string;
  quantity?: number;
  amountMinor?: number;
  metadata?: Record<string, string>;
  discountCodes?: string[];
  allowDiscountCode?: boolean;
}
export interface CheckoutResult {
  sessionId: string;
  checkoutUrl: string;
}

export interface ProductRequest {
  name: string;
  description?: string;
  billingMode: Exclude<BillingMode, "free">;
  amountMinor: number;
  currency: string;
  interval?: BillingInterval | null;
  intervalCount?: number | null;
  trialPeriodDays?: number;
  metadata?: Record<string, string>;
}

export interface ProductResult {
  productId: string;
}

export interface DiscountRequest {
  code: string;
  percentageBps: number;
  startsAt?: Date | null;
  expiresAt?: Date | null;
  usageLimit?: number | null;
  perCustomerUsageLimit?: number | null;
  subscriptionCycles?: number | null;
  restrictedToProductIds?: string[];
  preserveOnPlanChange?: boolean;
  metadata?: Record<string, string>;
}

export interface DiscountResult {
  discountId: string;
  code: string;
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

export interface BillingProvider {
  createCheckout(input: CheckoutRequest): Promise<CheckoutResult>;
  createProduct(input: ProductRequest): Promise<ProductResult>;
  createPercentageDiscount(input: DiscountRequest): Promise<DiscountResult>;
  retrieveRefundableLineItems(paymentId: string): Promise<RefundableLineItem[]>;
  createRefund(input: RefundRequest): Promise<RefundResult>;
  verifyWebhook(rawBody: string, headers: Record<string, string>): unknown;
}

export class DodoBillingProvider implements BillingProvider {
  private readonly client: DodoPayments;
  constructor(config: {
    apiKey: string;
    webhookKey: string;
    environment: "test_mode" | "live_mode";
  }) {
    this.client = new DodoPayments({
      bearerToken: config.apiKey,
      webhookKey: config.webhookKey,
      environment: config.environment,
      timeout: 15_000,
      maxRetries: 1,
    });
  }

  async createCheckout(input: CheckoutRequest): Promise<CheckoutResult> {
    const result = await this.client.checkoutSessions.create({
      product_cart: [
        {
          product_id: input.productId,
          quantity: input.quantity ?? 1,
          ...(input.amountMinor === undefined ? {} : { amount: input.amountMinor }),
        },
      ],
      customer: { email: input.customerEmail, name: input.customerName ?? null },
      return_url: input.returnUrl,
      ...(input.metadata ? { metadata: input.metadata } : {}),
      discount_codes: input.discountCodes ?? null,
      ...(input.allowDiscountCode ? { feature_flags: { allow_discount_code: true } } : {}),
    });
    return { sessionId: result.session_id, checkoutUrl: result.checkout_url ?? "" };
  }

  async createProduct(input: ProductRequest): Promise<ProductResult> {
    if (input.billingMode === "recurring") {
      if (!input.interval || !input.intervalCount)
        throw new Error("recurring_plan_requires_interval");
      const product = await this.client.products.create({
        name: input.name,
        description: input.description ?? null,
        tax_category: "saas",
        ...(input.metadata ? { metadata: input.metadata } : {}),
        price: {
          type: "recurring_price",
          currency: input.currency.toUpperCase() as DodoPayments.Currency,
          discount: 0,
          price: input.amountMinor,
          payment_frequency_interval: input.interval as DodoPayments.TimeInterval,
          payment_frequency_count: input.intervalCount,
          subscription_period_interval: input.interval as DodoPayments.TimeInterval,
          subscription_period_count: input.intervalCount,
          trial_period_days: input.trialPeriodDays ?? 0,
        },
      });
      return { productId: product.product_id };
    }

    const product = await this.client.products.create({
      name: input.name,
      description: input.description ?? null,
      tax_category: "saas",
      ...(input.metadata ? { metadata: input.metadata } : {}),
      price: {
        type: "one_time_price",
        currency: input.currency.toUpperCase() as DodoPayments.Currency,
        discount: 0,
        price: input.amountMinor,
      },
    });
    return { productId: product.product_id };
  }

  async createPercentageDiscount(input: DiscountRequest): Promise<DiscountResult> {
    const discount = await this.client.discounts.create({
      amount: input.percentageBps,
      type: "percentage",
      code: input.code,
      starts_at: input.startsAt?.toISOString() ?? null,
      expires_at: input.expiresAt?.toISOString() ?? null,
      usage_limit: input.usageLimit ?? null,
      per_customer_usage_limit: input.perCustomerUsageLimit ?? null,
      subscription_cycles: input.subscriptionCycles ?? null,
      restricted_to: input.restrictedToProductIds?.length ? input.restrictedToProductIds : null,
      preserve_on_plan_change: input.preserveOnPlanChange ?? false,
      ...(input.metadata ? { metadata: input.metadata } : {}),
    });
    return { discountId: discount.discount_id, code: discount.code };
  }

  async retrieveRefundableLineItems(paymentId: string): Promise<RefundableLineItem[]> {
    const result = await this.client.payments.retrieveLineItems(paymentId);
    return result.items.map((item) => ({
      itemId: item.items_id,
      amountMinor: item.amount,
      refundableAmountMinor: item.refundable_amount,
      taxMinor: item.tax,
      name: item.name ?? null,
      description: item.description ?? null,
    }));
  }

  async createRefund(input: RefundRequest): Promise<RefundResult> {
    if (!input.items.length) throw new Error("refund_requires_item");
    const result = await this.client.refunds.create(
      {
        payment_id: input.paymentId,
        items: input.items.map((item) => ({
          item_id: item.itemId,
          amount: item.amountMinor,
          tax_inclusive: item.taxInclusive ?? false,
        })),
        reason: input.reason?.slice(0, 3000) ?? null,
        ...(input.metadata ? { metadata: input.metadata } : {}),
      },
      {
        // Refund POSTs have an external financial side effect. Do not let the SDK
        // automatically retry an ambiguous network failure; local workflow state
        // and Dodo reconciliation decide whether a later retry is safe.
        maxRetries: 0,
      },
    );
    return {
      refundId: result.refund_id,
      status: result.status,
      amountMinor: result.amount ?? null,
      currency: result.currency ?? null,
    };
  }

  verifyWebhook(rawBody: string, headers: Record<string, string>) {
    return this.client.webhooks.unwrap(rawBody, {
      headers: {
        "webhook-id": z.string().parse(headers["webhook-id"]),
        "webhook-signature": z.string().parse(headers["webhook-signature"]),
        "webhook-timestamp": z.string().parse(headers["webhook-timestamp"]),
      },
    });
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

export interface VerifierDisbursementProvider {
  provider: "dodo";
  publicApiAvailable: boolean;
  submit(input: VerifierDisbursementRequest): Promise<VerifierDisbursementResult>;
}

/**
 * Dodo-only second-leg verifier payout adapter.
 *
 * As of the repository's documented verification date, Dodo's public API and
 * official TypeScript SDK expose merchant payout settlement/read APIs, but do
 * not document a merchant-initiated third-party disbursement endpoint. We keep
 * the desired payout boundary here so a Dodo partner/private/public endpoint can
 * be implemented without changing ticket accounting, payout batches, or UI.
 *
 * Do not guess an undocumented path or reuse merchant payout-account switching
 * as a substitute for a verifier disbursement API. That could violate provider
 * KYC/settlement rules.
 */
export class DodoVerifierDisbursementProvider implements VerifierDisbursementProvider {
  readonly provider = "dodo" as const;
  readonly publicApiAvailable = false;

  constructor(readonly _config: { apiKey: string; environment: "test_mode" | "live_mode" }) {}

  async submit(_input: VerifierDisbursementRequest): Promise<never> {
    throw new Error("dodo_third_party_disbursement_api_not_publicly_available");
  }
}
