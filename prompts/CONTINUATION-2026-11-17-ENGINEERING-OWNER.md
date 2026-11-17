# Engineering owner continuation — 2026-11-17 (append-only handoff)

Status: **OPEN / NOT PRODUCTION-READY**. This document supplements, and does not erase, `prompts/CONTINUATION-2026-11-17.md`, earlier ADRs, issue #12, or the historical launch plans. The latest explicit owner instruction governs. Initial release is **Free, tenant-scoped, Google/Better Auth + separately consented gmail.send outreach**; old hiring, payouts and verification marketplace features remain deferred. Dodo is **future merchant-approved customer intake only**, with no live payment authorization.

## Current source changes on main (2026-11-17)

The former /internal/outreach/worker/process-next 503 stub now executes the actual configured search+AI research pipeline, validates tenant-scoped prompt/connection/suppressions, and persists draft candidates. It **does not automatically send**; the reviewed-send HTTP path continues to require a deliberate user action. This is a deliberate safety boundary while provider and opt-in acceptance is unresolved.

- Commits `7e709bb`, `5378f09`, `ada3dca`, `ea99d78`: worker lease contention now releases unfinished queue items rather than acknowledging them, fences checkpoints and completion on an unexpired SQL lease, binds tenant identity on claim, and adds test cases for duplicates, paused work, lost leases and mismatches.
- Commits `f5411de`, `e6ae537`: real queue consumer runs tenant research/draft generation and parses the explicitly authorized Gmail send scope correctly; no dummy runtime providers.
- Commits `42bc9db`, `995c281`, `9108911`: dispatcher requeues stale durable SQL outbox runs, before new per-tenant scheduling; unfinished queued/running jobs block duplicate tenant schedule selection. Recovery remains at-least-once and assumes receiver idempotency.
- Commits `fb2864e`, `08a1248`: under the tenant advisory quota lock, prior accepted/uncertain/sending attempts to the same normalized recipient prevent a second draft from dispatching concurrently; safe 409 rather than a repeated send.

All above commits were made through GitHub's authenticated Contents API directly on the latest `main` path and returned commit SHAs. They are **not** a claim of a passed local build. The current environment has read/write GitHub connector access, but no authenticated local clone or available dependency/network-backed runtime to exercise Node, PostgreSQL or Azure Functions tests. No GitHub Actions were triggered (quota exhausted). Source inspection is not a substitute for `npm run contract && npm run lint && npm run typecheck && npm test && npm run build`, a disposable PostgreSQL migration test, Floci queue/Function tests, or a visible browser pass. Do not deploy from this untested commit.

## Next coding work, in priority order

1. Run the full focused test/typecheck/build chain on a fresh checkout with dependencies and a **disposable isolated PostgreSQL**; fix any compile/test failures introduced by the worker, SQL CTE and tests. Verify queue-name and Function route parity and migrations. Implement **atomic tenant-scoped enqueue/claim under concurrent dispatcher ticks**, deterministic outbox replay, lease renewals while provider research runs, and an atomic/idempotent saved-draft boundary before enabling unattended workers.
2. Audit `saveResearchResults` partial commits, resume/reconciliation, tenant id constraints, suppression and daily quota atomicity. Add actual PostgreSQL tests for duplicate-recipient reservation, outbox crash recovery, concurrent consumers, pause/disconnect, expired lease, and malformed queue payload. The worker currently produces drafts only; no automatic Gmail sends or inbox-delivery claims.
3. Consolidate mutable Owner settings (daily limits, candidate/search/query budgets, retry, retention and cadence), remove remaining source-coded mutable fallbacks, and validate missing/inconsistent config fail closed. Verify Better Auth Google-sub linkage and separate Gmail grant with physical-browser consent flows.
4. Complete Dodo future intake boundary only against an Owner-approved, genuinely merchant-accepted digital offer: test/live segregated hosted checkout, raw-byte signed webhooks, replay-safe ledger, amount/currency/product/customer reconciliation, uncertain/refund states. Do not present checkout publicly or initiate live payment; inspect/revoke obsolete sandbox key only with authorized Dodo access.
5. Reconcile Neon PostgreSQL/Drizzle migrations with Terraform Azure services and Floci mismatch (SQL Server DSN, queue-provisioning limitation), schedule Functions/timer and optional zero-scale worker. Never alter existing production site or authoritative data without reviewed backup, Terraform plan and reversible cutover. Cloudflare vinext is an evaluation, **not** a completed Next.js migration; Eve is not warranted in launch worker without durable/security/runtime verification.

## External and release gates (remain open)

- Current Azure production site is an older build; a healthy HTTP route is not evidence of deployment of this SHA. Verify actual source/version, DB target, Terraform state/plan, rollback and backups before a reviewed cutover.
- Google OAuth branding/client/origin/redirect, gmail.send scope compliance and Google consent/verification, approved controlled QA identity and recipient; no unrelated people contacted.
- Real Tavily/search, AI gateway and Gmail provider limits; Browserless India region only if explicitly verified, otherwise report actual region and use authorized local browser.
- Automated test receipts, 6-theme responsive UI, physical browser onboarding/preview/pause/send/activity; no claims of inbox delivery. Test failure/retries/outbox/concurrent requests and tenant isolation/security.
- Dodo offer, merchant approval, TEST webhook/payment/refund/replay and LIVE-owner approval are not available/verified. Historical finance and deferred verification issues stay open.
- Background checks remain future authorized checker + badge, **not a checker marketplace**. Deferred K3s/Flux/CloudNativePG/related operators are future options, not a prerequisite for serverless release.

## Precise handoff action

Start from fresh `main`, read AGENTS.md, current ADRs and issue #12/#20/#22/#23/#27, inspect diff since `dbd97e0` and any newer remote work, validate before further code or deployment, and append a dated note here or a new dated handoff rather than rewriting accepted history. Maintain an explicit list of outstanding coding, provider and deployed acceptance gates. No production access/secrets or CI-based verification are implied by this document.
