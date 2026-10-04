# Agent instructions

## Authority and resume order

Use this order when instructions conflict:

1. The user's latest explicit instruction.
2. This `AGENTS.md` for repository-wide agent behavior and fixed architecture decisions.
3. `docs/PRODUCTION-COMPLETION-PLAN-2026-09-29.md` for the active implementation checklist and evidence gates.
4. `docs/ADR-2026-10-03-DATABASE-ACCESS-KYSELY.md` for the database-access decision.
5. `docs/LOCAL-PRODUCTION-HANDOFF.md` for live-cloud/provider work that requires local credentials or browser access.
6. `UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md` for the repository-wide zero-fallback engineering operating standard. Project-specific rules in this file, the completion plan, and accepted ADRs take precedence where the universal playbook is more generic or conflicts with an explicit project constraint.
7. `docs/START-HERE.md`, current architecture/security/payment/configuration/UX/validation docs, current source, and latest GitHub Actions evidence.
8. Historical plans, old handoff prompts and dated receipts only as context. Never restore superseded decisions from them.

Before editing, inspect the current `main` head, affected files, latest CI run, and the first incomplete checklist item. Continue the existing implementation; do not restart it or replace working modules for appearance.

## Branch discipline

- `main` is the active development and release-candidate branch. All new implementation, cleanup, validation receipts, and production-readiness work go there unless the user explicitly changes this rule.
- `production/razorpay-floci-hardening` is retained as a historical checkpoint. Do not continue normal development on it and do not rewrite or force-update it.
- Preserve exact validated historical commits. Promote or merge only after understanding the diff; never discard newer work.
- Before any write, fetch the latest remote head and avoid overwriting concurrent changes.

## Binding architecture decisions

- Production-free profile is Azure Static Web Apps Free plus the eligible Azure SQL free offer. Do not add paid always-on compute, NAT, queues, storage accounts, or worker services merely to make validation pass.
- Kysely is the target application database/query layer for Azure SQL / SQL Server. `docs/ADR-2026-10-03-DATABASE-ACCESS-KYSELY.md` supersedes older Prisma-only instructions. Remove Prisma completely after the migration is validated; do not keep Prisma as a runtime, migration, or fallback path.
- Prefer Kysely's stable MSSQL dialect for this repository. Do not introduce Drizzle in parallel. Reconsider Drizzle only after its MSSQL support is stable and a concrete requirement justifies another migration.
- Floci AZ is the single Azure-centered local/CI integration surface. Do not run a separate standalone MSSQL service, Azurite, ad-hoc API dev server, or Next.js dev server for production-path validation.
- Floci AZ must provide the Azure SQL data plane and Azure Functions runtime used by integration/E2E tests. Configure its managed SQL data plane explicitly; never use mocked Functions mode for production-path validation.
- The web artifact under test must be the built static export shaped for Azure Static Web Apps. Do not use `next dev` as production evidence. If a local static-file/SWA shell is needed, it must serve the built export and route API calls to the Floci-hosted Functions path, not bypass the serverless boundary.
- Emulator evidence is not live Azure subscription/deployment evidence. Keep the boundary explicit.
- Payment intake is Razorpay. Verifier payouts are an independent RazorpayX capability.
- Payment and payout orchestration stay behind application-owned ports. Preserve provider, mode, external IDs, idempotency identities, and reconciliation history so adapters can be replaced without rewriting domain workflows.
- Dodo is not part of the target architecture. Remove active Dodo code/config/UI/dependencies and never add a fallback provider. Historical migration/evidence text may remain only when clearly historical.
- AgentOrbit is the current AI gateway through an OpenAI-compatible application abstraction. Keep provider/model/base URL configuration behind an application-owned AI port. Do not add LiteLLM.
- AI, payment, payout, database, and cloud configuration required in production must fail closed with explicit actionable errors. Never substitute dummy data, demo data, synthetic success, or a legacy provider.
- Azure Static Web Apps managed API work must remain bounded HTTP request/response work. If browser automation cannot truthfully execute inside the free-only SWA profile, keep that capability behind a replaceable boundary and fail visibly rather than silently introducing paid compute.
- Test fixtures may exist only behind explicit test entry points. Production must never fall back to demo/mock/test behavior.

## Floci AZ validation contract

- CI and local production-path validation use Floci AZ as one coherent Azure emulation stack.
- Start Floci AZ with Docker socket access because its Functions runtime and managed Azure SQL data plane launch real Docker-backed runtimes.
- Explicitly enable/accept the Floci Azure SQL managed data plane and discover the connection endpoint from Floci; do not start or address a separate SQL Server container from repository CI.
- Deploy the built Azure Functions package into Floci AZ and invoke the application through Floci's Functions endpoint. Do not call handler functions directly as production-path evidence.
- Exercise the built static web output through an SWA-shaped/static-host path with API traffic crossing the Floci Functions boundary. No `next dev`, no source-level API bridge, and no synthetic Floci Functions mode for the production E2E gate.
- Queue/storage integration, when needed, also targets the same Floci AZ instance.
- Deterministic unit tests may use isolated fakes, but those fakes must not activate in the production runtime path.
- GitHub Actions evidence artifacts/log bundles uploaded by repository workflows retain exactly one day.

