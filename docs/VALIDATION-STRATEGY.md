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
