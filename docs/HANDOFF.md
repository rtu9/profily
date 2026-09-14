# Astra continuation handoff

## Current handoff state

This repository contains the consolidated PRD and product-audit amendments; architecture, security, verification, payment and automation contracts; deterministic domain algorithms; a Prisma SQL Server model; a statically exported Next.js/DaisyUI web application with demo-mode data; an Azure Functions API; Google/Gmail, Dodo, AgentOrbit and Azure Queue integration boundaries; a bounded Playwright worker; Terraform for the core Azure resources; Docker Compose Watch/Floci-AZ configuration; CI/production GitHub Actions; and a TypeScript Azure deployment orchestrator.

The repository is intentionally brand-neutral. `APP_NAME`, `APP_TAGLINE`, `APP_SLUG`, `RESOURCE_PREFIX` and related configuration determine presentation/runtime resource identity. Commercial configuration such as plans, billing periods, coupons, BGV commission policies and Dodo product references is database/owner-UI state rather than deployment environment configuration.

## What was actually verified in the creator environment

On 10 September 2026 the following offline/static checks were completed against the packaged tree:

- Node 22.16.0 and npm 10.9.2 are present.
- 75 `.ts`/`.tsx` files were parsed with the installed TypeScript compiler API; there were no TypeScript syntax diagnostics.
- The tree contains zero `.js`, `.mjs` or `.cjs` files outside ignored/generated locations.
- `apps/web/public` contains no forbidden JavaScript/package artifacts.
- `apps/web/src/app/globals.css` matches the owner-supplied immutable CSS contract byte-for-byte.
- A case-insensitive repository scan found no legacy product-name aliases; runtime branding is configuration-derived.
- GitHub Actions YAML and repository JSON files are syntax-checked during packaging.
- The worker was corrected to dequeue Azure Queue messages itself. An event-triggered Container Apps Job is scaled by queue depth; the scaler does not inject the queue payload into the container.
- Worker retry handling now uses delayed queue visibility, bounded attempts and a dedicated dead-letter queue.
- Owner-managed percentage coupons now have a dedicated UI/API and synchronize Dodo-supported basis-point discounts with start/expiry, total-use, per-customer, subscription-cycle and exact-plan-version restrictions. Plan-family/audience scope is revalidated server-side at checkout.
- Dodo webhook reconciliation now separates `succeededAt` from current financial status, orders payment/refund/dispute updates by provider timestamp, keeps webhook processing retryable/idempotent, and avoids re-granting entitlements after later refunds.
- BGV consent/completion is candidate-level: only the candidate can consent to their ticket item, only the assigned verifier can complete it, rejection requires a reason, and valid Approved/Rejected completion earns the candidate-level verifier payable unless SLA/refund/financial holds apply.
- Verifier payout batches are candidate-level and are fully revalidated immediately before the external Dodo side effect, so a refund/dispute/consent or financial-state change after draft creation blocks submission rather than paying stale lines.
- Candidate-level BGV refunds are implemented against the pinned Dodo SDK contract: the API retrieves authoritative Dodo payment line items, identifies the configured BGV product line, submits the candidate's snapshotted pre-tax quote as a partial item refund with `tax_inclusive: false`, disables SDK retries on the financial POST, and uses Dodo refund webhooks as the accounting finalizer. Consent/SLA `refund_due` items are swept one at a time by a bounded timer; explicit provider failures require an admin retry, while ambiguous submission failures enter financial review instead of being blindly retried.

Dependency installation was attempted but the environment's npm/network path timed out, including a five-minute attempt. Consequently there is no generated `package-lock.json`, no `node_modules`, and no honest compile/typecheck/build/E2E result from this environment. CI therefore uses `npm install` until Astra successfully creates and commits the lockfile; after that, change CI/deploy to `npm ci`.

Terraform is not installed in the creator environment and an attempt to fetch the current HashiCorp binary failed because the container cannot resolve external DNS. The Terraform files were rewritten to remove known HCL issues, but **`terraform fmt`, `terraform init` and `terraform validate` have not been executed here**. Azure CLI, GitHub CLI and Docker are also absent, so no Floci-AZ or real Azure deployment was claimed.

## Known continuation gates

### 1. Generate and review the initial SQL Server migration

`packages/db/prisma/schema.prisma` is extensive, but this environment could not install Prisma and therefore could not generate the first migration. `packages/db/prisma/migrations` currently contains only the lock file. The deployment orchestrator deliberately refuses a production deployment unless at least one reviewed `migration.sql` exists.

