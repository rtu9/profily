# Configurable structured-hiring platform

The product display name, slug, resource prefix, cookie prefix, queue names, demo database name, and Azure resource names are configuration. The repository deliberately avoids embedding a brand name in runtime/source identifiers so the owner can rebrand or redeploy under a new project name without changing application code.

The product is a structured-profile hiring platform. Candidates maintain one authoritative profile and may opt into automated applications for eligible roles synchronized from an external job-feed provider. Recruiters search deterministic profile fields instead of screening resumes, and background-verification providers can attest scoped claims through consented tickets.

This repository is a handoff implementation baseline plus product/architecture contract. Job discovery is isolated behind a provider-neutral `JobFeedProvider`; FreeHire is the default v1 feed. Application execution remains a separate Playwright-based capability so job-feed providers can change without rewriting matching or application automation.

## Naming and configuration contract

Set `APP_NAME`, `APP_TAGLINE`, `APP_SLUG`, `RESOURCE_PREFIX`, `APP_COOKIE_PREFIX`, and their required `NEXT_PUBLIC_*` counterparts for a deployment. Infrastructure must derive individual Azure resource names from `RESOURCE_PREFIX`; source code must not embed the product name in cookies, queues, images, database names, service names, or storage identifiers. `@app/*` is the intentionally neutral internal package scope.

Environment variables are for deployment/bootstrap configuration and secrets required before the owner can use the control plane. Runtime commercial behavior is database-driven. In particular, plan names, prices, billing periods, Dodo product IDs, coupons, queue entitlements, verifier commission policies, and BGV commercial settings belong in owner/admin UI rather than environment variables.

Application source is TypeScript. Configuration/data languages remain native to their tools (JSON, CSS, HCL, SQL, YAML, Markdown, Dockerfile). No JavaScript source/configuration files may be tracked, and `apps/web/public` must never contain tracked `.js`, `.mjs`, `.cjs`, `node_modules`, package archives, or vendored packages. The single global CSS file is an immutable contract and must remain byte-for-byte unchanged unless the owner explicitly changes that contract.

## Commercial control plane

Custom plans are created by owners/admins in **Admin → Plans**. Recurring plans store a Dodo-supported interval unit (`Day`, `Week`, `Month`, or `Year`) and integer interval count, so the product never assumes monthly/yearly billing. Changing price, cadence, currency, or entitlements creates a new immutable plan version; existing subscriptions can remain grandfathered on the version they purchased.

The owner enters the single Dodo merchant API key, webhook key, and test/live mode in **Admin → Integrations**. Those credentials are encrypted server-side and are not returned by read APIs. Dodo is the only v1 payment implementation.

For background verification, the intended commercial flow is Dodo-only and two-legged. The requester pays through the platform owner's Dodo merchant account. The platform snapshots the verifier base fee and owner commission. After the verifier completes a valid Approved or Rejected outcome and the ticket becomes payable, the platform groups payable lines into a Dodo payout batch for that verifier/currency. The desired second leg is then a Dodo-managed provider disbursement to the verifier, not a manual bank transfer and not another processor.

Dodo explicitly markets its Distribution product for worldwide payouts to partners, creators, and vendors. Its public developer payout docs reviewed here still describe merchant settlement/read APIs rather than the concrete Distribution recipient/send API needed by this repository. The repository therefore models Dodo recipient IDs, payout IDs, idempotency, statuses and reconciliation now, while deliberately blocking payout submission until Dodo Distribution is enabled/approved for the owner's account and the supported interface is supplied. BGV collection approval and provider-disbursement approval are recorded separately.

Candidate-level BGV refunds are also Dodo-only. Consent/SLA refund-due items are processed against Dodo's authoritative payment line items and submitted as partial refunds for the candidate's snapshotted pre-tax quote. Refund POST retries are disabled; signed Dodo refund webhooks finalize accounting, while ambiguous submission results are held for operator reconciliation rather than blindly retried.

The application must never invent an undocumented Dodo endpoint, repurpose the owner's payout accounts as verifier accounts without Dodo documentation, or silently switch providers. See `docs/PAYMENTS.md` and `docs/DODO-BGV-DISBURSEMENT.md`.

## Stack

Next.js static export + React, Tailwind CSS v4 + DaisyUI, Azure Functions, Azure SQL, Azure Queue Storage, Azure Container Apps Jobs for bounded Playwright workers, Prisma for SQL Server, AgentOrbit as the only AI gateway, Dodo Payments, Google Identity/Gmail API, Playwright, Biome, Terraform, provider-neutral CI commands, and Floci-AZ for local Azure-compatible infrastructure where supported.

Use Node 22+ and npm workspaces. Local development uses Docker Compose Watch; no Nix/flake workflow is part of the contract.

## Start locally

Copy `.env.example` to `.env`, set the product identity variables, and configure the bootstrap Google/session/database values needed for the chosen runtime mode. For an external-service-free UI/data path, install dependencies and run `npm run dev:demo`. For the Azure-emulated local path, use Docker Compose Watch with Floci-AZ as documented in `docs/DEPLOYMENT.md`.

The owner account is bootstrapped with `OWNER_GOOGLE_EMAIL`. Once that Google identity has signed in and received the system-owner role, remove the bootstrap value from the production environment if operationally convenient. Dodo merchant credentials are then entered through the owner UI rather than deployment env.

## Quality gates

Run `npm run contract`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` after dependencies are installed. Do not claim deployment/runtime verification unless those commands and the relevant provider integration tests were actually executed.

## Deployment

The production orchestrator is `npm run deploy:azure -- --environment production`. Azure CLI is expected to already be authenticated. It runs quality gates/builds, Terraform plan/apply, SQL migration, OCI worker publication, Container Apps Job configuration, Static Web Apps deployment, and a health check. The worker registry is selected from `WORKER_IMAGE` or CI-provided registry metadata; no source-hosting provider is required. It deliberately fails if no reviewed Prisma `migration.sql` exists. This creator environment could not install dependencies or run Terraform/Azure/Docker, so treat `docs/HANDOFF.md` as the exact verification record and complete those gates before a real deployment.

Read first: `docs/PRD.md`, `docs/PRODUCT-AUDIT.md`, `docs/JOB-FEED-AUTOMATION-DECISION.md`, `docs/CONFIGURATION.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY-PRIVACY.md`, `docs/PAYMENTS.md`, `docs/AGENT-AUTOMATION.md`, `docs/DEPLOYMENT.md`, and `docs/HANDOFF.md`.
