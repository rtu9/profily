# Architecture

Status: current architecture plus outreach-first target additions

## Current deployment boundary

Preserve the existing monorepo/deployment shape:

- apps/web is the Next.js App Router UI built as a static export for Azure Static Web Apps.
- apps/api is the Node.js Azure Functions HTTP API.
- Azure SQL is the relational system of record and packages/db uses Kysely with checked-in SQL migrations.
- Azure Queue carries bounded work identifiers where enabled.
- packages/domain exposes the application AI completion port; packages/integrations currently implements AgentOrbit through the Vercel AI SDK.
- apps/worker is an optional bounded capability, not an always-on runtime.
- infra/terraform is the infrastructure source.

Next.js remains the only web framework. The static export does not provide Next.js server runtime/route handlers in production. Keep the Functions API boundary explicit. A hosting/runtime migration requires an ADR and proof; do not assume static hosting runs server-only Next.js code.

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

Azure SQL/Kysely remains authoritative for identity/roles, owner-managed plans/settings, encrypted Gmail connection metadata, user prompt/context, schedules, jobs/checkpoints/results, permissible public source cache, suppression/deduplication, daily usage/quota reservations, send ledger and audit events.

Reuse existing identity, plan, settings, integration credential and audit primitives. Keep migrations minimal; do not create a generic workflow engine or data lake.

## Stateless execution and scale

Compute is disposable; SQL and queue state is durable. Workers claim leased jobs, process bounded stages, checkpoint and complete/release. Retry only when idempotency allows. Use explicit uncertain states for external side effects.

Scale on active users, jobs, provider quotas and database transactions, not registrations. A million accounts is not proof of capacity. Load-test scheduler, queue, SQL locking/connections, worker concurrency, AI/search/Gmail quotas and cost.

## Existing modules

Candidate, recruiter, verifier, payments, payouts, job-feed and auto-apply capabilities remain future product modules. They are hidden from public routes/navigation until explicitly released. Preserve their access, consent, privacy and financial invariants when touched.