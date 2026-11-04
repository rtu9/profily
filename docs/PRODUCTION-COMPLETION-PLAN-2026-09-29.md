> HISTORICAL: this checklist records the former hiring-platform/Azure SQL/Kysely release candidate. It is not the active rollout checklist and its checkboxes are not current evidence. Use docs/ROADMAP.md, docs/ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md and docs/CURRENT-STATE-2026-11-04.md. PostgreSQL/Drizzle is now the selected database target under #23; current Terraform still provisions Azure SQL and is a release blocker.

---

# Production completion plan — 2026-09-29

This checklist is the working acceptance record for production hardening. Active implementation and release-candidate work is performed on `main`; `production/razorpay-floci-hardening` is retained as a historical checkpoint. A checkbox is marked complete only after the corresponding code/documentation change is committed and the stated validation evidence has passed.

## Binding constraints

- Azure-first, free-forever deployment profile: Azure Static Web Apps Free (static Next.js export + managed HTTP API where supported) and Azure SQL free offer. Do not silently introduce a paid runtime dependency.
- Kysely is the application database/query layer for Azure SQL. `ADR-2026-10-03-DATABASE-ACCESS-KYSELY.md` supersedes the earlier Prisma-only constraint; the validated migration removes Prisma from the active runtime and tooling.
- Floci AZ is the single Azure-centered local/CI integration surface. Production-path CI must use Floci-managed Azure SQL and Floci-hosted Azure Functions; do not start a separate MSSQL service or bypass the serverless boundary. The web artifact under test must be the built Azure Static Web Apps-shaped export, not `next dev`.
- GitHub Actions artifacts and test reports must use a one-day retention period.
- Payment intake uses Razorpay; verifier payouts use RazorpayX.
- Payment and payout providers must be behind replaceable application ports so a future merchant-of-record implementation can replace the adapters without changing domain workflows.
- Dodo is not part of the target architecture.
- AI uses the Vercel AI SDK behind a provider-neutral application port. LiteLLM is not required unless a concrete future requirement proves otherwise.
- Browser/E2E tests must assert behavior and accessibility contracts rather than CSS classes, exact copy, or brittle DOM structure.
- Do not claim a live-provider or live-Azure verification unless credentials and a real target were actually exercised.

## Phase 0 — baseline, repository contract, and reference audit

- [x] Record the starting commit and branch.
- [x] Inventory the full main repository tree and current architecture.
- [x] Review every Markdown file in the reference repository; classify historical/content-specific material separately from portable engineering guidance.
- [x] Port applicable agent instructions, configuration hygiene, architecture, security, UX, validation, payment, no-fallback, documentation, and production-readiness practices.
- [x] Resolve conflicting historical guidance in favor of the reference repository's current canonical documents.
- [x] Add/update repository-local agent instructions so future changes follow the same validation discipline.
- [x] Document unsupported/free-tier limitations explicitly rather than hiding them behind fallbacks.

Validation evidence:

- baseline main commit `f333d2bc4dbcd42f86df07d879528368583ae531` and branch `production/razorpay-floci-hardening` recorded before implementation
- full repository tree inventory completed before the first implementation slice
- all 98 Markdown files in the reference repository reviewed and classified; portable rules recorded in `REFERENCE-PRACTICES-AUDIT-2026-09-29.md`
- repository-local authority added in `AGENTS.md`, `START-HERE.md` and `NO-FALLBACKS.md`
- CI run `36584779112` on commit `bbea74e70491c6eb192dc89b9197e0ed11359461`: repository contract, lint, typecheck, unit/contracts, production build, standard Playwright and Floci-backed production Playwright all passed

## Phase 1 — CI/CD and Floci AZ validation

- [x] Add GitHub Actions CI for contract checks, formatting/lint, typecheck, unit/contract tests, production build, deterministic Playwright, and Floci AZ integration.
- [x] Start Floci AZ in CI and wait on a deterministic health/readiness condition.
- [x] Exercise Azure-compatible integration paths against Floci AZ.
- [x] Ensure Playwright production-path tests run against the built app/API path.
- [x] Set every uploaded CI artifact/report/log retention period to exactly one day.
- [x] Add concurrency cancellation for superseded branch/PR runs.
- [x] Add least-privilege workflow permissions.
- [x] Separate validation from production deployment; deployment must require real Azure credentials/environment protection.
- [x] Add a CI contract test that fails if artifact retention exceeds one day or the Floci job disappears.

Validation evidence:

