# Engineering owner checkpoint — 2026-11-20 11:12 IST (append-only)

Status: **OPEN / NOT PRODUCTION VERIFIED**. This checkpoint preserves all previous handoffs and does not grant deployment or external acceptance.

## Source state (fresh primary-account connector reads)
- Profily main starting SHA: `c767eed5617b5e61808b549610c8ed6a20da018e`; ending SHA: this handoff commit if successfully created. Recent substantive SHA `8f7e9d5da6c9aeb2e53929043f361d3740b48549` (scheduled research lease fencing and shared quota parsing) is not equivalent to atomic manual/queued quota reservation.
- Follower Gainer master starting/ending SHA: `6aaab5ffaa914fb8152f6f1a51dd8adc48d129c0`; PR #4 branch current SHA not independently resolved in this checkpoint (earlier workspace evidence suggests `15a1430`; do not claim it current).
- Gatherlane master starting/ending SHA: `6bac678478e458635e5f9fba72bf0504ca4311a1`; recent changes include PostgreSQL initialization/isolation test fixes.
- Read AGENTS.md, specified November 17 handoffs and issues #23/#5/#1, feature README and current Profily manual outreach handler. Latest explicit user policy supersedes historical no-database, AV-only, fail-open and no-Actions requirements where contradictory. No changes to excluded repositories.

## Fresh engineering finding
`apps/api/src/functions/outreach-research.ts` still performs `getTodayResearchSessionsCount` and `createRun` as separate operations, permitting parallel POSTs to exceed Owner daily limits; its pipeline still passes `maxCandidates: 10` rather than an Owner-managed setting. Research retry remains correctly disabled with 503 until durable replay and lease fencing. The correct fix is a single PostgreSQL transaction reserving tenant-local-day quota across manual/queued/scheduled entrypoints, including queued null-start accounting, with concurrency/DST tests and rollback semantics. Do not implement a partial counter check or change a hardcoded value without an authoritative settings contract.

## Tests and CI (this execution)
- Source readback via authenticated GitHub connector: PASS for specified files; no application code edited.
- Local build, lint, typecheck, unit/integration/contract tests, PostgreSQL concurrency/restore, Floci, browser E2E and provider tests: **NOT RUN** (no authenticated local checkout in this execution).
- Profily old workflow https://github.com/imxade/profily/actions/runs/44590867154 at source `b2d2c690`: **FAIL**, job `135796192738` concluded failure; step details absent and job log retrieval failed, so root cause **UNKNOWN**. Profily substantive SHA `8f7e9d5` PR-triggered workflow lookup returned zero; push CI not enumerated; **NOT VERIFIED**.
- No new Actions run dispatched; secondary-account private repository permission/quota/runner eligibility not verified, so no mirror attempted. Previous workspace test claims are not reproduced evidence.
- This documentation-only checkpoint has no tested application SHA. No code fix or deploy occurred.

## Outstanding acceptance / priorities
1. Profily: transactional research reservations with two parallel requests at limit, local-midnight/DST and queued-null-start tests; Owner candidate budget configuration; durable draft replay and Gmail uncertain-send reconciliation; OAuth/gmail.send scoped end-to-end tests; reconcile PostgreSQL/Supabase deployment with existing Azure SQL state without destructive apply; diagnose CI logs. Keep unattended sending, payment and legacy routes disabled.
2. Follower Gainer: reconcile PR #4 head with master, official Better Auth, tenant-scoped PostgreSQL publishing reservation/outbox and ambiguous-provider reconciliation; tests for two tenants, 429, timeout, duplicate retry, crash-after-provider-write, token revocation; Azure timer/hosting/provider eligibility and private CI acceptance. Keep live posting off and PR open.
3. Gatherlane: official Better Auth server session and CSRF/revocation tests, unprivileged FORCE RLS production routes, private content-sniffed AV-scanned storage, durable delivery and restore; Node 24+ tests, browser E2E, cluster/Flux/CNPG and provider acceptance. Keep production HTTP 503.

No force push, merge, live payment, unsolicited outreach/post, deployment, auth bypass, public mirror, secrets transfer or excluded-repository modifications.

**Consecutive qualifying full outstanding-work reviews without justified code change: 0 (unchanged).** Significant actionable code and executable validation work remain; this run cannot qualify for a no-change increment. The four-review stopping threshold has not been reached.
