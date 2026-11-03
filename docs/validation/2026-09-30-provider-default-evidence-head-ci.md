# Provider-default evidence-head CI validation — 2026-09-30

Validated commit: `10a85ac137d12845f2e51caf5f1e73bc2782b5cf`

GitHub Actions run: `36627239699`

Result: pass.

## Scope validated

- The evidence commit recording the Azure SQL-compatible provider-default migration remains green under the full Floci AZ-centered CI gate.
- The validated migration removes database-level legacy provider defaults without rewriting historical financial attribution.
- Prisma remains configured for SQL Server, preserving the Azure SQL production target.

## Next implementation blocker

The Prisma schema still declares legacy provider defaults on provider-owned financial fields, including `VerifierProfile.payoutProvider`, `PlanVersion.provider`, payment/refund/dispute/subscription provider fields, verification refunds, and verifier payouts. Application creation paths must also supply provider attribution explicitly before those schema defaults can be removed safely.

This receipt does not mark the Phase 2 provider-default checklist item complete. It records only validated evidence and the remaining implementation boundary.

No live Azure SQL, Razorpay, RazorpayX, or AI-provider validation is claimed here.
