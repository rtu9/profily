# Phase 2 data-hardening audit — 2026-09-30

> Historical audit snapshot. It predates the PostgreSQL/Drizzle application database decision in #23 and is not a current implementation inventory. Retain only as historical context; use CURRENT-STATE-2026-11-04.md and current source.

This audit records the next deterministic production-hardening work after the validated CI/CD and Azure SQL operating-envelope increments. It is an implementation inventory, not a claim of live Azure or payment-provider validation.

## Validated starting point

- Branch head before this audit: `644f7593b306c3adc8ba360f4517df2560f65461`.
- GitHub Actions CI run `36612044734` passed on that exact commit.
- The run produced `ci-evidence-36612044734-1`; GitHub reports creation at `2026-09-29T18:30:21Z` and expiry at `2026-09-30T18:30:20Z`, preserving the one-day artifact-retention contract.
- Prisma remains configured with the SQL Server provider and is the application database layer.

## Concrete Phase 2 schema gap

The current Prisma schema still embeds a legacy payment provider as a database default in financial/provider-owned records. Those defaults must be removed before the Razorpay/RazorpayX adapters become authoritative, because an omitted provider value must not silently create a record attributed to a different provider.

Affected schema fields identified in the current branch:

- `VerifierProfile.payoutProvider`
- `PlanVersion.provider`
- `PaymentCapabilityApproval.provider`
- `PaymentCustomer.provider`
- `PaymentRecord.provider`
- `RefundRecord.provider`
- `VerificationRefundRequest.provider`
- `DisputeRecord.provider`
- `SubscriptionRecord.provider`
- `VerifierPayout.provider`

`WebhookReceipt.provider` and `IntegrationCredential.provider` already require explicit provider values and therefore have the desired shape.

## Required migration shape

The next implementation increment should:

1. Remove provider-specific `@default(...)` declarations from the Prisma schema while keeping provider columns required.
2. Add an Azure SQL-compatible Prisma migration that drops the corresponding SQL Server default constraints. Do not rewrite historical rows merely to make the migration look clean; existing provider values are historical facts and should remain attributable.
3. Update every creation path and seed/fixture that currently relies on an implicit provider default so it supplies the selected provider explicitly.
4. Add a repository/contract assertion that financial provider columns cannot regain a provider-specific default unnoticed.
5. Run Prisma generate/validate and the disposable SQL Server migration path in CI, followed by the full Floci AZ gate and deterministic Playwright suites.
6. Mark the completion-plan item complete only after that CI run passes on the implementation commit.

## Financial integrity constraints for the implementation

- Payment intake provider and payout provider remain separate concepts; Razorpay intake must not imply RazorpayX payout eligibility or configuration.
- Existing provider IDs, amounts, currencies, timestamps, statuses, webhook receipts, and payout idempotency keys must remain preserved for reconciliation.
- No migration may manufacture successful/captured/paid/processed financial state.
- Duplicate or reordered provider events must remain safe under the existing uniqueness/idempotency boundaries while later Phase 2 work strengthens them.
- No secret values belong in schema, migrations, fixtures, CI artifacts, or documentation.

## External-only boundary

This audit does not claim a live Azure SQL migration, Razorpay transaction, RazorpayX payout, or configured AI endpoint test. Those remain external-only gates until real resources and credentials are actually exercised.
