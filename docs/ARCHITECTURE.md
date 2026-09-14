# Architecture

## Deployment shape

`apps/web` is a Next.js static export hosted on Azure Static Web Apps Free. `apps/api` is a TypeScript Azure Functions v4 managed API deployed with the Static Web App and kept to short request/response, authorization, queueing and webhook work. `apps/worker` is a Playwright container executed as bounded Azure Container Apps Jobs for browser work; it is not embedded in a request function. Azure SQL is the relational system of record. Azure Queue Storage decouples discovery/application work. Gmail remains the canonical email store.

This split intentionally rejects a function-per-browser-click architecture. A browser session has mutable state (cookies, DOM, navigation and CSRF state), so tearing it down after every Playwright action would increase cold starts, token usage, complexity and failure rate. The durable unit is instead one bounded application attempt/job with a hard deadline; inside that job the deterministic blueprint executes multiple browser actions without asking AI unless a declared ambiguity occurs. Short serverless Functions still perform individual API/queue/payment/mail boundary operations.

## Modules

- `packages/domain`: provider-free entities, policies, queue/job matching, ranking, normalization, state machines and schemas.
- `packages/shared`: transport/result/env helpers safe to share across web/API/worker.
- `packages/db`: Prisma SQL Server schema/repositories and seed/migrations.
- `packages/integrations`: Google/Gmail, Dodo, AgentOrbit, Azure Queue and external-document validation adapters.
- `apps/web`: presentation and demo data adapter. No server secrets.
- `apps/api`: authentication/authorization, profile/recruiter/admin/BGV/billing endpoints, webhook ingestion and queue orchestration.
- `apps/worker`: bounded application execution and application-blueprint learning using Playwright.
- `infra/terraform`: production Azure resources.
- `scripts`: TypeScript-only developer/deployment orchestration.

## Data boundaries

The candidate profile separates recruiter-visible/job-related fields from protected application-only fields and verifier-scoped evidence. Gmail OAuth refresh tokens and external portal credentials are encrypted application data. AI calls receive a purpose-built candidate/application context, not raw repository access. Verifier access is derived from an open ticket and requested categories. Admin access is RBAC checked per operation and audited.

## Serverless/cost model

Static content is CDN-hosted. APIs perform one database operation/orchestration unit and return. Queue messages are small IDs/version references rather than full candidate records. Container jobs scale to zero and terminate after a single bounded task. Job-feed synchronization and matching run per cycle, not per candidate page view. The platform caches normalized upstream jobs and the last successful snapshot. Blueprints and generic answers are reused. Premium personalization is generated only for a candidate/job/question that will actually be queued.

## Demo mode

Demo mode uses the same domain contracts and page components but swaps production HTTP/auth with a browser PGlite repository and deterministic demo identity. No production data, Gmail token or payment credential is used. This is both the showcase and deterministic browser-test mode. It is not a security bypass compiled into production behavior: `APP_MODE=production` server endpoints reject demo authentication.