After dependency installation, generate the initial SQL Server migration against an appropriate development/shadow SQL Server, inspect it, commit it, then run `prisma migrate deploy` against the target. Do not bypass this protection with `db push` in production.

### 2. Resolve package/API build drift after install

Run the repository gates after installation and fix any current SDK/Prisma/API type changes rather than weakening types. In particular verify Prisma 7 SQL Server adapter behavior, Dodo SDK calls, Azure Queue SDK calls, Google OAuth scopes and Azure Functions v4 registration.

### 3. Verify Static Web Apps managed-Functions packaging for this monorepo

The deployment script builds the workspaces and invokes SWA CLI with `apps/web/out` plus `apps/api`. Microsoft documents `--api-location` as the API source directory, but this exact npm-workspace/private-package layout has not been deployed from this environment. Confirm that the managed API build resolves internal `@app/*` workspaces and generated Prisma artifacts. If it does not, add a deterministic TypeScript build/staging step that packages the API and its required runtime dependencies without introducing tracked JavaScript source files. Do not switch away from the documented architecture merely to hide a packaging issue.

### 4. Validate Terraform and Floci-AZ

`FLOCI_AZ_IMAGE` is configuration-driven. `.env.example` currently follows the stable `latest` stream for developer convenience; pin a reviewed version for reproducible CI/release verification and record the exact image used.


Run `terraform fmt -check -recursive infra/terraform`, `terraform init -backend=false`, and `terraform validate` first. Then plan against authenticated Azure. Exercise Floci-AZ as far as its current resource/provider coverage allows; document emulator gaps rather than changing the production database or resource model to satisfy the emulator.

### 5. Dodo BGV Distribution

Read `docs/DODO-BGV-DISBURSEMENT.md`. The product intent is Dodo for both payment legs: customer collection into the owner merchant account, then Dodo Distribution/provider disbursement to the BGV provider after the payable is earned. Dodo publicly markets Distribution for partner/creator/vendor payouts, but the public developer material reviewed for this handoff did not expose a verified recipient/create-disbursement API contract. Do not guess an endpoint. Wire that capability only when the owner's Dodo account has the required Distribution access and Dodo provides the supported interface.

BGV customer collection approval and provider-disbursement capability are separate gates. No alternate payment processor or implicit manual bank-transfer fallback belongs in v1. Candidate-level Dodo refund initiation/reconciliation is implemented, including authoritative line-item lookup for partial bulk refunds and metadata correlation back to the candidate item. Astra must test this in Dodo test mode, verify the provider's tax behavior for `tax_inclusive: false`, and add an operator reconciliation action for the rare `submission_unknown` case before calling refunds production-complete.

### 6. Google restricted-scope launch work

The Gmail integration expects the narrowest viable restricted mailbox scope, currently `gmail.modify`, and encrypted refresh tokens. Public launch with restricted Gmail data requires Google's applicable verification/security process. Keep agent access behind scoped mailbox brokers rather than exposing OAuth credentials or unrestricted mailbox state.

## Astra priority order

1. Install dependencies, generate and commit the lockfile, and switch automation to `npm ci` after the lockfile exists.
2. Run `npm run contract`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`; fix all failures without relaxing the product/security contracts.
3. Generate/review/commit the initial Prisma SQL Server migration and verify migration/seed behavior.
4. Validate Terraform syntax/provider behavior and Floci-AZ coverage.
5. Verify the SWA managed-Functions packaging path and make deployment staging deterministic if needed.
6. Exercise the Azure Queue worker locally and verify dequeue/delete/release/dead-letter/idempotency semantics.
7. Run `npm run deploy:azure -- --environment production --dry-run` with authenticated `az`/`gh`, then a real deployment only after the owner supplies the required bootstrap secrets and approves resource creation.
8. Complete Google OAuth/Gmail against a dedicated test project.
9. Complete Dodo test-mode SaaS checkout/subscription/refund/webhook flows. Enable BGV collection/disbursement only under the capability gates described above.
10. Complete the FreeHire `JobFeedProvider` synchronization path with fixtures, rolling cache, provider-health telemetry, demand-derived query partitioning, and application-destination blueprint health/circuit-breaker behavior.

## Definition of continuation success

The final repository must have no hidden manual infrastructure-construction step. A fresh developer should be able to run demo mode, deterministic tests and local emulation from documented commands. With an already authenticated Azure CLI and GitHub CLI, required bootstrap configuration supplied, external approvals satisfied, and no failing quality gate, the production path should be a single CLI deployment command.

Do not claim a provider integration, test, migration, Terraform validation, local emulator run or Azure deployment succeeded unless it was actually executed and its result recorded here.
