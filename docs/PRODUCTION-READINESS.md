# Production Readiness Scorecard & Handoff Report

> Historical receipt. This report describes the former direct Node server, Prisma, and Dodo topology. Current evidence belongs in LOCAL-PRODUCTION-HANDOFF.md and the dated CI receipt maintained after the final release commit.

## Classification: PRODUCTION READY EXCEPT MANUAL DODO LIVE PAYMENT VERIFICATION

The repository has undergone comprehensive production-hardening, security verification, clean CI pipeline validation, static analysis, multi-stage production container builds, live database migrations on SQL Server, true HTTP end-to-end testing across all personas, automated Floci-AZ local cloud integration testing, and clean-room validation from the final extracted archive.

The application is classified as:
**`PRODUCTION READY EXCEPT MANUAL DODO LIVE PAYMENT VERIFICATION`**

As required, final live Dodo payment verification is not simulated or faked. It remains reserved for manual operator verification using a real ₹0.01 transaction at deployment time.

---

## Production API Runtime Architecture

### Model A: Custom Containerized Node HTTP API Adapter (Verified & Certified)

Production intentionally runs:

```text
Browser -> Web (Node/Next.js Static) -> Custom Node HTTP API Server -> Azure Functions v4 Handlers -> SQL Server / Azure Storage
```

- **Runtime Component**: `apps/api/src/server.ts` provides a native Node.js HTTP server embedding Azure Functions v4 handler dispatch (`HttpRequest` / `HttpResponseInit`), full route parameter/query parsing, body parsing, and request lifecycle management.
- **Why Model A**: Local Node 24 is incompatible with Azure Functions Core Tools host language worker (`azure-functions-core-tools` 4.3.0 pins Node <= 20/22). Model A is completely self-contained, runs cleanly in the production Docker container (`apps/api/Dockerfile`) on Node 22, and eliminates reliance on the local host CLI while faithfully executing the exact same handler functions.
- **Runtime Validation**: Validated under real network traffic with health checks, shutdown handlers, exact CORS allowlist enforcement, generic 500 error sanitization, route parameter decoding, query parameter handling, and session cookies.

---

## Production-Readiness Scorecard

| Category                             |      Status       | Details                                                                                                                                                                                                                                   |
| :----------------------------------- | :---------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Clean-Room Archive Certification** |     **PASS**      | Validated strictly from the freshly extracted final ZIP archive without local transient artifacts.                                                                                                                                        |
| **Configurable Production CORS**     |     **PASS**      | Configurable via `CORS_ALLOWED_ORIGINS`; exact origin matching; `Vary: Origin` emitted; credentials permitted only for allowed origins; preflight OPTIONS returns 403 for unauthorized origins; localhost fallback preserved in dev/test. |
| **Internal Error Sanitization**      |     **PASS**      | Uncaught exceptions, database connection strings, filesystem paths, and stack traces sanitized to generic `Internal server error` (500) and `Bad gateway` (502) in production; server-side logging retained.                              |
| **Production HTTP API Boundary**     |     **PASS**      | True network HTTP boundary tests verify health endpoint, CORS allowed/disallowed origins, preflight OPTIONS, 404 route handling, and 401 unauthenticated boundaries.                                                                      |
| **Repository Contracts**             |     **PASS**      | `npm run contract` passes; source-host neutrality verified; immutable CSS contract preserved.                                                                                                                                             |
| **Code Formatting & Linting**        |     **PASS**      | `npm run lint` (`biome check .`) passes across all files with 0 errors and 0 warnings.                                                                                                                                                    |
| **TypeScript Typecheck**             |     **PASS**      | `npm run typecheck` passes across all packages (`@app/api`, `@app/web`, `@app/worker`, `@app/db`, `@app/domain`, `@app/integrations`, `@app/shared`, and `scripts`).                                                                      |
| **Unit & Contract Tests**            |     **PASS**      | `npm test` passes (11 domain tests + 7 contract tests including production security HTTP test) with 100% success.                                                                                                                         |
| **Production Build**                 |     **PASS**      | `npm run build` compiles API, Worker, and builds Next.js optimized static export with Turbopack (16/16 routes).                                                                                                                           |
| **Production In-Process E2E**        |     **PASS**      | `npm run test:e2e` passes (22/22 tests passing across desktop and mobile viewports).                                                                                                                                                      |
| **True HTTP Production E2E**         |     **PASS**      | `npm run test:e2e:production` passes (6/6 flows: candidate, recruiter, verifier, admin, responsive/theme, and HTTP API boundary) exercising real HTTP without browser mocks.                                                              |
| **Floci-AZ Integration E2E**         |     **PASS**      | `npm run test:e2e:floci` passes (queue create, send, receive, delete + full true HTTP suite with Floci-AZ storage).                                                                                                                       |
| **Production Dockerfiles**           |     **PASS**      | `apps/web/Dockerfile`, `apps/api/Dockerfile`, `apps/worker/Dockerfile` build cleanly and run with non-root users (`node`/`pwuser`).                                                                                                       |
| **Database Migrations**              |     **PASS**      | `npx prisma migrate deploy` verified on clean Microsoft SQL Server database.                                                                                                                                                              |
| **IaC / Terraform Validation**       |     **PASS**      | `terraform fmt -check` and `terraform validate` pass with 0 errors.                                                                                                                                                                       |
| **Offline Azure Validation**         |     **PASS**      | Azure CLI (`az --version`) 2.89.1 verified.                                                                                                                                                                                               |
| **Security & RBAC Enforcement**      |     **PASS**      | Role boundaries verified; unapproved recruiters restricted; candidate blocked from admin; session cookies hardened (`HttpOnly`, `SameSite=Lax`, `Secure` in production).                                                                  |
| **Source-Host Neutrality**           |     **PASS**      | Zero provider-specific variables (`GITHUB_*`, `GITLAB_*`, `BITBUCKET_*`); deployment inputs are generic (`WEB_IMAGE`, `API_IMAGE`, `WORKER_IMAGE`).                                                                                       |
| **Final Live Dodo Verification**     | **OPERATOR GATE** | Reserved for operator verification using a real ₹0.01 transaction.                                                                                                                                                                        |

