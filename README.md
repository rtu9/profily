# Profily

Profily is a configurable platform whose initial public launch focuses on **personalized, Gmail-connected outreach automation**. The public experience is intentionally small: connect Gmail, edit a reusable Markdown prompt and personal context, preview, enable automation, and inspect activity alongside messages in Gmail Sent.

The repository already contains a broader structured-hiring product. Candidate, recruiter, verification, job discovery and application capabilities are future rollout modules, not initial public capabilities. Preserve their code and data, but do not expose or advertise them until the Owner approves a staged release.

## Initial product direction

- Homepage and public navigation lead with relevant, individually tailored outreach from the user's own Gmail account.
- The first workflow is generic enough for legitimate outreach objectives. Hiring/founder outreach is an example, not a hardcoded task category.
- Google OAuth is the identity and Gmail connection entry point. There is no separate password registration flow.
- Initial Gmail access is send-only. Profily does not read inbox/Sent bodies.
- Platform safety instructions are separate from user-editable Markdown.
- Proposed initial Free settings: two research sessions and three automated sends per user per day. These are owner-managed settings, not code constants or Gmail quota guarantees.
- No public paid plan, pricing, Pro upsell, billing teaser or coming-soon paid tier in the initial release.

## Existing architecture

- apps/web — Next.js App Router UI built as a static export for Azure Static Web Apps.
- apps/api — Node.js Azure Functions HTTP API.
- packages/domain — domain logic and application ports.
- packages/db — PostgreSQL data access through Drizzle ORM/Drizzle Kit and checked-in PostgreSQL migrations.
- packages/integrations — provider adapters, including the current AgentOrbit AI adapter and Azure Queue integration.
- apps/worker — bounded worker capability; no always-on process is implied.
- infra/terraform — reviewed infrastructure declarations.

Keep Next.js as the only web framework and preserve the Azure Functions managed API boundary. The current API is not a standalone Node server or API Container App; use the Static Web Apps managed route (normally /api/health), not guessed 7071/8080 API container ports. **Deployment blocker:** the application and Docker Compose now use PostgreSQL/Drizzle, but Terraform still provisions Azure SQL and emits a SQL Server URL. Resolve this under issue #23 before claiming the current source is a production-deployable candidate. The static export does not gain Next.js server-runtime features automatically.

## Start here

1. Read AGENTS.md and UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md.
2. Read docs/START-HERE.md.
3. Read docs/PRODUCT-STRATEGY.md, docs/OUTREACH-AUTOMATION.md and docs/ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md.
4. Read docs/ARCHITECTURE.md, docs/CONFIGURATION.md, docs/SECURITY-PRIVACY.md and docs/NO-FALLBACKS.md.
5. Follow docs/ROADMAP.md.

The former broad hiring-platform PRD and production completion checklist are retained as historical records. They are not the active public-launch scope.

## Local validation

Use Docker/Compose for local runtime dependencies. The current Compose file starts PostgreSQL and Floci-AZ; it does not itself start the web app or Functions app. Do not treat Compose dependency startup alone as a complete local application stack. The M0 issue #13 has been reopened to finish and prove one Docker-only local/CI app runner with matching service topology and commands. Do not use Nix or host-native service installs. A unit test or emulator does not prove live Google OAuth, Gmail sending, AgentOrbit quotas, Azure subscription eligibility, a managed PostgreSQL connection or email delivery.

Never commit OAuth tokens, provider secrets, .env files, database exports, Terraform state, browser profiles, private prompts or generated production data.

