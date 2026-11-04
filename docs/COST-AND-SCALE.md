# Cost, quotas and scaling policy

Status: target operating model; values are configuration, not code constants

## Four independent limits

1. Per-user product quota: what one account may run/send under its plan.
2. Provider/project quota: Gemini/AgentOrbit, search API, Gmail API and cloud limits.
3. Platform safety ceiling: maximum concurrency, token/search spend, queue depth and send throughput allowed by the Owner.
4. Actual operating budget: measured cloud/provider cost and remaining free allowance.

These limits are independent. Product quota is not a provider quota.

## Initial policy

Proposed Free defaults: two research sessions and three automated sends per user per day. The Owner can change them without source edits. This is not a guarantee of matches, delivery or uptime.

Global concurrency, model ID, search counts, token budgets, queue batch size, timeout, retry, cache TTL and spend ceiling are not frozen here. Configure and validate them before enabling production automation.

## Research strategy: reuse public discovery, personalize privately

- One configured dispatcher claims a bounded batch of users whose next run is due.
- Each user's task is a durable job; workers process bounded steps and checkpoint progress.
- Search plans derive from the user's own prompt/context.
- Normalize/cache reusable public source results by query fingerprint, region and freshness only where provider terms allow.
- Personal relevance scoring, contact selection and message generation remain tenant-specific.
- Never share prompts, private context, recipient decisions or generated drafts across tenants.
- Fair scheduling prevents a high-volume tenant monopolizing worker capacity.

Do not create a timer per user or a single function that iterates every registered user.

## Durable scheduling and jobs

Store next_run_at and timezone with user settings. A single global dispatcher claims due users transactionally and creates queue messages with job/tenant IDs. Workers use leases, idempotency keys, bounded retries/backoff and explicit uncertain states.

Use the accepted PostgreSQL/Drizzle target and existing queue boundaries. The current Terraform deployment still provisions Azure SQL and is incompatible with the application driver; resolve this under #23 before production readiness. Do not add a second database or silently use SQL Server as a fallback. The current Static Web Apps managed HTTP API is not itself a timer trigger. Before recurring automation is enabled, validate a supported single scheduled dispatcher and bounded queue-driven worker under the actual hosting/cost profile. Do not add an always-on worker, second database, Redis or microservice fleet without measured need.

## Gemini and model usage

Profily already has an application-owned AI port and AgentOrbit adapter. Reuse it. The upstream can be a configured Gemini model through the gateway; model/provider changes remain behind the same port. Do not hardcode a model ID or add a second LLM orchestration layer.

Enforce per-user session budgets, input/output token caps, project RPM/TPM/RPD ceilings, maximum concurrency, per-run/global spend ceilings, timeouts, backoff and circuit breakers. Record provider/model/token usage metadata where returned, with user/job ID and timestamps. Do not log prompts/responses to measure cost. Missing usage metadata remains unknown, not invented.

Gemini limits/pricing vary by model, project tier and date. Re-check official sources when configuring production:

- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/rate-limits

Google's current pricing page distinguishes free and paid API tiers; its stated data-use terms differ. For real customer prompts/context, prefer an approved production tier whose data-use terms align with the privacy promise. Keep the platform free for users through conservative entitlements and hard budgets.

## Million-account target

One million registered accounts is not one million daily active users. No million-user capacity claim is made.

Model workload explicitly:

- sessions/day = daily active users × sessions per active user;
- sends/day = daily active users × permitted sends per user;
- model usage/day = sessions/day × measured calls/tokens per session.

Also model queue throughput, SQL transactions/connections, search-provider limits, Gmail API usage, worker duration, peak concurrency and cost. A global admission/budget controller must pause or defer work before spend or provider ceilings are exceeded.

Before scaling, load-test the actual SQL/queue boundary, verify provider capacity and observe cost/quality with a small cohort. Do not prematurely shard, add Redis or split services.


## Current database deployment gate

The application database package and local Compose currently target PostgreSQL through Drizzle. Terraform still provisions Azure SQL and emits a SQL Server connection string. This is an unresolved deployment mismatch, not a scalability decision. Keep managed PostgreSQL service capacity, pooler mode, connection ceilings, backups, restore testing and costs explicit in #23. Do not claim Azure SQL free-tier limits describe the selected Supabase PostgreSQL target.