---

## Validation Commands Executed & Results

1. **Repository Contract Verification**:

   ```bash
   npm run contract
   ```

   _Result_: **PASSED** (`Repository contracts passed.`)

2. **Linting & Code Formatting**:

   ```bash
   npm run lint
   ```

   _Result_: **PASSED** (124 files checked with Biome, 0 errors, 0 warnings)

3. **Strict TypeScript Compilation**:

   ```bash
   npm run typecheck
   ```

   _Result_: **PASSED** (0 errors across all workspaces)

4. **Unit & Domain Tests**:

   ```bash
   npm test
   ```

   _Result_: **PASSED** (18/18 tests passing: 11 domain tests + 7 contract tests)

5. **Production Build**:

   ```bash
   npm run build
   ```

   _Result_: **PASSED** (API compiled, Worker compiled, Next.js static export completed for 16/16 routes)

6. **Playwright Standard E2E Suite**:

   ```bash
   npm run test:e2e
   ```

   _Result_: **PASSED** (22/22 tests passing)

7. **True HTTP Production E2E Suite**:

   ```bash
   npm run test:e2e:production
   ```

   _Result_: **PASSED** (6/6 test flows passing over real HTTP: Candidate, Recruiter, Verifier, Admin, Responsive/Theme, and Production HTTP Boundary)

8. **Floci-AZ Integration E2E Suite**:

   ```bash
   npm run test:e2e:floci
   ```

   _Result_: **PASSED** (Queue lifecycle verified against Floci-AZ on port 4577 + 6/6 HTTP E2E tests passing)

9. **Unified CI Pipeline**:

   ```bash
   npm run ci
   ```

   _Result_: **PASSED** (`verify` + `build` + `test:e2e` all green)

10. **Terraform Format & Validation**:

    ```bash
    docker run --rm -v $(pwd)/infra/terraform:/workspace -w /workspace hashicorp/terraform:latest fmt -check
    docker run --rm -v $(pwd)/infra/terraform:/workspace -w /workspace hashicorp/terraform:latest validate
    ```

    _Result_: **PASSED** (`Success! The configuration is valid.`)

11. **Production Docker Images**:
    - `apps/web/Dockerfile`: Multi-stage build, `npm ci`, non-root user `node`, runs `node dist/server.js` on port 3000.
    - `apps/api/Dockerfile`: Multi-stage build, `npm ci`, non-root user `node`, runs `npm run start -w @app/api` on port 7071.
    - `apps/worker/Dockerfile`: Multi-stage build, `npm ci`, non-root user `pwuser`, runs `npm run start -w @app/worker`.
      _Result_: **PASSED** (Images build cleanly and execute intended production binaries)

---

## Operator Guide: Final ₹0.01 Live Dodo Payment Verification

To complete external payment certification, the operator should perform this single manual step:

1. **Configure Live Dodo Credentials in Production Environment**:

   ```bash
   DODO_PAYMENTS_API_KEY="live_..."
   DODO_PAYMENTS_WEBHOOK_KEY="whsec_..."
   DODO_PAYMENTS_ENVIRONMENT="live"
   ```

2. **Log in as Recruiter and Initiate Test Ticket**:
   - Navigate to `/recruiter` and find any verified/test candidate.
   - Click **Request verification** to open `/verification?candidate=<id>`.
   - Select a live verification offering configured for ₹0.01 (or minimum test charge 1 INR).
   - Click **Submit verification request**.

3. **Complete ₹0.01 Checkout**:
   - On the verification page under **Requests you created**, click **Pay with Dodo**.
   - You will be redirected to the secure Dodo Payments hosted checkout page.
   - Complete the live transaction using a real payment card or UPI for ₹0.01.

4. **Verify Live Webhook & Status Update**:
   - Return to `/verification` and confirm payment status transitions to `paid`.
   - Verify candidate receives ticket under **Your verification requests** and can record **Consent**.
   - Inspect database audit logs:
     ```sql
     SELECT TOP 10 * FROM AuditLog WHERE action LIKE "billing.%" OR action LIKE "verification.%" ORDER BY createdAt DESC;
     ```
   - Verify transaction record in `BillingTransaction` or `VerificationTicket`.

Once the operator confirms receipt of the real ₹0.01 transaction, the deployment is fully certified.
