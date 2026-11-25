# Configuration and owner-settings contract

## Core rule

No mutable operating policy is hardcoded in source. This includes quotas, plans, model IDs, token budgets, provider rates, search counts, batch size, concurrency, schedule, timeout, retry/lease settings, cache freshness, retention, resource sizing, global spend ceilings and feature exposure.

Use validated owner database settings for mutable policy; environment variables for secrets, deployment identity/endpoints, encryption keys, hard platform ceilings and bootstrap values. Code constants are limited to protocol/schema invariants.

## Precedence

1. Emergency environment kill switches may disable capability or reduce a platform ceiling.
2. Owner-managed database settings govern runtime policy.
3. Environment variables supply secrets, deployment endpoints, hard ceilings and bootstrap defaults.
4. Code constants are protocol/schema invariants only.

Validate with Zod at boundaries. Reject invalid/missing required settings. Do not silently clamp, invent defaults, fall back providers or freeze mutable settings at module import. Version and audit owner settings. Per-user prompts, tokens, recipient lists and tier assignments do not belong in environment variables.

## Existing deployment environment

The tracked .env.example is a template, not proof every value is consumed by current code. The application database package currently reads a PostgreSQL DSN through Drizzle/pg. However, infra/terraform still emits a SQL Server DATABASE_URL and SQL Server admin settings; those values are incompatible with the current application driver and must not be used as the app DATABASE_URL. Reconcile this under #23 before a production deployment. The template also contains historical Azure SQL inputs that remain until the IaC migration is complete.

Inspect actual readers before changing variables. Do not claim a planned variable is implemented merely because it is documented. Keep .env.example synchronized only with variables current code actually consumes. Public NEXT_PUBLIC variables must never contain secrets.

## Deployment and secret settings

Current environment examples include APP_NAME, APP_TAGLINE, APP_SLUG, RESOURCE_PREFIX, APP_COOKIE_PREFIX, APP_ORIGIN, BETTER_AUTH_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, BETTER_AUTH_SECRET, OWNER_GOOGLE_EMAIL, DATA_ENCRYPTION_KEY, PostgreSQL DATABASE_URL, AZURE_STORAGE_CONNECTION_STRING, queue/Functions endpoints, AGENTORBIT_BASE_URL, AGENTORBIT_API_KEY, AGENTORBIT_MODEL and Azure resource inputs. Dodo variables are not read by the current source; do not create or configure DODO_PAYMENTS_* values until the provider integration in #22 is implemented with one validated schema.

Gmail refresh tokens and third-party integration credentials are user/provider data, not global env values. Store them encrypted in the database/owner integration store. Normal reads expose masked status only.

## Outreach settings to introduce with implementation

The following are target configuration boundaries, not confirmation that current code already reads them:

| Setting                                               | Source                                          |
| ----------------------------------------------------- | ----------------------------------------------- |
| OAuth app credentials and callback                    | Environment                                     |
| gmail.send scope                                      | Protocol constant                               |
| Gmail refresh-token encryption key/version            | Environment/key management                      |
| Outreach emergency kill switch                        | Environment                                     |
| Initial Free defaults                                 | Environment bootstrap or first-owner setup      |
| Search provider credentials                           | Encrypted owner integrations                    |
| Model/provider credential                             | Existing gateway or encrypted owner integration |
| Scheduler endpoint/queue and hard concurrency ceiling | Environment/IaC                                 |

## Owner-managed mutable settings

- public feature rollout and module visibility;
- automation global enable/pause;
- plan records and per-plan daily sessions/sends/concurrency;
- model/provider and token/request ceilings;
- global AI spend budgets;
- search provider, query/result limits and cache freshness;
- scheduler cadence, dispatch batch, worker concurrency, lease/visibility, retries/backoff;
- retention, cost alerts, user suspension and admin permissions.

Initial proposed Free settings are two research sessions and three automated sends per user per day. They are seeded into owner settings and may change without source edits. The public release exposes Free only; future Pro data may exist internally but is not displayed.

## User-specific settings

Store in SQL under the authenticated identity: Gmail connection/address/status, prompt/context and revision, timezone/run preference, automation enabled/paused, plan assignment, usage, next run and activity. Email address is not a database primary key or authorization token.

## Gemini cost/limits

