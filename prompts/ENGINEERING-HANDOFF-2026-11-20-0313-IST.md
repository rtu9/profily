# Engineering owner checkpoint — 2026-11-20 03:13 IST (append-only)

Status: OPEN / NOT PRODUCTION READY. This is an evidence-only checkpoint, not an application implementation or validation pass. Latest explicit owner instructions take precedence over historical stateless/fail-open instructions.

## Starting Git state and scope
- Profily main: c5f949d234d0227bfae65809380227f086757497 (starting SHA; this file's creation advances main; see commit history for resulting SHA).
- Follower Gainer master: 6aaab5ffaa914fb8152f6f1a51dd8adc48d129c0; PR #4 feature head: dcf5dc907772b326655cb0d4f09acc48ec70135d, open and nonmergeable.
- Gatherlane master: 5151e5760b341a4617774013eee94879975bbf0d.
- Re-read repository AGENTS.md, specified November 17 handoffs, issue #23/#5/#1, Follower feature README/PR #4 and current source. Never touch lumenwild or projects_idea.

## Findings and work remaining
- Profily: getTodayResearchSessionsCount and manual/queued/scheduled call sites still require a shared transactional tenant-day reservation and idempotency model; queued startedAt-null accounting makes a comparison-only patch unsafe. Owner-controlled research budgets, draft replay fencing, worker lease fencing and uncertain Gmail dispatch reconciliation remain open. Research retry and unattended sending remain disabled.
- Follower Gainer: Better Auth, tenant-bound durable PostgreSQL reservations and uncertain provider-write reconciliation are still required before any live social posting. Preserve the open PR and keep live mode disabled.
- Gatherlane: src/api.ts still creates an in-memory GatherlaneStore and advertises demo/nonpersistent health. Better Auth server session verification, unprivileged PostgreSQL FORCE RLS, capability revocation, private scanned storage and durable messaging remain open; preserve production fail-closed 503.

## Validation by SHA
- GitHub connector authenticated reads succeeded. Local `git ls-remote https://github.com/imxade/profily.git HEAD` failed: Could not resolve host github.com. Node v22.16.0, below Gatherlane Node 24+ requirement. No authenticated checkout or dependencies. No source/config/migration/test changes; no fixes applied.
- Local lint/typecheck/build/unit/integration/contract/security/E2E, disposable PostgreSQL migration/concurrency/restore, browser, Floci, Terraform plan, Azure and real provider tests: NOT RUN for all starting SHAs. No CI triggered or claimed passed.
- Prior CI evidence only: Profily Docker+Floci AZ runs 44590867154 (b2d2c690) and 44581280360 (170a198) failed, with missing step/log diagnostics. Follower master runs 44394131108 and 44394131106 were Dependabot-only, not application tests. Gatherlane application CI not verified. Primary quota and secondary identity/permissions/quota/secure runner eligibility not established in this run; no private fork/mirror.
- Exact remaining acceptance: Profily cross-tenant quota races, manual vs queued simultaneous reservations, DST/timezone boundaries, duplicate idempotency keys, lease expiry, paused/disconnected identity, uncertain Gmail acceptance and consent revocation; Follower Better Auth tenant spoofing, replay/429/timeout/ambiguous provider writes, Azure timer dry-run and provider-authorized E2E; Gatherlane two-tenant FORCE RLS denial under unprivileged app role, session revocation, capability expiry/revocation, malware scan and private object download, durable message replay, PostgreSQL restore and browser E2E. Execute repo lockfile-based contract/lint/typecheck/test/build commands and safe Terraform plan before release.
- External gates: Google OAuth/Gmail approval, approved QA recipients, AI/search credentials, managed PostgreSQL with tested restore, Azure plan/networking, provider-authorized social accounts, private storage/scanner, written Dodo merchant approval and TEST-only offer acceptance. No production deployment, payment, outreach, social posting or authentication bypass authorized.
- Implementation deferred because local authenticated checkout, dependency execution and PostgreSQL test runtime were unavailable; remote-only edits to identity/transaction boundaries risk untested tenant regressions. No merge, force push, deployment, external writes or excluded-repository modifications.
- Consecutive qualifying full-review no-justified-code-change counter: 0 (unchanged). Outstanding actionable work plus executable-access blocker disqualifies this checkpoint; four-run stopping rule not reached.
