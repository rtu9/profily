# No-fallback and truthful-outcome contract

Production behavior succeeds honestly or fails visibly.

## Data and provider failures

- Never substitute demo users, contacts, jobs, emails, model output, prices, verification results, timestamps or provider success in production.
- Test fixtures and fake providers exist only behind explicit test-only entry points.
- A successful empty search is an empty state. Timeout, schema, authorization or provider failure is an error.
- Missing required configuration blocks the action with an actionable error.
- Do not silently switch model/provider, Gmail to SMTP, Azure SQL to local storage or durable work to an in-memory task.
- Provider errors retain the correct failure class with sanitized diagnostics.

## Gmail

- Gmail API success/message ID means accepted by Gmail, not inbox delivered.
- Timeout after dispatch is uncertain, not failed. Persist uncertain state and never blindly resend.
- Send ledger and quota reservation are durable and concurrency-safe.
- The user may inspect Gmail Sent, but send-only Profily cannot claim API reconciliation.
- Do not request mailbox read scope to hide a weak ledger or quota design.

## AI and search

- Model output is not authority for recipient identity, contact details, legal facts or external action success.
- Validate output and apply deterministic policy.
- AI timeout/rate limit does not permit fabricated drafts or silent model downgrade.
- Search-provider outage is a failed/paused research job, not "no matches found".
- Missing usage metadata remains unknown, not fabricated token counts or estimated cost.

## Jobs and quotas

- Missing queue message does not prove completion.
- Lease expiry does not authorize duplicate sending.
- Ambiguous work remains visible until safely reconciled.
- Per-user quotas and global budget come from validated configuration/owner settings.
- If quota reservation fails or the budget is exhausted, do not dispatch.

## Configuration

All mutable limits, schedules, model IDs, prices, timeouts, retry counts, concurrency, cache TTLs, resource sizes and entitlements come from validated environment or owner settings. Code constants are protocol/schema invariants only. Emergency kill switches fail closed.

## Evidence

Mocks, OAuth test identities and deterministic AI adapters are test-only. Unit tests, Floci and CI do not prove live Google approval, Gmail sending/delivery, Gemini project quotas, Azure subscription eligibility or legal readiness. Never mark a launch gate complete without its specific evidence.

## Absolute rule — no fallback of any kind

This is a strict, universal product and engineering invariant. There is no demo mode, seeded/sample runtime content, fake success, synthetic user, mock provider, local-storage/in-memory substitute, alternate authentication path, secondary identity provider, provider/model downgrade, SMTP/platform sender, alternate database, alternate API host, stale-response substitution, silent retry that changes semantics, or fallback UI that implies success. No feature flag, environment variable, emergency mode or test convenience may enable a fallback in a deployable application.

- Missing required configuration or credentials: fail visibly and do not start the dependent capability.
- Provider unavailable, rejected, timed out or malformed: preserve the failure/uncertain state; never convert it to an empty success or fabricated result.
- Database/queue unavailable: do not switch to memory, files, local storage or another service.
- Authentication/session invalid: deny access; no guest, demo, password or alternate-provider bypass.
- Cache miss: fetch from the canonical source or report failure. Cache corruption/refresh failure never returns invented or stale success.
- UI: render the true pending/error/empty/uncertain state. Never use placeholder content or success copy to conceal a failed dependency.
- A legitimate empty result or absent optional field is not a fallback and must remain distinguishable from an error.

The only permitted synthetic/fake behavior is isolated automated CI. Build-time and production configuration must reject test adapters and synthetic identities. Local/manual and all deployed environments use real integrations and real authorized data.

## Authentication authority

Better Auth is the sole application authentication and session authority, with Google social sign-in and stable Google `sub` identity mapping. There is no parallel auth/session implementation and no alternative sign-in. Gmail `gmail.send` is a separate explicit authorization grant; identity sign-in does not imply permission to send.

## Environment boundary

Synthetic fixtures, dummy users, dummy databases and fake providers are CI-only. No dummy/sample data is allowed in local manual runs, staging, candidate deployments or production. Production validation uses the actual production deployment and real provider integrations with real, explicitly authorized accounts. Any production mutation requires explicit human approval and a controlled, owned QA target. Cold outreach is never a test.


Google identity is not an optional development feature: if the required Better Auth Google client ID, client secret, exact redirect URI, trusted origin or session secret is absent/invalid in any environment, authentication setup must fail visibly. Do not silently omit the Google provider in development or expose a different login path.