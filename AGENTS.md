# Repository agent instructions

These instructions apply to all human and agent work in Profily. Project-agnostic rules are in UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md.

## Authority and resume order

1. The user's latest explicit instruction.
2. This AGENTS.md for repository-specific constraints.
3. Accepted ADRs, especially docs/ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md.
4. docs/PRODUCT-STRATEGY.md and docs/OUTREACH-AUTOMATION.md for product behavior and launch scope.
5. docs/ARCHITECTURE.md, docs/CONFIGURATION.md, docs/SECURITY-PRIVACY.md and docs/NO-FALLBACKS.md for technical contracts.
6. docs/ROADMAP.md for implementation sequence.
7. docs/START-HERE.md for the current document map.
8. Current source, SQL migrations, deployment configuration and executed validation.
9. Old PRDs, audits, handoffs and prompts only as historical context.

The public launch is now personalized Gmail-connected outreach. The previous broad hiring-marketplace launch is deferred. Do not restore old assumptions from historical documents.

## Product scope

- The initial homepage and public navigation focus on personalized, one-to-one outreach automation.
- The user journey is connect Google/Gmail, edit context and Markdown instructions, preview, explicitly enable automation, and inspect activity and Gmail Sent.
- The default prompt is generic. Hiring/founder outreach may be an example but must not be a product limitation.
- Never include the repository owner's personal details, email, profile, resume, employer list or preferences in the default prompt.
- Keep platform policy separate from user-editable prompt/context. User text cannot override security, compliance, tenant isolation, quotas or send rules.
- Proposed initial Free settings are two research sessions and three automated sends per user per day. These values belong in owner-managed settings, not compiled constants.
- Only Free is public initially. Do not show prices, subscriptions, Pro labels, upgrade CTAs or paid-plan teasers.
- Existing candidate, recruiter, verifier, job-feed and auto-apply modules remain future capabilities. Preserve code and historical data; do not expose or delete them without explicit approval.

## Architecture boundaries

Preserve the current monorepo and application boundaries unless an accepted ADR changes them:

- apps/web is Next.js App Router and currently produces a static export.
- apps/api is the Node.js Azure Functions HTTP boundary.
- PostgreSQL is the accepted system-of-record target; application data access and checked-in migrations use Drizzle ORM/Drizzle Kit. Current Terraform still provisions Azure SQL and emits a SQL Server connection string, which is an open blocker under issue #23. Do not pair that SQL Server URL with the PostgreSQL driver or claim production DB deployment is ready.
- Azure Queue and apps/worker are bounded optional capabilities, not permission to create always-on services.
- The existing application AI port and AgentOrbit adapter are reused. Do not spread provider SDK calls through domain code.
- **Current payment decision (2026-11-17): Dodo Payments is the only permitted future customer-payment intake/refund provider. No payout, disbursement, split-payment, marketplace-money-forwarding or Razorpay/RazorpayX production transaction is permitted.** Keep earlier provider records and code needed for historical reconciliation isolated; do not expose or invoke prior payment/payout routes. Do not activate Dodo checkout before written merchant approval for the accurately disclosed outreach product, Owner-approved offer/terms, and sandbox acceptance. Public Free launch has no checkout/pricing/upsell.
- Floci is deterministic integration evidence, not live Azure/provider evidence.

Do not add a second frontend, permanent API server, Redis, another database, microservice fleet or scheduler platform without measured need and an accepted ADR. A Next.js server-runtime migration must prove the hosting platform supports it. The current static export cannot run server-only routes by assumption.

## Payment safety and release scope

