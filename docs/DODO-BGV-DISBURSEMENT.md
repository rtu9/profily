# Dodo-only BGV provider disbursement contract

> Historical research retained for audit context. Dodo is not an active provider. The current payout boundary is RazorpayX and is documented in PAYMENTS.md.

Research status: 10 September 2026. Re-verify immediately before enabling provider payouts.

## Product intent

The intended BGV money flow uses Dodo for both payment legs:

1. A requester purchases one or more background-verification services through the platform using the owner's Dodo merchant account.
2. Dodo processes the customer payment and settles merchant proceeds according to the owner's Dodo payout configuration.
3. A verification ticket is completed with a valid terminal outcome (`approved` or `rejected`) and passes the platform's SLA/fraud/refund checks.
4. The verifier's snapshotted base fee becomes payable. The platform commission remains attributable to the owner.
5. The platform submits a second Dodo-managed transfer/disbursement to the verifier recipient.
6. Dodo payout/disbursement status is reconciled asynchronously and the local immutable payout ledger is updated.

The platform must not add another payment processor, bank-transfer automation, or stored-value wallet as an implicit fallback. If Dodo cannot provide an approved second-leg provider-disbursement capability, provider payout remains unavailable until Dodo can support it or the product requirements are explicitly changed by the owner.

## What Dodo's public material currently proves

Dodo's Distribution product page explicitly advertises worldwide payouts to partners, creators, and vendors, including batch payouts, multi-currency transfers, and compliance handling. This is the intended Dodo product family for the second leg.

Dodo's public payout API documentation describes payout of a merchant/business's eligible earnings to the business's configured payout account. Current documented payout states include not initiated, in progress, on hold, successful, and failed. The public documentation also describes separate wallet/payout behavior for INR and global currencies.

Dodo's July 2026 Payout Accounts update added support for multiple bank accounts and currency/transfer-method routing for one verified business. This is useful merchant-settlement capability, but it is not public proof that a merchant may programmatically create third-party recipient accounts or initiate arbitrary transfers to independent BGV providers.

The official TypeScript SDK currently exposes payout retrieval/breakup surfaces and payout webhook event types, but its documented public surface does not expose a `create recipient` / `create transfer` / `send payout to third party` operation. The SDK permits custom HTTP requests to undocumented endpoints, but the application must never invent or guess an endpoint or payload.

Therefore `DodoVerifierDisbursementProvider` is intentionally a typed capability boundary with `publicApiAvailable = false` until Distribution access is enabled for the owner account and Dodo supplies a supported recipient/disbursement interface that can be verified. This flag describes documented API availability in this repository, not whether Dodo Distribution exists as a commercial product.

## Two independent activation gates

BGV charging and verifier disbursement are independently gated:

- `verification_marketplace_collection`: Dodo has approved collection of the customer-facing BGV transaction under the owner's business model.
- `verification_provider_disbursement`: Dodo has approved and supplied a supported mechanism for paying independent BGV providers through Dodo.

Candidate/recruiter SaaS plan billing does not depend on either gate.

An admin entering an approval flag is an operational record, not a way to bypass provider policy. Evidence/reference should identify the relevant Dodo approval/support/contract record.

## Questions that must be answered by Dodo before enabling second-leg payouts

Obtain written/product documentation for all of the following:

- Is this business model accepted: the platform merchant collects the customer payment for BGV work, retains a platform commission, and pays the independent verifier after completion?
- Does Dodo support onboarding independent third-party payout recipients under the merchant/business account?
- Is the recipient an external beneficiary, sub-merchant, contractor, connected account, vendor, or another supported entity type?
- Which countries can recipients be located in?
- Which recipient currencies and destination bank rails are supported?
- Which KYC/KYB information must be collected and who is responsible for collecting it?
- Is recipient onboarding hosted by Dodo, API-driven, dashboard-driven, or a combination?
- What is the supported API/SDK operation for creating/updating/retrieving a recipient?
- What is the supported API/SDK operation for initiating a disbursement?
- Does the API support an idempotency key for payout creation?
- Can a payout be cancelled before processing?
- What payout states and failure codes exist?
- Which webhooks represent submission, processing, failure, hold, reversal, cancellation, and success?
- Are third-party payout funds debited from a Dodo merchant wallet/balance or from a linked bank account?
- Are there minimum balances, reserve periods, thresholds, per-transfer fees, FX fees, or country-specific tax/withholding requirements?
- Can disbursements occur before Dodo's customer-payment settlement reaches the owner's bank, or only from available merchant balance?
- How are refunds/chargebacks handled if a verifier has already been paid?
- Are there maximum transfer amounts, velocity limits, or recipient-level limits?
- Is a separate Dodo agreement/product (for example a Distribution/partner capability) required?

