# Provider-default migration CI validation — 2026-09-30

Validated commit: `9f7b739d63445350e6122afcb7fcfb8af05fea0a`

GitHub Actions run: `36624210759`

Result: pass.

## Scope validated

- Added `packages/db/prisma/migrations/20260930000000_remove_provider_defaults/migration.sql`.
- The migration uses SQL Server catalog metadata to discover and drop the ten legacy provider default constraints rather than depending on generated constraint names.
- The migration does not rewrite existing financial rows, preserving historical provider attribution.
- The repository remains on Prisma with the SQL Server provider for the Azure SQL production target.
- The full Floci AZ-centered CI gate passed for this commit, including the repository contract, disposable SQL Server/Prisma migration path, lint, typecheck, tests, production build, deterministic Playwright, and Floci-backed production Playwright.

## Not yet claimed

This receipt does not close the Phase 2 provider-default checklist item. The Prisma schema still declares legacy provider defaults, so a later schema/application increment must remove those declarations and require explicit provider attribution in creation paths before the item can be marked complete.

No live Azure SQL, Razorpay, RazorpayX, or AI-provider validation is claimed here.
