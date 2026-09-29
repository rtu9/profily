# Protected production deployment workflow validation — 2026-09-29

Validated branch: `production/razorpay-floci-hardening`

Validated commit: `1a4d5121af945f0bf3e73abdc8d7de735a7207df`

GitHub Actions CI run: `36597897996` — passed.

## Validated scope

- Production deployment is separated from ordinary CI in `.github/workflows/deploy-production.yml` and is manual (`workflow_dispatch`).
- The deployment job targets the GitHub `production` environment and therefore can use environment protection configured in GitHub.
- Workflow permissions are least-privilege (`contents: read`).
- Deployment refuses to continue unless `AZURE_STATIC_WEB_APPS_API_TOKEN` and `DATABASE_URL` are supplied as protected secrets; no secret values are stored in the repository.
- Prisma migrations run before the production build/deployment.
- The target remains Azure Static Web Apps with the managed API and Azure SQL/Prisma architecture.
- CI run `36597897996` passed the repository's deterministic Floci AZ production gate for this exact commit.

## Not claimed

This receipt does not claim a live Azure deployment or live Azure SQL migration. Those remain external-only gates until real protected credentials/resources are exercised. It also makes no claim of live Razorpay, RazorpayX, or configured AI-provider verification.