- CI run `36583030143` on commit `78f8c5508a9f81ee6ce766d505b49ad9cb052115`: full gate passed including Floci queue lifecycle and both Playwright suites
- CI run `36584779112` on commit `bbea74e70491c6eb192dc89b9197e0ed11359461`: full gate passed after the reference/agent-rule increment
- artifact `ci-evidence-36584779112-1` created `2026-09-29T14:48:23Z` and expires `2026-09-30T14:48:22Z`, confirming one-day retention
- CI run `36590387016` on commit `ad0e593302b2f8d52894228cdd0e1a144541b5d1`: full Floci AZ production gate passed after production Playwright was changed to execute the built API (`apps/api/dist/src/server.js`) rather than TypeScript source; production build, standard deterministic Playwright, and Floci-integrated production Playwright all passed
- protected production deployment workflow is separate from CI, manually dispatched, uses the `production` environment and repository secrets without embedding secret values; CI run `36649402502` on commit `847edfc16c25b7a698351f29038fa090c78a9e38` passed the full deterministic gate after the validation evidence was recorded. Live Azure deployment remains an external-only gate below.

## Phase 2 — database and free-tier data architecture

- [x] Migrate application database access from Prisma to Kysely/MSSQL while preserving the existing Azure SQL physical schema and historical data.
- [x] Remove Prisma runtime/tooling only after Kysely call sites and deterministic migrations are validated; no Prisma fallback or parallel production data path remains.
- [x] Run the empty-database/migration path against Floci AZ managed Azure SQL with no separately started SQL Server.
- [x] Remove provider-specific payment defaults from the schema.
- [x] Add idempotency/uniqueness/indexing required for payment webhooks, payout attempts, reconciliation, and high-read paths.
- [x] Ensure financial ledger history is append-only or safely state-transitioned; duplicate/reordered events do not double-charge/double-pay in the deterministic tests.
- [x] Confirm pooled/reused Kysely/MSSQL connection behavior for serverless request execution.
- [x] Document Azure SQL free-offer limits and auto-pause tradeoffs.
- [x] Add migration/seed validation to CI without requiring paid Azure resources.

Validation evidence:

- CI run `37130880167` on commit `a28a5a26cc87f8b9da1b95cc9d04b890614dd8d8`: Floci AZ created and ran the managed Azure SQL data plane on a shared Docker network; the repository created the application database inside that Floci-managed SQL runtime, applied the existing migrations, and the complete deterministic gate passed without a separately started SQL Server.
- artifact `ci-evidence-37130880167-1` created `2026-10-03T14:52:47Z` and expires `2026-10-04T14:52:46Z`, confirming one-day retention.
- `f3a83b5` local `npm run validate:completion` passed with Kysely typecheck/build, no Prisma-generated runtime types, reviewed SQL migrations, repository/contract tests covering duplicate/reordered financial events, and the complete Floci Functions/static Playwright gate.

## Phase 3 — provider-neutral payments + Razorpay intake

- [x] Introduce provider-neutral payment-domain ports and remove Dodo naming from runtime/domain orchestration.
- [x] Implement Razorpay payment intake adapter with server-created orders/checkout metadata.
- [x] Verify Razorpay payment signatures/webhooks using the raw body and constant-time comparison/provider utility.
- [x] Treat only authoritative captured/paid states as successful intake.
- [x] Implement refunds through the provider-neutral refund port.
- [x] Preserve external provider IDs, provider name, idempotency key, amount/currency, timestamps, and raw status required for reconciliation.
- [x] Make pricing/discount logic platform-owned where practical rather than coupling business rules to provider-native coupon/product models.
- [x] Add duplicate, replayed, reordered, unknown, malformed, amount-mismatch, currency-mismatch, timeout-after-provider-acceptance, and stale-state handling/tests in the payment boundary and application flows.
- [x] Remove active Dodo package/config/docs/UI strings after replacement; retained Dodo material is explicitly historical.

Validation evidence:

- payment adapter unit/contract tests
- webhook replay and ordering tests
- repository search showing no active Dodo dependency/reference outside migration/history notes, if any are intentionally retained
- local production-shaped owner flow on `37c0624`: an enabled recruiter test plan created at `1` major unit in `INR` persisted `100` minor units, rendered as purchasable billing data, and failed closed when a recurring replacement could not synchronize with the configured provider; no older version was used as a fallback

## Phase 4 — RazorpayX verifier payouts

- [x] Add a provider-neutral payout port independent from payment intake.
- [x] Implement RazorpayX contact/fund-account/payout mapping.
- [x] Require stable idempotency keys for payout creation.
- [x] Model payout states including queued/pending/processing/processed/reversed/failed/cancelled as applicable.
- [x] Verify RazorpayX payout webhooks from the raw body.
- [x] Prevent duplicate payouts across retries, webhook reordering, concurrent operator actions, and ambiguous network outcomes.
- [x] Add explicit reconciliation workflow for submission-unknown/terminal mismatch cases.
- [x] Ensure payout approval/eligibility is independent from payment intake configuration.
- [x] Ensure verifier onboarding exposes only necessary payout setup/status information.

Validation evidence:

