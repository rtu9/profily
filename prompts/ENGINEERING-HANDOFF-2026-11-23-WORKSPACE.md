# Local validation, 23 November 2026 IST

This pass prioritized local validation and emulator-backed checks. Live provider and production acceptance remain open.

- **Profily `a6b5962` (local).** Scheduled admission now rechecks eligibility and advances the schedule in the same PostgreSQL transaction that creates the durable run. Concurrent dispatchers admit a single run, and an unsent run remains recoverable. Queue retries now retain their JSON payload, and the Floci smoke refuses remote storage. Passed 69 domain, 30 integration, 54 database contract and 5 deployment-isolation tests, static build/export, lint and type checks. The pinned Floci Queue emulator passed send, receive, release, redelivery and deletion. The full Floci Functions deployment path and provider/browser acceptance remain open. Continue with interrupted-send reconciliation, Functions timer wiring and local/Azure Terraform parity before production cutover.
- **Follower Gainer `2687af7` (pushed), `d8154f3` (local).** Restored strict validation and prevented a provider redirect from replaying a publish POST. All 39 checks passed, including a real HTTP loopback provider driving the authenticated API, SQLite queue, worker and idempotent replay. The static/serverless branch still needs integration with the main branch, Better Auth and a shared durable publishing store before real provider/Azure acceptance.
- **Gatherlane `f73a776` (pushed).** Tightened public intake UUID routing and added a disposable PostgreSQL test through the capability HTTP handler. Verified migrations, forced RLS, one winner for two competing submissions, and invalidation of the old token after rotation. Passed 36 local tests, 8 browser checks with desktop/mobile Chromium, types, Vite+, manifests, build and built-runtime checks. Browser checks cover the isolated demo UI. The SQL handler remains unused by production routes. Official session verification, production route and storage wiring, scanned uploads and durable delivery remain implementation work.

The latest GitHub fetch attempts for Profily and Follower Gainer were rejected after earlier pushes succeeded. Resume from the commits above, fetch fresh remote heads and preserve newer changes before retrying. Keep live credential checks, payment acceptance and production deployment separate from these local results.

## 2026-12-04 Profily continuation

The current repository is public `rtu9/profily`, default `main`, inspected at `e6f8b1e2ebdde691d16652cf8e9a0ae8f7a8b2c7`. The current owner account has push access; older imxade ownership links are historical. Node 24.22.3: repository contract, Vite+ lint, typecheck, build, disposable PostgreSQL 16 migration and CI-only seed passed. With isolated PostgreSQL and the pinned Floci queue emulator configured, `npm test` passed 69 domain, 30 integration, 55 contract and 5 deployment tests. Initial attempts without required configuration and then without seed/queue failed; those are not passing receipts. These tests do not prove real Azure, Google, Dodo, browser or production behavior.

The scheduler exposes authenticated HTTP wake-up and process-next handlers, but the full deployed scheduler/queue-consumer integration remains to be demonstrated, including recovery. Complete the isolated job portal and Dodo intake boundary, concurrency/reconciliation and production-role database tests, new-user browser journeys, and review Terraform and existing state before any cutover. Live Google consent, controlled recipient, model/search, Dodo approval/test account, Azure and database recovery acceptance remain external gates. No production deployment was performed. Do not mark the product complete or close #28 on this evidence.

### 2026-12-04 scheduler integration

`npm run outreach:tick -- --consume` now runs dispatch and bounded queue consumption in one on-demand invocation. The consumption pass includes previously queued messages even if no new work is admitted. Use the configured total timeout and message limit. PostgreSQL continues to control the per-tenant schedule and leases. The prior dispatcher-only command is unchanged.

The isolated HTTP contract used disposable PostgreSQL 16, the pinned Floci queue emulator and test-only research providers. It verified due admission, queue consumption, a completed run, a persisted draft and a cross-tenant denial. Repository contract, lint, typecheck and the complete 160-test suite passed. Continue with hosted scheduler configuration and exact-candidate Azure Functions acceptance, including an interrupted invocation and recovery. The fixture did not contact Gmail or other live providers.

### 2026-12-04 Azure plan safety

The Azure CLI deployment script now skips Azure provider registration, worker image publication, and remote state locking in dry-run mode. It validates the prospective worker configuration with the configured image reference. Apply mode writes the sensitive saved plan under a private temporary directory and removes it on exit. An isolated command fixture with the worker enabled observed only the build, account read, Terraform initialization, validation and plan steps. Repository contract, lint, script types and deployment tests passed. Actual Azure plan review still requires authenticated access to the intended state and subscription.

