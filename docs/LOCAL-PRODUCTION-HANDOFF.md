> **SUPERSEDED — do not use as an active handoff.** This file records the 2026-10-07 Azure SQL/Kysely/Nix state. The active architecture and release blockers have since changed. Read [START-HERE.md](START-HERE.md), [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md), [DEPLOYMENT.md](DEPLOYMENT.md), and the current [ROADMAP.md](ROADMAP.md). The application code now uses PostgreSQL/Drizzle while Terraform still provisions Azure SQL; #23 owns that blocker. Do not follow the old Nix/Floci launcher commands, SQL Server migration statements, or historical deployment GO claims.

---

# Local production-readiness handoff

Date: 2026-10-07
Active branch: `main`
Historical checkpoint: `production/razorpay-floci-hardening` (preserve; do not continue normal development there)

This is the authoritative local-agent continuation checklist for work that requires local CLI/browser credentials or live infrastructure. Read it together with `PRODUCTION-COMPLETION-PLAN-2026-09-29.md`, `ADR-2026-10-03-DATABASE-ACCESS-KYSELY.md`, `NO-FALLBACKS.md`, `AGENTS.md`, and the latest validation receipts. Where the older completion plan says Prisma is binding, the Kysely ADR supersedes that single constraint.

## Current verified state at handoff

- Active development/release-candidate branch: `main`. Preserve `production/razorpay-floci-hardening` as historical state only.
- The latest remote `main` inspected before this increment is `1b362214c4b5bc80b2ce3429798d689db307ea7c`. Its newest Actions run is `37233979189`, which failed before validation because the GitHub account billing/spending limit prevented job execution; it is not green evidence. The latest prior green run is `37191252806` on `468d2c4c749726502700d135c61dbfe588fa2ac8`.
- Implementation commit `37c0624` (`fix: harden owner-managed payment plans`) follows the Kysely/Floci hardening, recruiter race fix, and browser-port fix. The final documentation-bearing release candidate has also passed the complete CI-mode local gate, including the owner dashboard recruiter-plan flow and fail-closed replacement-version path.
- Floci AZ owns the deterministic SQL and Functions runtime. No standalone MSSQL container, direct API server, `next dev`, synthetic Functions mode, dummy data, or silent fallback was used.
- Kysely/MSSQL migration is complete and Prisma runtime/tooling has been removed. Active payment intake is Razorpay, verifier payout is RazorpayX, and AgentOrbit is behind the application AI port; live account capabilities remain external gates.
- Live Azure evidence is recorded in the dated production-hardening validation receipt: the Free SWA serves both the default hostname and the requested custom hostname, the custom hostname is `Ready`, and `/api/health` returns a real 200 through the managed Functions boundary.
- The Azure SQL free-offer database operation was accepted asynchronously but ended in a provider `InternalServerError`; no application database was created. No paid database or alternate data service was introduced.
- Floci AZ now owns the CI SQL runtime. The repository no longer starts a separate MSSQL container for that validated path.
- Production readiness is **not complete** until the final remote CI run is green and the external SQL/provider gates below are either completed with real credentials or explicitly accepted as blockers.

### Least-resource audit (2026-10-07)

- No active GitHub Actions `schedule`, Azure timer/cron trigger, Logic App, WebJob, Function timer, or recurring job exists in the repository. The deployment workflow is manual (`workflow_dispatch`); CI runs only for pushes and pull requests.
- With `AUTO_APPLY_SUPPORT_ENABLED=false`, production Terraform creates no Storage Account, queue, Container Apps environment, or Container Apps worker job. The optional worker is event-triggered with `min_executions = 0` when explicitly enabled, so it does not keep a worker replica running while idle.
- The production deploy script registers the Storage provider, injects queue settings, and requires Docker only when the worker capability is enabled. The default API/SWA path receives no queue or storage settings.
- Read-only Azure inventory on 2026-10-07 found only the Free Static Web App and its SQL logical server/master database in the production resource group; no Storage Account, queue, Function App, Container App, Logic App, WebJob, or scheduled resource was present. The custom domain remains `Ready`.
- The SQL logical server has no application database because the prior free-offer database creation failed with the provider error recorded above. It is an orphaned cleanup candidate, but it was not deleted because deletion is destructive and requires operator confirmation.
- This increment's full local completion gate was attempted with a temporary, managed-data-plane Floci stack. Repository/Terraform/Nix/build checks passed, but the emulator removed its SQL container during contract tests, causing connection failures; no completion-plan checkbox was changed and no commit was pushed.

### Completed deterministic topology

The former direct-server production harness has been replaced and validated. The
completion gate now builds the static export, deploys the packaged wildcard
Functions boundary into Floci AZ, applies Kysely SQL migrations to the
Floci-managed SQL data plane, serves the export through an SWA-shaped shell, and
drives the application over HTTP with desktop/mobile Playwright. The package
also projects the same handler into the named-function layout required by a
managed Azure Static Web Apps API deployment.

