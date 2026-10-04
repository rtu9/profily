# Architecture

## Deployment shape

The release artifact is a static Azure Static Web Apps export plus a separately packaged managed Node 22 Functions application. Browser requests use the public SWA-shaped URL; `/api/*` crosses the hosted Functions boundary. CI reproduces that route through Floci AZ and never starts a direct API server for production-path evidence.

Azure SQL is the relational system of record and is accessed through Kysely's MSSQL dialect. Azure Queue Storage carries bounded work identifiers. Razorpay handles requester collection/refunds, RazorpayX handles verifier payouts, and AgentOrbit is behind the application AI port. Google OAuth is currently limited to Better Auth SSO identity scopes; no mailbox provider is active.

## Modules

- `packages/domain`: provider-free entities, policies, state machines, validation, matching, ranking, and the AI completion port.
- `packages/shared`: transport/result/env helpers safe to share across web, API, and worker code.
- `packages/db`: Kysely connection/pool, SQL migrations, compatibility repositories, and test/development-only seed data.
- `packages/integrations`: Azure Queue, Razorpay, RazorpayX, AgentOrbit via Vercel AI SDK, job-feed, and document adapters.
- `apps/web`: static UI only; it has no server secrets or database access.
- `apps/api`: Azure Functions handlers for auth, profiles, admin, verification, billing, webhooks, and queue orchestration.
- `apps/worker`: bounded Playwright execution behind a replaceable queue/worker capability; it is not part of the always-on HTTP path.
- `scripts/deploy-floci-functions.ts`: builds the Functions ZIP and deploys it through Floci's management surface for deterministic CI/local validation.
- `scripts/serve-swa-static.ts`: test-only static shell that serves `apps/web/out` and forwards API calls to the Floci Functions invocation URL.
- `infra/terraform`: reviewed Azure resource declarations; state is always external and untracked.

## Data and security boundaries

Candidate-visible, recruiter-visible, protected, and verifier-scoped fields remain separate. OAuth refresh tokens and external portal credentials are encrypted application data. AI receives purpose-built context, never repository access. Financial records retain provider, external identifiers, amount/currency, timestamps, and idempotency/reconciliation data. Every admin and financial mutation is authorized at the Functions/data boundary and audited.

## Cost and failure model

Static content is CDN-hosted. Functions are bounded request/response handlers. Queue messages contain IDs/version references rather than full candidate records. Worker executions are finite and scale-to-zero where the selected Azure capability supports it. Database/provider/AI failures are explicit and user-visible through sanitized errors; no demo data or alternate provider is silently substituted.

## Test fixtures

Production has no client-side database, demo identity, sample records, or alternate repository. CI may seed an isolated schema and create explicitly authorized Better Auth test sessions in `APP_MODE=test`; those fixtures are test-only and never activate in a production build or live runtime.
