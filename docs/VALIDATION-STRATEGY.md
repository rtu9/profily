# Validation strategy

**Binding rule:** synthetic/dummy data is permitted only in automated CI. Local/manual physical validation and production validation use real, authorized accounts and real integrations. No fallback is permitted in any environment.

This document is the single validation policy for Profily. It supersedes older duplicated sections that treated dummy accounts/databases as suitable for local/manual browser testing.

## 1. Automated CI — synthetic data only

CI is the only environment allowed to create or use synthetic fixtures, dummy users/accounts, seeded records, disposable dummy databases, fake provider adapters or simulated provider outcomes.

- CI uses an isolated disposable PostgreSQL database and the checked-in Drizzle migrations. Destroy its volumes/data after the job.
- CI fixtures use non-routable domains such as `.test` or `.invalid`.
- Fake Gmail, Google OAuth, AI, search and payment adapters may be used only through explicit test-only injection. Deployable builds/runtime must reject these adapters and CI-only identities.
- CI must not connect to production databases, production queues/storage, real Gmail accounts, production payment credentials or customer data.
- Validate schema, migration, tenant-isolation, concurrency, idempotency, quotas, retry/failure states and UI/API logic using synthetic data.
- Label all CI evidence as CI. It proves only the code and service boundaries actually exercised; it is not live-provider or production evidence.

## 2. Local development and manual physical validation — real authorized accounts

Local/manual validation must not seed synthetic/dummy profiles, use demo accounts, use fake provider success or silently switch to mock services. When a workflow requires identity or an external service, use the real integration and an account explicitly owned or authorized by the operator.

- Use the Google account already authenticated in the available Chrome browser for Google sign-in, Google Cloud Console/OAuth setup and other authorized provider-console setup. Better Auth must perform the real sign-in/session flow; Gmail `gmail.send` remains a separate explicit grant.
- If an OAuth client, API credential, webhook secret or provider setting is required, create it through the provider's official console with the authorized browser account. Store it only in the approved ignored local secret file or deployment secret store. Never export browser cookies/session state or print secret values.
- Use Docker/Compose for local runtime dependencies. PostgreSQL is the local database engine; Floci-AZ emulates only the Azure services it actually supports (for example, Functions/Storage/Queue). Floci-AZ does not emulate PostgreSQL or prove Supabase networking.
- A local database may be freshly provisioned and empty. Create the real operator/QA identity through the actual signup/onboarding flow; do not seed a dummy user or manufacture a production-shaped profile.
- Use actual AgentOrbit/Gemini/search credentials when those providers are part of the journey. Missing credentials or provider failure must fail visibly; do not replace them with a fake adapter outside CI.
- A real Gmail API send requires explicit human approval, a dedicated operator-owned/authorized sender, and a recipient mailbox controlled by the operator for QA. Verify the real provider response and resulting message in the controlled mailbox/Sent view. Never send to researched prospects, hiring contacts, customers or other cold recipients during validation.
- Dodo TEST validation uses real Dodo TEST credentials and Dodo's hosted test checkout, not a fake payment adapter. Test mode does not move real money. Only the Owner may initiate a LIVE payment.
- If the required real account, provider permission, browser session or credential is unavailable, record the precise blocker. Do not make local validation appear green through fixtures or fallback behavior.

## 3. Production acceptance — actual deployment and real production integrations

Production acceptance means exercising the actual deployed Profily web app, managed Azure Functions API, configured worker/queue path, managed PostgreSQL database and real production provider integrations.

- Use real authorized production identities and persisted production data. Do not insert synthetic users, dummy profiles, seeded test records or fake provider results into production.
- Better Auth Google sign-in must use the real configured OAuth client and actual callback on the deployed hostname.
- Gmail authorization must use the approved `gmail.send` scope. A production send mutation requires explicit human approval, a narrow controlled QA sender/recipient and a recorded cleanup/reconciliation plan. Otherwise production smoke checks are read-only.
- Verify actual AgentOrbit/search provider calls, Supabase PostgreSQL connectivity through the deployed API, Azure Queue/Functions behavior, schedules, admin boundaries and persisted outcomes.
- Provider approval, Google verification, account quotas, Azure subscription eligibility, merchant approval, legal clearance and real-money payments are external gates. Do not infer them from CI, Floci, local runs or a screenshot.
- Any production mutation needs preflight, human approval, narrow scope, rollback/cleanup plan and an evidence receipt. A real LIVE Dodo payment is an Owner-only action after the Dodo TEST flow and merchant approval pass.

