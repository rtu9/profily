import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { createDodoTestIntake } from "./dodo-intake.js";

const secret = randomBytes(32);
const settings = {
  apiKey: "fixture-api-key",
  webhookKey: "whsec_" + secret.toString("base64"),
  businessId: "bus_fixture",
  checkoutOrigin: "https://test.checkout.dodopayments.com",
  returnUrl: "https://example.test/return",
  timeoutMs: 1000,
};
const order = {
  orderId: randomUUID(),
  productId: "pdt_fixture",
  customerId: "cus_fixture",
  amountMinor: 100,
  currency: "INR",
  checkoutSessionId: "cks_fixture",
};
const checkoutUrl = settings.checkoutOrigin + "/session/cks_fixture";
test("creates a TEST hosted checkout with only the reserved order and approved product", async () => {
  let calls = 0;
  const adapter = createDodoTestIntake(settings, async (input, init) => {
    calls++;
    const request = new Request(input, init);
    assert.equal(request.url, "https://test.dodopayments.com/checkouts");
    assert.equal(request.redirect, "error");
    assert.deepEqual(await request.json(), {
      confirm: false,
      product_cart: [{ product_id: order.productId, quantity: 1 }],
      customer: { customer_id: order.customerId },
      return_url: settings.returnUrl,
      metadata: { intake_order_id: order.orderId },
    });
    return Response.json({ session_id: order.checkoutSessionId, checkout_url: checkoutUrl });
  });
  assert.deepEqual(await adapter.createCheckout(order), {
    status: "checkout_created",
    sessionId: order.checkoutSessionId,
    url: checkoutUrl,
  });
  assert.equal(calls, 1);
});

test("a checkout server error remains uncertain without a retry", async () => {
  let calls = 0;
  const adapter = createDodoTestIntake(settings, async () => {
    calls++;
    return Response.json({}, { status: 500 });
  });
  assert.deepEqual(await adapter.createCheckout(order), { status: "uncertain" });
  assert.equal(calls, 1);
});

test("authenticates exact webhook bytes and reconciles only the reserved payment", () => {
  const adapter = createDodoTestIntake(settings);
  const notice = {
    type: "payment.succeeded",
    business_id: settings.businessId,
    data: {
      payment_id: "pay_fixture",
      checkout_session_id: order.checkoutSessionId,
      business_id: settings.businessId,
      status: "succeeded",
      customer: { customer_id: order.customerId },
      total_amount: order.amountMinor,
      currency: order.currency,
      product_cart: [{ product_id: order.productId, quantity: 1 }],
      metadata: { intake_order_id: order.orderId },
    },
  };
  const body = JSON.stringify(notice, null, 2);
  const id = "msg_fixture";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret)
    .update(id + "." + timestamp + "." + body)
    .digest("base64");
  const headers = new Headers({
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": "v1," + signature,
  });
  const verified = adapter.verifyWebhook(Buffer.from(body), headers);
  assert.equal(verified.id, id);
  assert.match(verified.bodyHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(adapter.reconcilePayment(verified, order), {
    status: "matched",
    paymentId: notice.data.payment_id,
  });
  for (const mismatch of [
    { orderId: randomUUID() },
    { productId: "pdt_other" },
    { customerId: "cus_other" },
    { checkoutSessionId: "cks_other" },
    { amountMinor: 101 },
    { currency: "USD" },
  ]) {
    assert.deepEqual(adapter.reconcilePayment(verified, { ...order, ...mismatch }), {
      status: "review",
    });
  }
  assert.throws(() => adapter.verifyWebhook(Buffer.from(body + " "), headers));
});