The owner-managed payment path is validated locally through the same production-shaped boundary:
the owner creates an enabled recruiter plan at `1` major unit in `INR`, the database records `100`
minor units, the billing card is purchasable, and a recurring replacement that cannot synchronize
with the configured provider leaves both versions unavailable rather than falling back to an older
price. This validates configuration and fail-closed behavior; it is not a real provider charge.

### Required reading order for the local agent

Read and obey, in order: `AGENTS.md`, `docs/PRODUCTION-COMPLETION-PLAN-2026-09-29.md`, `docs/ADR-2026-10-03-DATABASE-ACCESS-KYSELY.md`, this file, `UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md`, `docs/NO-FALLBACKS.md`, then the current architecture/security/payment/configuration/validation docs and latest GitHub Actions evidence. Project-specific constraints and accepted ADRs override generic examples in the universal playbook.

## Preconditions

- Work only from the latest remote head; fetch before changing anything and do not overwrite newer work.
- Never commit credentials, `.env` contents, cloud tokens, provider secrets, browser profiles, Terraform state containing secrets, or generated secret-bearing deployment output.
- Keep Azure Static Web Apps + Azure SQL within the intended free-only footprint. Do not silently provision a paid always-on service.
- Keep Floci AZ as the single Azure-centered deterministic CI integration surface. Production-path CI must use Floci-managed Azure SQL and Floci-hosted Azure Functions; do not start a separate MSSQL container or bypass Functions with an ad-hoc API server.
- GitHub Actions artifacts/log bundles uploaded by repository workflows must retain exactly one day.
- Production failures must be explicit. Do not add dummy/sample data, silent provider/config fallbacks, synthetic success, or a legacy fallback path to make a smoke test pass.

## Repository work that must be complete before final live sign-off

- [x] Finish migration from Prisma to Kysely/MSSQL according to the ADR; remove Prisma runtime/tooling after all call sites and migrations are validated.
- [x] Remove active Dodo code, packages, configuration, UI copy, provider defaults, and runtime fallbacks. Historical migration/evidence references remain only where clearly historical.
- [x] Finish provider-neutral payment/refund ports and Razorpay intake adapter, including raw-body signature verification, authoritative captured/paid state handling, idempotency, reconciliation data, refund behavior, and deterministic replay/mismatch tests.
- [x] Finish independent provider-neutral payout port and RazorpayX adapter, including contact/fund-account/payout mapping, stable idempotency, payout state machine, raw-body webhook verification, concurrency/retry protection, and reconciliation for ambiguous outcomes.
- [x] Finish the application AI port. AgentOrbit is consumed through the configured OpenAI-compatible abstraction/provider boundary; no LiteLLM path exists, and CI uses deterministic test adapters.
- [x] Remove production dummy/mock/placeholder/sample/fallback behavior and dead/redundant code. Deterministic mocks/fixtures remain only in explicit test paths.
- [ ] Complete bounded pagination, retries/backoff, free-tier runtime limits, Azure SQL auto-pause/error behavior, security/privacy hardening, CSP/CORS/callback validation, authorization, sanitized errors, and abuse bounds.
- [ ] Complete professional desktop/mobile UX and accessibility/edge-state coverage, especially financial/destructive in-flight states, stale tabs, retry/double-click, network loss, session expiry, and recoverable form errors.
- [x] Update README/operator/configuration/security/payment/payout/AI/deployment/incident/reconciliation docs to match the current implementation and retain dated validation evidence.
- [x] Add/finish Terraform or equivalent reproducible IaC for the free-only Azure resources without embedding secrets or state. Pin/record provider/tool versions and document teardown/recovery.

## Deterministic validation required before live deployment

- [x] Fresh install succeeds from lockfile.
- [x] Repository contract and stale-provider/no-fallback scans pass.
- [x] Kysely database typecheck/build and empty-database migration path pass against the Floci AZ managed Azure SQL data plane; no separately started SQL Server is allowed.
- [x] Database tests cover transactions, uniqueness/idempotency, duplicate/reordered webhooks, payout concurrency, and financial state transitions exercised by the deterministic suites.
- [x] Lint, typecheck, unit, integration, contract, production build, deterministic desktop/mobile Playwright, accessibility assertions, and Floci AZ production-path tests all pass through the SWA/static-export + Floci Functions + Floci Azure SQL topology.
- [x] Static export size/file-count and Azure SWA free-profile constraints pass.
- [x] Security/configuration/secret scans pass.
- [ ] GitHub Actions final branch run is green; inspect every job rather than relying only on the overall badge.
- [ ] Inspect CI artifact metadata and confirm exactly one-day retention.
- [x] Final repository search confirms no active Prisma, Dodo, LiteLLM, debug-only production path, committed secret, dummy production data, or silent fallback remains.

