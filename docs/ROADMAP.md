# Product roadmap

Status: current outreach-first rollout roadmap. Completion is evidence-based.

## Stage 0 — product and architecture alignment

- [x] Record the outreach-first direction and keep Profily as the product.
- [x] Define generic Markdown prompt/context, Gmail send-only and proposed Free limits.
- [x] Establish owner settings, no-hardcoded-policy, tenant isolation and no-fallback requirements.
- [ ] Audit existing routes and source so old marketplace modules are not exposed by navigation, SEO or API access.
- [ ] Verify scheduler/queue deployment capability and real cost before recurring automation.

## Stage 1 — connect and configure

- [ ] Verify first-party Google OAuth identity and secure session, without password signup.
- [ ] Implement Gmail send authorization with minimum scope, state/PKCE and encrypted refresh token.
- [ ] Prove disconnect, token replacement and account switching.
- [ ] Implement editable user Markdown/context, preview, versions and unresolved-placeholder validation.
- [ ] Keep system policy separate and protected.
- [ ] Add user timezone, enable/pause and activity views.
- [ ] Keep homepage/navigation outreach-first; hide future modules at UI and API boundaries.

## Stage 2 — safe single-user execution

- [ ] Add bounded query planning, public search, normalization, evidence and tenant-specific relevance.
- [ ] Reuse AI port/AgentOrbit; configure Gemini-backed model through environment/owner settings.
- [ ] Add durable job/checkpoints, quota reservation, send ledger and idempotency.
- [ ] Add recipient deduplication, suppression, individualized draft validation and abuse reporting.
- [ ] Send only through user's Gmail after explicit enablement.
- [ ] Display Gmail accepted/uncertain/failed accurately; no false delivery claim.
- [ ] Prove ambiguous send cannot be retried blindly.

## Stage 3 — scheduled multi-tenant beta

- [ ] Implement one global dispatcher claiming due users in bounded batches; no per-user timers.
- [ ] Use existing supported queue/serverless boundary and validate actual trigger support.
- [ ] Load proposed initial Free settings (two sessions and three sends/day) from owner settings.
- [ ] Add global provider/token/search/send budgets and emergency pause.
- [ ] Add fair queueing, leases, bounded retry/backoff and dead-letter/reconciliation.
- [ ] Add admin view for account email, role/tier, connection status, usage and job health; no mailbox tokens/bodies.
- [ ] Test concurrent job claims and atomic send quota reservation.

## Stage 4 — controlled Free launch

- [ ] Complete applicable Google OAuth verification for gmail.send and validate live callback/consent.
- [ ] Complete privacy, terms, retention/deletion, anti-abuse and legal review.
- [ ] Validate Gmail API using approved test accounts/controlled recipients; never send real cold outreach as a test.
- [ ] Validate Gemini/AgentOrbit provider tier, data-use terms, project quotas and token usage.
- [ ] Validate actual Azure subscription eligibility, queue/Functions support, database limits, cost and deployment.
- [ ] Onboard a small cohort and measure quality, spend, complaints, errors and sender health.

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
