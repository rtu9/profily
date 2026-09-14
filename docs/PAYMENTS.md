# Payments, plans, commissions, and verifier settlement

## Provider contract

Dodo Payments is the only payment provider in the current product contract. Candidate/recruiter billing, BGV requester checkout, refunds, payment reconciliation, and the desired verifier disbursement path all terminate at a Dodo integration boundary. Do not introduce another processor implicitly.

The system separates three concepts that must never be conflated:

1. **customer payment** — money charged to a candidate/recruiter/BGV requester through Dodo;
2. **merchant settlement** — Dodo settling the platform owner's merchant earnings to the owner's approved payout account(s);
3. **verifier disbursement** — a later payment from the platform's Dodo relationship to a third-party BGV provider after that provider has earned the amount.

The third concept is the desired BGV payout design. It is not the same API operation as Dodo's ordinary merchant settlement.

## Current Dodo capability finding

Research verified on 2026-09-10 found that Dodo's public documentation and official TypeScript SDK expose merchant payout records, payout cycles, balance ledgers, payout breakup APIs, and multiple payout bank accounts for the same verified business. Those public docs describe payouts as transfers of collected merchant revenue to linked business bank accounts.

Dodo's Distribution product explicitly markets worldwide payments to partners, creators, and vendors, including batch payouts and multi-currency transfers. That is the intended product for verifier disbursement. However, the public developer documentation/SDK reviewed for this repository did **not** expose the concrete recipient-onboarding and merchant-initiated Distribution send API needed to implement it safely.

Therefore:

- the repository models Dodo-managed verifier disbursement end-to-end;
- the domain/database/admin workflow is ready for Dodo recipient IDs and Dodo payout IDs;
- the Dodo adapter intentionally refuses to invent an undocumented endpoint;
- BGV provider payout submission stays capability-gated until Dodo supplies a supported public/private/partner interface for the owner's account;
- the product does not silently fall back to an off-platform transfer or another processor.

See `DODO-BGV-DISBURSEMENT.md` for the exact integration contract/questions to resolve with Dodo.

## Owner-managed Dodo credentials

The system owner configures the Dodo API key, webhook key, and test/live environment from Admin → Integrations. Production Dodo credentials are not plan environment variables.

The backend encrypts the credential payload at rest using the deployment encryption master key. Read APIs expose only whether Dodo is configured/enabled, environment, validation state, and non-secret diagnostics. They must never return key material.

Credential rotation is a control-plane operation and does not require a source-code change or application rebuild.

## Custom plans are database/UI managed

Custom plans are created through Admin → Plans, not environment variables. The owner can create logical candidate or recruiter plans at runtime and can publish new immutable versions when price, cadence, trial, or entitlements change.

Each logical plan has a stable definition and one or more immutable versions. A version snapshots:

- audience (`candidate` or `recruiter`);
- billing mode (`free`, `one_time`, `recurring`);
- price in integer minor units;
- ISO currency;
- recurring interval unit (`Day`, `Week`, `Month`, `Year`) and positive integer interval count;
- trial days where supported;
- entitlement payload;
- Dodo product reference;
- provider synchronization state;
- date it became purchasable/retired.

Examples include 14 days, 3 weeks, 2 months, or 1 year. Monthly/yearly are not hard-coded as the only choices.

Changing price, currency, cadence, or materially changing entitlements creates a new plan version. Existing subscribers remain linked to their purchased version unless an explicit migration/upgrade is executed. Historical plan versions are immutable commercial evidence.

A paid version is stored locally first and synchronized to Dodo second. It is not purchasable until Dodo synchronization succeeds. Free plans require no Dodo product.

Logical plan state is owner controlled: `enabled`, `disabled`, or `coming_soon`. Disabling a plan prevents new purchases; it does not silently revoke already-paid entitlements.

## Checkout trust boundary

The browser sends internal plan/quote IDs, never a trusted Dodo product ID, arbitrary price, commission, recipient, or customer email. The backend resolves the authenticated identity and immutable local commercial snapshot before calling Dodo.

