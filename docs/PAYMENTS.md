> **SUPERSEDED payment architecture (2026-11-17):** The sections below describe historical Razorpay intake and RazorpayX disbursements. They are **not** current feature authorization, and their HTTP handlers are excluded from the active Free outreach Functions registry. Dodo Payments is the only selected future customer intake/refund provider; payout/disbursement functionality is out of scope. No public billing until separately Owner-authorized and approved by Dodo. See [ADR-2026-11-17-DODO-INTAKE-ONLY.md](ADR-2026-11-17-DODO-INTAKE-ONLY.md), [issue #22](https://github.com/imxade/profily/issues/22) and [issue #12](https://github.com/imxade/profily/issues/12). Preserve historical records and reconcile outstanding provider events before any final shutdown.

---

# Payments and provider boundaries

Razorpay is the provider boundary for requester/customer collection. RazorpayX is the independent
provider boundary for verifier disbursement. The application owns plan versions, quote economics,
coupon enforcement, approval gates, idempotency state, and reconciliation records. There is no
alternate payment provider or silent payout fallback.

## Collection

The browser sends only local plan or verification-ticket identifiers. The API resolves the
authenticated identity and immutable local price snapshot, applies any eligible local coupon, and
creates a Razorpay Payment Link with the final amount and currency. The API never trusts a browser
price, provider product identifier, recipient, or customer identity.

Payment Links are not proof of payment. The signed Razorpay webhook is the source of truth for
payment, refund, and dispute state. Raw request bytes are verified with the configured webhook
secret before parsing. `x-razorpay-event-id` is required and deduplicated in `WebhookReceipt`; a
duplicate or out-of-order event cannot grant entitlement twice.

Razorpay events are normalized inside `RazorpayPaymentProvider` and are not exposed as provider
objects to the domain. Payment, refund, and dispute records retain `provider: "razorpay"` and the
provider identifiers needed for reconciliation.

## Plans and coupons

Plans and immutable versions are application data. Paid versions use `provider: "razorpay"` and
`providerSyncStatus: "not_required"`: Razorpay Payment Links accept an amount directly, so the
application does not create or synchronize remote product records. A version is purchasable only
when its local plan is enabled, its immutable version is current and active, and its local
readiness timestamp is present.

Coupons are also application-owned. Percentage basis points, validity windows, audience/plan scope,
redemption limits, and reservation concurrency are enforced locally. The final discounted amount
is sent to Razorpay. A coupon that would reduce a payment to zero is rejected because a free plan
entitlement must be created through the explicit free-plan flow, not a zero-value payment.

### Owner-managed recruiter payment test

An owner can exercise the payment boundary from Admin → Plans without editing configuration or
source code. Create an enabled recruiter plan with the intended amount in major currency units
(for the deterministic test, `1`) and enter the ISO 4217 currency explicitly (for the deterministic
test, `INR`). The API stores the amount as integer minor units (`100` for that test input), and the
billing page reads the current immutable version from the API before checkout. It never accepts a
browser-supplied price or uses an implicit currency default.

Creating a replacement version retires the previously sellable version before provider
synchronization. If synchronization fails, the new version is marked unavailable and no prior
version is silently reactivated; the billing page exposes an unavailable action until the owner
resolves the provider/configuration issue. This is the required fail-closed behavior for live
payment testing.

## Verification economics

The requester pays the quoted BGV total to the Razorpay merchant account. The quote snapshots the
verifier base amount and application commission. Candidate-level refunds use Razorpay's payment
record as the authoritative refundable line; the adapter requires exactly one deterministic line and
never invents a provider item identifier. Refund submission is claimed locally first, uses the
stable local idempotency record, and treats an uncertain network result as review-required rather
than blindly retrying a financial POST.

Collection approval and verifier-disbursement approval are separate capability records. Approval
evidence is operator-supplied and does not fabricate provider validation.

## RazorpayX disbursement

A verifier profile stores `payoutProvider: "razorpayx"`, a provider recipient reference, onboarding
status, country, and currency. Payable candidate outcomes are grouped into an immutable one-verifier,
one-currency batch. The batch stores a stable idempotency key, a snapshotted recipient, provider
payout ID/status, and sanitized failure diagnostics.

Before submission the API verifies the capability approval, recipient state, immutable line totals,
currency, and stable idempotency key. `RazorpayXPayoutProvider` submits the exact batch to the
RazorpayX payouts API and maps only documented response states. Provider errors remain visible as
failed/held state; the application does not substitute a bank transfer or another processor.

RazorpayX credentials are entered through Admin → Integrations and encrypted at rest. Read APIs
return status and validation metadata only; they never return key material. API base URLs are
deployment configuration (`RAZORPAY_API_BASE_URL` and `RAZORPAYX_API_BASE_URL`), never source
constants.

## Operational invariants

- Provider attribution is explicit on every payment, refund, dispute, subscription, plan, capability,
  and payout creation path.
- Provider callbacks are authenticated using raw bodies and deduplicated by provider event ID.
- Provider calls receive server-resolved amounts, currencies, metadata, and recipients only.
- Timeout or ambiguous financial outcomes enter an operator-review state and are not automatically
  retried unless the provider lookup/idempotency contract makes that retry safe.
- Historical provider attribution and financial records are immutable evidence.


## Dodo is not an active provider

The current source/payment UI implements Razorpay collection and RazorpayX verifier disbursement. Dodo is not currently instantiated by the API, has no active checkout route/webhook/configuration, and must not be treated as an alternate or fallback provider. Its proposed integration and approval/TEST/LIVE acceptance are tracked separately in [issue #22](https://github.com/imxade/profily/issues/22). Dodo must not be configured to make the existing Razorpay route work.

### Dodo India minimums for the future integration

Dodo's official documentation currently lists UPI Collect at ₹1.00, RuPay Credit at ₹1.00 and RuPay Debit at ₹1.00. Its general credit/debit card table separately lists a $0.50 minimum; the docs do not directly translate that into one INR minimum for every Indian-issued Visa/Mastercard method. For the future manual India test, prefer UPI Collect at ₹1.00 where available in the approved merchant's checkout; confirm the exact method/minimum in Dodo TEST mode first. UPI requires billing country `IN` and currency `INR`; non-Indian merchants must also enable Adaptive Currency. The documented TEST identifiers are `success@upi` and `failure@upi`.

Never use ₹0.01. Do not initiate a LIVE transaction until Dodo approves Profily's disclosed marketing/outreach use case, the implementation and TEST-mode webhook/database flow pass, and the Owner approves the exact live product and amount. Only the Owner may initiate the real-money test.

References: [Dodo India Payment Methods](https://docs.dodopayments.com/features/payment-methods/india), [Dodo Payment Methods](https://docs.dodopayments.com/features/payment-methods).