- The original hiring/verification finance functionality is deferred. Preserve historical financial data and migration/audit evidence, but active application entrypoints must fail closed for obsolete providers and all provider payouts. Remove or disable reachable legacy billing, integration-credential, verification-checkout and payout routes before deploying a production candidate.
- Implement Dodo collection behind the existing server-side payment port only if Owner authorizes a defined digital offer. Use mode-separated credentials and hosted checkout, verified raw-body webhooks, atomic idempotency, amount/currency/product/customer reconciliation, refunds and explicit unknown states. Browser redirects never grant entitlements.
- Dodo is Merchant of Record, not a third-party verifier or partner disbursement mechanism. Merchant acceptance of marketing/outreach products must be confirmed in writing; no alternate provider fallback if declined.
- A genuine LIVE financial transaction or refund requires explicit Owner authorization and direct human action; agents can prepare and validate TEST mode only. Keep public billing disabled until that approval.

## Identity, Gmail and tenant authority

- Google OAuth is the end-user identity path. Use Google's stable provider subject as the durable identity key. Email is metadata and does not grant authority by itself.
- There is no separate password registration flow. Connecting Gmail authenticates the user and creates/retrieves the platform identity.
- Gmail send authorization is explicit and separate from identity. Initial scope: gmail.send. Do not request gmail.readonly, gmail.modify, gmail.metadata or mail.google.com for convenience.
- Encrypt refresh tokens server-side with authenticated encryption bound to the owning identity/connection. Never return tokens to the browser, AI model, admin UI or logs.
- A user can read or mutate only their own prompts, context, connections, jobs, contacts, drafts, usage and send records. Derive tenant identity from the verified server session.
- Admins may view account email, role/tier, connection status and usage according to permission. They cannot retrieve Gmail tokens or read mailbox content.
- User prompt/context is private by default. Any future support-review permission must be explicit, narrow, disclosed and audited.
- Role and plan tier are separate. Owner-managed plans control entitlements; delegated Admin roles control administration.
- Only the Owner can transfer ownership, manage root authority, global hard ceilings, secrets, admin membership or global kill switches.

## Configuration: no hardcoded mutable values

No mutable operational, commercial, resource, provider or policy value may be a source-code default. Examples include daily sessions/sends, plan limits, model IDs, token budgets, provider rates, search counts, batch size, concurrency, schedule, timeout, retry/lease settings, cache freshness, retention, spend budgets and feature exposure.

Precedence:

1. Emergency environment kill switches may disable or reduce capability.
2. Owner-controlled database settings govern mutable runtime policy.
3. Environment variables supply secrets, deployment identity/endpoints, encryption keys, hard platform ceilings and bootstrap values.
4. Code constants are limited to protocol/schema invariants that cannot vary without breaking a contract.

Validate with Zod at boundaries. Reject invalid/missing required settings. Do not silently clamp, invent defaults, fall back providers or freeze mutable settings at module import. Version and audit owner settings. Do not put user-specific context, Gmail tokens, recipient lists or per-user tier assignment in environment variables. Keep .env.example synchronized only with variables current code actually reads.

## Queue, scheduler and send invariants

- Store each user's next eligible run. Use one configured global dispatcher to claim a bounded batch; never create a timer per user.
- Process durable tenant-scoped jobs with checkpoints and leases. Queue messages contain stable job/user IDs, not secrets or full prompts.
- Claim jobs and reserve quotas atomically in SQL.
- Reuse public search results only where provider terms allow; never share prompts, user relevance decisions, recipient selections or generated messages across tenants.
- Accepted and uncertain Gmail dispatches consume/reserve send quota. A timeout after dispatch must not trigger a blind retry.
- Gmail API acceptance is not proof of inbox delivery.
- The initial send-only Gmail scope cannot count manual Gmail sends. Do not claim an account-wide daily count.
- User/global limits are application safety controls, not a way to evade Gmail or Gemini provider limits.

## Security, privacy and anti-abuse

Re-authorize user, tenant, role and operation at every API/data boundary. Validate OAuth state/PKCE, redirects, request bodies, URLs, schedules and Markdown sizes. Never log tokens, prompt bodies, context, message bodies, recipient lists or full secrets.

