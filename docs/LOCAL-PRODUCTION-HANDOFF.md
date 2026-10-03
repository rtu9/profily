# Local production-readiness handoff

Date: 2026-10-03
Active branch: `main`
Historical checkpoint: `production/razorpay-floci-hardening` (preserve; do not continue normal development there)

This is the authoritative local-agent continuation checklist for work that requires local CLI/browser credentials or live infrastructure. Read it together with `PRODUCTION-COMPLETION-PLAN-2026-09-29.md`, `ADR-2026-10-03-DATABASE-ACCESS-KYSELY.md`, `NO-FALLBACKS.md`, `AGENTS.md`, and the latest validation receipts. Where the older completion plan says Prisma is binding, the Kysely ADR supersedes that single constraint.

## Current verified state at handoff

- Active development/release-candidate branch: `main`. Preserve `production/razorpay-floci-hardening` as historical state only.
- Latest fully validated implementation commit: `a28a5a26cc87f8b9da1b95cc9d04b890614dd8d8`.
- GitHub Actions CI run `37130880167` passed the full deterministic gate on that commit: Floci AZ health, Floci-managed Azure SQL provisioning, existing database migrations, repository contract, lint, typecheck, unit/contracts, production build, standard Playwright, Floci-integrated Playwright, log capture, and one-day artifact upload.
- Evidence artifact: `ci-evidence-37130880167-1`, created `2026-10-03T14:52:47Z`, expiring `2026-10-04T14:52:46Z`.
- The subsequent documentation-only commit `37f178fda4c498e6709f8d9ca167428e3c2f20a0` added `UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md`, linked it from `AGENTS.md`, and recorded the validated Floci SQL evidence. Its CI run `37131367872` was still in progress when this handoff snapshot was written. Always fetch the latest `main` and inspect the newest CI before doing new work.
- Floci AZ now owns the CI SQL runtime. The repository no longer starts a separate MSSQL container for that validated path.
- The database application layer is **not yet migrated to Kysely**. Prisma remains transitional code/tooling until the Kysely migration is completed and validated; do not preserve Prisma as a fallback afterward.
- Production readiness is **not complete**. Do not deploy or call the repository production-ready until the unchecked deterministic and live gates below are completed with evidence.

### Highest-priority deterministic gap

The current `test:e2e:floci` path is not yet sufficient evidence for the final production topology. `scripts/test-e2e-floci.ts` verifies Floci Queue compatibility and then launches `playwright.prod.config.ts`. That Playwright configuration still starts the API directly with `npx tsx apps/api/src/server.ts` and the web server with `node apps/web/dist/server.js`. Therefore the final production gate still needs to be changed and validated so that:

1. the web side is the built static Azure Static Web Apps-shaped artifact rather than a custom production web server or `next dev`;
2. API requests cross a real Floci-hosted Azure Functions HTTP boundary rather than starting the API source server directly;
3. the Functions runtime uses the same Floci-managed Azure SQL data plane already proven in CI;
4. Playwright drives the public SWA-shaped URL and does not inject a source-level bridge or handler shortcut;
5. the old direct API/web-server production-path harness is removed when the replacement is validated, rather than retained as a fallback.

Treat this as the first coherent resume increment unless a newer `main` commit has already completed it.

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

- [ ] Finish migration from Prisma to Kysely/MSSQL according to the ADR; remove Prisma runtime/tooling after all call sites and migrations are validated.
- [ ] Remove active Dodo code, packages, configuration, UI copy, provider defaults, and runtime fallbacks. Historical migration/evidence references may remain only when clearly historical.
- [ ] Finish provider-neutral payment/refund ports and Razorpay intake adapter, including raw-body signature verification, authoritative captured/paid state handling, idempotency, reconciliation data, refund behavior, and replay/reordering/mismatch/ambiguous-timeout tests.
- [ ] Finish independent provider-neutral payout port and RazorpayX adapter, including contact/fund-account/payout mapping, stable idempotency, payout state machine, raw-body webhook verification, concurrency/retry protection, and reconciliation for ambiguous outcomes.
- [ ] Finish the application AI port. AgentOrbit must be consumed through the configured OpenAI-compatible abstraction/provider boundary; no LiteLLM. CI must use deterministic test adapters rather than a live paid model.
- [ ] Remove production dummy/mock/placeholder/sample/fallback behavior and dead/redundant code. Keep deterministic mocks/fixtures only in explicit test-only paths.
- [ ] Complete bounded pagination, retries/backoff, free-tier runtime limits, Azure SQL auto-pause/error behavior, security/privacy hardening, CSP/CORS/callback validation, authorization, sanitized errors, and abuse bounds.
- [ ] Complete professional desktop/mobile UX and accessibility/edge-state coverage, especially financial/destructive in-flight states, stale tabs, retry/double-click, network loss, session expiry, and recoverable form errors.
- [ ] Update README/operator/configuration/security/payment/payout/AI/deployment/incident/reconciliation docs to match the final implementation.
- [ ] Add/finish Terraform or equivalent reproducible IaC for the free-only Azure resources without embedding secrets or state. Pin/record provider/tool versions and document teardown/recovery.

## Deterministic validation required before live deployment

- [ ] Fresh install succeeds from lockfile.
- [ ] Repository contract and stale-provider/no-fallback scans pass.
- [ ] Kysely database typecheck/build and empty-database migration path pass against the Floci AZ managed Azure SQL data plane; no separately started SQL Server is allowed.
- [ ] Database tests cover transactions, uniqueness/idempotency, duplicate/reordered webhooks, payout concurrency, and financial state transitions.
- [ ] Lint, typecheck, unit, integration, contract, production build, deterministic desktop/mobile Playwright, accessibility assertions, and Floci AZ production-path tests all pass through the SWA/static-export + Floci Functions + Floci Azure SQL topology. Do not use `next dev`, a source-level API bridge, or an ad-hoc API server as production evidence.
- [ ] Static export size/file-count and Azure SWA free-profile constraints pass.
- [ ] Security/configuration/secret scans pass.
- [ ] GitHub Actions final branch run is green; inspect every job rather than relying only on the overall badge.
- [ ] Inspect CI artifact metadata and confirm exactly one-day retention.
- [ ] Final repository search confirms no active Prisma, Dodo, LiteLLM, debug-only production path, committed secret, dummy production data, or silent fallback remains.

## Live Azure deployment and validation

Use the logged-in Azure CLI/browser and repository IaC. Do not claim these checks from CI emulation alone.

- [ ] Confirm the intended Azure subscription/tenant before applying anything.
- [ ] Provision/verify Azure Static Web Apps Free and Azure SQL free offer only. Review the Terraform/IaC plan before apply; reject unexpected paid resources.
- [ ] Configure secrets through Azure/GitHub/provider secret mechanisms, never source control.
- [ ] Apply the reviewed Azure SQL migrations and verify schema/indexes/constraints on the real target.
- [ ] Verify connection pooling/reuse, cold/resume behavior, free-offer exhaustion/auto-pause behavior, and explicit user-visible/server-side errors when SQL is unavailable.
- [ ] Deploy the static web app and managed API; verify health/readiness and production configuration with no development/test fallback enabled.
- [ ] Validate custom domain/DNS/TLS and production security headers/CORS/callback allowlists when the final domain is available.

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