Checkout-return parameters are informational only. Verified Dodo webhooks/provider reconciliation drive payment/subscription/refund state and derived entitlements.

## Coupons and promotions

Coupons are owner/admin-managed database records synchronized with Dodo. V1 creates percentage discounts in basis points and supports audience/plan scope, start/expiry time, total redemption cap, per-identity/per-customer cap, and subscription-cycle count. A 100% discount can therefore make configured subscription cycles free without changing the underlying plan version. Flat discounts remain a future extension until their currency-specific semantics are deliberately modeled.

Coupon expiry prevents new redemption but does not revoke a benefit already granted. Coupon changes never rewrite historical redemptions. Trial-abuse prevention should use normalized identity and Dodo's native protections where available.

### Coupon versioning and concurrency

Coupon commercial terms are immutable after successful Dodo synchronization. Disable an old code and create a new code when percentage, scope, validity, or cycle behavior changes. This mirrors immutable plan-version behavior and keeps historical redemptions interpretable.

Checkout reserves a local per-identity coupon slot briefly before creating the Dodo Checkout Session, and successful payment consumes it. Failed/cancelled checkout releases it. Dodo's own total/per-customer usage limits remain the provider-side concurrency backstop. Audience, plan-family, and plan-version restrictions are revalidated by the server before it passes the code to Dodo; checkout does not expose a generic user-entered Dodo discount picker.

## Background-verification commission model

The economic flow is:

1. a verifier publishes an offering with a base unit price and currency;
2. the owner selects an active commission policy;
3. the platform creates an immutable quote snapshot;
4. requester subtotal before provider tax is `verifier base subtotal + platform commission`;
5. after Dodo approval for this commercial model, the requester pays the platform's Dodo merchant checkout;
6. Dodo processes/refunds/reconciles that customer payment and later settles merchant proceeds under the owner's normal Dodo settlement arrangement;
7. the verifier performs the scoped BGV work;
8. a valid final **Approved or Rejected** outcome can make the verifier's snapshotted base amount payable, subject to SLA/refund/fraud/consent rules;
9. payable items are grouped by verifier and currency into an immutable Dodo payout batch;
10. once Dodo Distribution is enabled for the merchant and its supported disbursement interface is available, the platform submits that batch to Dodo using the verifier's Dodo recipient reference;
11. Dodo payout/disbursement status is reconciled into `processing`, `paid`, `failed`, or `held` states;
12. the platform commission remains with the owner, while the verifier receives the base amount plus/minus explicit ledger adjustments.

The application does not implement an internal stored-value wallet. A “verifier balance” is an accounting view over earned unpaid ticket lines and immutable adjustments, not withdrawable customer funds held as a general wallet product.

### Commission calculation

All money is integer minor units.

A commission policy supports percentage basis points, optional fixed amount, optional minimum/maximum, optional currency applicability, and effective dates. The policy used for a quote is snapshotted; future changes apply only to new quotes.

For verifier base subtotal `B`, percentage `p` basis points, and fixed component `F`:

`raw commission = round(B × p / 10000) + F`

Then apply configured minimum/maximum bounds.

`customer subtotal before provider tax = B + commission`

`verifier gross payable = B`

Dodo customer-payment fees, merchant-settlement fees, FX, taxes, and future verifier-disbursement fees are separately reconciled. By default they do not silently reduce a verifier's agreed base amount. Any future fee-sharing policy requires an explicit verifier contract/policy version and quote disclosure.

### Per-candidate allocation

Bulk BGV purchases are allocated deterministically per candidate at quote creation. Base and commission rounding remainders are distributed deterministically so item sums always equal the aggregate quote.

This is required for partial consent withdrawal, cancellation, SLA refund, disputes, or mixed candidate outcomes. Historical allocations are never recalculated after payment.

## Two independent Dodo capability gates

BGV uses two separately recorded capabilities:

### BGV collection approval

