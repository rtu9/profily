# Architecture

Status: current application architecture; deployment database mismatch is an open release blocker (see CURRENT-STATE-2026-11-04.md and issue #23).

## Current deployment boundary

The inspected source/deployment boundary is:

- `apps/web` is the Next.js App Router UI built as a static export for Azure Static Web Apps.
- `apps/api` registers Azure Functions HTTP handlers. The health route is `health`, exposed through the Static Web Apps managed API path (normally `/api/health`).
- `packages/db` uses PostgreSQL through Drizzle ORM/Drizzle Kit; local `docker-compose.yml` defines PostgreSQL.
- Azure Queue carries bounded work identifiers where enabled.
- `packages/domain` exposes application ports; `packages/integrations` currently implements AgentOrbit and provider adapters.
- `apps/worker` is a bounded capability, not an always-on runtime.
- `infra/terraform` is the infrastructure source, but it still provisions Azure SQL and emits a SQL Server-style connection string. This conflicts with the PostgreSQL application driver and is not a valid production database pairing. Resolve through [issue #23](https://github.com/imxade/profily/issues/23) before release.
- Terraform does not declare an API Container App, API ingress, API `target_port` or API health probe. Do not infer an API container port from stale 7071/8080 instructions.

Next.js remains the only web framework. The static export does not provide Next.js server runtime/route handlers in production. Keep the Functions API boundary explicit. A hosting/runtime migration requires an ADR and proof; do not assume static hosting runs server-only Next.js code.

## API hosting and local ports

The API is deployed through the Azure Functions managed boundary behind Static Web Apps. The current code intentionally has no standalone API start command and no API Container App port in Terraform. The public health path is normally `/api/health`; only a real deployed request can establish health. Floci's container/service ports are emulator ports, not production API ingress settings.

## Outreach-first journey

Google identity/session → Gmail send authorization → user prompt/context → scheduled or manual research job → source normalization → tenant-specific relevance → individualized draft → policy/duplicate/quota checks → Gmail send → durable activity/send ledger.

The UI remains small; execution belongs behind the API, durable records and bounded workers.

## Components

### Identity and Gmail

Google OAuth establishes identity. A send-only Gmail grant provides the separate sending capability. Keep the narrowest scope and encrypt refresh tokens. No inbox sync, Sent-body read or mailbox mirroring in v1.

### User configuration

Persist versioned user prompt/context, IANA timezone, schedule preference, automation enabled/paused status, plan assignment and effective quotas. Keep platform instructions separate.

### Dispatcher and jobs

Store each user's next eligible run. A single configured dispatcher claims a bounded due-user batch transactionally and creates durable jobs. Job messages contain IDs/version references, never tokens or full prompts.

The current Static Web Apps managed HTTP API is not a scheduled worker. Validate the supported scheduler/queue trigger and actual cost before recurring automation. Prefer a single consumption/serverless dispatcher plus bounded queue-driven work using existing Azure boundaries. Do not introduce always-on compute or claim the static API has timer support.

### Research and AI

Create bounded query plans from user context. Normalize and cache public sources only where provider terms allow. Keep user-specific ranking, recipient selection, prompts and message generation isolated. Use the current AI port/AgentOrbit adapter; model/provider is configuration, not a constant. Model calls receive minimum necessary data and no credentials.

### Gmail send and ledger

Persist send attempt and quota reservation before calling Gmail. Store recipient, subject/subject hash, stable operation ID, job, timestamp, Gmail message ID when returned and state. Retain draft body only while required for preview/history under configured retention.

Gmail success means accepted by Gmail, not delivered. A timeout after dispatch is uncertain and must not be blindly retried. Send-only scope means the user verifies ambiguous messages directly in Gmail Sent.

## Durable data

PostgreSQL/Drizzle is the accepted system-of-record target for identity/roles, owner-managed plans/settings, encrypted Gmail connection metadata, user prompt/context, schedules, jobs/checkpoints/results, permissible public source cache, suppression/deduplication, daily usage/quota reservations, send ledger and audit events. The current Terraform Azure SQL deployment definition remains inconsistent until #23 is completed.

Reuse existing identity, plan, settings, integration credential and audit primitives. Keep migrations minimal; do not create a generic workflow engine or data lake.

## Stateless execution and scale

Compute is disposable; SQL and queue state is durable. Workers claim leased jobs, process bounded stages, checkpoint and complete/release. Retry only when idempotency allows. Use explicit uncertain states for external side effects.

Scale on active users, jobs, provider quotas and database transactions, not registrations. A million accounts is not proof of capacity. Load-test scheduler, queue, SQL locking/connections, worker concurrency, AI/search/Gmail quotas and cost.

## Existing modules

Candidate, recruiter, verifier, payments, payouts, job-feed and auto-apply capabilities remain future product modules. They are hidden from public routes/navigation until explicitly released. Preserve their access, consent, privacy and financial invariants when touched.

## Implementation reference: AgentOrbit Mailer

Use the existing private [imxade/mailer repository](https://github.com/imxade/mailer) as the concrete implementation reference for the first outreach workflow. The inspected reference baseline was 000a53b208fe58c1b520b6f47784def68941a2e9 on master (2026-11-01). Start from current Mailer master and record the exact SHA before implementation; the pinned links below are reproducible examples, not a claim that Mailer is the target architecture.

Reusable patterns to study:

- [Gmail integration](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/gmail.ts) — Google API client usage and explicit Gmail operations.
- [Send ledger](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/ledger.ts) — explicit attempt states, content hashes and run-lock intent.
- [Pipeline](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/pipeline.ts) and [research planner](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/research.ts) — staged research/validation/draft orchestration.
- [Contact/source validation](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/validation.ts) and [structured output schema](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/schema/email_batch.schema.json) — strict output validation and source-backed contact evidence.
- [SSRF-safe URL fetching](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/urlSafety.ts) — HTTPS, DNS/IP validation, redirects, timeout and response-size controls.
- [Configuration](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/config.ts) and [offline tests](https://github.com/imxade/mailer/tree/000a53b208fe58c1b520b6f47784def68941a2e9/tests).

Adapt these patterns to Profily's existing TypeScript/Node, Azure Functions, PostgreSQL/Drizzle, queue, AI-port and tenant boundaries. The Mailer repo is a reference implementation, not a second Profily runtime, dependency to vendor wholesale, or replacement source of truth.

Do not copy Mailer's current product/security/operational choices where they conflict with Profily:

- Mailer's Gmail client requests both gmail.readonly and gmail.send, reads Sent metadata and message bodies, and performs Sent reconciliation. Profily v1 is send-only (gmail.send); never add mailbox-reading scopes or body reads to imitate Mailer.
- Mailer's single configured refresh token is not a multi-tenant connection model. Profily tokens must be per-user, encrypted and identity/connection-bound.
- Mailer's local JSON ledger/lock and ephemeral /tmp paths are not durable multi-instance storage. Profily uses PostgreSQL transactions/leases and existing queue boundaries.
- Mailer's fixed timer, 50-per-run / 400-per-day settings, hiring-oriented research, resume-specific content and hard-coded contact/suppression data are not Profily policy. Profily limits and schedules come from validated environment/Owner settings; the user task stays generic.
- Do not transplant Mailer's timer/hosting shape or add another scheduler, database, server or gateway. Preserve the accepted Profily ADR.

When behavior differs, Profily's accepted ADR, AGENTS.md, current source and this documentation win. Port reusable ideas behind Profily's existing abstractions and add tenant-aware tests; do not copy code without tracing assumptions and dependency/licensing requirements.

## Authentication and operational identity — mandatory

Better Auth owns all application authentication and session lifecycle. Google social sign-in uses the operator-configured Google OAuth client and maps the verified Google `sub` to the internal user. Gmail send consent is separate and limited to `gmail.send`. No parallel auth/session system or alternative sign-in exists. Use the Google account already signed in within the operator's browser for authorized Google Cloud Console and other provider-console setup; store resulting secrets only in the approved secret manager.

## No-fallback invariant

The application has no runtime or deployable fallback path. Missing dependencies/configuration/credentials block the operation visibly. No dummy/sample runtime data, fake provider success, alternate auth/provider/database/storage/API host, silent model downgrade, stale-response substitution or success-shaped UI is allowed. Synthetic data and fake providers are CI-only.

## Validation environment split

CI alone may use synthetic accounts, dummy databases, seeded fixtures and fake providers. Local/manual and production validation use real authorized accounts and real integrations. Production acceptance is against the actual production deployment and requires explicit approval for any mutation; use a controlled owned QA recipient for any authorized email send. Never use dummy data outside CI or send cold outreach.
