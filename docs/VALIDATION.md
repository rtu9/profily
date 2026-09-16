# Verification & Validation Log

This document records the exact validation commands and results executed against the repository.

## Environment Specifications

- **OS**: Linux (x86_64)
- **Node.js**: v22.16.0
- **npm**: 10.9.2
- **Docker**: 29.8.0
- **Azure CLI (`az`)**: 2.89.1
- **Database**: Microsoft SQL Server 2022 (`mcr.microsoft.com/mssql/server:2022-latest`) running locally on port 1433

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
- Status: **PASSED** (115 files checked, 0 errors, 0 warnings).

### 3. TypeScript Typechecking (`npm run typecheck`)
- Execution command: `npm run db:generate && npm run typecheck -ws --if-present && tsc -p scripts/tsconfig.json --noEmit`
- Status: **PASSED** across all workspaces (`@app/api`, `@app/web`, `@app/worker`, `@app/db`, `@app/domain`, `@app/integrations`, `@app/shared`, and `scripts`).

### 4. Unit & Contract Integration Tests (`npm test`)
- Execution command: `npm run test:domain && npm run test:contracts`
- Status: **PASSED**
- 11 domain tests passed (BGV commission calculation, billing arithmetic, normalization, experience parsing, queue prioritization, idempotency keys).
- 6 production-path contract tests passed (Candidate profile persistence, recruiter candidate search/blacklisting, verifier approval flow, admin RBAC moderation, security cookie flags, and tampering protection).

### 5. Production Build (`npm run build`)
- Execution command: `npm run build -ws --if-present`
- Status: **PASSED**
- All workspaces compiled successfully.
- Next.js Turbopack compiled and generated 16/16 static pages.

### 6. End-to-End Playwright Suite (`npm run test:e2e`)
- Execution command: `playwright test`
- Status: **PASSED** (22/22 tests passed in 24.1s)
- Projects: Chromium (Desktop 1280x720) and Mobile-Chromium (Pixel 7 393x851)
- Suites tested:
  - Platform smoke tests (home navigation, onboarding role selection, demo dashboard, demo recruiter search, theme selector).
  - Candidate production flow (real database profile loading, dynamic field updates, recruiter discoverability and auto-apply toggle persistence).
  - Recruiter production flow (real candidate search against SQL Server, candidate blacklisting persistence, verification request links).
  - Admin moderation flow (real verifier/recruiter approval mutations).
  - Admin schema flow (creating and enabling custom profile schema fields).
  - Authorization boundaries (unauthenticated candidate 401 error, non-admin 403 error).
  - Responsive drawer navigation, theme selection (`dracula`, `dark`), and footer actions.

### 7. Container Build (`docker build`)
- Execution command: `docker build -f apps/api/Dockerfile -t test-api:local .`
- Status: **PASSED** (clean multi-layer build with OpenSSL 3.0 Debian runtime, Prisma engine resolution, and zero baked secrets).

### 8. Full CI Suite (`npm run ci`)
- Execution command: `npm run verify && npm run build && npm run test:e2e`
- Status: **PASSED** (100% green).
