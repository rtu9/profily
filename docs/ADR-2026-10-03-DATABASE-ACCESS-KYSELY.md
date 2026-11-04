# HISTORICAL ADR — Kysely for Azure SQL database access

Date: 2026-10-03  
Status: **SUPERSEDED.** Do not use as the current database decision. Profily's current accepted target is PostgreSQL + Supabase + Drizzle in [issue #23](https://github.com/imxade/profily/issues/23). The source now uses Drizzle/PostgreSQL; Terraform still provisions Azure SQL and must be reconciled before production acceptance. See [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md).

## Decision

Use Kysely as the application database/query layer for Microsoft SQL Server / Azure SQL. Remove Prisma completely after the migration is validated. Do not keep Prisma as a runtime fallback, migration fallback, or parallel data-access path.

The target remains Azure SQL under the free-offer/free-only operating profile. This ADR changes only the TypeScript database integration layer; it does not change the database engine or the free-only deployment constraint.

## Why Kysely instead of Drizzle for this repository

Drizzle now has native MSSQL support, but its current official MSSQL setup requires the release-candidate packages (`drizzle-orm@rc`, `drizzle-kit@rc`) and its MSSQL support was introduced in the v1 beta stream. Kysely currently ships a built-in Microsoft SQL Server dialect using `tedious` plus `tarn`. For a production hardening branch whose database target is Azure SQL, prefer the stable built-in MSSQL path over adopting an RC ORM/tooling surface.

Re-evaluate Drizzle only after its MSSQL support is stable and a concrete repository requirement justifies another migration. Do not introduce both libraries.

## Required migration shape

1. Preserve the existing SQL Server/Azure SQL physical schema and historical financial/provider attribution.
2. Introduce one pooled/reused Kysely connection boundary in `@app/db`; `DATABASE_URL` remains required and missing/invalid configuration must fail explicitly.
3. Define/generated database types must represent the existing schema without adding provider defaults or fabricated values.
4. Port repository classes and direct Prisma call sites to Kysely. Prefer repository/domain ports for financial, identity, profile, verification, billing, payout, and worker flows rather than leaking Kysely throughout domain code.
5. Replace Prisma migration execution with an explicit SQL/Kysely migration mechanism that is deterministic in CI and Azure SQL compatible. Existing reviewed SQL migrations may be retained as historical migrations if needed; do not rewrite already-applied history destructively.
6. Replace seed behavior with deterministic test/development fixtures only. Production deployment must not seed dummy/sample users, payments, payouts, plans, or provider records.
7. Remove `prisma`, `@prisma/client`, `@prisma/adapter-mssql`, generated Prisma client output, Prisma schema/runtime imports, Prisma scripts, and dead Prisma documentation only after all call sites and migration paths have moved.
8. Add a repository contract that fails CI if active production code reintroduces Prisma or provider-specific database defaults.

## No-fallback rules

- No automatic fallback from Kysely to Prisma or raw ad-hoc production queries.
- No provider default such as `dodo`, `razorpay`, or `razorpayx` on financial records where provider attribution is required. Creation paths must supply it explicitly.
- No synthetic records when database/provider configuration is absent or a dependency fails.
- No swallowed migration/query errors. Return sanitized actionable application errors while retaining safe server-side diagnostics.
- Test fakes are allowed only behind explicit test-only boundaries and must never activate from production configuration.

## Validation before Prisma removal is declared complete

- Typecheck/build passes with no Prisma-generated types.
- Repository/domain tests cover the migrated query paths.
- Disposable SQL Server CI applies migrations from an empty database and exercises representative reads/writes/transactions.
- Duplicate/reordered financial-event and payout-idempotency tests pass.
- Floci AZ production gate and deterministic Playwright suites pass.
- Repository-wide search finds no active Prisma runtime/tooling dependency or Dodo runtime/provider fallback; intentionally retained historical migration/evidence text must be clearly historical.
- CI artifacts remain retained for exactly one day.

## Local/live validation boundary

The local production agent must subsequently validate the same migration against the actual Azure SQL free-offer target before production readiness is claimed. It must not use `push`-style destructive schema synchronization against production; production changes must be reviewable migrations with an explicit rollback/recovery plan.