Local evidence for this increment: `npm ci` completed from the lockfile; native Terraform `1.9.8` applied the Floci target with `azurerm 5.5.0` and `azapi 2.12.0`; the managed Floci SQL database was queryable; `npm run validate:completion` passed on `37c0624` with 214 static files, 22 standard desktop/mobile tests, Floci Queue lifecycle, and 6 Floci HTTP tests. The owner dashboard recruiter-plan flow persisted the requested test amount as minor units and the provider-sync failure path stayed unavailable without an older-version fallback. Terraform state, generated certificates, and the DNS runbook remain ignored/untracked.

## Live Azure deployment and validation

Use the logged-in Azure CLI/browser and repository IaC. Do not claim these checks from CI emulation alone.

- [x] Confirm the intended Azure subscription/tenant before applying anything.
- [ ] Provision/verify Azure Static Web Apps Free and Azure SQL free offer only. The Free SWA and the hostname supplied through `AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN` are verified; the SQL free-offer database operation failed asynchronously with a provider error, so this gate remains blocked without a paid fallback.
- [x] Configure the live SWA settings through the authenticated Azure mechanism; no secrets were written to source control.
- [ ] Apply the reviewed Azure SQL migrations and verify schema/indexes/constraints on the real target.
- [ ] Verify connection pooling/reuse, cold/resume behavior, free-offer exhaustion/auto-pause behavior, and explicit user-visible/server-side errors when SQL is unavailable.
- [x] Deploy the static web app and managed API; verify health/readiness and production configuration with no development/test fallback enabled.
- [x] Validate custom domain/DNS/TLS and production security headers/CORS/callback allowlists for the configured custom hostname; operator DNS instructions remain in ignored `DNS-PRO[FI]LY-UNTRACKED.md`.

## Live provider validation

Use test/sandbox capabilities where available before any real-money action. Keep amounts minimal and record provider IDs/statuses without recording secrets.

- [ ] Razorpay: create order/checkout, successful capture/paid transition, webhook delivery/signature, duplicate/reordered webhook handling, amount/currency mismatch rejection, refund, ambiguous timeout/reconciliation, and failed/cancelled paths.
- [ ] RazorpayX: verify account capability first; create/resolve contact and fund account, execute the smallest safe eligible payout, verify webhook/state transitions, duplicate/concurrent retry protection, reversal/failure handling where testable, and reconciliation.
- [ ] AI: with the supplied AgentOrbit/OpenAI-compatible endpoint/key/model, run a real smoke test through the application AI port; verify schema validation, timeout/error surfacing, and that no LiteLLM/direct hidden provider path is used.
- [ ] Verify provider webhook URLs from the public deployed endpoint and confirm raw-body verification survives the Azure hosting path.

## Final end-to-end production readiness

- [ ] Run core candidate, verifier, admin, payment, refund, payout, and AI-assisted flows in the deployed application on desktop and mobile viewports.
- [ ] Validate keyboard navigation, focus, labels, announcements, empty/loading/error/success states, refresh/back/stale-tab/double-click/network-loss/session-expiry behavior.
- [ ] Confirm no PII/secrets appear in URLs, client bundles, logs, analytics, errors, CI artifacts, Terraform output/state committed to Git, or browser-visible configuration.
- [ ] Exercise failure injection for unavailable database/provider/AI dependencies and confirm explicit safe failure rather than fabricated success/fallback.
- [ ] Re-run deterministic GitHub CI on the exact release commit after live fixes are committed.
- [ ] Record exact release commit, CI run IDs, Azure deployment identifiers, migration version, and sanitized live smoke-test evidence in a dated validation receipt.
- [ ] Update `PRODUCTION-COMPLETION-PLAN-2026-09-29.md` only for checks actually validated. Leave genuinely unavailable provider/account capabilities explicitly unchecked with the blocker documented.
- [ ] Review final diff/history for secrets, dead code, stale docs, fallback behavior, and free-tier violations.
- [ ] Freeze the release candidate only when deterministic CI is green and all required live gates are evidenced; then open/update the production PR and merge according to repository policy.

## Evidence rules

A checkbox is evidence, not intent. Record commands/run IDs and sanitized outcomes. Never paste secret values. Do not mark a live gate complete because a mock, Floci, unit test, Terraform plan, or provider documentation suggests it should work. Conversely, keep deterministic CI evidence distinct from live-provider/Azure evidence so future maintainers can reproduce each layer.

## 2026-11-24 outreach scheduling validation

Historical main-branch evidence: the application then computed the next eligible run from
`OUTREACH_RUN_INTERVAL_HOURS`. The reconciled feature branch instead reads the owner-managed database policy; prior tests do not establish acceptance of the merged tree. A host scheduler can call
`npm run outreach:tick` to wake the authenticated dispatcher. PostgreSQL
remains the source of truth for scheduled admission and recovery. A separate
queue consumer is required.

The scheduler contracts passed against disposable PostgreSQL and Azurite
Queue. Floci AZ responded to its health probe, and its queue endpoint in
this environment returned HTTP 501 for queue creation. Hosted scheduler
invocation, live provider behavior and production cutover remain separate
acceptance gates.
