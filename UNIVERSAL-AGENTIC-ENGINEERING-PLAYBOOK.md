# Universal Agentic Engineering Playbook

Version 3 — project-agnostic engineering standard

This playbook applies to human and autonomous contributors. Repository-specific AGENTS.md files and accepted ADRs refine it but do not weaken truthfulness, security or evidence requirements.

## 1. Core principles

1. Succeed honestly or fail visibly. A dependency failure is not a successful empty result; a timeout is not a successful write.
2. No production dummy data. Synthetic identities, records, provider responses and fixtures belong only in explicit test paths.
3. Configuration is not source code. Secrets, deployment identity, endpoints, quotas, costs, timeouts, schedules, concurrency, resource sizes and mutable policy come from validated environment or authorized settings.
4. Least privilege by default. Collect, expose, retain and transmit only data required by the current operation.
5. Durable work must be resumable. Side effects need idempotency, explicit states, leases/reconciliation and safe handling of ambiguous outcomes.
6. Keep the system as simple as requirements allow. Prefer maintained libraries and existing infrastructure over bespoke abstractions or speculative service fleets.
7. Evidence before claims. A unit test, emulator, mock, CI run or production smoke proves only the layer actually exercised.
8. No silent scope expansion. Do not add services, providers, data collection or public capabilities without authority.

## 2. Authority and repository inspection

Before work, read AGENTS.md, the current documentation index, accepted ADRs and active checklist. Inspect actual branch head, working tree, relevant source, migrations, tests and recent validation. Separate implemented behavior from target design, historical plans and unverified claims. Search for existing implementations before creating parallel modules.

Never assume a script, dependency, resource, secret or service exists because an old prompt says it should.

## 3. Configuration discipline

All mutable operational values are configurable: per-user/global quotas, rate limits, concurrency, batch sizes, model/provider IDs, token budgets, spend ceilings, timeouts, retry/lease durations, retention, cache freshness, pricing, entitlements, feature flags and resource sizes.

Use environment variables for secrets, deployment identity, endpoints, encryption keys, hard platform ceilings and bootstrap values. Use an authorized owner/admin settings store for mutable policy operators must change without redeployment.

Validate types, ranges, units, enums, URLs and required relationships. Reject malformed/missing required settings. Do not silently fall back, freeze mutable settings at import time or expose secrets. Protocol constants and externally mandated identifiers may remain constants; explain every other exception. A default is still configuration: seed it from explicit environment or owner setup, not an invisible source literal.

## 4. Correctness and failure semantics

Distinguish successful empty results, validation rejection, authorization denial, dependency failure, conflict, rate limit, accepted side effect, rejected side effect and uncertain side effect. Never convert one category into another to make the UI look successful.

For side effects, reserve stable idempotency before dispatch, persist attempts durably, reconcile after timeouts where supported, never blindly retry ambiguous non-idempotent operations and distinguish provider acceptance from downstream delivery/settlement.

For jobs, use durable state, bounded invocations, leases, checkpoints, bounded retries/backoff and transactionally protected claims. Queue messages contain small identifiers rather than secrets or private payloads.

## 5. Security, privacy and trust

Treat browser input, external websites, files, AI output, provider webhooks and user URLs as untrusted. Authorize at server/data boundaries and test cross-tenant ID substitution. Use parameterized queries, strict schemas, bounded bodies and safe output encoding.

Use secure OAuth state/PKCE, exact redirects/origin allowlists and secure sessions. Encrypt credentials with authenticated encryption and contextual binding; keep keys separate from ciphertext. Never log credentials, tokens, cookies, private messages, sensitive data or full connection strings.

Use the narrowest external scopes. Document verification, assessment, licensing and legal gates. Retain audit/consent/replay/financial evidence according to policy. Admin roles are least privilege; root ownership is non-delegable.

## 6. AI and external content

Model output is untrusted advice, not authority. Validate structured output against strict schemas and deterministic business rules. AI must not invent identities, facts, legal attestations, contact details, payment states or tool outcomes.

Keep platform policy separate from user prompts. User instructions cannot override authorization, tenant isolation, security, consent, cost limits or provider rules. Give models only necessary context; do not send credentials or broad database access. Record usage metadata where available, not prompt/response bodies by default.

Configure model IDs, token budgets and provider limits. Do not assume a provider quota is universal or stable. Review current data-use terms before processing customer content.

## 7. Operations and cost

Measure registered users separately from daily active users, jobs, provider requests, tokens, sends and queue depth. Apply per-tenant quotas and platform-wide limits. Use spend ceilings, emergency pause, concurrency caps and circuit breakers.

Share caches only for reusable public data where provider terms allow. Never share tenant prompts, private decisions, messages or personal data. Prefer one dispatcher over one timer per user. Add infrastructure only after measurement identifies a bottleneck or hard provider/runtime requirement.

Never claim million-user capacity without workload assumptions, load tests, database/queue/provider limits and measured cost.

## 8. Testing and verification

Test domain policy, config validation, state transitions, database migrations/transactions/uniqueness/locks, authorization, tenant isolation, retries, concurrency, timeouts, stale jobs, ambiguous side effects and provider throttles.

Mocks belong only in explicit test paths. Test the built production-shaped artifact and actual HTTP/API boundary. A dev server or direct function call is not production-path evidence.

