# Current engineering state — 2026-11-04

**Application/source baseline inspected:** `c76a36608165d42f7c0d4301cc6207e785a3e109` (2026-11-03; the app/runtime files discussed below were inspected at this source revision).  
**Earlier documentation/issue reconciliation commit:** `2a3aec24d0c0eff4c5a4e25653b55ceffceb2ff0` (2026-11-04; docs-only, no application code changes). Follow-up documentation-only commits further clarified the validation split and README/roadmap; inspect current `main` for the latest documentation revision.  
**Purpose:** Reconcile the accepted outreach-first product direction with the actual source, Docker configuration, Terraform and active provider integrations. This is a repository inspection, not a production certification.

## Product and release scope

Profily's initial public product remains generic, personalized, Gmail-connected outreach. The first public experience is connect Google, authorize Gmail send access, configure reusable Markdown context, preview, explicitly enable automation and inspect activity. Broader candidate, recruiter, verification and job-application modules remain preserved for staged future rollout. No public paid plan/pricing is part of the initial free outreach release.

### Validation environment rule

The Owner clarified that synthetic/dummy users, seeded records, disposable dummy databases and fake provider adapters are permitted **only in automated CI**.

- Local/manual physical browser validation uses the real Google account already authorized in Chrome, real Better Auth Google sign-in, the actual Gmail account and `gmail.send` grant, and real authorized provider credentials. Do not seed a dummy profile, use a demo account, or silently switch to fake providers outside CI.
- Local PostgreSQL may start empty in Docker. Create the operator/QA identity through the real signup/onboarding flow; use real authorized data rather than fixtures.
- Any real Gmail send check requires explicit human approval and must go only to a mailbox controlled by the operator for QA. Never send to cold contacts/prospects during validation.
- Production acceptance uses the actual deployment and real persisted production data/integrations. Mutations require explicit Owner approval, narrow scope and a cleanup/reconciliation plan.
- CI alone uses synthetic fixtures, dummy accounts/databases and fake adapters. CI evidence is never promoted as local-manual or production evidence.