Do not hardcode Gemini model names, input/output token price, RPM/TPM/RPD or free-tier assumptions. Re-check the actual project/model tier and current documentation. Record usage metadata and calculate estimates from a current owner-maintained pricing/configuration source.

Official references:

- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/rate-limits

## Change discipline

Each setting has one canonical source, unit, schema/range, precedence and failure behavior. Owner changes are audited. Keep environment templates, runtime schema, deployment config and docs synchronized in the same implementation increment.

## Gmail consent redirect and PKCE

The Google Cloud OAuth client must allow the static web application's exact
same-origin `/onboarding` callback URL. The Gmail-specific
`GOOGLE_GMAIL_REDIRECT_URI` setting is optional; otherwise the API derives
`<APP_ORIGIN>/onboarding`. Do **not** register
`/api/auth/gmail/callback` as Google's browser redirect: that Functions route
only accepts the authenticated JSON POST from the onboarding page.

The Gmail consent flow now uses a signed, expiring tenant-bound state and an
S256 PKCE code challenge. The code verifier is derived only server-side and is
sent to the Google token endpoint; do not expose it to the browser or logs.
Better Auth's Google identity callback and this separate `gmail.send`
permission grant remain distinct. Exact deployed callback allowlisting and
real provider approval are external release gates.

## Authentication credentials and provider-console ownership

Better Auth is the only session/auth authority. Configure its Google provider with the OAuth client created in Google Cloud Console. The operator's already signed-in Google browser account is the account used for authorized console sign-in and setup across Google and other required providers. Credentials created in those consoles belong in the approved secret manager/deployment configuration only; never commit them or put them in browser-visible settings. Better Auth sign-in credentials and Gmail `gmail.send` authorization are distinct.

Missing or invalid required credentials are fatal to the dependent capability. No alternate credential source, local bypass, mock provider or default secret is allowed.

## CI-only synthetic configuration

Only automated CI may receive dummy accounts, dummy databases, synthetic fixtures or fake provider adapters. Production builds/configuration must reject test adapter selection. Local/manual and production environments require real configured services and authorized accounts; never seed demo data or silently substitute an emulator.


## Database/runtime reconciliation

`packages/db` currently uses Drizzle's PostgreSQL driver. `docker-compose.yml` provides PostgreSQL for local integration. Terraform still creates Azure SQL and emits a SQL Server connection string. Do not mix those configurations. The #23 closure gate must align Terraform, managed PostgreSQL, runtime and migration URLs, pooler behavior, backups and deployed connectivity. See [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md).

## Outreach internal HTTP authentication

Set `OUTREACH_SCHEDULER_SECRET` through secure runtime configuration for the API and the authorized caller. Dispatcher and worker HTTP requests must send `Authorization: Bearer <configured secret>`. Missing configuration, absent credentials, and invalid credentials fail closed with 401 before queue access. Do not expose this value in the static frontend, browser storage, job payloads, or logs. Rotate caller and API bindings together. This secures the HTTP entry points; it does not provision a timer trigger or a queue service.

## Stable owner identity

`OWNER_GOOGLE_SUBJECT` is the independently verified Google OAuth stable
provider subject (`sub`), not an email address. The first authenticated
account earns system-owner authority only if its verified Google account
subject matches the configured subject; `OWNER_GOOGLE_EMAIL` may provide
an additional expected-email check but **cannot confer privileges alone**.
An existing deployment's owner memberships require independent audit and
migration review; do not revoke all owners automatically. Production
deployment requires both settings until an approved owner-enrollment
migration supersedes the bootstrap.

## Owner-managed outreach cadence

`outreach.dispatcher.run_interval_hours` is required, positive, and at most 8760 elapsed hours. Runtime reads the database setting, never a default or API environment override. Set `OUTREACH_RUN_INTERVAL_HOURS` alongside the other four required policy inputs only for the separately approved `npm run outreach:bootstrap-settings` create-only command. Existing settings are preserved; an owner must review any subsequent change. `OUTREACH_SCHEDULER_ORIGIN` and `OUTREACH_SCHEDULER_TIMEOUT_MS` configure the separate `npm run outreach:tick` caller. The global emergency stop blocks new manual send admission as well as dispatcher work; already reserved in-flight sends cannot be undone.
