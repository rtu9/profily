# Engineering owner checkpoint — 2026-11-20 23:15 IST (append-only)

Status: OPEN / NOT PRODUCTION READY. This checkpoint adds no application code or verified test receipt. It must not be interpreted as completion.

## Source baseline and authority
- Profily main start: `6a1acb01710505155d5fff0b6eaf6f81de4ba470`; end: the commit creating this file. Current main verified via authenticated GitHub commit search before write.
- Follower Gainer master start/end: `6aaab5ffaa914fb8152f6f1a51dd8adc48d129c0`. PR #4 feature head last verified `15a1430b5f2065771dcfec59960431d385e26f35`, PR #6 migration head last verified `6f63594693e50a8a1a643af609d394d0519884d2`; branch heads not independently refreshed in this run.
- Gatherlane master start/end: `6bac678478e458635e5f9fba72bf0504ca4311a1`.
- Read all three AGENTS.md, Profily 2026-11-17 owner continuation and issue #23, Follower Gainer README and issue #5, Gatherlane 2026-11-17 Better Auth/Postgres handoff and issue #1, prior 22:15 checkpoint, and Profily source-language contract. Current explicit TypeScript-only/Better Auth/tenant-safe durable PostgreSQL directions override historical JS, no-database, AV-only and fail-open directions.

## Changes, validation and CI
- Files touched: this dated handoff only; no executable source/config/migrations/tests changed. No fixes applied.
- Local `git ls-remote https://github.com/imxade/profily.git HEAD`: **BLOCKED** (DNS: Could not resolve host github.com). Local Node `v22.16.0`, below Gatherlane minimum 24.11. No authenticated local checkout or dependency-backed tests.
- Compiler/typecheck, lint, builds, unit/integration/contract, real disposable PostgreSQL concurrent/restore tests, Floci, browser E2E, security scans and deployment checks: **NOT RUN** on current SHAs. No workflow launched; primary Actions quota not independently reverified, secondary identity/permissions/quota/private mirror eligibility not established, so no private mirror/source transfer.
- Previously reported Profily Docker/Floci failed workflow https://github.com/imxade/profily/actions/runs/44722291528 tested `5449bce`; Follower Gainer validation failed https://github.com/imxade/follower-gainer/actions/runs/44699981811 tested `6f63594`. Root causes remain unavailable. Neither failure is a test result for current Profily main.
- Prior tracked inventory (not freshly re-enumerated): Profily zero prohibited JS, Follower Gainer master 20 JS, PR #4 and PR #6 zero, Gatherlane zero. Profily contract source confirms .js/.jsx/.mjs/.cjs prohibition; migration and strict checks remain unverified elsewhere.

## Priority work and exact remaining gates
1. Profily: transactional tenant-local-day research quota reservation shared across manual/dispatcher/worker, Owner-managed research/candidate budgets, crash-safe draft idempotency, uncertain Gmail-send reconciliation. Test concurrent same/different tenants, DST/midnight, rollback, lease expiry/redelivery, recipient suppression/dedup, consent/session revocation, CSRF and provider timeouts; run strict tsc/lint/build/contracts/Floci/Playwright. PostgreSQL vs historical Azure SQL Terraform mismatch requires nondestructive plan, backups and explicit cloud acceptance.
2. Follower Gainer: test PR #6 strict TS migration on Node 24 and preserve PR #4's unmerged 503/no-live-post safety; implement official Better Auth, tenant-safe Postgres unique publish reservations/outbox, uncertain provider reconciliation and restart/parallel tenant tests. Validate Azure subscription, timer/host storage, actual authorized social scopes and controlled private deployment separately.
3. Gatherlane: official Better Auth verified session and role revocation, unprivileged FORCE RLS routes, capability replay/revoke tests, private MIME-scanned storage and durable opt-in messaging. Run fresh/legacy PostgreSQL migrations, two-tenant denial, rollback/restore, Node 24 Nitro HTTP, CSRF/Origin, Playwright mobile and security acceptance before removing production 503.
- External OAuth/provider consent, cloud permissions, credentials, private production infrastructure, backup/restore and authorized browser E2E remain OPEN. No live payments, unsolicited sends, social posts, deployment, merge, force push, bypass, secret transfer or excluded repository changes.

## No-justified-code-change stopping rule
Counter: **0 unchanged**. This was access-constrained and left actionable code work; it is not a qualifying full executable no-change review. Four-review stop threshold not met.