- payout adapter tests
- concurrency/idempotency tests
- webhook/reconciliation tests

## Phase 5 — AI abstraction and auto-apply

- [x] Replace the direct AgentOrbit/OpenAI client coupling with an application-level AI port.
- [x] Implement the default adapter with Vercel AI SDK Core.
- [x] Use one configured provider/base URL/model now, while keeping adapter replacement localized.
- [x] Keep model calls deterministic where supported and schema-validated.
- [x] Use AI only for semantic ambiguity; parsing, validation, workflow state, selectors, retries, and policy remain deterministic.
- [x] Remove LiteLLM assumptions/dependencies.
- [x] Add fake/deterministic AI adapter tests so CI never depends on a paid/live model.
- [x] Document the real-provider smoke test to run when the user supplies the API URL/key.

Validation evidence:

- AI port tests
- deterministic worker/domain tests
- no live AI credential required in CI

## Phase 6 — free-tier runtime architecture and scalability

- [x] Define the production-free deployment profile explicitly.
- [x] Keep the web application statically exportable for Azure Static Web Apps Free.
- [x] Keep production API work bounded for managed HTTP functions.
- [x] Remove or disable deployment assumptions that require paid always-on compute in the free-only profile.
- [ ] For browser automation that cannot truthfully execute inside SWA managed HTTP functions, keep a clean worker port and feature gate; document the limitation rather than pretending the free-only profile can execute it.
- [ ] Reduce unnecessary external calls, polling, server round-trips, large static assets, and database fan-out.
- [ ] Add pagination/cursors/bounded limits for potentially unbounded lists.
- [ ] Ensure retry/backoff/circuit-breaking is bounded and does not amplify traffic.
- [x] Measure static output/file counts against SWA Free limits in CI.
- [x] Document graceful behavior when Azure SQL auto-pauses after free monthly compute is exhausted.

Validation evidence:

- static export size/file-count check
- architecture contract tests
- build output inspection

## Phase 7 — product UX, forms, accessibility, and edge cases

- [ ] Audit every user-facing route and primary action.
- [ ] Standardize page width, section spacing, form grouping, label/help/error placement, button hierarchy, loading/empty/error/success states, and mobile behavior.
- [ ] Remove provider jargon, stale Dodo copy, internal error identifiers, and unnecessary explanatory clutter.
- [ ] Ensure keyboard navigation, visible focus, semantic labels, status announcements, and accessible validation.
- [ ] Ensure destructive/financial actions require clear confirmation and are disabled while in flight.
- [ ] Handle refresh/back/stale-tab/retry/double-click/network-loss/session-expiry states without duplicate side effects.
- [ ] Preserve user input on recoverable validation/server errors where practical.
- [ ] Add useful empty states and next actions instead of dead ends.
- [ ] Ensure tables degrade gracefully on small screens or provide equivalent accessible structure.
- [ ] Keep UI tests semantic so visual restyling does not invalidate behavior tests.

Validation evidence:

- desktop and mobile Playwright projects
- keyboard/accessibility assertions
- deterministic edge-case E2E scenarios

## Phase 8 — security and privacy hardening

- [x] Keep secrets server-side and document required secret names without values.
- [x] Validate redirect/callback URLs and CORS origins.
- [x] Verify all financial webhooks before parsing/processing authoritative state.
- [x] Enforce authorization at API/data boundaries, not only in UI.
- [x] Rate-limit or otherwise bound abuse-prone endpoints within the available runtime constraints.
- [x] Avoid leaking candidate/verifier PII in logs, URLs, analytics, or error responses.
- [x] Add CSP/security headers compatible with Razorpay Checkout and the static app.
- [x] Validate uploaded/external URLs and document retention/deletion behavior.
- [x] Add dependency/configuration hygiene checks.

Validation evidence:

- security contract tests
- header/CORS/error-sanitization tests
- secret/config repository scan

## Phase 9 — documentation and operator readiness

- [x] Rewrite README architecture/setup for Razorpay/RazorpayX, the AgentOrbit OpenAI-compatible AI abstraction, Kysely, Floci AZ, Azure SWA, and Azure SQL.
- [x] Update architecture, payments, deployment, configuration, security/privacy, CI, validation, verification, and handoff docs.
- [x] Add ADR-style provider-boundary documentation and replacement instructions for a future merchant of record.
- [x] Add local setup and Floci AZ one-command validation instructions.
- [x] Add production environment variable matrix with required/optional/secret classification.
- [x] Add incident/reconciliation runbooks for payment and payout inconsistencies.
- [x] Add release checklist that distinguishes local/CI evidence from real-provider/Azure evidence.
- [x] Keep dated validation receipts as evidence, not as timeless claims.

Validation evidence:

- repo contract/link checks
- fresh validation receipt referencing commit/run IDs

## Phase 10 — final CI, review, and merge readiness

