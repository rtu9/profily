# Start here

This file identifies current authority and the safe resume point for production work.

## Current authority

Read in this order:

1. `../AGENTS.md` — engineering rules and fixed architecture decisions.
2. `PRODUCTION-COMPLETION-PLAN-2026-09-29.md` — active checklist; checked items require evidence.
3. `REFERENCE-PRACTICES-AUDIT-2026-09-29.md` — what was carried over from the reference repository and what was intentionally not copied.
4. `ARCHITECTURE.md`, `PAYMENTS.md`, `CONFIGURATION.md`, `SECURITY.md`, `CI.md`, `DEPLOYMENT.md` and `NO-FALLBACKS.md` as they are updated for the current target.
5. `VALIDATION.md` and GitHub Actions runs — dated evidence, not timeless readiness claims.

The latest explicit user instruction overrides older repository documents. Old prompts and dated validation receipts are useful history only when they agree with the current decisions above.

## Fixed product/platform choices

The production-free target is Azure Static Web Apps Free plus an eligible Azure SQL free-offer database. Prisma remains the database layer. CI uses Floci AZ for Azure-compatible validation and SQL Server for the actual TDS/Prisma data plane.

Customer payment intake is Razorpay. Background-verifier payout is an independent RazorpayX boundary. Both remain provider-neutral at application/domain boundaries and retain original provider identity for reconciliation. There is no Dodo fallback.

AgentOrbit is the sole current AI gateway. The application-side AI boundary uses the Vercel AI SDK with the AgentOrbit OpenAI-compatible endpoint. LiteLLM is not used.

Long-running browser automation does not fit Azure Static Web Apps Free managed HTTP APIs. The free-only production profile must expose that limitation honestly, preserve a clean replaceable worker interface, and must not add paid compute merely to claim the feature is deployed.

## Evidence rule

A source file, mock, local emulator or passing unit test proves only its own layer. In particular:

- Floci AZ does not prove an Azure subscription, quota, billing or deployed-header state.
- SQL Server CI proves SQL/Prisma behavior, not the target Azure SQL account's free-offer eligibility.
- Fake/simulated Razorpay, RazorpayX or AgentOrbit responses do not prove live-provider acceptance.
- A checkout return/popup does not prove a captured payment; verified provider facts and durable SQL reconciliation do.
- Browser screenshots do not prove authorization or financial persistence without the corresponding API/data assertion.

Open external gates remain unchecked in the production completion plan until the actual account/resource has been exercised.

## Safe resume procedure

Inspect the current branch and latest workflow run. Continue the first incomplete coherent checklist slice that does not depend on an unavailable external credential. Implement it, add deterministic tests, run CI, record evidence, then mark only the proven checklist items complete. If a genuine external blocker is reached, document the exact blocker and continue independent work rather than replacing the requirement with a mock or a paid workaround.
