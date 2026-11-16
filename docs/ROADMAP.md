# Product roadmap

Status: current outreach-first rollout roadmap. Completion is evidence-based.

## Stage 0 — product and architecture alignment

- [x] Record the outreach-first direction and keep Profily as the product.
- [x] Define generic Markdown prompt/context, Gmail send-only and proposed Free limits.
- [x] Establish owner settings, no-hardcoded-policy, tenant isolation and no-fallback requirements.
- [x] Audit existing routes and source so old marketplace modules are not exposed by navigation, SEO or API access.
- [x] Verify scheduler/queue deployment capability and real cost before recurring automation.

## Stage 1 — connect and configure

- [x] Verify first-party Google OAuth identity and secure session, without password signup.
- [x] Implement Gmail send authorization with minimum scope, state/PKCE and encrypted refresh token.
- [x] Prove disconnect, token replacement and account switching.
- [x] Implement editable user Markdown/context, preview, versions and unresolved-placeholder validation.
- [x] Keep system policy separate and protected.
- [x] Add user timezone, enable/pause and activity views.
- [x] Keep homepage/navigation outreach-first; hide future modules at UI and API boundaries.

## Stage 2 — safe single-user execution

- [x] Add bounded query planning, public search, normalization, evidence and tenant-specific relevance.
- [x] Reuse AI port/AgentOrbit; configure Gemini-backed model through environment/owner settings.
- [x] Add durable job/checkpoints, quota reservation, send ledger and idempotency.
- [x] Add recipient deduplication, suppression, individualized draft validation and abuse reporting.
- [x] Send only through user's Gmail after explicit enablement.
- [x] Display Gmail accepted/uncertain/failed accurately; no false delivery claim.
- [x] Prove ambiguous send cannot be retried blindly.

## Stage 3 — scheduled multi-tenant beta

- [x] Implement one global dispatcher claiming due users in bounded batches; no per-user timers.
- [x] Use existing supported queue/serverless boundary and validate actual trigger support.
- [x] Load proposed initial Free settings (two sessions and three sends/day) from owner settings.
- [x] Add global provider/token/search/send budgets and emergency pause.
- [x] Add fair queueing, leases, bounded retry/backoff and dead-letter/reconciliation.
- [x] Add admin view for account email, role/tier, connection status, usage and job health; no mailbox tokens/bodies.
- [x] Test concurrent job claims and atomic send quota reservation.

## Stage 4 — controlled Free launch

**Historical status note:** the checked items below record prior evidence for the earlier release candidate. They are not a current GO decision. Current-main reconciliation reopened #12, #13 and #20; the PostgreSQL/Terraform mismatch in #23 must be resolved and the exact deployed candidate revalidated before the Free launch is treated as currently accepted.

- [x] Complete applicable Google OAuth verification for gmail.send and validate live callback/consent.
- [x] Complete privacy, terms, retention/deletion, anti-abuse and legal review.
- [x] Validate Gmail API using approved test accounts/controlled recipients; never send real cold outreach as a test.
- [x] Validate Gemini/AgentOrbit provider tier, data-use terms, project quotas and token usage.
- [ ] Reconcile the production database deployment with the accepted PostgreSQL/Drizzle target: Terraform currently still provisions Azure SQL and outputs a SQL Server connection string. Verify the approved managed PostgreSQL service, Functions connectivity, migrations, backup/restore and production health on the exact candidate.
- [x] Onboard a small cohort and measure quality, spend, complaints, errors and sender health.

## Current release-gate reconciliation — 2026-11-04

