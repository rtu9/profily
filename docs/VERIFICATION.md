# Verification matrix

| Layer               | Deterministic evidence                                                               | External/live requirement                                                          |
| ------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Repository contract | `npm run contract` checks workflow, naming, static UI, and no standalone SQL CI path | Review final diff for secrets/state                                                |
| Database            | Kysely/MSSQL typecheck/build and checked-in SQL migration runner                     | Floci-managed SQL CI, then real Azure SQL free-offer migration                     |
| Static web          | `next build` creates `apps/web/out` from `output: export`                            | Azure Static Web Apps deployment and headers                                       |
| Functions           | Built `apps/api/dist`, wildcard ZIP deployment, Functions invocation through Floci   | Azure managed Functions/SWA route                                                  |
| Payments            | Razorpay raw-signature, paid-link, capture-state, refund, timeout/replay contracts   | Razorpay test/live account checkout, webhook, refund, reconciliation               |
| Payouts             | RazorpayX idempotency/status/currency boundary contracts                             | Account capability, recipient/fund-account, smallest safe payout, webhook/reversal |
| AI                  | `AiCompletionPort` deterministic adapter test and AgentOrbit adapter typecheck       | Supplied AgentOrbit endpoint/key/model smoke test                                  |
| Queues              | Azure Queue adapter and Floci queue integration in CI                                | Azure Storage account/configuration                                                |
| Browser worker      | Bounded Playwright worker/domain contracts                                           | Approved portal fixtures and deployment capability                                 |
| Security            | CORS, sanitized error, authorization, raw-body verification contracts                | Public TLS/CSP/CORS/callback/browser validation                                    |

Claims must identify the layer they prove. A Floci run is not an Azure subscription proof; a fake provider fixture is not a live payment; a checkout redirect is not a captured payment.
