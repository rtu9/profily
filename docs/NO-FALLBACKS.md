# No fallback success contract

Production behavior must succeed honestly or fail visibly. This contract applies to application, API, provider, database and deployment paths.

## Required behavior

- Never substitute demo profiles, jobs, prices, payments, verification results, payout results, AI output or timestamps when a production dependency fails.
- Test-only fixtures are allowed only in CI/test execution and must be explicitly gated; production has no demo-data mode and must never switch to a fixture as recovery.
- A successful empty query is an empty state. A database/provider error is an error and must not be converted to an empty array, signed-out state or successful write.
- Missing mandatory configuration fails closed with a useful setup/recovery path. An intentionally optional integration may show an unconfigured state, but may not claim that its operation succeeded.
- External financial facts come only from verified Razorpay/RazorpayX evidence. Redirect parameters and client state are never authoritative.
- Duplicate, replayed, reordered and stale webhook events must be idempotent. A different event ID describing the same economic effect must not book the effect twice.
- A timeout/network failure after a financial submission can be an ambiguous outcome. Persist that state and reconcile by the same stable idempotency identity before any second submission.
- Do not silently send a failed payment through another provider. A future merchant-of-record cutover is an explicit new-sales policy while historical transactions remain bound to their original provider/mode.
- AI is advisory for semantic ambiguity only. If AgentOrbit is unavailable, deterministic parsing/policy/workflow state must not be replaced with invented AI output.
- Unsupported long-running auto-apply in the free-only deployment profile returns an explicit unavailable/disabled capability state. It must not enqueue work to a nonexistent paid worker or report an application as submitted.
- Errors shown to users/operators should retain the actionable failure class while removing secrets, authorization headers, bank details, SQL connection strings and stack traces.

## Test isolation

Mocks, provider simulators, the Better Auth authorized test-account fixture, and deterministic fake AI adapters belong only in CI/tests. They are valid tools for proving application behavior but never live-account evidence.

For every provider boundary, cover missing configuration, malformed response, timeout, retry/replay and legitimate empty state separately. Use Floci-managed Azure SQL through Kysely for transaction, uniqueness and concurrency guarantees in deterministic CI. Use real browser execution for user-flow guarantees.

## Configuration hygiene

Project identity, credentials, endpoints and deployment-specific resource values come from validated configuration rather than source literals. Runtime-tunable policy belongs in durable owner/admin settings when the database/control plane is available. Avoid module-initialization caching for settings that operators can change.

Protocol constants and security-critical limits may remain code constants when changing them would alter an external/public contract. Document why.

## Free-tier behavior

The application must remain usable within the allowed free production footprint without pretending unavailable infrastructure exists. SQL cold start/auto-pause must result in bounded retries or a truthful error. Connection pooling must allow idle connections to drain rather than keeping serverless Azure SQL active unnecessarily. Final pool settings are implemented in the Kysely MSSQL pool configuration and must be verified against the target Azure SQL behavior.

Cleanup may delete disposable caches/jobs/test state, but never erase webhook replay evidence, financial history, consent/audit records or unresolved payout/refund reconciliation simply to reduce storage.