This controls whether the platform may charge requesters for third-party BGV work through the owner's Dodo account. It stores an owner-recorded Dodo approval/support reference plus the configured Dodo one-time dynamic-pricing product and allowed amount bounds.

Candidate/recruiter SaaS billing remains independent.

### BGV provider-disbursement approval/API availability

This controls whether the platform may submit earned verifier payables back through Dodo to provider recipients.

Owner approval evidence alone does not make the code path executable: the adapter also requires a real Dodo API/interface that identifies the recipient, amount, currency, idempotency key, and returned Dodo payout ID/status. Public documentation reviewed for this repository does not currently expose that contract, so `publicApiAvailable` is false and submission is blocked with an explicit diagnostic.

When Dodo provides the supported interface, implement it only inside `DodoVerifierDisbursementProvider`. Do not change ticket economics or invent a new payment domain.

## Dynamic BGV checkout

Dodo documents one-time dynamic/Pay What You Want pricing where checkout can receive a programmatically supplied amount for a configured product. Subject to Dodo approval for the BGV business model, one such product can represent variable BGV quotes instead of creating a Dodo product per verifier/ticket.

The backend supplies the immutable quote amount and validates configured min/max bounds. The customer cannot alter the quote by modifying browser payloads.

## Verifier recipient model

A verifier payout profile records provider `dodo`, an external Dodo recipient/account reference when Dodo supplies the applicable recipient concept, onboarding/status, country, and preferred/approved payout currency.

Do not repurpose the owner's multiple merchant payout accounts as verifier recipients unless Dodo explicitly documents that use. Do not accept an arbitrary bank account and assume Dodo can send to it.

Recipient changes do not mutate already-created payout batches. Each batch snapshots the recipient reference. If the verifier recipient changes before submission, cancel/recreate the draft so accounting remains unambiguous.

## Payable and payout lifecycle

### Candidate-level earning state

Each candidate in a bulk BGV purchase has independent consent, verification outcome, refund amount, financial status and verifier-payable status. Candidate consent is required before assigned-verifier access/work. Valid completion as `approved` or `rejected` can earn that candidate's snapshotted verifier base amount; rejection requires a reason. If configured refund-on-deadline-miss applies, completion records the outcome but the candidate item becomes `refund_due`/held instead of payable. Closing the last candidate item closes the aggregate ticket and revokes verifier live access.


Customer payment success does not immediately create an earned verifier payout.

Ticket payable states should include `not_earned`, `payable`, `allocated`, `paid`, `held`, and immutable positive/negative adjustment handling.

A valid v1 earning rule is: the assigned verifier completed the requested checks before the applicable SLA/deadline, supplied mandatory outcome evidence/reasoning, the ticket reached an allowed terminal outcome (`approved` or `rejected`), and no blocking cancellation/refund/compliance hold exists.

Payout batch states include `draft`, `blocked`, `processing`, `paid`, and `failed`. A draft contains one verifier and one currency. Creating a draft atomically moves included ticket payables to `allocated`; cancelling an unsubmitted draft returns them to `payable`.

Each payout has a stable idempotency key. Retrying after a timeout must reuse the same key to avoid a double verifier payout. A returned Dodo payout/disbursement ID becomes unique local evidence and is never substituted by a client-provided value.

All open signed balance adjustments for the selected verifier/currency are automatically included in the next payout batch. They are not owner-selectable, so a negative refund/chargeback adjustment cannot be deferred while positive earnings are paid out. If the resulting amount is non-positive, no payout is created; the balance carries forward until later earnings make a valid positive Dodo disbursement.

A paid batch is immutable. A later customer refund/chargeback creates a signed verifier balance adjustment against future earnings rather than rewriting the original payout. The system must not attempt to debit a verifier automatically unless Dodo later exposes a supported reversal/debit mechanism and the verifier contract permits it.

## Candidate-level Dodo refund execution

A bulk BGV checkout is one Dodo payment but each candidate keeps an independent pre-tax quoted amount (`baseAmountMinor + commissionAmountMinor`). When consent is denied/withdrawn or an enabled SLA policy requires a refund, that candidate becomes `refund_due` and its verifier payable is held.