## 4. Physical browser acceptance

Every changed user journey requires a visible Chrome/Chromium pass through the real UI and network boundary. Automated Playwright is useful supplemental evidence; it does not replace the visible browser run and human inspection.

Minimum flow for each affected journey:

1. Open the intended local/manual or production deployment in the authorized Chrome profile.
2. Complete real Better Auth Google sign-in and any separate Gmail grant required by the workflow.
3. Perform the task through visible controls, keyboard navigation and ordinary page transitions.
4. Observe actual HTTP requests/status codes, redirects, cookies/session behavior, console output and provider responses.
5. Verify the resulting state in the corresponding real non-production or production database/ledger. Do not create dummy rows outside CI.
6. Refresh, revisit deep links, test pause/disconnect, and exercise expected failure states.
7. Check desktop/mobile layout, accessible names, labels, focus, contrast and all six DaisyUI themes where UI changes apply.
8. Capture screenshots or a trace/video and record browser version, URL, source/deployment revision and exact steps.

For real Gmail validation, inspect the controlled recipient mailbox and the user's Gmail Sent view. Gmail API acceptance is not proof of inbox delivery. Never contact a prospect as a test.

## 5. Evidence receipt

Every implementation issue must record evidence appropriate to the environment:

- source commit SHA and branch;
- environment classification: CI, local/manual, Dodo TEST or production;
- build/deployment identity and actual web/API/worker revision;
- database/provider identity and migration/configuration revision (never connection strings or secrets);
- account class and authorized account identifier (never passwords, cookies, tokens or private message content);
- browser/version, device/viewport, URL and ordered steps;
- commands executed and pass/fail output;
- sanitized HTTP/network/provider results and relevant browser-console findings;
- screenshots, trace or video;
- persisted-state, quota, idempotency and queue assertions where applicable;
- authorized production mutations and cleanup/reconciliation evidence;
- failures, unsupported Floci behavior and remaining external gates.

Include CI fixture/database identifiers only in CI receipts. Local/manual and production receipts must identify the real authorized account class without describing it as dummy/synthetic.

## 6. Floci-AZ, Docker and database boundaries

- Use Docker as the only local/CI environment and dependency-packaging mechanism. Do not reintroduce Nix/Flakes or host-installed runtimes/tools.
- Local and CI use the same Docker Compose service graph, pinned container versions, startup/health-check commands and validation entry point, as implemented under #13.
- PostgreSQL is Profily's only database engine. Run PostgreSQL in Docker for local/CI. Do not use Azure SQL/SQL Server as a local alternative.
- Use Floci-AZ only for Azure Functions, timers, queues/storage or other capabilities it demonstrably supports. Do not describe an emulator pass as proof of Azure-hosted behavior.
- Validate Supabase's real connection/pooler and Azure Functions-to-PostgreSQL networking through the actual authorized non-production or production environment; CI/Floci cannot prove those external paths.
- Offline Azure CLI/Terraform validation does not require `az login`. Live resource verification requires an already authenticated/explicitly authorized Azure context; do not attempt interactive login without authorization.

## 7. Issue closure

Do not close an issue from code inspection, documentation, a successful build, typecheck, unit tests, CI mocks, emulator output or a spinner disappearing alone.

Close only when the issue's CI checks pass, the relevant real integration path is exercised, the visible browser journey passes, tenant/security/failure paths are verified, and an environment-labeled evidence receipt is attached. If a real provider approval, production permission, non-sandbox transaction or human action is still required, complete all safe work and leave that external gate explicitly open. Never simulate it or claim it passed.