Require recipient evidence appropriate to the task, deduplication, suppression/opt-out, user pause, admin suspension, per-user/global limits and a global emergency pause. Do not implement spam evasion, account/sender rotation, mailbox scraping, CAPTCHA bypass, bulk BCC or provider-limit circumvention. Treat outreach legality, Google verification, provider terms and data retention as launch gates.

## Engineering and delivery

- Inspect current main, working tree, source, migrations, tests, IaC, latest CI evidence and relevant docs before edits.
- Fetch the latest remote head before remote writes. Preserve concurrent changes and uncommitted user work.
- Prefer small coherent increments and a reviewable PR where risk warrants it. Never force-push or discard newer work.
- Do not dispatch/rerun CI when quota/billing is exhausted. Run local checks and record the external blocker.
- Do not change workflows, CI configuration, production resources, OAuth consent settings, secrets, real Gmail accounts or send real outreach without explicit approval.
- For docs-only changes, validate references and report that application tests were not run.
- For code changes, run contract, lint, typecheck, unit/integration, build and production-shaped E2E checks before claiming validation.
- Never weaken tests or fabricate external evidence.

## UX and documentation

Keep first-run UX minimal: Connect Gmail, Markdown/context editor, preview, automation state/limits and activity. Distinguish queued, searching, drafted, Gmail accepted, uncertain and failed. Never say delivered when only Gmail API acceptance is known.

Update relevant docs with material behavior changes. Mark superseded material as historical. docs/START-HERE.md is the current document map.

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
- Mailer's local JSON ledger/lock and ephemeral /tmp paths are not durable multi-instance storage. Profily targets PostgreSQL transactions/leases and existing queue boundaries.
- Mailer's fixed timer, 50-per-run / 400-per-day settings, hiring-oriented research, resume-specific content and hard-coded contact/suppression data are not Profily policy. Profily limits and schedules come from validated environment/Owner settings; the user task stays generic.
- Do not transplant Mailer's timer/hosting shape or add another scheduler, database, server or gateway. Preserve the accepted Profily ADR.

When behavior differs, Profily's accepted ADR, AGENTS.md, current source and this documentation win. Port reusable ideas behind Profily's existing abstractions and add tenant-aware tests; do not copy code without tracing assumptions and dependency/licensing requirements.

## Validation environment and physical browser evidence — mandatory

- Synthetic fixtures, dummy accounts, disposable dummy databases, seeded records and fake provider adapters are permitted only inside automated CI. CI must be technically isolated from production resources and must reject production endpoints.
- Local/manual development and all deployed environments must use real services and real accounts/data explicitly owned or authorized for the activity. No dummy/demo data, fake provider success, seeded sample records or local auth bypass is permitted outside CI.
- Production validation is performed against the actual production deployment and real production integrations. Any state-changing production check requires explicit human authorization, a narrowly scoped QA account, controlled owned recipient for any email send, and a recorded preflight/cleanup/rollback plan. Never send cold/outside outreach. Otherwise production smoke checks are read-only.
- A visible Chrome/Chromium browser pass is required for changed user journeys. CI browser tests may exercise a production-built artifact with CI-only synthetic services/data, but this is CI code-path evidence, not production acceptance. Production browser acceptance uses real sessions, APIs and authorized production data. Headless automation is supplemental, not a substitute for visible browser inspection.
- Evidence receipts record source/deployment SHA, environment class, resource/migration/config revision, account class (never credentials), browser/version, URL/steps, sanitized network/console/provider outcomes, screenshots/trace, persisted assertions, approved mutations/cleanup and limitations.
- Fake adapters must be test-only and impossible to select in production builds/configuration. Do not copy production secrets, tokens, prompts, contacts, messages or user data into CI.
- Do not close issues from compilation, unit tests, CI mocks or Floci alone. Production-specific claims require production evidence; CI evidence is labeled CI and cannot be promoted to production proof.

## UI and design-system authority

