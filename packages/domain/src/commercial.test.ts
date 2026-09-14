import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateMinorUnits,
  calculateVerificationQuote,
  PlanVersionInputSchema,
  splitVerificationQuote,
} from "./commercial";

test("BGV commission is added on top and captured in integer minor units", () => {
  const quote = calculateVerificationQuote({
    unitPriceMinor: 5000,
    quantity: 2,
    currency: "inr",
    commission: { percentageBps: 1000, fixedMinor: 0, minimumMinor: null, maximumMinor: null },
  });
  assert.equal(quote.verifierSubtotalMinor, 10000);
  assert.equal(quote.platformCommissionMinor, 1000);
  assert.equal(quote.verifierPayableMinor, 10000);
  assert.equal(quote.totalBeforeTaxMinor, 11000);
  assert.equal(quote.currency, "INR");
});

test("custom recurring plan supports arbitrary day/week/month/year count", () => {
  const plan = PlanVersionInputSchema.parse({
    billingMode: "recurring",
    amountMinor: 999,
    currency: "usd",
    interval: "Week",
    intervalCount: 3,
    trialPeriodDays: 0,
    entitlements: { queueMode: "personal", subjectiveAnswerMode: "profile_specific", custom: {} },
  });
  assert.equal(plan.interval, "Week");
  assert.equal(plan.intervalCount, 3);
});

test("BGV commission rounding is allocated deterministically across candidates", () => {
  const quote = calculateVerificationQuote({
    unitPriceMinor: 1000,
    quantity: 3,
    currency: "USD",
    commission: { percentageBps: 333, fixedMinor: 0, minimumMinor: null, maximumMinor: null },
  });
  const items = splitVerificationQuote(quote);
  assert.equal(items.length, 3);
  assert.equal(
    items.reduce((sum, item) => sum + item.commissionAmountMinor, 0),
    quote.platformCommissionMinor,
  );
  assert.deepEqual(allocateMinorUnits(2, 3), [1, 1, 0]);
});

test("billing-period arithmetic clamps end-of-month dates", async () => {
  const { addBillingPeriod } = await import("./commercial");
  assert.equal(
    addBillingPeriod(new Date("2028-01-31T10:00:00Z"), "Month", 1).toISOString(),
    "2028-02-29T10:00:00.000Z",
  );
  assert.equal(
    addBillingPeriod(new Date("2028-02-29T10:00:00Z"), "Year", 1).toISOString(),
    "2029-02-28T10:00:00.000Z",
  );
});
