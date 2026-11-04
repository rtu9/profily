# CI and local validation contract

**Current snapshot:** 2026-11-04. This document describes the tracked workflow and the gaps that remain; it is not a statement that the full Docker-only contract has passed. See [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md), [issue #13](https://github.com/imxade/profily/issues/13), and [issue #23](https://github.com/imxade/profily/issues/23).

## Current tracked CI workflow

The current `.github/workflows/ci.yml` performs these steps:

1. Runs on `ubuntu-latest` and installs Node.js 22 through `actions/setup-node`.
2. Runs `npm ci --legacy-peer-deps` on the hosted runner.
3. Starts the dependency services in `docker-compose.yml` with `docker compose up -d --wait`. That Compose file currently defines PostgreSQL and Floci-AZ; it does not define the web or API application processes.
4. Applies the Drizzle PostgreSQL migrations and CI fixtures.
5. Installs Playwright Chromium through `npx playwright install --with-deps` on the hosted runner.
6. Runs repository contracts, Docker/database contract, Vite+ lint, TypeScript checks, unit/contract tests, web build, static-export contract, standard E2E and Floci E2E.
7. Uploads sanitized CI evidence artifacts with one-day retention and tears down Compose.

This is evidence of the exact CI steps tracked in the workflow, not evidence that every application process and tool runs inside Docker.

## Outstanding Docker-only parity gaps

The accepted user requirement is one Docker-only local/CI toolchain with the same pinned service topology, commands, startup, health checks and test entry point. That requirement is **not yet fully implemented** in current main:

- Node/npm package installation and Playwright/browser installation still run on the hosted CI runner rather than in pinned containers.
- `docker-compose.yml` starts infrastructure dependencies only; it does not start the Next.js app, Azure Functions API host/package, or a unified validation runner.
- `flake.nix` and `flake.lock` are still tracked.
- `scripts/verify-nix-parity.ts` remains tracked.
- `scripts/terraform.ts` still requires a host `terraform` executable and reports a Nix-shell-specific error when it is absent.
- `scripts/provision-floci-terraform.ts` still invokes `nix run .#floci-az-managed`.
- Historical/active operator docs have been inconsistent about Nix and the managed SQL data plane. Do not follow Nix commands, but do not claim the code-level Nix removal has already happened.

These are blocking M0 tasks under [#13](https://github.com/imxade/profily/issues/13). Remove the Nix files/dependencies and replace the remaining host tool requirements with pinned Docker images/containers or maintained container actions. Add a single documented Docker-based entry point that starts the actual app/API test path as required, then make CI call the same entry point and service definitions. Preserve Next.js/Azure-specific build and deployment commands where they are inherently framework/cloud operations, but run required runtimes/tools inside Docker as agreed.

Do not close #13 based solely on this document correction, the existence of Docker Compose, or a green workflow that still uses host-installed Node/npm/Playwright.

## Database integration boundary

Current app source uses Drizzle ORM with PostgreSQL, and Compose defines PostgreSQL. Current Terraform still provisions Azure SQL and emits a SQL Server connection string. This is incompatible with the app driver and remains a separate blocking deployment mismatch in [#23](https://github.com/imxade/profily/issues/23).

CI should continue using its disposable PostgreSQL service and the same Drizzle migrations as the application. It must not connect to any production database or substitute Azure SQL. Floci-AZ emulates the Azure Functions/Storage behaviors exercised by the tests; it does not prove a real Supabase connection, Azure Functions managed hosting, Azure network access, production credentials or provider approvals.

## CI isolation and evidence

- CI-only credentials, synthetic users, fixtures and fake adapters are allowed only in this isolated workflow.
- No production secrets, real Gmail connections, payment credentials, customer data or production database URLs may be present in CI.
- A CI pass proves only the commands/services actually exercised. Label CI, Floci and local test results honestly.
- Browser tests against synthetic CI data are not production acceptance. The final user-visible release pass requires an authorized visible browser journey against the exact deployed candidate.
- Artifacts use one-day retention. Do not upload secrets, tokens, full prompts, email bodies, recipient lists or database exports.
- Do not rerun or dispatch workflows when account billing/CI spending is blocked. Record the exact blocker and use safe local validation instead; do not claim the remote gate is green.

## Production deployment

Production deployment is currently a separately dispatched Azure workflow using the Azure Functions managed API boundary behind Static Web Apps. Terraform still contains Azure SQL resources and `AZURE_SQL_ADMIN_LOGIN`; those must be migrated under #23 before the deploy workflow can be considered aligned with the accepted PostgreSQL target. There is no API Container App or API `target_port` in current Terraform. Validate the actual Static Web Apps managed API health route (normally `/api/health`) on the real deployed hostname; do not configure a guessed 7071/8080 API container port.

Dodo is not implemented in current source. The active financial integration is Razorpay/RazorpayX. Dodo TEST/LIVE acceptance is a distinct future integration and owner approval gate tracked in [#22](https://github.com/imxade/profily/issues/22).