The refund executor must use Dodo's authoritative payment line-item API rather than inventing a provider item ID. It retrieves `/payments/{payment_id}/line-items`, selects the configured BGV dynamic-product line (or the sole line when unambiguous), verifies the provider-reported refundable amount is sufficient, then calls `POST /refunds` for that line. The request amount is the candidate's immutable pre-tax quote and uses `tax_inclusive: false` so tax treatment remains with Dodo rather than being estimated locally.

Refund POST retries are disabled at the SDK layer. Before the external call the candidate is atomically claimed as `refund_submitting`; a successful/pending/review response moves it to `refund_pending`; Dodo's signed refund webhook finalizes `refunded` accounting and any verifier adjustment. An explicit failed response can be retried by an authorized billing administrator. A timeout/network exception after submission is treated as `submission_unknown`/`refund_review` because a blind retry could double-refund.

The automated sweeper processes at most one previously-unattempted `refund_due` candidate per timer invocation. This deliberately bounds serverless work and prevents repeated automatic retries of failed financial operations. Dodo currently documents that refunds require an originally successful payment and must be initiated within 30 days, so the executor pre-checks that window and sends expired cases to financial review rather than promising an impossible automatic refund.

## Global payout considerations

Do not market “global verifier payouts” as universal merely because Dodo supports merchants in many countries. Provider eligibility, recipient KYC/KYB, supported destination countries, currencies, transfer rails, minimums, fees, FX behavior, tax documentation, sanctions screening, and payout timing must come from the actual Dodo provider-disbursement capability once available.

Country/currency support is configuration/provider data, not source constants. A verifier offering can be visible even if payout onboarding is pending, but it must not receive paid work that cannot ultimately be settled unless the owner explicitly allows a controlled hold state.

## Refund, dispute, and payout edge cases

The domain must handle quote expiry; abandoned/duplicate checkout; pending/failed/succeeded payment; consent denied/withdrawn; partial bulk cancellation; verifier inability to serve a location/category; SLA refund; partial/full refund; refund after earning but before payout; refund while Dodo payout is processing; refund after verifier was paid; dispute/chargeback after completion; verifier suspension; recipient change; provider payout failure/hold; provider rate limits/timeouts; commission/offering changes after quote; currency mismatch; webhook duplication/out-of-order delivery; and an uncertain payout submission result.

If payout submission times out after Dodo may have accepted it, mark the batch `processing`/`submission_unknown` rather than generating a new batch. Reconcile by idempotency key/provider payout lookup when Dodo's interface permits.

## Webhooks and reconciliation

### Webhook ordering invariant

A provider object has two different concepts that must not be conflated: whether it has **ever succeeded**, and its **current financial state**. `PaymentRecord.succeededAt` persists after a refund/dispute changes the current status, preventing a delayed duplicate `payment.succeeded` event from being treated as a new successful charge. Refund records likewise preserve first-success state. Provider timestamps prevent older events from overwriting newer provider state, while webhook IDs + payload hashes prevent duplicate processing or event-ID reuse with different content.


Dodo customer-payment webhooks use raw-body signature verification and provider event-ID deduplication. Arrival order is not assumed.

Future verifier-disbursement webhooks/events must be correlated by the unique Dodo payout ID and idempotency key. Merchant-settlement payout events must not be mistaken for verifier-disbursement events merely because both use the word “payout”.

Never log API keys, payout recipient financial details, full sensitive webhook bodies unnecessarily, or user payment credentials.

## Source-of-truth hierarchy

1. immutable local plan/quote snapshots define the commercial contract;
2. Dodo is authoritative for Dodo-processed customer payment/subscription/refund state;
3. ticket completion rules determine whether a verifier has earned a payable;
4. immutable local payout batches define which earnings are being disbursed;
5. when available, Dodo's provider-disbursement object/status is authoritative for actual verifier payout execution;
6. local adjustments preserve corrections without rewriting financial history.
