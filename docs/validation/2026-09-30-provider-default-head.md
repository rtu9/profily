# Provider-default hardening validation — 2026-09-30

Validated branch: `production/razorpay-floci-hardening`

## Deterministic CI evidence

- Commit `6bfbf61ff0b4b0642fed1ad3b165b38a95cb4ef7` completed GitHub Actions CI run `36633703180` successfully.
- The CI workflow applies Prisma migrations to a disposable SQL Server instance, runs the repository contract, lint, typecheck, unit/contract tests, production build, deterministic Playwright, and the Floci AZ integrated production Playwright path.
- CI evidence upload remains configured with `retention-days: 1`.

## Remaining Phase 2 blocker

The database migration that removes legacy provider defaults is validated, but the Prisma schema still declares provider-specific `@default("dodo")` values on financial/provider-owned fields. Phase 2 must remain open until those schema defaults are removed and all creation paths supply provider attribution explicitly.

The next implementation increment should remove those Prisma defaults together with the corresponding application/fixture updates and then validate the complete disposable-SQL/Floci/Playwright gate. Historical provider attribution must not be rewritten.

## External-only gates

No live Azure, Azure SQL, Razorpay, RazorpayX, or AI-provider validation is claimed by this receipt. Those checks require real credentials/resources and remain external-only gates.
