# ADR — Outreach-first launch within Profily

Date: 2026-11-03  
Status: accepted product direction; technical gates remain evidence-dependent

## Context

Profily already contains a broader structured-hiring product and a serverless application architecture. Replacing it with a separate cold-mail repository would duplicate working identity, database, AI, queue, deployment and administration foundations.

The owner wants Profily to be the public product, initially presenting personalized Gmail-connected outreach on the homepage. Other capabilities will be released progressively.

## Decisions

1. Keep Profily as the repository and product. Do not create a separate mailer repo.
2. The initial public homepage/navigation focus on personalized one-to-one outreach.
3. Candidate, recruiter, verification, job discovery and job-application modules remain in the codebase/data model but are hidden/disabled initially. Do not delete their records.
4. Reuse the current Next.js web app and serverless API/database/integration packages. Retain the Azure Static Web Apps static export + Azure Functions HTTP boundary unless a separate ADR proves another serverless deployment is supported and better.
5. Google OAuth is the one-click identity/connection entry point. No separate password registration. The stable Google subject identifies the platform account.
6. Initial Gmail capability is send-only via gmail.send. Do not read inbox/Sent bodies or request broad mailbox scopes.
7. User context/instructions are editable generic Markdown. Platform policy remains separate and immutable to ordinary users.
8. Proposed initial Free settings are two research sessions and three automated sends per user per day. They are owner-managed settings, not compiled constants or Gmail account quotas.
9. Only Free is public initially. The data model can support future owner-created tiers; no Pro UI, pricing, payment or upsell is exposed now.
10. Reuse the existing application AI port and AgentOrbit adapter. Upstream provider/model configuration remains external and mutable; Gemini may be configured upstream. Do not hardcode model names or add a second gateway.
11. User jobs are durable, resumable, tenant-scoped and processed by one global dispatcher plus bounded workers. Never create a timer per user.
12. Reuse normalized public search results only when provider terms permit. Keep user prompt, ranking, recipient and generated message private.
13. Mutable quotas, rates, batch sizes, concurrency, timeout, schedule, retention, model choice, provider budget and feature flags must come from validated environment or owner settings.
14. Public launch depends on Google OAuth verification, privacy, outreach law, provider policy and anti-abuse controls.

## Not decided or not promised

- Million-user active capacity is not a tested guarantee.
- Gemini model, price, RPM/TPM/RPD and project quotas are not frozen.
- Global concurrency, search volume, worker batch size, retries and scheduler cadence require load/cost evidence.
- No public paid plan, Pro UI, payment integration or pricing promise.
- No inbox reading, Sent reconciliation by API, reply automation or attachment access.
- No paid always-on compute or new infrastructure platform is approved.

## Consequences

Simplify public UI to outreach even though older routes/modules remain. Documentation and agent authority must prevent older hiring-platform prompts from exposing deferred modules.

The first implementation increment must inspect current OAuth, identity, encryption, database migrations, queues and AI ports. Add only the minimum Gmail connection, prompt, job, quota and send-ledger behavior required for launch.

## Payment scope amendment — 2026-11-17 (supersedes earlier payment statements)

The Owner has selected **Dodo-only incoming payment intake/refunds** for a potential future Owner-approved paid digital offer. The application must not initiate any outgoing payout, split, transfer or marketplace disbursement. The initial outreach-first public Free product still has no checkout, paid plan or upsell. Former Razorpay/RazorpayX handlers and records are legacy-only and must not be executable in the deployable Functions API. Dodo merchant acceptance for the accurately disclosed outreach use case, account verification, approved offer, hosted checkout, signed webhook, PostgreSQL reconciliation and isolated TEST-mode acceptance are open gates. No agent may execute a LIVE financial transaction. Read [ADR-2026-11-17-DODO-INTAKE-ONLY.md](ADR-2026-11-17-DODO-INTAKE-ONLY.md) and issue #22. Historical hiring-marketplace financial plans are not revived by this amendment.