Do not enable the adapter until these answers are reflected in automated tests and operational documentation.

## Adapter contract

The existing `VerifierDisbursementProvider` boundary is the stable application contract. A future Dodo implementation should provide, either directly or through companion capability methods:

- recipient onboarding/reference creation;
- recipient status retrieval;
- recipient country/currency validation;
- payout/disbursement submission;
- stable provider payout ID;
- idempotent submission;
- retrieval/reconciliation;
- webhook parsing/reconciliation;
- typed provider status/failure mapping.

The rest of the application must use local IDs and never require a Dodo recipient ID in public-facing customer URLs.

## Local payout state machine

Recommended local states:

- `draft`: tickets/adjustments allocated but no provider side effect requested;
- `blocked`: configuration/capability prevents submission;
- `submitting`: a caller has atomically claimed the payout batch and is initiating the provider request;
- `processing`: Dodo accepted the request but it is not terminal;
- `paid`: Dodo reports success;
- `failed`: Dodo rejected/failed the request and retry/reconciliation is allowed using the same local idempotency key when safe;
- `on_hold`: provider/compliance review requires intervention;
- `reversed`: a previously successful disbursement was reversed, if Dodo exposes such a state.

Only `draft`, `blocked`, and definitively `failed` local batches can be cancelled/released back into payable inventory before a provider payout ID exists.

## Recipient snapshot and idempotency

A payout batch is one verifier + one currency. Before the first external side effect, snapshot the verifier's Dodo recipient reference onto the payout. If the verifier changes payout destination later, already-prepared payout batches must either retain the old verified recipient or be cancelled and recreated according to policy; they must never silently redirect after submission.

Each payout has a durable provider idempotency key generated once. Repeated UI clicks or process retries must not create multiple transfers. Submission must atomically claim the local payout before calling Dodo.

## When the verifier earns the base fee

A valid completed verification is paid for the work performed, not for producing a positive outcome. Both `approved` and `rejected` can make the snapshotted verifier base fee payable when the ticket is validly completed. Rejection requires the mandatory reason/evidence/communication workflow.

The payable may be held or adjusted for conditions such as:

- missed refundable SLA/deadline;
- candidate/requester withdrawal before work has legitimately reached the chargeable stage;
- invalid or fraudulent completion;
- duplicate ticket;
- full/partial customer refund;
- chargeback/dispute;
- compliance hold.

These conditions create explicit state/ledger entries. Do not rewrite the original quote or historical completion outcome.

## Commission accounting

Commission is calculated in integer minor units and snapshotted when the quote is created. A quote records at minimum:

- verifier base price per candidate/service;
- quantity;
- percentage commission in basis points;
- optional fixed/min/max commission rules;
- total verifier subtotal;
- total platform commission;
- customer subtotal before provider tax;
- currency;
- commission policy/version reference.

Changing the owner commission policy affects only new quotes. It never changes already-created quotes/tickets.

For bulk purchases, allocate base fee and commission deterministically per candidate/ticket so a partial refund or cancellation can be represented without rounding drift.

## Refund and post-payout adjustments

If the customer is refunded before verifier payout, reduce/void the relevant payable before it enters a payout batch.

If a refund/chargeback happens after a successful verifier payout, preserve the original paid payout and create a separate negative verifier balance adjustment according to owner policy. Do not mutate the historical payout amount.

If Dodo supports payout reversal, record the reversal as its own provider event and reconcile it to the adjustment ledger rather than deleting the payout.

## Global-verifier expectation

The product goal is to support international verifiers, but the UI must never promise "global payouts" merely because Dodo can settle the owner's own international sales. Provider country, currency, transfer rail, KYC, fees and limits must be capability data supplied/confirmed by Dodo. Unsupported country/currency combinations should be blocked before a payable batch is submitted.

## Sources reviewed

- Dodo Distribution: https://dodopayments.com/distribution
- Dodo payout process: https://docs.dodopayments.com/features/payouts/payout-structure
- Dodo balance/payout wallet documentation: https://docs.dodopayments.com/features/account-summary-payout-wallet
- Dodo Payout Accounts changelog (July 2026): https://docs.dodopayments.com/changelog/v1.109.0
- Official Dodo TypeScript SDK: https://github.com/dodopayments/dodopayments-typescript
- Dodo merchant acceptance policy: https://docs.dodopayments.com/miscellaneous/merchant-acceptance
