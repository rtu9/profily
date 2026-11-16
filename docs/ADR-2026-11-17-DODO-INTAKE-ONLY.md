# ADR — Dodo-only payment intake; no disbursements

Date: 2026-11-17  
Status: accepted by Owner; implementation and provider acceptance **not** complete  
Applies to: current `main`, outreach-first release and any later approved paid digital offering

## Binding decision

- Dodo Payments is the **only** permitted future customer-facing payment intake and refund provider. The platform sells its own approved digital product; it is **not** a marketplace, payment intermediary, or funds-forwarding service.
- Do **not** create or execute verifier/vendor/affiliate payouts, splits, transfers, submerchant onboarding, wallets, escrow, bank disbursement or Dodo Distribution integrations. External parties must be compensated, if ever authorized, outside this application under a separate future Owner decision.
- No Razorpay or RazorpayX requests, webhook processing, checkout or payout routes are active in the accepted product. Earlier adapters, migrations and financial records are historical and may be retained solely for data integrity/reconciliation until a safe, approved cleanup. Do not rewrite provider attribution.
- The initial public outreach product is **Free only**. No billing page, pricing, upsell, subscription, Dodo checkout or paid entitlement is enabled for public users. Dodo integration work may be developed and sandbox-tested behind Owner-authorized, isolated controls; public enablement requires a new explicit decision about offer, pricing, terms and timing.
- No silent provider fallback. Missing approval, credentials, merchant eligibility, matching product, callback signing key or database availability results in explicit unavailable/error, never a fabricated paid state.

## Current source state (inspected 2026-11-17)

- `apps/api/src/runtime.ts`, `packages/integrations/src/razorpay.ts` and historical financial handlers still implement Razorpay/RazorpayX. **Dodo SDK/checkout/webhook runtime is not yet present**; do not claim it is.
- The active Functions registration entrypoint has been changed to exclude legacy billing/verification/payout route modules. This stops new legacy financial operations via deployed HTTP routes while retaining existing source and database rows for review. The deterministic/hosted validation status of this change must be verified before deployment.
- `docs/PRODUCTION-COMPLETION-PLAN-2026-09-29.md`, `docs/PAYMENTS.md`, `docs/DODO-BGV-DISBURSEMENT.md` and historical Azure SQL/Kysely material document an obsolete release, **not** current implementation or permission to process transfers.
- PostgreSQL + Drizzle is the accepted data target under issue #23. Preserve existing authoritative SQL Server/financial data until a verified migration/cutover; no destructive Terraform apply.

## Dodo acceptance gates

1. **Merchant compliance first:** disclose the actual Gmail-connected outreach behavior, search/research sources, abuse prevention, pricing model and terms to Dodo; secure written acceptance/merchant eligibility and complete real KYC. Marketing/outreach is review-sensitive and spam/scraping is prohibited. If declined, keep payment disabled; no unapproved alternate processor.
2. **Owner authorizes the offer:** product name, buyer, price/currency/cadence, tax/return/refund terms, public-vs-TEST availability and allowed identity cohort. No speculative paid tier.
3. **Server-only implementation:** mode-separated Dodo API/webhook/product credentials; official SDK hosted checkout sessions; authenticated user and allowlisted server-owned product/price; internal pending order plus provider session/payment IDs; no card/CVV access from the application.
4. **Signed webhook authority:** verify exact raw request bytes, header(s) and official signature using provider-supported mechanism. Enforce atomic webhook-ID deduplication, same-ID/body mismatch detection, payment amount/currency/order/user/product agreement, authoritative paid state, monotonic/explicit disputed/refunded states, and no entitlement from return URL.
5. **Failure safety:** handle unknown/timeout/cancel/declined/dispute/refund without blind double charge or retry; record audit/reconciliation, enforce tenant isolation; never trust client-provided totals, metadata or provider IDs.
6. **CI validation:** isolated fake providers only in automated CI, genuine PostgreSQL/Drizzle disposable migrations, contract and security tests for duplicate/out-of-order/replay/mismatch, production build, Floci Functions, Playwright and one-day CI artifact retention.
7. **External TEST validation:** actual Dodo TEST dashboard, signed webhook delivery, persisted TEST transactions and refunds as available, physical browser over an isolated deployment and authorized QA account, sanitized evidence. No fake local/manual payments.
8. **LIVE preparation only:** exact deployment, credentials and webhook mode isolated from TEST, merchant approval/offer/legal/rollback confirmed. No agent-initiated LIVE charge or refund. The Owner alone authorizes and performs any actual money movement; public paid functionality stays disabled until explicit separate approval.

## Execution ownership

- Issue [#22](https://github.com/imxade/profily/issues/22): authoritative Dodo integration and manual TEST-to-LIVE acceptance checklist.
- Issue [#23](https://github.com/imxade/profily/issues/23): managed PostgreSQL/Drizzle/Terraform alignment and backup/cutover gates.
- Issue [#12](https://github.com/imxade/profily/issues/12): outreach-first public release command center; only Free outreach is the first public scope.
- Future cloud-agent handoff issue: reconcile source/CI/deployed evidence and leave all external gates explicitly open until exercised.

## Security note

Do not commit provider keys, webhook signing secrets, customer PII, browser sessions, screenshots containing credentials or Terraform state. Use official Dodo documentation for the current Checkout Sessions and webhook APIs and revalidate API version/methods before coding. Avoid unsupported or deprecated endpoints.

This ADR supersedes prior active Razorpay/RazorpayX and Dodo-disbursement assumptions; it does not authorize destruction or rewriting of historical rows.
