# Verification matrix

This matrix distinguishes local/CI evidence from live provider/deployment evidence. Read [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md) before relying on older validation receipts.

| Layer | Deterministic evidence in current source/workflow | External/live requirement |
| --- | --- | --- |
| Repository contract | Current repository contract script and workflow checks; run on the exact current source SHA. | Review final diff for secrets, stale docs and configuration drift. |
| Database application path | Drizzle ORM/Drizzle Kit schema and migrations against the disposable PostgreSQL service used by CI. | Terraform still provisions Azure SQL and emits a SQL Server URL. Reconcile IaC under #23, preserve existing data, then validate Azure Functions-to-managed-PostgreSQL connectivity, migration state, backups and restore. |
| Local dependency topology | Docker Compose defines PostgreSQL and Floci-AZ dependency containers. | M0 #13 must still supply one Docker-only app/test runner and remove active Nix dependencies; Compose alone does not start the web/API applications. |
| Static web | Next.js build/export creates `apps/web/out` from `output: export`. | Azure Static Web Apps deployment, headers, custom domain and exact deployed artifact revision. |
| Functions API | Current API source registers Azure Functions HTTP handlers; Floci tests exercise only the Functions behavior they actually invoke. | Public deployed managed Functions route (normally `/api/health`) on the exact SWA hostname. No API Container App/target port exists in Terraform; do not infer 7071/8080. |
| Gmail identity/send | Better Auth/Google callback and send-only integration contracts in isolated CI tests. | Real OAuth consent/approval, authorized user Gmail grant and manually approved controlled-recipient send; Gmail API acceptance is not delivery. |
| AI/search | Application AI/search ports and test-only adapters in CI. | Real AgentOrbit endpoint/key/model and actual search provider account, quotas, terms and output validation. |
| Payments | Current source uses Razorpay/RazorpayX; deterministic webhook/idempotency and financial-boundary contracts belong to CI. | Real Razorpay test/live account checkout, webhook, refund, reconciliation and payout-capability checks. Dodo is not currently implemented. |
| Dodo future integration | No current Dodo runtime path. Issue #22 describes the future Dodo implementation and acceptance work. | Merchant written approval, Dodo TEST implementation/checkout/webhook acceptance, method-specific INR minimum confirmation, and only then Owner-controlled LIVE verification. |
| Queues/workers | Azure Queue adapter and Floci queue checks within actual emulator support. | Azure Storage configuration, deployed trigger/worker capability, retries/poison behavior, permissions, cost and live queue delivery. |
| Security/privacy | CORS, sanitized errors, authorization, raw-body verification and repository contracts. | Public TLS/CSP/CORS/callback allowlists, actual browser/session boundaries, provider account verification and operational monitoring. |

Claims must identify the layer they prove. A Floci run is not Azure subscription proof; PostgreSQL CI is not proof of managed Supabase connectivity; a fake provider is not a real payment; a checkout redirect is not captured payment; and an API route registered in source is not a live HTTP 200.
