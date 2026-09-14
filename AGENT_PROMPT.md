# Production completion prompt

Take this repository from its current repaired release-candidate state to the strongest production-ready state that can be honestly demonstrated in your environment.

## Context already repaired

Do not regress these fixes:

- API entrypoint no longer imports nonexistent `functions/portals` and uses the correct local HTTP helper path.
- Candidate production UI is API-backed, with persisted discoverability/auto-apply settings, application history, completion and current attestations. Demo PGlite is gated to demo mode only.
- Recruiter production UI is API-backed, limits data to recruiter-visible/searchable candidate fields, supports current-verification filtering and persists hide/blacklist actions. Demo PGlite is gated to demo mode only.
- Google onboarding carries the selected candidate/recruiter/verifier persona through OAuth, persists the immutable role, signs the correct persona into the session and redirects appropriately.
- Admin commercial/integration forms have real submit buttons.
- Responsive semantic navigation, mobile menu, skip link, configurable theme selector, footer and optional configured feedback actions exist.
- Public contact email, X URL, LinkedIn URL and default theme are optional configuration; no operator identity should be embedded in source.
- X feedback uses an intent URL; LinkedIn only uses supported URL sharing and must not claim arbitrary post text can be prefilled.
- CI environment variable typos were repaired and CI uses `npm ci`.
- Playwright contains desktop and Pixel 7 projects and expanded smoke coverage.
- `scripts/verify-repo-contract.ts` guards the branding/navigation/feedback and production-vs-demo wiring contracts.
- A committed initial SQL Server migration exists at `packages/db/prisma/migrations/20260914000000_init/migration.sql`.
- Recruiter search and verification purchasing are restricted to approved recruiters; verifier work is restricted to approved verifiers.
- Verifier profile completion, admin recruiter/verifier moderation, profile-schema admin API/UI, and the functional verification workspace are implemented.
- Optional public contact/social/default-theme configuration is forwarded through Docker and the production deployment workflow.

## Mandatory execution order

Run these commands from repository root and keep exact results:

```bash
node --version
npm --version
npm ci
npm run contract
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Fix every failure and rerun until all are green. Do not replace `npm ci` with a lockfile-mutating install unless the lockfile is genuinely invalid; if it is invalid, explain why, repair it intentionally, and rerun `npm ci` from a clean tree.

## Code/runtime verification

After the baseline gates pass, independently verify:

1. **Authentication/persona**
   - candidate, recruiter and verifier onboarding links start Google OAuth with the selected persona;
   - callback rejects invalid state/persona;
   - an existing identity cannot switch persona;
   - session cookies are HttpOnly, SameSite and Secure in HTTPS production;
   - logout clears the session.

2. **Candidate**
   - unauthenticated and wrong-persona requests fail safely;
   - dashboard loads real DB-backed data in production;
   - discoverability and auto-apply toggles persist;
   - application history is ordered and bounded;
   - no protected field is exposed through candidate/recruiter APIs accidentally.

3. **Recruiter**
   - only discoverable candidates are returned;
   - blacklisted candidates disappear for that recruiter only;
   - only recruiter-visible/searchable fields are returned;
   - protected/demographic fields cannot be searched or leaked;
   - current-verification filtering honors freshness/staleness;
   - add tests for these authorization/privacy rules if absent.

4. **Admin/commercial**
   - all forms submit and show errors/success states;
   - admin APIs require the appropriate permission;
   - plan/coupon/version behavior remains immutable/idempotent where designed;
   - Dodo credentials are encrypted and never returned by read APIs.

5. **Responsive/accessibility/presentation**
   - test phone, tablet, desktop and wide layouts;
   - keyboard navigation, focus visibility, semantic nav/main/footer and skip link work;
   - all six supported themes are usable and do not create illegible contrast/layout failures;
   - configured long application names do not break mobile navigation;
   - when contact/social configuration is absent, no empty feedback UI is rendered;
   - when present, X/LinkedIn/email actions contain no trackers or hardcoded maintainer identity.

6. **Demo isolation**
   - search for every `demoDb()` usage;
   - prove it cannot be used in normal production mode;
   - production copy must not falsely label real functionality as a demo.

## Database and migration

Use a real development SQL Server/Azure SQL-compatible instance:

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

Review the committed migration against the Prisma schema and verify a clean database can migrate from zero. Do not use `prisma db push` as a production substitute. Record migration output.

## Terraform / deployment

With real Terraform:

```bash
terraform fmt -check -recursive infra/terraform
terraform -chdir=infra/terraform init -backend=false
terraform -chdir=infra/terraform validate
```

Then run an authenticated plan against the intended Azure subscription/environment. Fix real provider/schema issues; do not comment out infrastructure to obtain a green result.

Verify the Static Web Apps + Azure Functions monorepo packaging path, including private `@app/*` workspaces and generated Prisma runtime files. Verify the worker image/build and queue/dead-letter behavior.

Run the deployment orchestrator dry-run first, then real deployment only after every quality/provider gate is green and the owner has approved resource creation.

## External provider gates

### Google

Exercise real Google OAuth in a dedicated test project. Confirm configured redirect URIs exactly match deployed origins. If Gmail restricted scope is enabled, do not call public launch production-ready until the applicable Google verification/security approval is satisfied. Never expose refresh tokens to the browser.

### Dodo

Use test mode to verify checkout, webhook signature/replay behavior, plan/coupon mapping, refunds and reconciliation. Keep retries/idempotency rules intact.

Verifier third-party disbursement is a known external capability gate: the repository intentionally blocks submission until the owner has Dodo Distribution access and Dodo supplies a documented recipient/send contract. Do not guess endpoints, repurpose unrelated payout APIs, or add an undocumented/manual fallback. If that provider interface is still unavailable, keep the feature explicitly disabled and document this as the only external production limitation rather than pretending it works.

### Job feed / worker

Exercise the configured job feed and application worker with realistic fixtures. Verify queue visibility, bounded retries, dead-lettering, idempotency, timeout handling, circuit breaking and captcha-disabled behavior.

## Security/release audit

Before final signoff:

- scan the committed tree for secrets, personal/operator identifiers, debug fixtures and private URLs;
- verify production environment variables are documented and fail closed when required;
- verify no source map/debug artifact or package archive is published under `apps/web/public`;
- verify API error responses do not disclose secrets/internal stack traces;
- verify financial and consent operations are authenticated, authorized and idempotent;
- run dependency vulnerability checks and assess findings rather than blindly suppressing them;
- inspect production headers/caching/cookies and CORS behavior for the deployed topology.

## Completion criteria

You may call the repository production-ready only when all locally runnable gates pass and every required external gate has an actual passing result. If Google restricted-scope approval or Dodo Distribution access is still pending, state that plainly and distinguish “deployable core application” from the gated feature.

Update `docs/VALIDATION.md`, `docs/PRODUCTION-READINESS.md` and `docs/HANDOFF.md` with exact commands/results/dates. Do not leave stale statements such as “migration missing” or “no lockfile” when the repository proves otherwise.

At the end provide:

- a concise pass/fail table;
- exact remaining blockers, if any;
- changed files summary;
- deployment/configuration steps;
- a final archive of the corrected repository.

CI/source hosting is provider-neutral: do not add source-host repository owner/name or other CI-provider identifiers to application `.env` configuration. CI may derive the provider-neutral `WORKER_IMAGE` from its own runtime context before invoking deployment; repository identity is never application configuration.
