# Agent instructions

## Authority and resume order

Use this order when instructions conflict:

1. The user's latest explicit instruction.
2. `docs/PRODUCTION-COMPLETION-PLAN-2026-09-29.md` for the active implementation checklist and evidence gates.
3. `docs/START-HERE.md` for current repository authority and external-only gates.
4. Current architecture, security, payment, configuration, UX and validation documents.
5. Current source code and the latest GitHub Actions evidence.
6. Historical plans, old handoff prompts and dated receipts only as context. Never restore superseded decisions from them.

Before editing, inspect the current branch/head, affected files, latest CI run and the first incomplete checklist item. Continue the existing implementation; do not restart it or replace working modules for appearance.

## Binding architecture decisions

- Production-free profile is Azure Static Web Apps Free plus the eligible Azure SQL free offer. Do not add paid always-on compute, NAT, queues, storage accounts or worker services to make a test pass.
- Prisma is the application ORM/data access path for Azure SQL / SQL Server.
- Floci AZ is the required Azure-compatible emulator in CI. Emulator evidence is not Azure subscription/deployment evidence.
- Payment intake is Razorpay. Verifier payouts are a separate RazorpayX capability.
- Payment and payout orchestration stay behind application-owned ports. Preserve provider, mode, external IDs, idempotency identities and reconciliation history so a future merchant-of-record intake adapter can replace Razorpay without rewriting domain workflows.
- Dodo is not part of the target architecture. Do not add a fallback provider.
- AgentOrbit is the single current AI gateway. Application-side AI integration uses the Vercel AI SDK behind a provider-neutral application port. Do not add LiteLLM.
- AgentOrbit base URL/model/provider details are adapter configuration. Secrets are deployment secrets and must never be committed, printed, copied into docs, fixtures or test snapshots.
- Azure Static Web Apps managed API work must remain short HTTP request/response work. Long-running Playwright auto-apply cannot be represented as supported in the free-only production profile; keep the worker boundary replaceable and fail visibly when that capability is unavailable.
- Demo mode may exist only as an explicit demo/test mode. Production must never fall back to demo data, mock provider success or a test persona.

## Delivery discipline

- Work in small coherent increments. Each increment contains implementation, focused tests and evidence/doc updates that belong together.
- Do not check a production-plan box before the required validation has actually passed on the relevant commit. Record run IDs/receipts where practical.
- Do not weaken assertions, skip required jobs, convert failures to warnings, or fabricate provider/cloud evidence to get green CI.
- After an affected increment, run the repository contract, lint, typecheck, relevant unit/contract tests, production build and affected Playwright/Floci paths. The full GitHub Actions gate is required before calling an increment validated.
- Keep GitHub Actions artifacts/test evidence at exactly one day retention.
- External gates stay explicit: real Azure deployment, real Google/provider accounts, Razorpay sandbox/live facts, RazorpayX account/egress capability and real AgentOrbit smoke tests are not proven by mocks.

## Failure, security and data rules

- Follow `docs/NO-FALLBACKS.md`. A failed dependency read is not an empty result, and a provider timeout after a financial POST is not permission to retry with a new identity.
- Authorize on server/data boundaries. Hidden buttons are not authorization.
- Verify financial webhooks from the raw body before accepting provider state. Deduplicate and reconcile duplicate, reordered and stale events.
- Use integer minor units and explicit currency for money. Do not use floating-point ledger arithmetic.
- Never commit secrets, personal operator values, OAuth tokens, cookies, private traces, database dumps, Terraform state or production exports.
- Sanitize user-visible/logged errors without disguising a real dependency failure as success.
- Keep environment/deployment endpoints and tunable limits in validated configuration. Do not freeze mutable operator settings at module initialization.
- Preserve financial/audit/replay history through cleanup. Corrections are explicit state transitions or append-only evidence rather than silent history rewrites.

## UX and browser acceptance

- Keep the UI calm, compact and professional. Use consistent page widths, section rhythm, labels, help/error placement, control sizing and one clear primary action per section.
- No provider jargon, internal error codes or implementation details in ordinary user flows unless they are necessary for operator recovery.
- Forms require visible labels, inline recoverable errors, in-flight disablement for side-effecting actions and preserved input where practical.
- Support keyboard navigation, visible focus, semantic landmarks, accessible names/status messages and mobile layouts without horizontal overflow.
- Model loading, genuine empty, error, success, stale-tab, retry, double-click, session-expiry and network-failure states intentionally.
- Playwright should use roles, labels and durable behavior/data effects. Avoid CSS-class, exact-layout and incidental-copy assertions unless the CSS/copy itself is the contract.

## Framework and dependency changes

- This repository uses current Next.js/TypeScript packages that may differ from training-era conventions. When making framework-specific changes, inspect the installed package documentation/types and heed deprecations.
- Prefer maintained standard libraries over bespoke infrastructure, but do not add an orchestration layer merely to future-proof one provider.
- Update lockfiles intentionally and validate with `npm ci`; do not hand-edit dependency resolution metadata.
