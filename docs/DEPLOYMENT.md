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

However, `infra/terraform/main.tf` still provisions Azure SQL (`azurerm_mssql_server` and a Microsoft.Sql database), and Terraform outputs a SQL Server-style `DATABASE_URL`. This is not compatible with the current PostgreSQL driver and is a release blocker. The accepted managed target is Supabase PostgreSQL; do not point the PostgreSQL application at a SQL Server connection string.

Before deploying a new release candidate:

1. Inventory whether the existing SQL Server target contains authoritative data. Preserve it until an Owner-approved migration/cutover plan exists.
2. Align Terraform, deployment environment variables, secrets, runtime connection pooling and Drizzle migrations with the approved managed PostgreSQL service.
3. Verify the actual Azure Functions-to-PostgreSQL network connection, migrations, transaction behavior and backup/restore path against a non-production managed database.
4. Record the exact API deployment revision and database/migration identity. A local PostgreSQL or Floci pass does not prove a real Supabase connection.

Track implementation and acceptance in [#23](https://github.com/imxade/profily/issues/23). Until the IaC/runtime mismatch is closed, do not call the current-main deployment production-ready.

## Project-controlled outreach scheduling

Use `npm run outreach:tick` from an external scheduler that can wake the API when
the worker is idle. Configure `OUTREACH_SCHEDULER_ORIGIN`,
`OUTREACH_SCHEDULER_SECRET` and `OUTREACH_SCHEDULER_TIMEOUT_MS` in the
scheduler's environment. The wake-up cadence controls how soon due work is
picked up. PostgreSQL stores each tenant's next eligible run and the dispatcher
applies the explicit owner-managed database setting `outreach.dispatcher.run_interval_hours`. `OUTREACH_RUN_INTERVAL_HOURS` is an input only to the separately authorized create-only bootstrap command; it is not a runtime fallback. The wake-up only dispatches work. A
separate queue consumer must process it. Keep the Azure timer disabled when an
external scheduler owns wake-ups.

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
