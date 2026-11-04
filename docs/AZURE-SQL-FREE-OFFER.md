> **SUPERSEDED HISTORICAL OPERATING PROFILE — not the current database decision.** Profily's accepted target is PostgreSQL + Supabase + Drizzle under issue #23. Terraform still provisions Azure SQL and emits a SQL Server connection string; that is a deployment mismatch to resolve, not approval to keep Azure SQL as the production target. See [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md). The material below is retained only as historical context for the former Azure SQL free-offer design.

# Azure SQL free-offer operating envelope

This document is the production constraint for the application's database footprint. It is intentionally conservative: the production profile must remain within the Azure SQL Database free offer and must not silently fall through to paid compute.

## Production choice

- Use **Azure SQL Database**, General Purpose serverless, with the Azure SQL Database free offer. Do not substitute Azure SQL Managed Instance; its free offer has different limits and is time-bounded.
- Use Kysely's MSSQL dialect as the application's only database access layer.
- Configure **Behavior when free limit reached** to **Auto-pause the database until next month**. Do not select **Continue using database for additional charges** for the free-only production profile.
- Treat exhaustion as a controlled service-degradation event, not as permission to provision paid capacity.

## Current free-offer envelope

As verified against Microsoft Learn on 2026-09-29, each eligible free-offer database includes a monthly allowance of **100,000 vCore seconds of serverless compute, 32 GB of data storage, and 32 GB of backup storage**. Microsoft currently documents up to ten free-offer databases per subscription. The allowance renews monthly.

Canonical Microsoft documentation:

- https://learn.microsoft.com/azure/azure-sql/database/free-offer

Limits are provider policy and can change. Operators must re-check the canonical page before creating or materially changing the production database.

## Exhaustion behavior

With the free-only profile, reaching the applicable free compute/storage limit can make the database unavailable until the next monthly allowance begins. This is preferable to an unapproved paid overage because the project constraint is a free-forever footprint.

Application behavior must therefore assume that the database can temporarily become unavailable:

1. API handlers must fail closed for financial state changes when durable persistence is unavailable.
2. Payment/payout webhook handlers must return a retryable failure rather than acknowledge an event that was not durably recorded.
3. No in-memory or alternate-database fallback may be used to manufacture success.
4. Retries must be bounded with backoff so an unavailable database does not create a request storm.
5. User-facing errors should be sanitized and retryable; database connection details must never be exposed.
6. Operators should use Azure's **Free amount remaining** metric and alert before exhaustion. Query tools must be disconnected when not in use because open connections can prevent serverless auto-pause and consume compute allowance.

## Storage and retention discipline

The 32 GB data allowance is a hard operating budget for this profile. Keep high-volume payloads out of relational rows where they are not required for reconciliation or audit. Financial records that are required for reconciliation must not be deleted merely to save space; instead, growth must be measured and product ingestion bounded before the free envelope is exhausted.

Backup/restore capabilities are also constrained under the free offer. The free-only profile must not claim paid-tier disaster-recovery characteristics. Any future requirement for longer retention, geo-redundancy, failover groups, or capacity beyond the free envelope requires an explicit architecture/cost decision rather than an automatic upgrade.

## Validation boundary

CI validates checked-in SQL migrations and Kysely behavior against Floci AZ's managed SQL data plane and validates application contracts without paid Azure resources. That is deterministic repository evidence, not proof of a live Azure SQL deployment.

The following remains an external-only release gate until real Azure resources are supplied and exercised:

- create/identify the target Azure SQL free-offer database with auto-pause-on-limit behavior;
- apply the committed Kysely-managed SQL migrations to that target;
- run a production connectivity and migration smoke test without printing the connection string;
- verify the target reports the intended free-offer configuration and remaining allowance.

Never place `DATABASE_URL`, Azure credentials, access tokens, or other secret values in this document, CI artifacts, logs, or commits.
