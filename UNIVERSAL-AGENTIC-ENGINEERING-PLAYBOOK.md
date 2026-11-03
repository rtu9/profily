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

## 12. Dummy-data isolation and physical browser acceptance

All automated integration/E2E work uses disposable dummy data, dedicated test identities and a dedicated non-production database. Never use production databases, real customer records, production refresh tokens or real recipient lists in tests. Prefer Floci for Azure-SQL-shaped integration; use a separately provisioned disposable non-production Azure SQL database only when a cloud-specific behavior cannot be established locally. Record database identity and migration version without credentials.

For every issue that changes a user journey, run the production-built app in a real Chrome/Chromium browser and execute the real route/form/session/API/persistence path. A physical/visible browser pass and human inspection are required; headless Playwright, component tests, mocked DOM, direct handler invocation and emulators are supplemental only. Capture source SHA, build/deployment identity, dummy DB, test-account class, browser/version, exact steps/URLs, network/status/console evidence, screenshots or trace, persisted dummy-row assertions and failures/limitations.

Provider fakes are test-only adapters and must be structurally impossible to enable in production. Real Google OAuth uses dedicated test users. Never send real cold outreach in validation. Gmail API sends, when absolutely necessary, require explicit human approval, a dedicated test sender and a fixed allowlisted owned recipient mailbox; default automated send remains disabled. Provider acceptance does not mean delivery.

An issue closes only after its own automated checks, dummy-database integration, real-browser E2E and evidence receipt pass. Source inspection, green unit tests, successful build or spinner disappearance alone never establishes end-to-end completion.

## Profily mandatory project-specific invariants

When operating in Profily, follow `AGENTS.md` and the linked project contracts. The rules are absolute: Better Auth is the only application auth/session authority; the operator's signed-in browser Google account is used for authorized Google Cloud Console and provider-console setup; no fallback of any kind is permitted; synthetic/dummy data and fake providers are CI-only; production acceptance uses the actual production deployment and real authorized integrations/accounts. Vite+ is the selected unified JS/TS toolchain and replaces Biome/overlapping tools after validated migration. These requirements override generic examples in this playbook that suggest local mocks, demo modes, fallback providers or alternate auth paths.
