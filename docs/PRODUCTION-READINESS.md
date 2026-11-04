# Production readiness and payment handoff

**Snapshot date:** 2026-11-04  
**Status:** Not ready for Dodo payment acceptance. This document supersedes the outdated operator instructions and readiness claims that previously appeared here.

Do not interpret this report as certification of the deployed application. Repository inspection establishes the source/configuration state below; it does not prove that a current remote deployment is live or healthy.

## 1. API runtime and port configuration

The current API source registers Azure Functions HTTP handlers:

- `apps/api/src/index.ts` imports the function modules.
- `apps/api/src/functions/health.ts` registers the anonymous `GET health` handler.
- `apps/api/src/floci-app.ts` uses `@azure/functions` and retains the route registration used by the local Floci test harness.
- `apps/api/package.json` deliberately makes `npm start` fail with the message that Functions are deployed through the managed Functions runtime.

The current Terraform in `infra/terraform/main.tf` creates an Azure Static Web App and, when explicitly enabled, a Container Apps environment and an event-triggered worker **job**. It does not define an API Container App, API ingress, API `target_port`, or API health probe. There is no current `apps/api/Dockerfile`.

**Conclusion:** the previously stated API port mismatch (7071 versus 8080) is not a mismatch in the current tracked deployment model. Those port/container instructions are stale and must not be used to configure an API container. The API health endpoint should be checked through the deployed Static Web Apps/managed Functions HTTP route (normally `/api/health`), not through a guessed container port. A live HTTP 200 still requires a fresh deployment smoke test; source registration alone is not live evidence.

## 2. Current payment implementation

The current `main` source does not implement Dodo Payments:

- `apps/api/src/runtime.ts` constructs `RazorpayPaymentProvider` and `RazorpayXPayoutProvider`; it does not construct a Dodo SDK client.
- `apps/api/src/functions/billing.ts` creates Razorpay checkout and registers `POST billing/razorpay/webhook`, verifying Razorpay webhook headers including `x-razorpay-event-id`.
- `apps/web/src/app/verification/page.tsx` renders **Pay with Razorpay** and calls the verification checkout route.
- `docs/PAYMENTS.md` documents Razorpay collection and RazorpayX disbursement.

Therefore the former steps that said to click **Pay with Dodo**, use `DODO_PAYMENTS_*` environment variables, and check a Dodo payment record do not correspond to the current source. Do not use those steps and do not configure Dodo credentials in an attempt to make the current Razorpay route behave as Dodo.

Dodo's intended integration and acceptance requirements remain tracked in [issue #22](https://github.com/imxade/profily/issues/22). That issue is a target specification, not evidence that the integration is implemented.

## 3. Dodo's documented minimum for India

Dodo's current [India Payment Methods documentation](https://docs.dodopayments.com/features/payment-methods/india) lists these minimum transaction amounts:

| India payment method | Published minimum |
|---|---:|
| UPI Collect | ₹1.00 |
| RuPay Credit | ₹1.00 |
| RuPay Debit | ₹1.00 |

**Use ₹1.00 (100 paise), not ₹0.01 (1 paise), as the starting amount for a one-time INR TEST product.** The table explicitly gives ₹1 for UPI Collect and RuPay credit/debit. Dodo's overall Payment Methods table separately lists general credit/debit cards at $0.50. Its documentation does not directly translate that general card floor into an exact INR minimum for every Visa/Mastercard route, so do not assume ₹1 is proven for all Indian-issued card brands. Confirm the selected method and minimum in the actual merchant's TEST checkout.

For UPI, Dodo says checkout must use billing country `IN` and currency `INR`. If the merchant is non-Indian, Adaptive Currency must also be enabled for UPI to appear. Dodo's documented UPI test identifiers are `success@upi` and `failure@upi`.

Do not confuse this one-time payment minimum with the separate Indian recurring-card e-mandate authorization floor (default ₹15,000). That floor controls the authorization ceiling for certain recurring card mandates; it is not the minimum amount for a one-time purchase. Likewise, Dodo's $0.50 minimum is for stablecoin checkout, which its documentation says excludes India; it is not the INR UPI/card minimum.

