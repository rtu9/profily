# Profily continuation — 2026-11-17

## Latest user deployment direction

Neon is the preferred managed PostgreSQL provider; attempt authorized account onboarding before falling back to Azure PostgreSQL if Neon cannot be made usable. Prefer Azure Static Web Apps for the frontend and serverless HTTP/timer functions when required and compatible with the free allowance. Environment variables hold deployment/provider configuration and secrets; never embed credentials in source. Existing owner-managed runtime policy remains separate from credentials. Verify free-tier availability and limits before provisioning; do not assume a service is free forever.

This supersedes the earlier immediate Kubernetes migration request. Track a later Kubernetes-only migration using Flux CD, CloudNativePG and required controllers as an issue. The intended future path has no Docker daemon, Terraform or Crossplane dependency. The latest user permits the current Floci AZ local/CI/VPS direction while that migration is deferred. Floci parity is an intent: verify each supported API and runtime, and record missing behavior. Floci does not implement SWA; investigate a container-hosted static application boundary for VPS instead of claiming SWA emulation. Do not call that production-ready without security, durability and operational validation.

## Work order and scope

Complete Profily first, then Follower Gainer, then Gatherlane. Do not modify Lumenwild or projects_idea. Profily launches outreach first; job-portal automation remains hidden and idle workers should scale to zero. Background verification is deferred to authorized checkers and badges (issue #29), not a marketplace. Keep Dodo intake TEST validation separate from live money; no payouts. Use DaisyUI theme tokens and minimal responsive layout. No GitHub Actions validation: quota exhausted. Push focused commits after relevant local checks; do not claim passing live-provider acceptance from mocks.

## Current local evidence

- Local PostgreSQL 17 initialized from verified Debian packages outside the repository; Drizzle migrations passed. This is adapter/contract testing, not Floci or production parity evidence.
- Monorepo build and typecheck, lint, repository contract check passed during this increment.
- Domain tests: 63 passed; integration tests: 29 passed.
- Database-backed contracts: 44 passed, 4 failed because Azure Queue storage configuration/service is absent. A force-exit runner option was used after tests because connection pools keep test processes open; it does not make failed tests pass.
- Scheduler credential regression: 1 passed; HTTP error privacy regressions: 4 passed.
- Static-artifact Chromium first-visit checks: desktop and mobile passed, with no horizontal overflow. This is not authenticated OAuth or backend end-to-end acceptance.
- UI changes remove role selection from initial outreach onboarding, distinguish sign-in from Gmail authorization, remove invented preview contacts, and remove fixed UI quota claims.
- Security changes require a server-to-server bearer credential on dispatcher/worker HTTP entry points and remove raw exception contents from HTTP error logging.

## Outstanding release gates

Real Google OAuth/Gmail consent, Gemini/provider access, Azure queue and timer runtime, durable-worker execution, Neon production database and migration, Dodo merchant/test configuration and TEST checkout/webhook acceptance, authenticated browser journey, deployment validation and full security review remain incomplete. AI Studio through the stored Browserless profile redirected to Google account selection; no Gemini key was obtained. Never record account identifiers, credentials or bearer links here.

Later verification: Dodo's authenticated dashboard exposed Test Mode despite a pending product-information notice. A scoped sandbox key creation was attempted, but the value captured locally returned HTTP 401 against sandbox products and payments endpoints and was removed. A key created by that attempt may remain in the dashboard; inspect and revoke any unused key before retrying. No successful checkout, webhook, ledger, or payment acceptance has been demonstrated. Production Azure cutover is still unapplied; passing local or mock-provider checks does not establish deployment readiness.

Later security review: the outreach worker now refuses to process when no real pipeline is connected, rather than marking runs complete. A blocked send no longer overwrites prior accepted/uncertain ledger entries, and the unique idempotency reservation prevents concurrent creation of the same attempt. Provider errors are sanitized and ambiguous Gmail sends stay uncertain. Local database/queue contract tests cover these cases; live provider behavior is unverified. The daily send quota check and reservation are still separate operations, so concurrent sends of different drafts can exceed the limit. The dispatcher also does not atomically couple schedule updates with queue insertion. These are production release blockers: implement transactional quota reservation and durable dispatch/outbox recovery, then test concurrency and failures before enabling sending or scheduling.

Correction: the send endpoint now reserves quota and the idempotency key together in a PostgreSQL transaction, serialized per identity. Local concurrent reservation tests pass; real deployment, day-boundary/timezone behavior, crash recovery, and live Gmail acceptance still need independent validation. The dispatcher/outbox blocker remains open. A failure before a reserved send reaches Gmail can leave a conservative `sending` reservation requiring recovery; do not blindly retry it.

Further correction: credential refresh and message formatting now happen before send reservation, so their failures do not leave a reservation. A process crash after reservation can still leave a conservative `sending` record. Email header controls are rejected. The older Floci Terraform harness still provisions emulated SQL Server and application/discovery queues; it does not match the PostgreSQL/outreach-first Azure configuration and must not be presented as full local deployment parity. Reconcile the harness and independently validate Terraform-managed outreach queues and the Functions boundary before claiming emulator parity.

Local Terraform experiment: an isolated pinned Floci instance with ARM and Storage enabled was accessed through a locally trusted HTTPS proxy. Terraform successfully created a resource group and storage account, but direct AzAPI queue creation failed: the emulator's ARM read reported both nonexistent queues as already present, while the storage queue listing was empty. The isolated instance was removed. This is not a successful queue apply, Functions deployment, local parity test, or Azure deployment. Investigate emulator/provider compatibility before replacing the old harness; do not work around it by claiming manual provisioning is Terraform-managed.

Subsequent validation: local PostgreSQL/Floci testing passed 65 domain, 30 integration, 51 contract and 5 deployment-isolation checks, plus lint and typecheck. Browserless loaded the existing production homepage at mobile width with HTTP 200 and no horizontal overflow, but the page still showed the old candidate/recruiter/verification/billing navigation rather than the outreach-first release. The existing site's health endpoint returned HTTP 200; neither observation proves the latest code or integrations were deployed. Azure resource inventory in the active subscription showed existing Profily resources but no matching Follower Gainer or Gatherlane resources. These are point-in-time observations, not production acceptance.

## Later instruction — Terraform deployment and deployed acceptance

The user's latest instruction requires Terraform for Azure deployment now. This supersedes the earlier Terraform exclusion for this work. Final end-to-end acceptance must run against the actual deployed application, not just the local build. Preserve local quality gates before a push/deployment, then test the real first-visit, OAuth/Gmail, context, research, send controls, activity and Dodo TEST workflows. No deployment or production-readiness claim is supported by the current local results alone.

## Subsequent validation and provisioning evidence

- Floci storage-only validation service started from the repository's pinned image without a host Docker socket. PostgreSQL + Floci Queue contract suite now passes 50 tests, no failures or skips. This supersedes the earlier missing-Queue failures as the current local contract result; it does not prove Functions or cloud parity.
- Domain suite passes 64 tests after removing the implicit invented preview recipient. Recipient values must be supplied explicitly; unknown template values remain unresolved.
- Terraform 1.9.8 installed with official checksum verification; existing Azure configuration initialized with provider signature verification and passed `terraform validate`. Its SQL Server/application PostgreSQL mismatch remains unresolved and it has not been applied.
- Neon onboarding through authorized GitHub sign-in succeeded. A free-plan database project is visible in Singapore with PostgreSQL 17 selected. Connection/migrations and production integration remain unverified. Do not record connection strings in repository files.
- No usable Azure CLI/Terraform deployment identity was found in the workspace; a signed-in portal browser is not itself CLI authentication. Real Google OAuth application credentials, AI/search provider configuration and Dodo TEST configuration also remain outstanding.

## Neon migration verification

Neon HTTPS connectivity was verified through the official driver; server reported PostgreSQL 18.7. The initially empty database now has six recorded checked-in migrations and 67 public tables. A second migration run passed. No application/user data was seeded. The deployed application runtime, OAuth, provider integrations and Azure deployment remain unverified.