### 2026-12-04 integrated outreach candidate

The integration branch combines `86d8833` (owner-managed policy, OAuth and send reconciliation work) with current `main`, including the bounded queue consumer and safe Azure plan preview. The owner-managed PostgreSQL cadence on this branch supersedes the environment cadence on `main`. Fixed a policy typing failure and the reconciliation test's reuse of an already consumed HTTP body.

Contract, lint, typecheck, build, static export and 180 tests passed against a freshly migrated and seeded PostgreSQL 16 database and isolated Floci queue. This branch has its own production workflow configuration. The workflow was not dispatched, and production state and live integration remain unverified. Continue with exact-candidate browser and deployed Functions checks, a reviewed Azure plan, and the separate controlled job portal and Dodo intake acceptance work.

### 2026-12-04 Dodo TEST intake

The integration candidate now contains an internal TEST-only intake service with the official Dodo SDK. It reserves checkout orders under the approved identity and an idempotency key, makes a single hosted checkout attempt, and retains ambiguous attempts for review. It verifies the webhook signature over the original bytes, records the event ID and digest atomically, and compares the payment to the reserved checkout, customer, product, amount and currency. Same-ID body changes are rejected. Unmatched or non-success events record review and do not overwrite an accepted payment. No payout, entitlement or public checkout route is registered.

Migration 0006 applied to the isolated PostgreSQL database. Signed webhook/provider fixtures exercised concurrent checkout and delivery, tenant denial, mismatch, out-of-order delivery and uncertain outcomes. Before Dodo TEST browser acceptance, configure the approved merchant, customer and offer in a separate environment and expose only authenticated TEST entry points. A real Dodo merchant approval, KYC, TEST account and later separate LIVE approval are still required. Refunds, disputes and operator-led recovery of an unacknowledged checkout remain separate acceptance work.

### 2026-12-04 controlled portal fixture

The optional worker requires a configured approved portal origin and a matching, active database portal/job and opted-in candidate. Registration, confirmation and application form writes each record a durable checkpoint before network submission. An absent final receipt after a write leaves an uncertain state, and duplicate deliveries cannot restart a checkpointed application. The worker now records statuses using the actual PostgreSQL columns and omits form values from dead-letter envelopes and logs. Queue checkpoints that remain pending after interruption require operator reconciliation before any new application attempt.

A local Chromium fixture exercised account registration, a test-only email confirmation code, profile field submission, verified receipt, missing receipt and no replay, backed by PostgreSQL. The fixture supplies its code directly; real mailbox confirmation, reviewed third-party portals, automated discovery, approved queue admission and production-scale recovery remain separate work. The worker remains optional. Terraform continues to use a Container Apps job with zero idle executions.

The resulting candidate passed 185 domain, integration, contract and deployment tests, repository contract, lint and typecheck. Terraform validated and passed four mocked plan cases, including the optional worker and its approved origin. No live provider or Azure resources were used.

### 2026-12-04 protected Azure deployment preparation

The CLI and manual production workflow default to a plan. Apply requires an explicit flag, a separate verified-TLS migration role for the runtime database, and a saved plan that contains no deletions or replacements. The workflow prepares isolated PostgreSQL/Floci and Chromium for the local quality gates. Runtime settings now include the configured search key when outreach is enabled. Review the real plan before authorizing an apply and verify the application role independently. The workflow and production deployment were not run in this session.

Full Floci browser acceptance was attempted. The isolated queue compatibility test passed creation, send, receive, release, redelivery and deletion. The Functions package installed its dependencies, but Floci rejected creation of its Functions storage directory with `No space left on device`. Chromium did not reach the deployed Functions journey. The packager now removes its temporary tree even if dependency installation or packaging fails. Retry the full suite with sufficient Docker and workspace storage.

The built outreach entry passed four local browser cases across desktop and mobile, covering navigation, all six theme choices, persistence and viewport fit. The installed system Chromium was used because the bundled headless shell in this workspace produced zero-height text in a bare HTML page. The static entry check deliberately used an unavailable API and verified the visible entry controls; it did not exercise Google/Gmail consent or live Functions.

### 2026-12-04 database, discovery and compatibility

The production PostgreSQL pool requires verified TLS and rejects elevated or schema-owning login roles. Release migration still uses a separate DDL connection. The production readiness route returns 503 if the runtime database or its role check fails. The isolated role contract accepted a limited login, denied DDL and rejected privileged roles. A custom-format dump restored seven migrations plus the synthetic Gmail, Dodo and portal ledger states into a fresh local PostgreSQL database. This establishes local recovery only. Profily still enforces tenant scope in its application queries, so a managed database exercise with the exact granted production role remains required.

