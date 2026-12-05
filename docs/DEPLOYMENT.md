> Current implementation update (2026-11-17): Azure Terraform now accepts an external PostgreSQL URL with verified TLS, provisions outreach queues independently of browser workers, and manages API app settings. Read `ADR-2026-11-17-EXTERNAL-POSTGRES.md` and the continuation record for migration safeguards and uncompleted live acceptance gates. Historical SQL Server instructions below are not the new deployment path.

# Deployment and operations

**Current-state reference:** [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md). This document records the inspected runtime boundary and the outstanding deployment mismatch; it is not a production certification.

## Application runtime and API boundary

- `apps/web` is a Next.js static export deployed to Azure Static Web Apps.
- `apps/api` registers Azure Functions HTTP handlers. The health handler is registered at the Functions route `health`, exposed through the Static Web Apps API path (normally `/api/health`).
- `apps/api/package.json` intentionally rejects a standalone `npm start`; this is not a direct Node HTTP server.
- Current Terraform does not define an API Container App, API ingress, API `target_port` or API health probe. It optionally defines an event-triggered Container Apps worker **job**.
- Consequently, the previously circulated API container port values 7071 and 8080 do not describe a current production API container. Do not add a port override or health probe based on those stale instructions. Verify the deployed route through the actual public Static Web Apps hostname and record the HTTP result.

Static Web Apps hosting does not automatically provide arbitrary Next.js server runtime or a general scheduler. Keep server-only work in the Functions/worker boundaries actually deployed and validated.

## Database deployment blocker

