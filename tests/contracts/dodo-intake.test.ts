import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabase, IdentityRepository } from "@app/db";
import { createDodoTestIntake } from "@app/integrations";
import { createDodoTestIntakeService } from "../../apps/api/src/dodo-test-intake.js";

test("Dodo TEST orders and signed webhook receipts are durable and idempotent", async () => {
  const suffix = randomUUID();
  const user = await new IdentityRepository().upsertGoogleIdentity({
    googleSubject: "dodo-test-" + suffix,
    email: suffix + "@example.test",
  });
  const offer = {
    customerId: "cus_fixture",
    productId: "pdt_fixture",
    amountMinor: 100,
    currency: "INR",
  };
  const checkoutSessionId = "cks_" + suffix;
  const paymentId = "pay_" + suffix;
  const businessId = "bus_fixture";
  const secret = randomBytes(32);
  let checkoutCalls = 0;
  let providerOrderId = "";
  let unavailable = false;
  const provider = createDodoTestIntake(
    {
      apiKey: "fixture-api-key",
      webhookKey: "whsec_" + secret.toString("base64"),
      businessId,
      checkoutOrigin: "https://test.checkout.dodopayments.com",
      returnUrl: "https://example.test/return",
      timeoutMs: 1000,
    },
    async (input, init) => {
      const request = new Request(input, init);
      const body = (await request.json()) as { metadata: { intake_order_id: string } };
      providerOrderId = body.metadata.intake_order_id;
      checkoutCalls++;
      if (unavailable) return Response.json({}, { status: 500 });
      return Response.json({
        session_id: checkoutSessionId,
        checkout_url: "https://test.checkout.dodopayments.com/checkout/" + checkoutSessionId,
      });
    },
  );
  const service = createDodoTestIntakeService(provider, { identityId: user.id, offer });
  await assert.rejects(
    service.startCheckout("different-identity", "approved-order"),
    /identity_not_approved/,
  );
  const starts = await Promise.all(
    Array.from({ length: 6 }, () => service.startCheckout(user.id, "approved-order")),
  );
  assert.equal(checkoutCalls, 1);
  assert.ok(starts.every((result) => result.orderId === providerOrderId));
  const checkout = await service.startCheckout(user.id, "approved-order");
  assert.equal(checkout.status, "checkout_created");

  function receive(id: string, amount: number, type = "payment.succeeded") {
    const body = JSON.stringify({
      business_id: businessId,
      type,
      data: {
        business_id: businessId,
        payment_id: paymentId,
        checkout_session_id: checkoutSessionId,
        status: "succeeded",
        total_amount: amount,
        currency: offer.currency,
        customer: { customer_id: offer.customerId },
        product_cart: [{ product_id: offer.productId, quantity: 1 }],
        metadata: { intake_order_id: checkout.orderId },
      },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", secret)
      .update(id + "." + timestamp + "." + body)
      .digest("base64");
    return service.receiveWebhook(
      Buffer.from(body),
      new Headers({
        "webhook-id": id,
        "webhook-timestamp": timestamp,
        "webhook-signature": "v1," + signature,
      }),
    );
  }

  assert.equal(await receive("mismatch_" + suffix, 101), "review");
  const eventId = "matched_" + suffix;
  const outcomes = await Promise.all([receive(eventId, 100), receive(eventId, 100)]);
  assert.deepEqual(outcomes.sort(), ["duplicate", "matched"]);
  await assert.rejects(receive(eventId, 101), /dodo_webhook_id_body_conflict/);
  assert.equal(await receive("older_" + suffix, 100, "payment.processing"), "review");
  const state = await getDatabase().pool.query(
    "SELECT status,payment_id,checkout_url FROM dodo_test_orders WHERE id=$1",
    [checkout.orderId],
  );
  assert.deepEqual(state.rows[0], { status: "paid", payment_id: paymentId, checkout_url: null });
  const ledger = await getDatabase().pool.query(
    "SELECT outcome,count(*)::integer AS count FROM dodo_test_webhook_ledger WHERE id=ANY($1) GROUP BY outcome ORDER BY outcome",
    [[eventId, "older_" + suffix, "mismatch_" + suffix]],
  );
  assert.deepEqual(ledger.rows, [
    { outcome: "matched", count: 1 },
    { outcome: "review", count: 2 },
  ]);

  unavailable = true;
  assert.equal((await service.startCheckout(user.id, "uncertain-order")).status, "uncertain");
  assert.equal((await service.startCheckout(user.id, "uncertain-order")).status, "uncertain");
  assert.equal(checkoutCalls, 2);
});