See [docs/VALIDATION-STRATEGY.md](VALIDATION-STRATEGY.md) and [#12](https://github.com/imxade/profily/issues/12). No fallback or demo-success path is allowed in any environment.

The earlier M0–M7 receipts remain historical evidence for the revisions and deployment they recorded. The release command center [#12](https://github.com/imxade/profily/issues/12), M0 documentation/runtime gate [#13](https://github.com/imxade/profily/issues/13) and M7 exact-candidate release gate [#20](https://github.com/imxade/profily/issues/20) were reopened on 2026-11-04 after current-main reconciliation found unresolved source/documentation/deployment inconsistencies. This does not erase completed milestone work; it requires a new current-head acceptance pass.

## Actual API runtime and ports

- `apps/api/src/index.ts` imports Azure Functions HTTP handlers.
- `apps/api/src/functions/health.ts` registers the health handler.
- `apps/api/package.json` deliberately rejects a standalone `npm start`; the API is intended to run through the managed Azure Functions boundary.
- The production Terraform defines Azure Static Web Apps and, optionally, an event-triggered Container Apps worker **job**. It does not define an API Container App, API ingress, API `target_port` or API health probe. There is no `apps/api/Dockerfile` in the inspected tree.

Therefore the older reported API port mismatch (7071 versus 8080) is not a real production API container configuration in current `main`. Do not add or configure an API container based on those stale values. Validate the deployed API through the Static Web Apps managed Functions route, normally `/api/health`, on the actual deployed hostname. A successful source registration is not proof of a live HTTP 200; a fresh deployed smoke test is still required.

Docker Compose currently defines PostgreSQL and Floci-AZ infrastructure services. It does not itself define the web app or API service. Do not describe `docker compose up` as starting the entire application until a supported app/runtime runner is actually included and validated.

The accepted Docker-only development/CI requirement is also not fully implemented in current main. The tracked `.github/workflows/ci.yml` still installs Node.js on `ubuntu-latest`, runs `npm ci` on the hosted runner, and installs Playwright Chromium with `npx` on that runner; Compose supplies only the Postgres/Floci dependencies. In addition, `flake.nix`, `flake.lock`, `scripts/verify-nix-parity.ts`, and Nix-dependent helper paths remain tracked. `scripts/terraform.ts` requires a host Terraform executable and emits a Nix-shell-specific error; `scripts/provision-floci-terraform.ts` invokes `nix run .#floci-az-managed`; `docs/CI.md` previously documented Nix as the source of truth and is now corrected to describe these gaps. These are active M0 blockers under #13. Do not report Nix removal or full Docker local/CI parity as complete until the tracked files/scripts and host-tool dependencies are actually removed/replaced and a single Docker-based local/CI app runner is proven.

## Database decision versus deployed infrastructure

The accepted Profily target is PostgreSQL + Supabase + Drizzle, tracked in [#23](https://github.com/imxade/profily/issues/23). Current application/local code reflects that decision:

- `packages/db/src/database.ts` uses `drizzle-orm/node-postgres` and `pg`.
- `packages/db/drizzle.config.ts` declares PostgreSQL dialect.
- `docker-compose.yml` defines a PostgreSQL service.

However, the current deployment IaC has not caught up:

- `infra/terraform/main.tf` still provisions `azurerm_mssql_server` and an Azure SQL database.
- Terraform worker secrets and `infra/terraform/outputs.tf` still construct a SQL Server-style connection string.
- `infra/terraform/variables.tf` still requires SQL administrator settings.
- `.env.example` and several active documents still describe Azure SQL/Kysely.

This is a real release blocker. The application DB runtime, migrations, configuration, Terraform and managed database must converge on the accepted PostgreSQL target before a production candidate is considered ready. Inventory and preserve any existing authoritative SQL Server data until an Owner-approved migration/cutover. Do not silently point the PostgreSQL driver at a SQL Server URL or claim a Docker/Postgres CI pass proves a deployed Supabase connection. See [#23](https://github.com/imxade/profily/issues/23).

## Current payment implementation

The inspected current source has Razorpay collection and RazorpayX verifier payouts:

- `apps/api/src/runtime.ts` constructs `RazorpayPaymentProvider` and `RazorpayXPayoutProvider`.
- `apps/api/src/functions/billing.ts` implements the Razorpay webhook boundary.
- The current verification UI presents a Razorpay checkout action.

Dodo is **not implemented** in the inspected application source. [#22](https://github.com/imxade/profily/issues/22) is a separate future Dodo integration/acceptance specification, not evidence of a working Dodo route, checkout UI, webhook, environment schema or payment record transition. Do not use old Dodo operator instructions or configure Dodo secrets to try to make the active Razorpay path behave as Dodo.

### Dodo amount reference for a future manual test

Dodo's official documentation currently states:

| India payment method | Published minimum |
|---|---:|
| UPI Collect | ₹1.00 |
| RuPay Credit | ₹1.00 |
| RuPay Debit | ₹1.00 |

The overall Dodo Payment Methods page lists general credit/debit cards at $0.50. The documentation does not directly translate that global card floor into one exact INR minimum for every Visa/Mastercard method. For the eventual manual India test, use ₹1.00 with UPI Collect if the approved merchant's TEST checkout exposes and accepts it; RuPay is also listed at ₹1.00. Confirm actual availability in the merchant's checkout.

UPI requires billing country `IN` and currency `INR`; a non-Indian merchant must also enable Adaptive Currency for UPI availability. Dodo lists `success@upi` and `failure@upi` as TEST UPI identifiers. Stablecoin checkout has a separate $0.50 minimum but excludes India, so it is not the INR test path. The separate recurring-card e-mandate floor is not a one-time payment minimum.

Sources: [Dodo India Payment Methods](https://docs.dodopayments.com/features/payment-methods/india), [Dodo Payment Methods](https://docs.dodopayments.com/features/payment-methods), [Dodo Stablecoins](https://docs.dodopayments.com/features/payment-methods/crypto).

No amount in this section authorizes or initiates a charge. Dodo merchant eligibility/approval for Profily's disclosed marketing/outreach use case must be obtained first. Implement and pass Dodo TEST checkout/webhook reconciliation before preparing an Owner-only LIVE guide. Never use ₹0.01.

## Current issue map and required next actions

1. **#13 — M0 validation/tooling:** remove tracked Nix files and Nix-dependent scripts; move Node/npm, Terraform, Playwright and required runtimes into pinned Docker containers/maintained container actions; make local and CI use the same Compose service graph and one application/test entry point. Current CI still uses host-installed Node/npm/Playwright, and Compose does not start web/API.
2. **#23 — PostgreSQL/Drizzle deployment:** align Terraform, secret/config shape, migrations, managed Postgres connectivity and operational docs. Preserve existing data through an Owner-approved migration plan.
3. **#20 — M7 release acceptance:** after #13/#23 reconciliation, re-baseline the exact source SHA and deployed web/API/database revisions, run the deployed health check and physical browser journey, and record a new Owner GO/NO-GO.
4. **#12 — release command center:** remains open until the reopened gates above are revalidated and a current-candidate decision is recorded.
5. **#22 — Dodo:** remains a separate future provider integration and Owner LIVE-test handoff. It is not current functionality and is not silently included in the free outreach MVP launch decision.

## Validation boundary for this inspection

Inspected repository source/configuration and issue state only. No application build/test suite, Floci startup, live Azure deployment smoke test, Supabase connection, Dodo dashboard/API call, payment attempt or LIVE transaction was performed in this documentation pass. Do not treat this document as evidence that any of those external checks passed.