Sources:
- [Dodo India Payment Methods](https://docs.dodopayments.com/features/payment-methods/india) — minimums, UPI requirements, and TEST identifiers.
- [Dodo Checkout Features](https://docs.dodopayments.com/features/checkout) — Checkout Sessions API and hosted checkout flow.
- [Dodo Stablecoins](https://docs.dodopayments.com/features/payment-methods/crypto) — $0.50 stablecoin-only minimum and India exclusion.

The ₹1.00 figure is the documented starting point, not yet a verified Profily checkout. Before any LIVE charge, create a ₹1.00 INR product in Dodo TEST mode, create a hosted Checkout Session for that product, and confirm the relevant UPI/card methods appear and accept the amount for this merchant account. Record the API/dashboard result. If Dodo's product validator or actual checkout rejects it, stop and obtain the applicable merchant/method minimum from Dodo; do not guess a higher amount.

## 4. Blocking work before a manual payment test

1. **Complete the database decision in [issue #23](https://github.com/imxade/profily/issues/23).** That issue selects PostgreSQL + Supabase + Drizzle for Profily. However, the currently inspected `infra/terraform/main.tf` still declares `azurerm_mssql_server`, an Azure SQL database, and a SQL Server connection string. Resolve and validate this mismatch, inventory any existing authoritative data, and preserve it until an Owner-approved migration/cutover.
2. **Implement Dodo in the actual API/UI path.** Use the current Dodo Checkout Sessions integration, a server-owned product/price mapping, TEST/LIVE isolation, raw-body signature verification, `webhook-id` idempotency, and durable PostgreSQL records as required by issue #22. The documented environment names in that issue are `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, and `DODO_PAYMENTS_ENVIRONMENT`, with exact values `test_mode` and `live_mode`; they are not current application settings.
3. **Pass real Dodo TEST acceptance.** Start with a one-time INR TEST product priced at ₹1.00 (100 paise), verify the UPI/card method availability for the actual merchant account, exercise success/failure/cancellation, and prove signed webhooks, replay/idempotency, amount/currency/order/user binding, and database reconciliation. Use Dodo's documented TEST payment methods, not a fake provider in the deployed test environment.
4. **Clear merchant eligibility and compliance.** Dodo identifies marketing/outreach tools as a category that often requires review. Obtain written approval for Profily's actual disclosed product and complete the required account verification/KYC before enabling LIVE collection.
5. **Only then prepare the Owner-run LIVE check.** The future manual runbook must be written from the merged Dodo implementation: exact UI entry point, route, configured product, expected webhook, and exact PostgreSQL records. The Owner alone initiates any real-money payment. For a one-time INR checkout, ₹1.00 is the documented provider starting minimum; the Owner must approve the product and final live amount.

## 5. Do not use the former operator instructions

The earlier `₹0.01` guide, Dodo environment snippet with `DODO_PAYMENTS_ENVIRONMENT="live"`, Dodo UI directions, and SQL Server audit query have been removed because they were inconsistent with the current source and/or the accepted Dodo issue specification. No manual Dodo charge is currently possible through the inspected application source.

## Evidence inspected

- `apps/api/src/index.ts`, `apps/api/src/floci-app.ts`, `apps/api/src/functions/health.ts`, and `apps/api/package.json`
- `apps/api/src/runtime.ts`, `apps/api/src/functions/billing.ts`, and `apps/web/src/app/verification/page.tsx`
- `docs/PAYMENTS.md`, `infra/terraform/main.tf`, `docker-compose.yml`
- Profily [issue #22](https://github.com/imxade/profily/issues/22) and [issue #23](https://github.com/imxade/profily/issues/23)

This was a repository/documentation inspection. No Dodo credentials, merchant dashboard, deployed endpoint, or LIVE payment were accessed. No application tests or live deployment smoke tests were run as part of this documentation correction.