The application database target is PostgreSQL + Drizzle, as selected in [#23](https://github.com/imxade/profily/issues/23):

- `packages/db/src/database.ts` uses `drizzle-orm/node-postgres` and `pg`.
- `packages/db/drizzle.config.ts` sets the PostgreSQL dialect.
- Local `docker-compose.yml` defines PostgreSQL.

Terraform passes an externally managed PostgreSQL URL to the API. Prefer Neon, with Azure PostgreSQL as the alternative. Legacy Azure SQL resources can be retained with `RETAIN_LEGACY_SQL=true` and have destruction protection. Review the existing state before selecting that setting or applying a plan.

Before deploying a new release candidate:

1. Inventory whether the existing SQL Server target contains authoritative data. Preserve it until an Owner-approved migration/cutover plan exists.
2. Align Terraform, deployment environment variables, secrets, runtime connection pooling and Drizzle migrations with the approved managed PostgreSQL service.
3. Verify the actual Azure Functions-to-PostgreSQL network connection, migrations, transaction behavior and backup/restore path against a non-production managed database.
4. Record the exact API deployment revision and database/migration identity. Verify connectivity and recovery on the chosen managed PostgreSQL service.

Track implementation and acceptance in [#23](https://github.com/imxade/profily/issues/23). Until the IaC/runtime mismatch is closed, do not call the current-main deployment production-ready.

## Project-controlled outreach scheduling

Run `npm run outreach:tick -- --consume` in a scheduler that can start the command on demand.
Set `OUTREACH_SCHEDULER_ORIGIN`, `OUTREACH_SCHEDULER_SECRET`,
`OUTREACH_SCHEDULER_TIMEOUT_MS` (total invocation timeout) and
`OUTREACH_SCHEDULER_MAX_MESSAGES` (1–100 worker calls). The command wakes the
dispatcher, then processes queued work until the queue is empty, the emergency
stop is on, or the batch limit is reached. The output reports how many messages
were handled and how many worker responses reported a failure. Monitor both
that counter and the job activity. An HTTP or response error fails the command.
Queued research and retries remain in PostgreSQL and the queue for a later wake-up.
The cadence controls pickup latency. PostgreSQL stores the per-tenant schedule
using the owner-managed database setting `outreach.dispatcher.run_interval_hours`.
`OUTREACH_RUN_INTERVAL_HOURS` is a create-only bootstrap input. Existing dispatcher-only callers can continue
to run `npm run outreach:tick` with their separate consumer.

## Docker and Floci-AZ local/CI boundary

Docker Compose currently defines the PostgreSQL and Floci-AZ dependency services. It does **not** define the Next.js web app or Azure Functions application process. Do not describe `docker compose up` alone as starting the complete application.

- Use Docker/Compose for local infrastructure dependencies. Do not use Nix, `flake.nix`, `nix develop`, or the old `floci-az-managed` Nix launcher.
- Floci-AZ is an emulator boundary for the Azure Functions/Storage behavior it actually supports. It is not live Azure, a hosted Supabase instance, or proof of cloud networking.
- CI and local validation must converge on the same pinned container versions, service topology, health checks and commands. The currently reopened [#13](https://github.com/imxade/profily/issues/13) owns completion of the Docker-only application/test runner and documentation contract.
- Do not introduce a host-installed service or silently replace unavailable Floci behavior with a fake success path.

Only document executable Docker commands after verifying them against the current scripts and Compose files. Application build commands, browser execution and local integration tests must use the supported Docker-based entry point once #13's outstanding parity work is complete.

## Azure release flow

Use reviewed IaC and an authenticated operator session. Confirm the intended subscription/tenant before applying changes. Do not commit secrets, Terraform state or generated secret-bearing deployment output.

The current Terraform includes a Static Web App custom-domain input `AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN`. The DNS TXT validation token must be taken from the actual Azure response; never invent DNS records or mark the domain ready from configuration alone.

After the PostgreSQL infrastructure mismatch is resolved, deploy the static artifact and managed Functions package, apply reviewed Drizzle migrations using the migration connection, and validate `/api/health`, authenticated application journeys and persisted state on the exact deployment revision.

## External prerequisites

Google OAuth consent/approval, Gmail authorization and controlled-recipient test sends, AgentOrbit credentials/quotas, Azure subscription eligibility, managed PostgreSQL service limits/networking/backups, DNS ownership and any future payment-provider approvals remain distinct external gates. Docs and Floci tests do not prove account-level or live-provider conditions.

## Current payment boundary

The current source implements Razorpay collection and RazorpayX verifier payouts. Dodo is not implemented in the current API/UI runtime. See [PAYMENTS.md](PAYMENTS.md) and [#22](https://github.com/imxade/profily/issues/22) before acting on any Dodo assumptions. Dodo's future India manual test must not use ₹0.01; the documented UPI Collect and RuPay minimum is ₹1.00, subject to confirmation in the approved merchant's TEST checkout.

Existing deployment scripts preserve stable Google owner subject verification. Before enabling a scheduler, apply all explicit owner settings; a missing cadence fails closed. No CI or deployment is authorized by this documentation.

## Cloudflare edge candidate

Cloudflare Workers Static Assets can serve the existing Next.js export. The Worker at `infra/cloudflare/worker.ts` forwards same-origin `/api` requests to a configured HTTPS origin and preserves separate authentication cookies. Use the intended application slug as the Wrangler Worker name. The Worker forwards only to `PROFILY_API_ORIGIN`, refuses a self-origin loop and fails with 503 until the API origin is configured. The Azure Functions API, Azure Queue and PostgreSQL still provide application execution, events and durable state. The optional Azure browser job starts on demand.

To validate the edge package, build the static export with the normal public settings and run `npx wrangler deploy --config infra/cloudflare/wrangler.jsonc --name "$APP_SLUG" --dry-run`. Use a Cloudflare account and an approved route before publishing. Configure the canonical Cloudflare origin in Profily, Better Auth, the origin allowlist and both Google OAuth redirect settings before testing a real sign-in. Review DNS and preserve the existing Azure deployment during the cutover.

Cloudflare Cron can call the same bounded outreach cycle as `npm run outreach:tick -- --consume`. Add the chosen Cloudflare Cron schedule after staging. Set the Worker secret `OUTREACH_SCHEDULER_SECRET` and validated settings `OUTREACH_SCHEDULER_TIMEOUT_MS` and `OUTREACH_SCHEDULER_MAX_MESSAGES`. Keep one active scheduler. The Cron cadence controls how soon work is picked up. PostgreSQL controls each profile's run interval and quotas. A wake-up processes research and saves reviewable drafts.

A later Workers-native migration requires request-scoped PostgreSQL connections and role validation over Hyperdrive, a Cloudflare Queue transport that preserves job leases and redelivery, and parity for Better Auth, provider callbacks and dispatch recovery. The Cloudflare edge candidate does not change the existing database schema or queue transport.
