# Engineering continuation — 2026-11-19 18:11 IST (append-only)

Status: OPEN / NOT PRODUCTION-READY. Latest owner instruction allows useful GitHub Actions where secure and feasible, overriding older blanket no-Actions guidance. No source change, test pass or deployed acceptance is implied.

## Git and changed paths
- Profily main start: `98cb440f5aa6017ba58b08ae759fccfc58402551`; end: the commit creating this file. Only this new handoff is touched.
- Follower Gainer master: `6aaab5ffaa914fb8152f6f1a51dd8adc48d129c0`; feature PR #4 previous head `dcf5dc907772b326655cb0d4f09acc48ec70135d`, PR freshly confirmed open and nonmergeable but head SHA not independently reconfirmed. No edits.
- Gatherlane master: `5151e5760b341a4617774013eee94879975bbf0d`. No edits.
- No excluded-repository modifications, force push, merge, deployment, live payment, unsolicited Gmail/social write or production authentication bypass.

## Authority and source review
- Read all three AGENTS.md, Profily 2026-11-17 owner handoff, newest 17:17 handoff, issue #23 and manual research handler; Follower feature README, issue #5 and PR #4; Gatherlane 2026-11-17 Better Auth/PostgreSQL handoff and issue #1.
- Profily manual handler independently confirms non-atomic count-then-create quota and hardcoded `maxCandidates: 10`. Earlier handoff identifies queued-path comparison/policy mismatch. Priority: PostgreSQL tenant/day atomic quota reservation with timezone correctness, Owner-managed candidate/search/token budgets, idempotent draft save, fenced lease/queue replay, uncertain Gmail reconciliation. Do not enable research retries or unattended sends.
- Follower: feature README explicitly supersedes historical stateless/fail-open design. Live Azure Function has no durable publishOnce callback; preserve HTTP 503. Better Auth, tenant-scoped Postgres reservation/outbox and ambiguous provider-write reconciliation precede any authorized live test. Do not merge PR #4 as-is.
- Gatherlane: newer handoff supersedes AV-only/Kubernetes-only history. Official Better Auth server sessions, tenant membership/revocation, unprivileged FORCE RLS, registered Postgres routes, scanned private storage and durable messaging are still missing; preserve production 503.

## Validation and CI by SHA
- Local `node -v`: v22.16.0; `git ls-remote https://github.com/imxade/profily.git HEAD` failed DNS (`Could not resolve host: github.com`). No authenticated local checkout, dependency install or disposable database.
- Profily `98cb440`, Follower feature `dcf5dc9` (previously recorded), Gatherlane `5151e57`: GitHub commit workflow lookup returned zero *PR-filtered first-page* runs; does not establish absence of other Actions. No workflow was triggered. Application tests/typechecks/builds, DB tests, browser E2E, Azure/Terraform and real-provider acceptance: **NOT RUN** for these SHAs.
- Primary Actions quota exhaustion is previously reported, not freshly proven. Secondary identity previously identified as `x0796666-ui`; fresh primary-side collaborator permission query for Profily returned **none**. Secondary private access, actual Actions quota and secure runner availability are not verified; no fork/mirror or secret transfer.
- No executable fix was safely committed because DNS/private checkout and dependency-backed PostgreSQL validation are unavailable; remote-only concurrent tenant-state patches could be unsafe. This is an access/validation blocker, not an absence of justified coding work.

## Exact next validation and release gates
- Profily: `npm run contract && npm run lint && npm run typecheck && npm test && npm run build`; disposable Drizzle PostgreSQL migrations and two-tenant parallel quota race (including timezone rollover and manual/queued equality boundary), failed draft partial commit/replay, duplicate recipient, lease expiry/outbox redelivery, pause/disconnect/suppression, Owner settings fail-closed; real Better Auth Google OAuth/PKCE and separately consented Gmail send, uncertain provider receipt with no duplicate send. Reconcile Azure SQL Terraform with Postgres using reviewed non-destructive plan, tested backup/restore.
- Follower: `npm install && npm install --prefix functions && npm run validate && npm run build:functions`; `terraform -chdir=infra init -backend=false && terraform -chdir=infra validate`; real Better Auth tenant RLS/revocation, concurrent cross-process publishing reservation, provider 429/5xx/timeout ambiguity and manual reconciliation, authorized dry-run Function key/timer and Azure Y1 host storage eligibility. No live social posting until permission and rights checks.
- Gatherlane (Node 24+): `npm ci --ignore-scripts && npm test && npm run test:coverage && npm run check:types && npm run check && npm run check:manifests && NITRO_PRESET=node npm run build && npm run test:runtime && npm run test:e2e && npm run test:db`; real PostgreSQL 001→003 migration/legacy restore, non-superuser FORCE RLS cross-tenant denial, official Better Auth session/CSRF/role revocation, capability token expiry/revoke/races, private scanned file access, message outbox, responsive accessibility.
- Provider/deployment prerequisites remain Google consent/approved QA recipient, AI/search budgets, managed Postgres with backups, reviewed Azure subscription/plan, authorized social-provider identities and scopes, private scanned object storage and approved messaging. Keep issues #23/#5/#1 and PR #4 acceptance gates open.

## Consecutive no-justified-code-change stopping rule
**0 (unchanged).** Genuine actionable code remains and executable access/CI is blocked. This was not a qualifying full no-justified-code-change assessment. Four-run threshold not met; automation should remain active. No-change does not mean production-ready.
