# Azure SQL free production profile

> **SUPERSEDED HISTORICAL PROFILE — do not use for current Profily deployment.** The current application DB target is PostgreSQL + Supabase + Drizzle under issue #23. Terraform still provisions Azure SQL, which is a tracked mismatch and must be reconciled; the old free-offer operating assumptions below are not the accepted target. See CURRENT-STATE-2026-11-04.md.

This document defines the database operating envelope for the application's **free-forever production profile**. It is an architecture constraint, not a recommendation to silently fall through to paid capacity.

## Required Azure SQL configuration

The application uses Azure SQL Database through the checked-in Kysely/MSSQL adapter and reviewable SQL migrations. For the free-only production profile, provision an Azure SQL Database with the Azure SQL Database free offer and keep **Behavior when free limit reached** set to **Auto-pause the database until next month**.

Do not switch the production-free database to **Continue using database for additional charges**. That setting permits paid overage and, per Microsoft's free-offer documentation, cannot be reverted to the free amount with auto-pause. A deployment that requires paid overage is outside the binding free-forever footprint.

As documented by Microsoft for the current Azure SQL Database free offer, each eligible free-offer database receives a monthly allowance of:

- 100,000 vCore seconds of serverless compute;
- 32 GB of data storage; and
- 32 GB of backup storage.

The allowance resets each calendar month. The offer currently permits up to 10 free General Purpose databases per Azure subscription, but the application must not depend on database sharding merely to evade capacity limits.

Canonical Microsoft reference: `https://learn.microsoft.com/azure/azure-sql/database/free-offer`

## Exhaustion behavior is an availability constraint

With free-limit auto-pause selected, exhausting the monthly compute or storage allowance makes the database inaccessible until the next calendar month. The application must treat this as an explicit degraded/unavailable state rather than retrying aggressively, provisioning paid capacity, or silently changing the exhaustion policy.

Operational consequences:

- API paths must use bounded retries/backoff and must not create retry storms while Azure SQL is unavailable.
- User-facing operations that require durable state must fail clearly and safely; financial actions must never be reported successful without durable, authoritative state.
- Payment and payout reconciliation must remain possible after database availability returns. Provider webhooks and retries must be idempotent so delayed/replayed delivery cannot double-charge or double-pay.
- Long-running local query tools must be disconnected when not in use because open connections can prevent serverless auto-pause and consume the monthly vCore allowance.
- Operators should monitor Azure's **Free amount remaining** / **Free amount consumed** metrics and alert before exhaustion. A 10,000-vCore-second remaining threshold is a reasonable early warning because it represents 10% of the monthly compute allowance.

## Storage and recovery tradeoffs

The free-only profile accepts the free-offer limitations rather than adding a paid database dependency. Under the auto-pause-at-limit option, Microsoft documents a maximum of 4 vCores and a maximum database size of 32 GB. Long-term backup retention is unavailable, point-in-time restore retention is limited to seven days, and backup storage uses locally redundant storage.

Accordingly:

- keep financial/provider records compact and indexed for their actual access patterns;
- bound potentially unbounded application lists with pagination/cursors;
- avoid storing large documents, raw media, or browser artifacts in Azure SQL;
- retain only the webhook/provider payload data required for audit and reconciliation, subject to privacy/security policy;
- monitor data growth before it approaches 32 GB; and
- document any future requirement for stronger retention, geo-redundancy, or higher availability as a deliberate architecture change rather than silently enabling a paid feature.

## Kysely/serverless behavior

Serverless request handlers use the process-level Kysely/MSSQL database client and bounded Tarn pool settings rather than constructing a new client for each request. This reduces connection churn while preserving Azure SQL compatibility. Better Auth uses the Kysely adapter against the same SQL boundary.

CI applies the checked-in Kysely migrations to Floci AZ's managed Azure SQL data plane without starting a separate SQL Server. Floci AZ is deterministic integration evidence; it does not constitute live Azure SQL validation.

## Production validation boundary

CI can validate schema shape, migrations, Kysely repository behavior, contracts, and degraded-state handling. It cannot prove the state of a real Azure subscription or database without credentials and a real target.

Before declaring live production readiness, an operator with the real Azure target must verify, without exposing secrets:

1. the database has the free offer applied;
2. free-limit exhaustion behavior is set to auto-pause until the next month, not paid overage;
3. the expected monthly free allowance is visible in Azure metrics;
4. the application can connect through its server-side secret configuration; and
5. migration status is current.

Record only non-secret evidence (resource state, timestamps, run/deployment identifiers, and redacted configuration status). Never commit connection strings, passwords, access tokens, or provider credentials.
