# Verification & Validation Log

This document records the exact validation commands and results executed against the repository.

> Historical receipt: the sections below describe an earlier standalone Node HTTP server, Docker API image and SQL Server validation topology. They are superseded by current source and [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md), which records Azure Functions managed API hosting and PostgreSQL/Drizzle application code plus the still-unresolved Azure SQL Terraform mismatch. Do not use these old port, Docker image, SQL Server, Biome, or provider claims as current evidence.

## Environment Specifications

- **OS**: Linux (x86_64)
- **Node.js**: v22.16.0 / v24.20.0
- **npm**: 10.9.2
- **Docker**: 29.8.0
- **Azure CLI (`az`)**: 2.89.1
- **Database**: Microsoft SQL Server 2022 (`mcr.microsoft.com/mssql/server:2022-latest`) running locally on port 1433
- **Floci-AZ**: Running on port 4577 (`floci/floci-az:latest`)

---

## Production Architecture & Runtime Determination

### Intended & Verified Runtime: Model A (Custom Containerized Node HTTP API Adapter)

- **Architecture**: `Browser -> Web (Next.js static export / Node proxy) -> Custom Node HTTP API Server (apps/api/src/server.ts) -> Azure Functions v4 Handlers -> Database / Azure Storage`
- **Rationale**: Local host Azure Functions runtime (`azure-functions-core-tools` 4.3.0) is strictly incompatible with Node 24 (language worker failure). Model A packages Azure Functions v4 handlers directly into a lightweight, containerized native Node HTTP server on port 7071. This runtime is faithfully matched in `apps/api/Dockerfile`, which executes `npm run start -w @app/api` (`tsx src/server.ts`).
- **Validation**: Verified across true network HTTP boundary tests including route handling, body streaming, query parsing, cookie persistence, CORS allowlist matching, and uncaught error sanitization.

---

## Validation Summary

### 1. Repository Contracts (`npm run contract`)

- Execution command: `tsx scripts/verify-repo-contract.ts`
- Status: **PASSED**
- Verified:
  - Source-host neutrality (no `GITHUB_*` or `GH_*` repository identifiers in `.env.example` or deployment tooling).
  - No legacy product literals in non-env source files.
  - Required component contracts present in `nav.tsx`, `footer.tsx`, `feedback-actions.tsx`, `candidate/page.tsx`, `recruiter/page.tsx`.
  - Immutable CSS contract verified for `globals.css`.

### 2. Static Analysis & Linting (`npm run lint`)

- Execution command: `biome check .`
- Status: **PASSED** (124 files checked, 0 errors, 0 warnings).

### 3. TypeScript Typechecking (`npm run typecheck`)

- Execution command: `npm run db:generate && npm run typecheck -ws --if-present && tsc -p scripts/tsconfig.json --noEmit`
- Status: **PASSED** across all workspaces (`@app/api`, `@app/web`, `@app/worker`, `@app/db`, `@app/domain`, `@app/integrations`, `@app/shared`, and `scripts`).

### 4. Unit & Contract Integration Tests (`npm test`)

- Execution command: `npm run test:domain && npm run test:contracts`
- Status: **PASSED**
- 11 domain tests passed (BGV commission calculation, billing arithmetic, normalization, experience parsing, queue prioritization, idempotency keys).
- 7 production-path contract tests passed (Candidate profile persistence, recruiter candidate search/blacklisting, verifier approval flow, admin RBAC moderation, security cookie flags, tampering protection, and production security CORS / error sanitization HTTP test).

### 5. Full Production Build (`npm run build`)

- Execution command: `npm run build -ws --if-present`
- Status: **PASSED**
- API compiled via `tsc -p tsconfig.build.json`.
- Web application built via Next.js Turbopack export (16/16 static HTML routes generated in `apps/web/out`).
- Web server compiled via `tsc -p tsconfig.server.json` to `apps/web/dist/server.js`.
- Worker compiled via `tsc -p tsconfig.build.json`.

### 6. Standard Playwright E2E Suite (`npm run test:e2e`)

- Execution command: `playwright test`
- Status: **PASSED** (22/22 tests passed across Chromium and Mobile Pixel 7 viewports in 16.4s).

### 7. True HTTP Production E2E Suite (`npm run test:e2e:production`)

- Execution command: `playwright test --config playwright.prod.config.ts`
- Status: **PASSED** (6/6 tests passed in 12.8s):
  1. Candidate signup, onboarding, profile edit, persisted reload, settings, and history over real HTTP.
  2. Recruiter onboarding, approval enforcement (403 forbidden), search, details, hide candidate, and persisted hide state over real HTTP.
  3. Verifier flow: offering creation, ticket request, candidate consent, and verifier completion with DB audit logging over real HTTP.
  4. Admin moderation: candidate rejection (403), recruiter approval, verifier approval, and profile schema creation over real HTTP.
  5. Responsive layout, mobile drawer navigation, accessible names, and DaisyUI themes (`dracula`, `cupcake`, `retro`, `coffee`, `light`, `dark`).
  6. Production HTTP API boundary: health endpoint, CORS allowed/disallowed origins, preflight OPTIONS, 404 route handling, and 401 unauthenticated boundaries.

### 8. Floci-AZ Integrated Integration E2E (`npm run test:e2e:floci`)

- Execution command: `tsx scripts/test-e2e-floci.ts`
- Status: **PASSED**
- Verified Azure Storage Queue lifecycle against Floci-AZ emulator on port 4577 (create queue, send message, receive message, delete message, delete queue).
- Successfully executed full True HTTP Playwright suite with Floci-AZ connection string.

### 9. Production Docker Images Validation

- `apps/web/Dockerfile`: Multi-stage build, lockfile-backed `npm ci`, non-root user `node`, runs `node dist/server.js`. Tested running on port 3000.
- `apps/api/Dockerfile`: Multi-stage build, lockfile-backed `npm ci`, non-root user `node`, runs `npm run start -w @app/api`. Tested running on port 7071 responding to `/api/health`.
- `apps/worker/Dockerfile`: Multi-stage build, lockfile-backed `npm ci`, non-root user `pwuser`, runs `npm run start -w @app/worker`. Tested communicating with Floci-AZ queue.

### 10. IaC & Terraform Offline Validation

- `terraform fmt -check`: **PASSED** (0 formatting deviations).
- `terraform validate`: **PASSED** (`Success! The configuration is valid.`).
- Azure CLI: `az --version` 2.89.1 verified.
