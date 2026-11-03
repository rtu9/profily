# Validation strategy

Status: mandatory for every implementation issue and milestone.

## 1. Non-production data only

All test, integration, seed, agent and browser validation that writes application state must use dummy data and dedicated test accounts against a disposable non-production database.

- Use Floci for deterministic Azure-SQL-shaped local integration where applicable.
- If a behavior is Azure-specific and Floci cannot prove it, use a separately provisioned disposable non-production Azure SQL database with synthetic rows only.
- Never point automated tests, Playwright, browser sessions, local scripts, agents or CI at production Azure SQL.
- Never import production users, Gmail connections, prompts, recipients, messages or usage records into test environments.
- Create fixtures for multiple independent tenants, roles, connection states, timezones, quotas and failure conditions. Include adversarial cross-tenant IDs and expired/disabled accounts.
- Test migrations from an empty DB and from the immediately preceding schema. Verify constraints, indexes, transactions, concurrent claims and cleanup.
- Record the logical test DB identifier and migration version, never connection strings or secrets.

Dummy fixture email domains must be non-routable test domains (for example, .test or .invalid). They must never be usable as a live recipient.

## 2. Test-only provider boundaries

- Search and AI tests use deterministic fixtures or explicit test adapters.
- Gmail unit/integration tests use a fake adapter to prove request construction, failure classes, idempotency and ledger transitions.
- Test adapters must only be injectable in test builds/test configuration and must be rejected by production configuration. Never return a fake success from a production provider path.
- Google OAuth browser tests use a dedicated OAuth test project and approved test users. Keep test credentials isolated from production consent configuration.
- Gmail has no general-purpose send sandbox. Automated tests keep sending disabled. A real API send test, only when necessary, requires explicit human authorization, a dedicated test sender, and a fixed allowlisted recipient mailbox owned/controlled for QA. Never send to a researched contact, prospect, customer or other cold recipient.
- Real provider verification, production quotas, security review and Azure subscription behavior are external gates; Floci and mocks do not prove them.

## 3. Physical browser end-to-end validation

Every implementation issue that changes a visible user journey must be tested on the production-built application in a real Chrome/Chromium browser. A physical/visible browser run and human inspection are required; automated headless Playwright is useful supplemental evidence, not the only evidence.

The browser must exercise actual UI navigation, session/cookie behavior, HTTP/API requests and persisted state. Do not rely solely on component tests, jsdom, direct route-handler/function calls, a mocked browser, a dev-only rendering path or spinner disappearance.

Minimum flow for an issue:

1. Start from a clean browser profile or a documented isolated QA profile.
2. Sign in/connect using the dedicated dummy/test account when the issue requires identity.
3. Complete the affected task using normal visible controls and keyboard navigation.
4. Observe actual HTTP requests/status codes, browser console errors and relevant response behavior.
5. Verify the persisted outcome in the dummy DB/ledger through a safe test-only inspection path.
6. Verify refresh, direct URL/deep link, back navigation, pause/disconnect and expected error paths as applicable.
7. Capture screenshots or a Playwright trace/video and record the browser version and exact route/steps.

For email dispatch validation, the UI/worker path must be exercised with the fake Gmail adapter first. A controlled real Gmail test is a separate manually authorized test and is never part of automatic CI or cold-outreach validation.

## 4. Evidence receipt required before issue closure

Each issue must end with an evidence receipt containing:

- source commit SHA and branch;
- production-built artifact or deployment identity (including web and API revisions if separate);
- dummy DB identity and applied migration version;
- synthetic test account identifiers/roles (never passwords, cookies or tokens);
- Chrome/Chromium version and host/device conditions;
- exact URL, ordered steps and expected/actual results;
- automated commands and pass/fail output;
- relevant HTTP status/network details and sanitized browser console result;
- screenshot, trace or video reference;
- dummy DB/send-ledger assertions;
- known limitations, failures and any unproven external gate.

A test can only prove the layer it actually exercised. Do not report OAuth approval, Gmail delivery, AI quota, Azure billing, production scale or legal readiness from a mock/emulator/browser screenshot.

## 5. Issue closure rules

Do not close an issue from code inspection, a successful build, typecheck, unit tests, mock-provider success or a green Floci run alone. An issue closes only when:

- its own automated checks pass;
- disposable dummy DB integration and migration assertions pass where persistence is involved;
- physical browser E2E passes for every changed UI flow;
- security/tenant-isolation and failure-path checks pass;
- evidence receipt is attached to the issue;
- remaining external dependencies are explicitly listed and do not contradict the issue's stated completion boundary.