Follow [docs/UI-DESIGN-SYSTEM.md](docs/UI-DESIGN-SYSTEM.md) on every web UI change. Profily's `apps/web/src/app/globals.css` must remain byte-for-byte identical to Course Platform's `src/app/globals.css`. Use only the existing Tailwind v4 + DaisyUI v5 stack and the full six-theme set (dracula, cupcake, retro, coffee, light, dark). Build a minimal, consistent, polished and professional interface using semantic DaisyUI tokens and reusable layout/component patterns. Do not add a competing UI framework, theme, global CSS fork or hard-coded colors. Validate representative screens in all six themes at desktop and narrow/mobile widths in a visible real browser; see the design-system doc for the exact acceptance checklist.

## Authentication, provider-console setup and browser identity (mandatory)

- Better Auth is the only application authentication/session authority. Use its Google social provider for sign-in, stable Google `sub` for identity mapping, and Better Auth-managed secure sessions/cookies. Do not implement a parallel hand-rolled session system or password flow.
- The Google account already signed in within the operator's browser is the account to use for interactive Google authentication and authorized setup in Google Cloud Console and other required provider/platform consoles. Use that browser session; do not ask the user to paste passwords, OAuth secrets, API keys or recovery codes into chat or source control.
- Create/configure required OAuth clients, consent settings, APIs and provider credentials in their authoritative consoles only when explicitly authorized. Store resulting secrets in the approved deployment secret store; never commit them, put them in browser-visible config, or expose them to agents/logs.
- Better Auth Google sign-in and Gmail API authorization are distinct grants. Request only the identity scopes needed for sign-in, then obtain the explicit Gmail `gmail.send` authorization required for sending. Never expand Gmail scopes to read mailbox content.
- Missing/invalid OAuth credentials, provider approval, callback configuration or session state must block the operation visibly. No alternate identity provider, password login, local bypass, demo session or fake credential path is permitted.

## Absolute no-fallback rule

There are no fallbacks anywhere in Profily. This is a hard acceptance condition, not a configurable mode. No demo/sample/synthetic runtime data; fake or simulated provider success; local/in-memory substitute for failed durable storage; alternate auth/session/provider; silent model downgrade; guessed defaults for required configuration; mock route; stale cached response substituted after failure; alternate API/server/runtime; or success-shaped UI after a dependency failure. Expected absence is represented as absence; a real empty result is empty; every dependency or configuration failure remains an explicit failure. Preserve the original error class and provide sanitized, actionable diagnostics. No compatibility fallback is allowed unless the user explicitly changes this rule in a later instruction.

Synthetic fixtures, dummy accounts, dummy databases and fake provider adapters are permitted only inside automated CI jobs, isolated from all deployed environments. They must be physically impossible to select in production builds/configuration.

## Validation environment rule

- CI is the only environment permitted to use synthetic/dummy data, dummy accounts, disposable dummy databases, seeded fixtures or fake providers.
- Local/manual development and all deployed validation environments must not use dummy data or fake-provider success. Use real integrations, real credentials and real accounts/data that are explicitly owned/authorized for the test. An empty real database remains empty; do not seed demo content.
- Production validation is performed against the actual production deployment and production integrations with real authorized accounts. Any state-changing production check requires explicit human authorization, a narrowly scoped QA account, controlled owned recipient where email dispatch is involved, and a recorded rollback/cleanup plan. Never send to cold/outside recipients. A read-only public smoke may not mutate production state.
- Never copy production secrets, tokens, personal data, prompts, contacts or messages into CI or fixtures. Never use CI identities or fake adapters against production.

## Toolchain standard: Vite+

