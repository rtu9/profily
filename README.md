# Configurable structured-hiring platform

This repository contains a configurable structured-profile hiring platform. Candidates maintain authoritative profiles, recruiters search approved profile fields, and verification requests are handled through consented tickets and provider-backed financial reconciliation.

All deployment identity is configuration: `APP_NAME`, `APP_TAGLINE`, `APP_SLUG`, `RESOURCE_PREFIX`, `APP_COOKIE_PREFIX`, and their `NEXT_PUBLIC_*` build-time values. Runtime and infrastructure code must not embed the product name in cookies, queues, images, database names, or Azure resource identifiers.

## Production architecture

The release path is deliberately narrow:

- `apps/web` is a Next.js static export hosted by Azure Static Web Apps Free.
- `apps/api` is packaged as a Node 22 Azure Functions HTTP application and hosted by the managed Functions boundary. Floci AZ hosts this same Functions package in deterministic CI.
- Azure SQL is the system of record. `packages/db` uses Kysely's MSSQL dialect and checked-in SQL migrations; Prisma is not a runtime or migration dependency.
- Razorpay owns requester payment intake and refunds. RazorpayX independently owns verifier disbursements. Application pricing, coupon rules, eligibility, idempotency, and reconciliation remain local.
- AgentOrbit is consumed through the application AI port using the Vercel AI SDK and an OpenAI-compatible endpoint. CI uses a deterministic adapter; live inference requires an explicitly supplied deployment credential.
- Azure Queue Storage remains the bounded work boundary. Browser automation is an explicit scale-to-zero worker capability, not an always-on API or a browser loop inside a request function.

There is no direct production Node API server, custom web server, standalone MSSQL service, synthetic Functions mode, silent provider fallback, or legacy payment provider path.

## Configuration

Copy `.env.example` to an untracked `.env` and fill deployment-specific values. Secrets and provider credentials never belong in source control. Razorpay and RazorpayX credentials are entered through the owner-controlled Integrations UI and stored encrypted; base URLs and Azure connection settings are deployment configuration.

The owner bootstrap email is only for initial Google sign-in. Remove it after bootstrap where operationally appropriate. See `docs/CONFIGURATION.md` for the environment matrix and `docs/PAYMENTS.md` for provider behavior.

## Deterministic validation

```sh
npm ci
npm run contract
npm run lint
npm run typecheck
npm test
npm run build
```

The final Playwright gate requires the built static export, a running Floci AZ Functions service, and Floci-managed Azure SQL. Run `npm run test:e2e:floci` only with those services provisioned; it must fail when required configuration is absent rather than switching to a mock or direct API server. CI provisions that topology in `.github/workflows/ci.yml`.

CI-only Better Auth authorization fixtures and schema seed data are never production behavior or production evidence.

## Azure deployment

Review `infra/terraform` and the deployment workflow before applying any plan. The intended footprint is Azure Static Web Apps Free, Azure SQL's eligible free offer, storage/queue services, and only explicitly bounded worker resources. Do not commit Terraform state or deployment output containing secrets. The custom domain is supplied through `AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN`; DNS instructions generated for the requested hostname are kept in an untracked local Markdown file.

Read `AGENTS.md`, `docs/START-HERE.md`, `docs/ARCHITECTURE.md`, `docs/CONFIGURATION.md`, `docs/PAYMENTS.md`, `docs/DEPLOYMENT.md`, `docs/NO-FALLBACKS.md`, and `docs/LOCAL-PRODUCTION-HANDOFF.md` before operating the deployment.