The Vite+ migration is tracked in [M0 issue #13](https://github.com/imxade/profily/issues/13). Until that migration and CI parity check are complete, existing package scripts are transitional; do not add new Biome-specific configuration or make Biome a second formatting/lint authority.

## Implementation reference: AgentOrbit Mailer

Use the existing private [imxade/mailer repository](https://github.com/imxade/mailer) as the concrete implementation reference for the first outreach workflow. The inspected reference baseline was 000a53b208fe58c1b520b6f47784def68941a2e9 on master (2026-11-01). Start from current Mailer master and record the exact SHA before implementation; the pinned links below are reproducible examples, not a claim that Mailer is the target architecture.

Reusable patterns to study:

- [Gmail integration](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/gmail.ts) — Google API client usage and explicit Gmail operations.
- [Send ledger](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/ledger.ts) — explicit attempt states, content hashes and run-lock intent.
- [Pipeline](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/pipeline.ts) and [research planner](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/research.ts) — staged research/validation/draft orchestration.
- [Contact/source validation](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/validation.ts) and [structured output schema](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/schema/email_batch.schema.json) — strict output validation and source-backed contact evidence.
- [SSRF-safe URL fetching](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/urlSafety.ts) — HTTPS, DNS/IP validation, redirects, timeout and response-size controls.
- [Configuration](https://github.com/imxade/mailer/blob/000a53b208fe58c1b520b6f47784def68941a2e9/src/config.ts) and [offline tests](https://github.com/imxade/mailer/tree/000a53b208fe58c1b520b6f47784def68941a2e9/tests).

Adapt these patterns to Profily's existing TypeScript/Node, Azure Functions, PostgreSQL/Drizzle, queue, AI-port and tenant boundaries. The Mailer repo is a reference implementation, not a second Profily runtime, dependency to vendor wholesale, or replacement source of truth.

Do not copy Mailer's current product/security/operational choices where they conflict with Profily:

- Mailer's Gmail client requests both gmail.readonly and gmail.send, reads Sent metadata and message bodies, and performs Sent reconciliation. Profily v1 is send-only (gmail.send); never add mailbox-reading scopes or body reads to imitate Mailer.
- Mailer's single configured refresh token is not a multi-tenant connection model. Profily tokens must be per-user, encrypted and identity/connection-bound.
- Mailer's local JSON ledger/lock and ephemeral /tmp paths are not durable multi-instance storage. Profily uses Azure SQL transactions/leases and existing queue boundaries.
- Mailer's fixed timer, 50-per-run / 400-per-day settings, hiring-oriented research, resume-specific content and hard-coded contact/suppression data are not Profily policy. Profily limits and schedules come from validated environment/Owner settings; the user task stays generic.
- Do not transplant Mailer's timer/hosting shape or add another scheduler, database, server or gateway. Preserve the accepted Profily ADR.

When behavior differs, Profily's accepted ADR, AGENTS.md, current source and this documentation win. Port reusable ideas behind Profily's existing abstractions and add tenant-aware tests; do not copy code without tracing assumptions and dependency/licensing requirements.

## Mandatory test-data isolation and physical browser validation

Every implementation issue must use a dedicated disposable dummy database and dummy/test accounts for all tests that write data. Use Floci/Azure-SQL-shaped local integration where appropriate, or an isolated non-production Azure SQL database when a cloud-specific behavior must be proven. Never point automated tests, agents, browser runs or seed scripts at production Azure SQL or production user data.

All UI/API workflows must have a real browser end-to-end check for the affected journey. Use a production-built application and real Chrome/Chromium (not only jsdom, mocked components, direct handler invocation or a headless screenshot). Exercise actual browser navigation, forms, cookies/session boundaries, API requests and persisted outcomes. Headless automation may supplement but does not replace the physical/visible browser pass and human inspection. For every issue, attach a receipt: exact source SHA, app/API deployment or local build identity, dummy DB identity and migration version, test account class/ID (never credentials), browser/version, URL and steps, relevant HTTP/network/console results, screenshots or trace, database assertions, failures and limitations.

Use fake search/AI/Gmail adapters only through explicit test-only injection points. A test adapter must be impossible to select in production and must not masquerade as real provider success. Real Google OAuth tests use dedicated OAuth test users/project. Gmail has no general-purpose safe send sandbox: any real Gmail API send must be explicitly human-authorized, use a dedicated test sender and allowlisted controlled recipient mailbox, and must never contact a cold/outside recipient. Keep live send disabled in automated tests. Production account credentials, refresh tokens, prompts, contacts and message content must never be copied into fixtures or artifacts.

Do not close an issue because TypeScript compiles, unit tests pass, an emulator is green, or a spinner disappears. Close only after the issue's own automated checks, dummy-database integration, physical browser journey and evidence receipt pass. External gates (Google verification, real provider approval/quota, Azure subscription behavior, Gmail acceptance) remain separate and are not inferred from mocks or Floci.

## UI design system

The web UI uses the exact shared Course Platform stylesheet and DaisyUI theme set. See [docs/UI-DESIGN-SYSTEM.md](docs/UI-DESIGN-SYSTEM.md) for the minimal professional visual standard, reusable layout/component conventions and six-theme physical browser acceptance.

## Authentication, validation and toolchain rules

Better Auth owns Google sign-in and application sessions. Use the Google account already signed in within the operator's browser for authorized Google Cloud Console and other provider-console setup; keep all created credentials in the deployment secret store. Gmail `gmail.send` authorization remains a separate explicit grant.

There are no runtime, auth, storage, provider, model, configuration, UI or deployment fallbacks. Synthetic data, dummy accounts/databases and fake provider adapters are CI-only. Local/manual and production validation use real authorized accounts and real integrations; production validation exercises the actual production deployment with explicit approval for any mutation.

Vite+ is the standard unified JS/TS toolchain replacing Biome and other tools it demonstrably covers. Use `vp check`/ `vp lint`/ `vp fmt`; retain framework- and cloud-specific commands such as Next.js build and Azure deployment commands.


## Current engineering state

See [docs/CURRENT-STATE-2026-11-04.md](docs/CURRENT-STATE-2026-11-04.md) for the inspected source revision, the API/port clarification, PostgreSQL-versus-Terraform mismatch, active Razorpay versus unimplemented Dodo boundary, and reopened release gates. Treat that snapshot and current source as authoritative over superseded handoffs.