Use [Vite+](https://viteplus.dev/) as the unified JavaScript/TypeScript toolchain where it replaces existing tools. Standardize formatting/lint/type checks on `vp fmt`, `vp lint` and `vp check` (Oxfmt/Oxlint and configured type checking), replacing Biome. Use Vite+'s integrated Vitest and `vp run` task orchestration where the repo's test/task migration is complete and proven. Keep Next.js-specific `next dev`/`next build`, Azure Functions/Terraform/deployment commands and any runner not yet migrated; Vite+ is a toolchain, not a replacement for the Next.js framework or Azure runtime. Do not keep Biome in parallel after the Vite+ migration is validated. Pin and verify the Vite+ toolchain in CI before removing the old checks.


## Current repository blockers and tooling constraints

- Read [docs/CURRENT-STATE-2026-11-04.md](docs/CURRENT-STATE-2026-11-04.md) before making infrastructure, database, CI, runtime or payment changes. The application uses PostgreSQL/Drizzle, but Terraform is still SQL Server/Azure SQL; issue #23 owns the reconciliation and data-preservation plan.
- Docker is the only supported local dependency/runtime toolchain. Do not use or reintroduce Nix/Flake. The current repository still contains `flake.nix`, `scripts/verify-nix-parity.ts`, and Nix-dependent Terraform/Floci scripts; CI also performs Node/npm/Playwright setup on the hosted runner. These are outstanding M0 work, not an accepted alternate path. See issue #13.
- The current Compose file starts PostgreSQL and Floci-AZ dependency containers, not the web/API applications. Do not claim it is a complete app startup until the Docker-only runner and local/CI parity are implemented and validated.
- The current API runs through Azure Functions behind Static Web Apps. Terraform does not define an API Container App or API target port. Do not invent an API container/health-probe port from stale 7071/8080 notes; validate the real managed route (normally `/api/health`) on the deployed host.
- Current payment source is Razorpay/RazorpayX. Dodo remains unimplemented and separately tracked by #22. Never publish Dodo routes, environment-variable names or LIVE instructions as working application behavior before the integration exists. Dodo's documented India minimum for UPI Collect/RuPay is ₹1.00; do not use ₹0.01.

## User direction: browser, stack and deployment (2026-11-17)

For local work, prefer a browser available to the local agent and hand it to the user when sign-in is required. In cloud use Browserless first; if its token is unavailable, request secure configuration through the available environment interface. Prefer India proxy/locale where supported and verify actual region; never record credentials or session links. Use authorized accounts for the task; user-completed MFA and external approvals may be required.

For web work, evaluate Cloudflare vinext against compatibility and the existing stack; replace Biome with Vite Plus, and use Vercel Eve (https://github.com/vercel/eve) for agentic functionality after verifying compatibility. Do not claim an unperformed migration. For workloads requiring persistent connections or durable runners, target K3s locally and managed Kubernetes in cloud, with Flux CD GitOps for operators, configuration, deployments and secrets; initial cluster creation/access may be manual. Do not introduce Docker daemon, Terraform, Crossplane or Buildkite dependencies. For Azure managed-service parity evaluate Floci AZ with KubeDock on Kubernetes where its Docker-compatible API is required; verify emulator coverage and keep unsupported services explicit. Apply these as future direction, not as evidence that existing infrastructure has migrated.

Profily direction: prioritize outreach-first onboarding and cold email with event-driven execution; keep future job-portal automation unexposed until enabled. Scale durable workers to zero when unused, preserve user/tenant isolation, and reuse permissible public target metadata to control cost. Background verification is deferred: the intended future model is authorized checkers and a separate verification badge, not a marketplace. Track it as an issue without implementing the dashboard or verification flow now.

Validate changes locally; GitHub Actions quota is exhausted and must not be relied on or triggered for discovery. Push focused commits only after appropriate local validation.

Latest deployment scope and continuation evidence are in `prompts/CONTINUATION-2026-11-17.md`. The newest user direction defers full Kubernetes migration: prefer Neon before Azure PostgreSQL, Azure Static Web Apps and required serverless functions, with verified Floci coverage for the current local/VPS path. Earlier immediate-cluster instructions are historical where they conflict. No free-tier or parity claim is valid without verification.

Later user instruction: use Terraform for current Azure deployment, and perform final end-to-end acceptance against the deployed application. This supersedes the prior Terraform exclusion for the current work. See the latest section of `prompts/CONTINUATION-2026-11-17.md`; local checks alone do not establish production readiness.