The dispatcher converts stale `sending` rows to `uncertain` using a bounded, concurrency-safe database update. Set `OUTREACH_SEND_RECOVERY_SECONDS` to 120–86400 when enabling outreach. Recovery retains quota reservations and blocks replay. A genuine late Gmail receipt can advance a row recovered by this pass, while a completed row cannot be downgraded. Verify a controlled Gmail send and recover an interrupted invocation on the exact deployed revision.

The deferred FreeHire client now validates its endpoint, timeout and pagination, caps response bytes and refuses redirects. The loopback fixture verified search, original application URLs, captured form metadata, absent forms and provider failure. Configure `JOB_FEED_TIMEOUT_MS` with the reviewed feed origin. The client is still unregistered in the Free product. Discovery admission, authorized portal rollout and mailbox-backed confirmation are separate work.

Vinext 1.4.5's read-only scanner reported 95% compatibility for the Next.js App Router app, including static export and trailing slashes, with partial image configuration support. A migration still needs an isolated build and SWA route and browser parity. Eve is suited to durable agent execution, but the current bounded research and draft workflow stays in its existing PostgreSQL/queue and provider boundaries. A later Eve research worker requires a verified identity and tenant mapping, an approved model, durable workflow storage, restricted source tools, budgets and isolated evals before activation.

### 2026-12-04 dependency and Functions compatibility validation

Updated Next.js, KaTeX, Azure Functions and Queue, AI SDK, Zod and Playwright. The Dodo webhook dependency uses StableLib Ed25519 2.1.1 through the workspace and Functions package manifests. `npm audit --omit=dev --audit-level=low` reported zero advisories at validation time. The Functions response adapter preserves separate authentication cookies as required by the newer Functions SDK.

The contract, lint, typecheck, static build and static export verification passed. All 191 local tests passed with isolated PostgreSQL and Floci Queue, including Dodo signatures and duplicate delivery, concurrent Gmail quota reservation, separate authentication cookies and the controlled Chromium portal. The local static desktop/mobile browser suite passed with system Chromium. The updated Playwright worker base image manifest resolved. Obtain real Google/Gmail, Dodo test account and deployed Azure acceptance before rollout.

### 2026-12-04 Floci Functions browser retry

The fresh PostgreSQL migration and Floci Queue lifecycle passed again. Moving test storage to a temporary memory-backed directory allowed the Functions app and package upload. The Docker layer store filled during the pull of `mcr.microsoft.com/azure-functions/node:4-node22`; the Functions health wait timed out before browser execution. Contract, typecheck and discovery of the six Playwright HTTP cases passed with the same optional system Chromium executable setting used by the static suite. Retry on a Docker runner with enough layer space for the Functions image and package. Use the existing isolated test configuration and exercise outreach-first sign-in, profile instructions, draft review, automation and activity through the packaged Functions path in addition to the legacy persona cases.

### 2026-12-04 drafts availability and retry

The drafts workspace blocks research and send actions while any of its draft, research, suppression, quota or send ledger reads are unavailable. HTTP 401 shows the sign-in action and other load failures show a retry. Recovery re-reads the quota and ledger before making actions visible. Contract, lint, typecheck, build and static validation passed. The six desktop and mobile Chromium cases cover onboarding, the theme set and a simulated activity failure followed by a successful refresh.

### 2026-12-05 packaged outreach acceptance

Azure Functions Core Tools 4.17.0 ran the packaged HTTP entry with Node 22, disposable PostgreSQL 16 and Floci storage. The native host returned 200 for health and 401 for protected requests without a session. Chromium exercised the built static app through the same-origin HTTP proxy at desktop and mobile widths. The journey checked the two Google authorization URLs and callbacks, saved and reloaded Markdown, background and timezone, blocked automation without Gmail, enabled and paused automation with a disposable connection, reviewed a synthetic draft and confirmed isolation from a second identity. Google authorization stopped at URL construction, and test data could not send mail.

Better Auth requests online identity access with openid, email and profile. The separate Gmail grant requests offline gmail.send plus openid and email to bind and display the mailbox. Workspace saves, restores and automation changes share the PostgreSQL tenant lock. Saves and restores preserve revision snapshots in the same transaction, including the previous revision when upgrading legacy records. Four simultaneous writes produced revisions 1 through 4 with one snapshot each. All 192 local tests passed with isolated PostgreSQL and Floci Queue. Hosted Actions and an Azure deployment remain separate acceptance gates.
