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