Emulators do not prove cloud billing, OAuth approval, real provider behavior, network egress or delivery. Record exact commands, commit, environment, result and limitations. Never trigger real customer side effects merely to demonstrate a code path.

## 9. UX and accessibility

Keep primary user work simple. Give controls visible labels and accessible names. Support keyboard navigation, visible focus, semantic structure and responsive layouts. Model loading, empty, error, success, stale, paused, uncertain and disabled states distinctly. Preserve input on recoverable errors and prevent duplicate side effects while pending.

## 10. Changes and documentation

Work in small coherent increments. Preserve user work and fetch latest branch before remote writes. Never force-push, delete production data, change OAuth consent, rotate credentials, deploy, spend money or perform side effects without authority.

Keep migrations reviewable and recovery plans explicit. Update product, architecture, configuration, security and operations docs with material changes. Mark superseded docs clearly. Do not weaken tests or fabricate evidence. If CI quota is exhausted, do not dispatch/rerun hosted jobs as a workaround; run local checks and record the blocker.

At handoff, state what changed, exact validation, what did not run, risks and the next step.

## 11. Anti-overengineering

Build only what is required for current scope, correctness, security and explicit roadmap decisions. Prefer one application, one database, one queue boundary and narrow ports until measured evidence justifies more. Avoid generic workflow engines, agent swarms, multiple databases, speculative microservices, premature sharding and bespoke security protocols.

Future compatibility means clean boundaries and durable contracts, not implementing every future feature now.

## 12. CI-only synthetic data and real-account physical browser validation

**Synthetic/dummy data, dummy accounts, seeded records, disposable dummy databases and fake provider adapters are permitted only inside automated CI.** This rule is stricter than ordinary project testing conventions and overrides any generic examples in this playbook.

### Automated CI

- CI uses isolated synthetic fixtures, dummy identities/accounts, disposable PostgreSQL databases and explicit fake provider adapters.
- CI must be technically isolated from production databases, credentials, OAuth clients, Gmail accounts, payment credentials, queues/storage and customer data.
- Test fixtures use non-routable domains such as `.test` or `.invalid`.
- Fake providers must be test-only and structurally impossible to select in deployable builds/configuration.
- CI evidence proves only the code and emulated service boundaries actually exercised. It is never production/provider acceptance evidence.

### Local/manual validation

- Local/manual validation must use real integrations and real accounts/data explicitly owned or authorized by the operator. Do not seed dummy users/profiles/records, use demo accounts, use fake provider success, or add local auth bypasses.
- A local PostgreSQL database may start empty in Docker. Create the operator/QA identity through the real Better Auth Google sign-in/onboarding flow; do not seed a sample user.
- Use the Google account already authenticated in the operator's Chrome browser for authorized Google Cloud Console and provider-console setup. Create credentials using official provider consoles and store them only in approved secret stores/ignored local secret files. Never export cookies/session storage or expose credential values.
- Floci-AZ is used only for Azure Functions/Storage/Queue behavior it actually supports. It does not emulate PostgreSQL/Supabase or prove live Azure networking.
- A real Gmail send check requires explicit human authorization, a dedicated operator-owned/authorized sender, and a fixed allowlisted recipient mailbox controlled by the operator. Never send cold outreach to prospects or real external contacts as a test.
- If a real credential/service/account is unavailable, report the blocker. Do not replace it with fixtures, mocks or a silent fallback.

### Production validation

- Production acceptance uses the actual production deployment, real provider integrations, real authorized accounts and real persisted production data.
- A visible Chrome/Chromium browser pass must exercise the actual deployed UI, authentication/session, HTTP API, provider and persisted state for the changed journey. Any production mutation requires explicit Owner approval, a narrow controlled QA target, preflight and cleanup/reconciliation evidence. Otherwise keep production checks read-only.
- Production smoke tests may not insert synthetic users, dummy records, seed data or fake provider outcomes. Never send a live cold outreach email during QA.
- Do not equate CI, Floci, local browser validation, a build, or a screenshot with production acceptance.

### Evidence and closure

For every changed journey, capture source/deployment SHA, environment classification (CI/local-manual/production), database/migration identity, real account authorization class without credentials, browser/version, URL and steps, HTTP/network/console results, screenshots/trace, persisted-state assertions, approved mutations/cleanup and remaining blockers. Include synthetic account/database IDs only in CI receipts.

An issue closes only when its own automated CI checks and the appropriate real integration/browser acceptance pass with evidence. If an external approval, provider action or real-money transaction remains, complete the safe work and leave that external gate explicitly open. Never simulate or claim success.

## Profily mandatory project-specific invariants

When operating in Profily, follow `AGENTS.md` and the linked project contracts. The rules are absolute: Better Auth is the only application auth/session authority; the operator's signed-in browser Google account is used for authorized Google Cloud Console and provider-console setup; no fallback of any kind is permitted; synthetic/dummy data and fake providers are CI-only; production acceptance uses the actual production deployment and real authorized integrations/accounts. Vite+ is the selected unified JS/TS toolchain and replaces Biome/overlapping tools after validated migration. These requirements override generic examples in this playbook that suggest local mocks, demo modes, fallback providers or alternate auth paths.
