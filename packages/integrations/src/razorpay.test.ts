import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, describe, it } from "node:test";
import { RazorpayPaymentProvider, RazorpayXPayoutProvider } from "./razorpay";

const originalFetch = globalThis.fetch;

function signed(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

function paymentProvider() {
  return new RazorpayPaymentProvider({
    keyId: "rzp_test_key",
    keySecret: "test-secret",
    webhookSecret: "webhook-secret",
    baseUrl: "https://api.example.test",
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("Razorpay payment boundary", () => {
  it("creates an explicit Razorpay subscription plan for recurring versions", async () => {
    let requestBody = "";
    globalThis.fetch = async (_input, init) => {
      requestBody = String(init?.body);
      return new Response(JSON.stringify({ id: "plan_123" }), { status: 200 });
    };
    const result = await paymentProvider().createRecurringPlan({
      name: "Monthly access",
      description: "Configured plan",
      amountMinor: 1500,
      currency: "INR",
      interval: "Month",
      intervalCount: 1,
      metadata: { planVersionId: "version_123" },
    });
    assert.deepEqual(result, { productId: "plan_123" });
    assert.match(requestBody, /"period":"monthly"/);
    assert.match(requestBody, /"amount":1500/);
  });

  it("requires a provider-hosted subscription URL for recurring checkout", async () => {
    globalThis.fetch = async (_input, init) => {
      assert.match(String(init?.body), /"plan_id":"plan_123"/);
      return new Response(JSON.stringify({ id: "sub_123", short_url: "https://rzp.example/sub" }), {
        status: 200,
      });
    };
    const result = await paymentProvider().createCheckout({
      productId: "plan_123",
      amountMinor: 1500,
      currency: "INR",
      billingMode: "recurring",
      customerEmail: "person@example.test",
      returnUrl: "https://app.example.test/billing",
    });
    assert.deepEqual(result, { sessionId: "sub_123", checkoutUrl: "https://rzp.example/sub" });
  });

  it("accepts a captured payment only with a valid raw-body signature", () => {
    const provider = paymentProvider();
    const body = JSON.stringify({
      event: "payment.captured",
      created_at: 1_700_000_000,
      payload: {
        payment: {
          entity: {
            id: "pay_123",
            order_id: "order_123",
            status: "captured",
            amount: 12500,
            currency: "INR",
            notes: { purpose: "plan", planVersionId: "version_123" },
          },
        },
      },
    });
    const event = provider.verifyWebhook(body, {
      "x-razorpay-signature": signed(body, "webhook-secret"),
    }) as { type: string; data: Record<string, unknown> };

    assert.equal(event.type, "payment.captured");
    assert.equal(event.data.payment_id, "pay_123");
    assert.deepEqual(event.data.metadata, { purpose: "plan", planVersionId: "version_123" });
    assert.throws(
      () => provider.verifyWebhook(body, { "x-razorpay-signature": "invalid" }),
      /signature_invalid/,
    );
  });

  it("maps a paid payment link to its captured payment, not the link id", () => {
    const provider = paymentProvider();
    const body = JSON.stringify({
      event: "payment_link.paid",
      created_at: 1_700_000_000,
      payload: {
        payment_link: {
          entity: {
            id: "plink_123",
            status: "paid",
            amount: 12500,
            amount_paid: 12500,
            currency: "INR",
            payment_id: "pay_link_123",
            notes: { purpose: "background_verification", verificationTicketId: "ticket_123" },
            payments: [{ payment_id: "pay_link_123", status: "captured" }],
          },
        },
      },
    });
    const event = provider.verifyWebhook(body, {
      "x-razorpay-signature": signed(body, "webhook-secret"),
    }) as { type: string; data: Record<string, unknown> };

    assert.equal(event.type, "payment.captured");
    assert.equal(event.data.payment_id, "pay_link_123");
    assert.equal(event.data.total_amount, 12500);
  });

  it("does not silently accept an unpaid link without a payment id", () => {
    const provider = paymentProvider();
    const body = JSON.stringify({
      event: "payment_link.paid",
      payload: {
        payment_link: {
          entity: {
            id: "plink_missing_payment",
            status: "paid",
            amount: 100,
            amount_paid: 100,
            currency: "INR",
            notes: {},
            payments: [],
          },
        },
      },
    });
    assert.throws(
      () =>
        provider.verifyWebhook(body, {
          "x-razorpay-signature": signed(body, "webhook-secret"),
        }),
      /payment_link_payment_missing/,
    );
  });

  it("never turns an authorized event into a successful payment", () => {
    const provider = paymentProvider();
    const body = JSON.stringify({
      event: "payment.authorized",
      payload: {
        payment: {
          entity: {
            id: "pay_authorized",
            status: "authorized",
            amount: 100,
            currency: "INR",
            notes: {},
          },
        },
      },
    });
    const event = provider.verifyWebhook(body, {
      "x-razorpay-signature": signed(body, "webhook-secret"),
    }) as { type: string };
    assert.equal(event.type, "payment.authorized");
  });
});

describe("RazorpayX payout boundary", () => {
  it("sends the stable idempotency key and maps queued state", async () => {
    let captured: { url: string; init: RequestInit } | undefined;
    globalThis.fetch = async (input, init) => {
      captured = { url: String(input), init: init ?? {} };
      return new Response(JSON.stringify({ id: "pout_123", status: "queued" }), { status: 200 });
    };
    const provider = new RazorpayXPayoutProvider({
      keyId: "rzpx_test_key",
      keySecret: "test-secret",
      webhookSecret: "webhook-secret",
      accountNumber: "account_123",
      baseUrl: "https://api.example.test",
    });
    const result = await provider.submit({
      recipientReference: "fa_123",
      amountMinor: 1000,
      currency: "INR",
      idempotencyKey: "payout-idempotency-123",
      metadata: { payoutId: "local-payout-123" },
    });

    assert.equal(result.providerPayoutId, "pout_123");
    assert.equal(result.status, "submitted");
    assert.equal(captured?.url, "https://api.example.test/v1/payouts");
    assert.equal(
      new Headers(captured?.init.headers).get("X-Payout-Idempotency"),
      "payout-idempotency-123",
    );
    assert.match(String(captured?.init.body), /fa_123/);
  });

  it("fails closed for unsupported payout currencies", async () => {
    const provider = new RazorpayXPayoutProvider({
      keyId: "rzpx_test_key",
      keySecret: "test-secret",
      webhookSecret: "webhook-secret",
      accountNumber: "account_123",
      baseUrl: "https://api.example.test",
    });
    await assert.rejects(
      provider.submit({
        recipientReference: "fa_123",
        amountMinor: 1000,
        currency: "USD",
        idempotencyKey: "payout-idempotency-123",
      }),
      /only_supports_inr_payouts/,
    );
  });

  it("verifies RazorpayX raw-body payout webhooks", () => {
    const provider = new RazorpayXPayoutProvider({
      keyId: "rzpx_test_key",
      keySecret: "test-secret",
      webhookSecret: "webhook-secret",
      accountNumber: "account_123",
      baseUrl: "https://api.example.test",
    });
    const body = JSON.stringify({
      event: "payout.processed",
      created_at: 1_700_000_000,
      payload: {
        payout: {
          entity: {
            id: "pout_123",
            status: "processed",
            amount: 1000,
            currency: "INR",
            notes: { localPayoutId: "local-payout-123" },
          },
        },
      },
    });
    const event = provider.verifyWebhook(body, {
      "x-razorpay-signature": signed(body, "webhook-secret"),
    });
    assert.equal(event.type, "payout.processed");
    assert.equal(event.data.payout_id, "pout_123");
    assert.throws(
      () =>
        provider.verifyWebhook(body, {
          "x-razorpay-signature": signed(body, "wrong-secret"),
        }),
      /signature_invalid/,
    );
  });
});
