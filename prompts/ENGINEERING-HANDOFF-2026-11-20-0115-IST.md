# Engineering continuation — 2026-11-20 01:15 IST (append-only)

Status: OPEN / NOT PRODUCTION READY. This is an access-limited diagnostic checkpoint, **not** an application-code change or validation receipt. Latest owner instructions supersede historical no-database/AV-only/no-Actions guidance; existing provider and release gates remain closed.

## Starting and ending source revisions

- Profily main: start `b2d2c690c1ab01f50c10d0eb338e435e7a82f909`; end is the commit introducing this document (no application changes).
- Follower Gainer master: start/end `6aaab5ffaa914fb8152f6f1a51dd8adc48d129c0`; PR #4 feature head: start/end `dcf5dc907772b326655cb0d4f09acc48ec70135d` (open, nonmergeable).
- Gatherlane master: start/end `5151e5760b341a4617774013eee94879975bbf0d`.
- Touched: this new handoff only. No source/config/migrations/tests changed; no fixes applied.

## Fresh CI evidence (important correction)

- GitHub Actions repository-wide listing, not the PR-only commit lookup, shows **Profily CI run 44590867154** on the current starting SHA `b2d2c690`, created 2026-11-19 18:43:46 UTC, completed **failure**. Its **Docker + Floci AZ production gate** job `135796192738` failed; jobs API returned an empty steps array. Root cause **not diagnosed**. https://github.com/imxade/profily/actions/runs/44590867154
- The preceding Profily push CI run **44581280360** on `170a198`, created 2026-11-19 17:49:26 UTC, also failed the same gate, job `135762272099`, with empty steps. https://github.com/imxade/profily/actions/runs/44581280360
- Prior run 44518022441 on `98cb440` also failed; earlier log download returned 404 BlobNotFound. Do not describe any of these as passed or infer a root cause from absent logs.
- Follower Gainer latest two successful runs on `6aaab5f` were Dependabot-only, not application CI. PR #4 earlier CI failed and has no verified current build. Gatherlane Actions listing returned zero runs. No new workflows dispatched or rerun. Primary quota is not confirmed; secondary private permissions/quota/runner eligibility are not confirmed, so no fork or mirror.

## Current source and unresolved implementation

- Profily `apps/api/src/functions/outreach-research.ts` still checks daily research usage separately from `createRun(..., 'planning')`, with `maxCandidates: 10`; queued work is excluded from the count until `startedAt` is set. Implement atomic PostgreSQL tenant/day reservation with unique idempotency key, queue-claim accounting, timezone/DST boundary, owner budgets, and concurrency tests. Preserve draft-only worker, disabled research retries and no unattended Gmail sends. Durable save/replay, lease fencing and Gmail uncertain-send reconciliation remain required.
- Follower Gainer feature README explicitly marks historical stateless, LLM fail-open and database-free behavior superseded. Implement official Better Auth, tenant-scoped durable PostgreSQL publish reservation/outbox and uncertain-write reconciliation before any live adapter; PR #4 stays unmerged. Preserve live 503, no unsolicited social posting.
- Gatherlane `src/api.ts` still instantiates `GatherlaneStore` for demo routes. Official Better Auth session middleware, unprivileged FORCE RLS PostgreSQL production routes, private scanned storage, durable messaging and browser/provider acceptance remain required. Keep production 503.

## Validation and blockers

- Authenticated GitHub repository, branch, issue, PR, instructions, handoff, source and Actions API reads succeeded. Local `git ls-remote https://github.com/imxade/profily.git HEAD` failed: `Could not resolve host: github.com`. No authenticated checkout or npm dependencies are available. No local app lint/typecheck/unit/integration/contract/build, disposable PostgreSQL migration/concurrency/restore, Floci/Azure, Terraform plan, browser E2E, security or provider tests were run. Tested application SHA: **none**. CI status on source SHA `b2d2c690`: **failed, cause unverified**. No claim of verification.
- Exact next tests: Profily `npm run contract && npm run lint && npm run typecheck && npm test && npm run build` plus concurrent manual/scheduled quota, DST rollover, draft replay, queue crash, lease loss, cross-tenant isolation, Gmail uncertain-send tests against disposable PostgreSQL/Floci. Follower Gainer `npm install && npm install --prefix functions && npm run validate && npm run build:functions` plus Better Auth session/tenant and duplicate/ambiguous provider-write tests; `terraform -chdir=infra init -backend=false && terraform -chdir=infra validate`. Gatherlane on Node 24+ `npm ci --ignore-scripts && npm test && npm run test:coverage && npm run check:types && npm run check && npm run check:manifests && NITRO_PRESET=node npm run build && npm run test:runtime && npm run test:e2e && npm run test:db`, with unprivileged FORCE RLS, cross-tenant, CSRF, capability revoke/race, malware/file safety, backup/restore and production 503 tests.
- External prerequisites: managed PostgreSQL backups/restore and Azure connectivity; authorized Google OAuth/gmail.send and AI/search; reviewed Terraform/state and Azure subscription eligibility; authorized provider accounts and test-only credentials; approved private storage/scanning and browser sessions. No real payments, outreach, social writes, deployment, production auth bypass, merges or force pushes. Do not modify excluded repositories.
- No substantive code was landed because remote-only connector access without a private executable checkout prevents safe integration/verification of concurrent database and auth changes. This is **not** a qualifying full no-justified-code-change review; unresolved feasible work and access/CI blockers remain. Durable consecutive qualifying counter: **0 (unchanged)**. Do not stop the recurrence on this evidence.