The release umbrella stays open until all required predecessor issues are closed and launch-specific external gates have their own real receipts.

# Validation strategy

Status: mandatory. Synthetic/dummy data is permitted only in automated CI. All other validation uses real integrations and real authorized accounts/data. No fallback is permitted in any environment.

## 1. CI-only synthetic test boundary

Only automated CI jobs may create/use synthetic fixtures, dummy accounts, disposable dummy databases, seeded rows or fake provider adapters.

- CI databases are disposable, isolated and destroyed after the job. CI never connects to production Azure SQL or production queues/storage.
- CI fixtures use non-routable domains such as `.test` or `.invalid`; fake Gmail/search/AI adapters are test-only and rejected by deployable production configuration.
- CI validates domain logic, schemas, migrations, tenant isolation, concurrency, failure classes, idempotency and UI/API behavior using synthetic data.
- Never copy production users, credentials, tokens, prompts, recipients, messages or usage into CI.
- CI results prove only the code paths and emulated boundaries actually exercised. They do not prove real provider, production deployment, Azure subscription or delivery behavior.

## 2. Local and manual development validation

Local/manual validation must not use dummy data, seeded demo records or fake-provider success. Use real integrations and real accounts/data explicitly owned or authorized by the operator. Empty real storage remains empty. Never introduce a special local auth bypass or fake production-shaped provider path. If required real credentials or services are unavailable, report the blocker; do not substitute a mock.

## 3. Production validation

Production validation means exercising the actual production deployment, its deployed API/worker, production database, production configuration and real provider integrations—not a local build, preview deployment, emulator or candidate environment.

- Use real production identities and the operator's authorized production account. Better Auth Google sign-in must run through the real configured Google OAuth client.
- Google Cloud Console and other required provider/platform setup is performed through the Google account already signed in within the operator's browser, with explicit authorization. Store credentials only in the approved secret manager/deployment settings.
- Use real Gmail API authorization under the approved `gmail.send` scope. A real send check requires explicit human approval, a dedicated/owned QA sender and a controlled recipient mailbox owned or controlled for QA. Never send to a researched prospect, customer or cold/outside recipient.
- Production mutations require an explicit change/test approval, a narrow QA account, preflight and rollback/cleanup plan, and an evidence receipt. Otherwise production smoke tests are read-only.
- Do not insert synthetic rows, dummy accounts, test fixtures or fake provider results into production. Never mix CI identities/data with production.
- Record production source/deployment revisions, configuration revision, account class (no credentials), exact actions, sanitized HTTP/provider results, database assertions where authorized, screenshots/trace, cleanup and residual risk.

## 4. Browser acceptance

Every changed user journey receives a visible Chrome/Chromium browser pass against the actual production deployment for production acceptance. CI may run automated browser tests against a production-built artifact with CI-only dummy services/data; this is supplemental code-path evidence, not production acceptance. Production browser checks use real sessions, actual APIs and real authorized data. Exercise navigation, OAuth/session/cookie boundaries, forms, API requests, persisted outcomes, reload/deep links and real error states. Do not treat headless screenshots, jsdom, direct handler calls or dev-server-only rendering as production proof.

## 5. Evidence receipt

Every implementation issue records:

- source commit SHA, branch and exact build/deployment revision;
- environment classification (CI, local/manual or production) and proof that the correct data/provider boundary was used;
- database/resource identity and migration/configuration revision without connection strings or secrets;
- account class/identifier and authorization basis (never passwords, cookies, tokens or private content);
- Chrome/Chromium version, device/viewport, URL and ordered steps;
- automated command output, sanitized HTTP/network/provider results and browser console findings;
- screenshots, trace or video reference;
- persisted-state assertions and any approved production mutation/cleanup;
- failures, limitations and external gates still unproven.

A test proves only the layer it actually exercised. CI, fake providers and emulators never prove Google production OAuth approval, Gmail acceptance, AI/search quotas, Azure subscription eligibility, production networking or legal readiness.

## 6. Issue closure

Do not close from code inspection, build, typecheck, unit tests, CI mocks or emulator success alone. Require the issue's CI checks, real integration evidence appropriate to its scope, visible browser acceptance, security/tenant-isolation and failure-path checks, and an evidence receipt. Production-specific claims require production evidence. If a production mutation is not approved, leave that gate explicitly open rather than substituting dummy data or claiming completion.