The earlier M0–M7 receipts remain evidence for their recorded source/deployment revisions. Current-main inspection found unresolved mismatches, so the release command center [#12](https://github.com/imxade/profily/issues/12), M0 documentation/runtime gate [#13](https://github.com/imxade/profily/issues/13), and M7 exact-candidate acceptance [#20](https://github.com/imxade/profily/issues/20) have been reopened. Do not treat the old GO comment as proof that the current main source and Terraform deployment are aligned.

- **#13:** Docker-only parity is not complete. Compose defines PostgreSQL and Floci-AZ dependencies only; CI still installs Node/npm and Playwright on the hosted runner; `flake.nix`, `flake.lock`, `scripts/verify-nix-parity.ts`, and Nix-dependent Terraform/Floci helper scripts remain tracked. Remove Nix and host-tool dependencies, then prove one Docker-based local/CI app runner with the same services, versions, commands and health checks.
- **#23:** application DB source and local Compose use PostgreSQL/Drizzle; Terraform still creates Azure SQL and a SQL Server connection string. This is an open deployment blocker. Preserve any existing authoritative data until an Owner-approved migration/cutover.
- **#20:** repeat exact-deployment API health and physical browser acceptance only after #13/#23 are reconciled. Record source, web/API deployment, database and migration revisions together.
- **#22 / payment ADR (2026-11-17):** Dodo is the sole permitted future payment intake/refund provider, with **no payout or marketplace disbursement ever implied**. Initial Free outreach has no public billing. Dodo is not yet implemented, merchant-approved or TEST-validated. Historical Razorpay/RazorpayX source must not be active; the active Functions registry has been narrowed to exclude its legacy HTTP handlers. Dodo's official India docs list ₹1.00 minimum for UPI Collect and RuPay credit/debit; the future manual India test should start at ₹1.00 via UPI Collect only if available in the approved merchant's TEST checkout. The general card $0.50 floor is not a verified INR minimum for every card scheme. Never use ₹0.01. See #22 and `docs/PRODUCTION-READINESS.md`.

See [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md) for the source-backed snapshot. The API is Azure Functions through the Static Web Apps managed API route; no API Container App/ingress/target port/health probe exists in current Terraform, so 7071-versus-8080 is not an actionable API container-port mismatch. A live `/api/health` request still requires fresh deployment evidence.

## Stage 5 — progressive expansion

- [ ] Extend outreach templates for other legitimate task objectives after first workflow is reliable.
- [ ] Add new automation workflows behind owner feature flags and separate safety policies.
- [ ] Reintroduce candidate, recruiter, verification and job-automation experiences only after staged UX, authorization, privacy, operations and public-positioning review.
- [ ] Consider internal future Pro entitlements when demand/unit economics justify it. No public price/paid messaging until explicitly approved.

## Scale gates

One million registered accounts is not tested million-active-user capacity. Produce a workload model for DAU, sessions, searches, tokens, queue throughput, SQL transactions, provider limits, sends and cost. Load-test actual boundaries before increasing throughput. Do not add Redis, sharding, microservices or always-on compute before measurement identifies a bottleneck.

## Implementation references and mandatory evidence gate

Use [imxade/mailer](https://github.com/imxade/mailer) as the detailed reference for Gmail API client patterns, staged research, strict structured output, recipient/source evidence, SSRF-safe fetching and send-state modeling. See [OUTREACH-AUTOMATION.md](OUTREACH-AUTOMATION.md#implementation-reference-agentorbit-mailer) for pinned source links and the non-copy list. Mailer is not the authority for Profily scopes, identity, persistence, quotas, schedule or public product scope.

Execution is tracked in [IMPLEMENTATION-ISSUES.md](IMPLEMENTATION-ISSUES.md). Issues run in dependency order; each is a complete milestone-sized unit with its own acceptance criteria. Only automated CI may use synthetic accounts, dummy databases and fake providers. Local/manual and deployed validation use real authorized accounts and integrations; production acceptance is against the actual production deployment. Physical Chrome/Chromium evidence must be labeled by environment and cannot be promoted from CI mocks to production proof. See [VALIDATION-STRATEGY.md](VALIDATION-STRATEGY.md).

## Shared UI design gate

All web UI stages must follow [UI-DESIGN-SYSTEM.md](UI-DESIGN-SYSTEM.md): exact shared Course Platform CSS file, Tailwind v4 + DaisyUI v5 only, the full six-theme set, consistent page shell/forms/actions/status patterns, responsive accessibility, and physical Chrome/Chromium review across all themes. Include this gate in M1 public-surface work and every later configuration/activity/admin screen; visual consistency is not a one-page-only task.

## Cross-cutting mandatory implementation gates

Every milestone inherits Better Auth as the only authentication/session authority, browser-account-based authorized Google/provider-console setup, the absolute no-fallback invariant, and the validation split in [VALIDATION-STRATEGY.md](VALIDATION-STRATEGY.md): dummy data/fake providers only in CI; production validation on the actual production deployment with real integrations and authorized accounts. Vite+ is the standard toolchain replacing Biome and overlapping tools as documented in [VITE-PLUS-TOOLCHAIN.md](VITE-PLUS-TOOLCHAIN.md).

## Post-release usage tutorials and showcase videos

After the real production user journey is accepted in #20, produce the two video deliverables tracked by [#21 — Profily tutorial videos](https://github.com/imxade/profily/issues/21): a focused cold-email/outreach quickstart and a broader application walkthrough. The videos show actual browser actions, Better Auth Google sign-in, separate Gmail send authorization, context/prompt setup, explicit run/send action, real activity states and the Gmail Sent mailbox. Use subtitle-led, human-paced capture based on [Course Platform #46](https://github.com/imxade/course-platform/issues/46), with synchronized WebVTT and full human review of each final MP4. Real QA sends require explicit authorization and an owned/controlled recipient; never contact cold recipients for the video.