- [ ] Run the full GitHub Actions pipeline on the completed branch.
- [ ] Inspect every failed/cancelled job and fix or document a genuine external blocker.
- [ ] Re-run failed jobs after fixes until deterministic jobs are green.
- [ ] Inspect produced artifacts and retention metadata.
- [ ] Re-run repository-wide search for Dodo/LiteLLM/stale provider coupling.
- [ ] Review the final diff for accidental secrets, debug code, brittle tests, and free-tier violations.
- [ ] Update this checklist with exact validation evidence and final unchecked external-only gates.
- [ ] Open a pull request with an implementation/validation summary.
- [ ] Do not merge while required deterministic CI is failing.

Current increment evidence: local `npm ci` and the complete CI-mode `npm run validate:completion` gate passed on the final documentation-bearing release candidate after implementation commit `37c0624`, with the Terraform/Floci-managed SQL topology, built static export, Floci-hosted Functions, 214 static files, 22 standard desktop/mobile tests, Floci Queue lifecycle, and 6 Floci HTTP tests. The owner dashboard recruiter-plan flow persisted `1` INR major unit as `100` minor units and verified fail-closed provider synchronization without an older-version fallback. The latest remote run inspected before the release push is `37222538548` on `cf13eec` (failed before validation because of the GitHub account billing/spending limit); prior green run `37191252806` on `468d2c4` remains historical evidence. Remote CI remains pending for the exact release commit.

## External-only gates that cannot be fabricated

These remain unchecked until real credentials/resources are supplied:

- [ ] Razorpay test-mode payment checkout/capture/refund smoke test.
- [ ] RazorpayX test/live-eligible contact/fund-account/payout smoke test for the owner's account capabilities.
- [ ] Real configured AI endpoint/model smoke test with the user-supplied key.
- [x] Azure Static Web Apps deployment smoke test on the target subscription; the default and requested custom hostnames served the static artifact and managed Functions health route.
- [ ] Azure SQL free-offer deployment/migration smoke test on the target subscription.
- [x] Production DNS/custom-domain/TLS smoke test for the requested custom hostname.
- [ ] Provider webhook delivery validation.

## Validation ledger

| Date       | Commit             | CI run        | Scope                                    | Result              | Notes                                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------ | ------------- | ---------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-09-29 | `f333d2b` baseline | —             | Starting point                           | inventoried         | No GitHub Actions workflow directory on baseline; Prisma SQL Server and partial Floci/Playwright support already present.                                                                                                                                                                              |
| 2026-09-29 | `78f8c55`          | `36583030143` | CI/Floci baseline                        | pass                | Floci readiness + queue integration, disposable SQL Server/Prisma migrations, contract/lint/typecheck/tests/build and both Playwright suites passed. Evidence artifact retained one day.                                                                                                               |
| 2026-09-29 | `bbea74e`          | `36584779112` | Reference audit + agent rules            | pass                | Full CI passed; all 98 reference Markdown files classified and portable engineering rules added without copying product-specific course/IDE scope.                                                                                                                                                     |
| 2026-09-29 | `ad0e593`          | `36590387016` | Built production Playwright path         | pass                | Full Floci AZ production gate passed with production Playwright executing the built web application and built API path.                                                                                                                                                                                |
| 2026-09-30 | `847edfc`          | `36649402502` | Protected production deployment boundary | pass                | Separate manual production workflow and environment/secret boundary were already committed; full deterministic CI passed on the evidence head. Live Azure deployment remains external-only.                                                                                                            |
| 2026-10-04 | `de4f267`          | —             | Local release-candidate completion gate  | pass                | `npm ci` and exact-source `npm run validate:completion` passed with Terraform/Floci-managed SQL, packaged Floci Functions, static export (214 files), desktop/mobile Playwright (22), queue lifecycle, and 6 HTTP tests. The final documentation commit still requires the same gate before push.      |
| 2026-10-04 | `1bb3898`          | `37211580268` | Latest remote main inspection            | failed before steps | Remote CI failed before validation steps; it is not green evidence. Prior green run `37191252806` on `468d2c4` remains historical evidence.                                                                                                                                                            |
| 2026-10-04 | `f3a83b5`          | —             | Live SWA/domain smoke                    | pass with blockers  | Free SWA, managed Functions `/api/health`, default/custom hostname browser checks, headers, and CORS passed. Azure SQL free-offer provisioning returned an asynchronous provider `InternalServerError`; provider credentials were not supplied. See the dated production-hardening validation receipt. |
| 2026-10-05 | `37c0624`          | —             | Owner-managed payment-plan hardening     | pass locally        | Full Terraform/Floci completion gate passed. Owner-created recruiter pricing persisted in minor units, rendered through billing, and the failed recurring-provider replacement path stayed unavailable without silently selling an older version.                                                      |
