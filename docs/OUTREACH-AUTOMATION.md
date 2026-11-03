# Outreach automation contract

Status: target behavior for the initial public launch

## Identity and Gmail lifecycle

- Google OAuth is the account identity path. A first verified identity creates or retrieves a Profily user and secure session. No separate username/password signup.
- Gmail send authorization is an explicit capability. Initial scope: https://www.googleapis.com/auth/gmail.send.
- Google classifies gmail.send as a sensitive scope requiring applicable OAuth verification.
- Do not request gmail.readonly, gmail.modify, gmail.metadata or mail.google.com for the initial feature. Do not read inbox/Sent bodies.
- Store the stable Google provider subject as identity key. Store email as display/account metadata. Account switching must verify the intended identity.
- Encrypt refresh tokens at rest using authenticated encryption bound to identity/connection. Tokens are server-only.
- Disconnect stops new jobs/sends and revokes/deletes credentials where supported. Deletion is documented and retains only records required for security/legal/audit purposes.

## Prompt and context

The workspace contains a Markdown-capable instruction editor, live sanitized preview, user context, unresolved-placeholder warnings, save/version state, automation enable/pause and activity.

Keep context flexible; do not require a job-specific profile schema for the first release. The platform system prompt is separate, versioned and immutable to ordinary users. User prompt text cannot override security, privacy, recipient evidence, quota, cost or send policy.

## Bounded research and generation

Each user is processed as an independent tenant-scoped job:

1. Load that user's prompt/context version, connection, timezone, plan, quota and automation state.
2. Generate a bounded search plan from the user's task.
3. Search configured public provider(s).
4. Normalize and deduplicate public sources/leads.
5. Evaluate relevance against this user's context.
6. Require appropriate recipient/source evidence.
7. Generate an individualized draft.
8. Validate recipient, message, duplicates, suppression, policy and quota.
9. Reserve quota and send-ledger identity transactionally.
10. Submit through that user's Gmail connection.
11. Persist accepted/uncertain/failed outcome and update activity.

Do not scan all possible companies/sites for every user or run one long invocation across all accounts. Share normalized public source results only where provider terms permit and never share prompts, relevance decisions, recipient selections or generated messages across tenants.

## Send and transparency invariants

- Messages are individually relevant; no BCC bulk campaigns.
- Do not invent contact addresses from a name or domain pattern.
- Enforce recipient deduplication, suppression/opt-out, per-user/global budgets and account pause.
- Send using the user's Gmail sender account, not a platform-owned sender domain or shared relay.
- Gmail API success/message ID means Gmail accepted the request. It does not prove inbox delivery or reading.
- Store message ID, recipient, subject/subject hash, attempt time, job ID and state. Retain message bodies only as long as needed for preview/history under configured retention.
- A timeout after dispatch is uncertain. Do not blindly retry. The initial send-only scope cannot inspect Gmail Sent by API, so the user can inspect it directly and Profily must not claim independent reconciliation.
- Pause prevents future work. An operation already at dispatch boundary must be recorded as accepted/uncertain rather than silently cancelled.

## Daily limits and time windows

Proposed initial Free settings: two research sessions and three automated sends per user per day. Store the user's validated IANA timezone. A browser timezone may be suggested during onboarding but can be changed by the user. Per-user quotas use that timezone; platform budgets use explicit provider/project windows.

Reserve quota atomically across API/worker instances. A proven pre-dispatch failure can release reservation. Accepted/uncertain sends keep the reservation. A request timeout must not create a second message.

The product cap is not the user's Gmail account quota. With send-only access, Profily cannot count manual Gmail sends outside the application and must not claim an account-wide send total. Gmail API/policy errors remain authoritative.

## Generic task model

The initial UI is outreach-led but does not hardcode recruiting. Users customize objective and audience through Markdown/context. Do not create multiple UI-specific agents or a generic workflow engine until a real use case requires it.

## Anti-abuse and legal launch requirements

Provide user pause/disconnect, suppression/opt-out, duplicate detection, abuse reporting, per-user/global rate controls, provider circuit breakers and an owner emergency pause. Do not implement spam-filter evasion, sender/account rotation, CAPTCHA bypass, recipient harvesting, inbox scraping or provider quota circumvention.

Use public contact sources only where permitted by provider terms. Public outreach law, recipient rights, privacy, cross-border transfer, retention and platform liability require legal review for intended jurisdictions. This document is not legal advice.

## Google references

Gmail scope classifications: https://developers.google.com/workspace/gmail/api/auth/scopes

OAuth verification and minimum-scope guidance: https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification

Re-check Google policies and scope classification before launch.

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

### Concrete source mapping

| Mailer source (`000a53b2...`)         | Profily destination package / module                           | Architectural boundary & adaptation                                                        |
| ------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/gmail.ts` (Google API client)    | `packages/integrations/src/gmail/`                             | Send-only (`gmail.send`), multi-tenant token decryption per request, no mailbox body reads |
| `src/ledger.ts` (send attempt ledger) | `packages/db/src/schema.ts` (`send_ledger`, `outreach_drafts`) | PostgreSQL transactions via Drizzle ORM; atomic idempotency constraint                     |
| `src/pipeline.ts` & `src/research.ts` | `packages/domain/src/outreach/`                                | Ported behind application AI port; bounded research batches and relevance scoring          |
| `src/validation.ts`                   | `packages/domain/src/outreach/validation.ts`                   | Zod schema validation for contact evidence and draft structure                             |
| `src/urlSafety.ts`                    | `packages/integrations/src/safety/`                            | SSRF-safe HTTP fetching (HTTPS only, RFC 1918 / private IP rejection, redirect limits)     |
| `src/config.ts`                       | `packages/shared/src/config.ts` & owner settings               | No hardcoded limits/prompts; dynamic policy from validated settings                        |

Do not copy Mailer's current product/security/operational choices where they conflict with Profily:

- Mailer's Gmail client requests both gmail.readonly and gmail.send, reads Sent metadata and message bodies, and performs Sent reconciliation. Profily v1 is send-only (gmail.send); never add mailbox-reading scopes or body reads to imitate Mailer.
- Mailer's single configured refresh token is not a multi-tenant connection model. Profily tokens must be per-user, encrypted and identity/connection-bound.
- Mailer's local JSON ledger/lock and ephemeral /tmp paths are not durable multi-instance storage. Profily uses PostgreSQL transactions, leases, and storage queue boundaries via Drizzle ORM (#23).
- Mailer's fixed timer, 50-per-run / 400-per-day settings, hiring-oriented research, resume-specific content and hard-coded contact/suppression data are not Profily policy. Profily limits and schedules come from validated environment/Owner settings; the user task stays generic.
- Do not transplant Mailer's timer/hosting shape or add another scheduler, database, server or gateway. Preserve the accepted Profily ADR.

When behavior differs, Profily's accepted ADR, AGENTS.md, current source and this documentation win. Port reusable ideas behind Profily's existing abstractions and add tenant-aware tests; do not copy code without tracing assumptions and dependency/licensing requirements.
