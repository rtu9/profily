# Production hardening validation — 2026-10-04

This receipt records the release-candidate evidence collected from the local
workspace and the authenticated Azure environment. It does not replace the
completion plan or claim external provider capabilities that were not exercised.

## Release-candidate validation

- Release-candidate source increment: `de4f267` (`test: make browser validation ports configurable`), following the deployment hardening commit `3a36bbe` and recruiter fix `1bb3898`.
- Local gate: `npm run validate:completion` passed with CI determinism enabled and the isolated browser port; the final documentation-bearing release commit must repeat the complete local gate before push.
- Repository contract, lint, typecheck, domain tests (12), integration tests
  (9), contract tests (9), production build, static export verification (214
  files), standard desktop/mobile Playwright (22), Floci Queue lifecycle, and
  Floci HTTP Playwright (6) all passed.
- The only lint output was the repository's existing 43 warning-level
  `noExplicitAny` diagnostics; lint exited successfully.
- Deterministic production-path topology was static SWA output → Floci-hosted
  wildcard Functions → Floci-managed SQL. No standalone MSSQL, direct API
  server, `next dev`, mock production Functions, or dummy production data was
  used.
- Terraform evidence: native Terraform `1.9.8` with locked `azurerm 5.5.0` and
  `azapi 2.12.0` applied the dynamic Floci resource graph; the managed SQL
  database became queryable and Kysely migrations plus the explicit CI seed
  completed. No state or secret-bearing output is tracked.
- Fresh-install evidence: `npm ci` completed successfully from the lockfile.

## Live Azure evidence

- Authenticated subscription: Azure for Students; the intended tenant and
  subscription were confirmed before resource operations.
- Static Web App: the authenticated Free-tier resource in the selected Azure
  resource group and East Asia region.
- Static Web App default hostname:
  `black-mud-0459e0f00.3.azurestaticapps.net`.
- Requested custom hostname from `AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN`: Azure
  hostname status was `Ready` and the deployed artifact served successfully.
- Both hostnames returned HTTP 200 for `/api/health` with the sanitized
  application result `{ "ok": true, "data": { "status": "ok" } }`.
- Headless browser smoke validation on both hostnames returned the expected
  page title and heading, a same-origin API health 200, no console errors, and
  no failed requests.
- Security headers included HSTS, `X-Content-Type-Options: nosniff`, a
  restrictive CSP, Referrer-Policy, and Permissions-Policy. The configured
  default/custom origins received credentialed CORS responses; an unlisted
  origin received no CORS grant.
- The DNS instructions and Azure TXT validation value remain only in the
  ignored local DNS runbook file `DNS-PRO[FI]LY-UNTRACKED.md`.

## Genuine blockers

- Azure SQL free-offer database creation was attempted with the reviewed
  serverless/free-limit/auto-pause configuration. Azure accepted the
  asynchronous operation but completed it with `InternalServerError`; no
  application database became available. Another subscription
  database already occupies the observed free allocation. No paid database,
  alternate SQL service, or fallback data path was created.
- Razorpay/RazorpayX account credentials and capabilities were not supplied,
  so no live checkout, capture, refund, payout, or webhook delivery was
  attempted.
- AgentOrbit endpoint credentials were not supplied, so no live model smoke
  test was attempted.
- The final remote CI run is intentionally pending: repository policy requires
  the post-documentation local completion gate to pass before the single
  release push. Remote run `37211580268` on `1bb3898` failed before validation
  steps; prior green run `37191252806` on `468d2c4` is historical evidence, not
  evidence for the release candidate.
