# Phase 1 deployment-boundary validation — 2026-09-30

> Historical receipt for the former checkpoint branch. It is retained for audit history and is not current release evidence.

Validated branch: `production/razorpay-floci-hardening`

Validated commit: `2a4b8411cf62d815e48d607d1c2c7820c7a5906a`

GitHub Actions CI run: `36635567702` — completed successfully.

## Validated boundary

The repository has a production deployment workflow separate from CI at `.github/workflows/deploy-production.yml`.

The workflow is intentionally manual (`workflow_dispatch`), uses least-privilege `contents: read`, targets the protected GitHub `production` environment, and refuses to proceed unless the production environment supplies both `AZURE_STATIC_WEB_APPS_API_TOKEN` and `DATABASE_URL` as secrets. Secret values are not stored in the repository.

Before deployment it applies Prisma migrations using `DATABASE_URL`, builds the production application, and deploys the static web output plus managed API through Azure Static Web Apps. This preserves the Azure Static Web Apps + Azure SQL production boundary and keeps deployment separate from the Floci AZ-centered deterministic CI path.

The validated CI run on the same commit completed successfully after this deployment workflow was present. CI continues to validate the repository contract, disposable SQL Server/Prisma path, deterministic Playwright, and Floci-backed production path. Live Azure deployment is not claimed here because no target subscription or production credentials were exercised.

## Acceptance consequence

The implementation/evidence is sufficient for the Phase 1 requirement that validation be separated from production deployment and that deployment require real Azure credentials/environment protection. The dated production completion plan still contains an unchecked historical line for this item and should be synchronized in a subsequent checklist-only change after this evidence commit itself is green in CI.

## External gates intentionally unchanged

This validation does not claim any live Azure Static Web Apps deployment, Azure SQL migration against the target subscription, Razorpay/RazorpayX transaction, AgentOrbit-compatible AI endpoint call, DNS/custom-domain validation, or provider webhook delivery.