## Delivery discipline

- Work in small coherent increments. Each increment contains implementation, focused tests, and evidence/doc updates that belong together.
- With CI minutes constrained, never push before local completion validation passes on the exact commit. Run `npm run validate:completion` from this workspace and inspect its complete result before using `git push`; a remote CI run is post-push evidence, not a substitute for this local gate.
- Do not check a production-plan box before the required validation has actually passed on the relevant commit. Record run IDs/receipts where practical.
- Do not weaken assertions, skip required jobs, convert failures to warnings, or fabricate provider/cloud evidence to get green CI.
- After an affected increment, run the repository contract, lint, typecheck, relevant unit/contract tests, production build, and affected Playwright/Floci paths. The full GitHub Actions gate is required before calling an increment validated.
- Remove legacy, dead, redundant, dummy, placeholder, sample, debug-only, silent-fallback, and provider-fallback production behavior as dependencies permit. Preserve historical/audit data and migration safety.
- Keep deterministic fixtures/mocks only in explicit test-only paths and never let environment ambiguity activate them.
- External gates stay explicit: real Azure deployment, real Google/provider accounts, Razorpay sandbox/live facts, RazorpayX account/egress capability, and real AgentOrbit smoke tests are not proven by Floci or mocks.

## Failure, security and data rules

- Follow `docs/NO-FALLBACKS.md`. A failed dependency read is not an empty result, and a provider timeout after a financial POST is not permission to retry with a new identity.
- Authorize on server/data boundaries. Hidden buttons are not authorization.
- Verify financial webhooks from the raw body before accepting provider state. Deduplicate and reconcile duplicate, reordered, stale, and ambiguous events.
- Use integer minor units and explicit currency for money. Do not use floating-point ledger arithmetic.
- Never commit secrets, personal operator values, OAuth tokens, cookies, private traces, database dumps, Terraform state, or production exports.
- Sanitize user-visible/logged errors without disguising a real dependency failure as success.
- Keep environment/deployment endpoints and tunable limits in validated configuration. Do not freeze mutable operator settings at module initialization.
- Preserve financial/audit/replay history through cleanup. Corrections are explicit state transitions or append-only evidence rather than silent history rewrites.
- Production migrations must be reviewable, deterministic, Azure SQL compatible, and non-destructive to historical attribution. Do not use destructive schema push/sync as a production migration strategy.

## UX and browser acceptance

- Keep the UI calm, compact, professional, and accessible. Use consistent page widths, section rhythm, labels, help/error placement, control sizing, and one clear primary action per section.
- No provider jargon, internal error codes, or implementation details in ordinary user flows unless needed for operator recovery.
- Forms require visible labels, inline recoverable errors, in-flight disablement for side-effecting actions, and preserved input where practical.
- Support keyboard navigation, visible focus, semantic landmarks, accessible names/status messages, and mobile layouts without horizontal overflow.
- Model loading, genuine empty, error, success, stale-tab, retry, double-click, session-expiry, and network-failure states intentionally.
- Playwright should use roles, labels, and durable behavior/data effects. Avoid CSS-class, exact-layout, and incidental-copy assertions unless the CSS/copy itself is the contract.
- Production-path Playwright must not inject an API bridge or directly manipulate application internals as a substitute for the deployed HTTP boundary.

## Documentation and handoff

- Keep `docs/PRODUCTION-COMPLETION-PLAN-2026-09-29.md` as the evidence-backed checklist. Update it only after validation.
- Keep `docs/LOCAL-PRODUCTION-HANDOFF.md` current with work requiring logged-in browser/CLI credentials, real Azure resources, real provider credentials, DNS, or live webhooks.
- At repository freeze, leave a concise handoff prompt that points the local agent to the authoritative Markdown files and exact current `main` commit/CI run instead of duplicating the checklists.
- Clearly distinguish deterministic Floci/CI evidence from live Azure/provider evidence.

## Framework and dependency changes

- This repository uses current Next.js/TypeScript packages that may differ from training-era conventions. Inspect installed package documentation/types and heed deprecations.
- Prefer maintained standard libraries over bespoke infrastructure, but do not add an orchestration layer merely to future-proof one provider.
- Update lockfiles intentionally and validate with `npm ci`; do not hand-edit dependency resolution metadata.
