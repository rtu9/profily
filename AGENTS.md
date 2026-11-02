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
- Azure SQL is the current system of record; Kysely and checked-in SQL migrations are the current database path.
- Azure Queue and apps/worker are bounded optional capabilities, not permission to create always-on services.
- The existing application AI port and AgentOrbit adapter are reused. Do not spread provider SDK calls through domain code.
- Existing Razorpay/RazorpayX modules and financial history remain safe, but payment/payout experiences are not part of the initial Free outreach launch.
- Floci is deterministic integration evidence, not live Azure/provider evidence.

Do not add a second frontend, permanent API server, Redis, another database, microservice fleet or scheduler platform without measured need and an accepted ADR. A Next.js server-runtime migration must prove the hosting platform supports it. The current static export cannot run server-only routes by assumption.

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