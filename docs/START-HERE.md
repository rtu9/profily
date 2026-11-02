# Start here

This is the current documentation authority map for Profily.

## Current authority

1. ../AGENTS.md — repository-specific agent rules.
2. ../UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md — universal engineering, security, evidence and configuration standards.
3. ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md — accepted product direction.
4. PRODUCT-STRATEGY.md — public positioning, UX, tiers and rollout scope.
5. OUTREACH-AUTOMATION.md — Gmail, prompt, research, quotas, send ledger and anti-abuse.
6. ARCHITECTURE.md — current deployment boundary and target execution.
7. CONFIGURATION.md — environment/owner-setting authority.
8. SECURITY-PRIVACY.md and NO-FALLBACKS.md — trust, privacy and truthful failure behavior.
9. COST-AND-SCALE.md — provider cost, scheduling and capacity assumptions.
10. ROADMAP.md — staged implementation checklist.

Latest explicit user instructions win. Accepted ADRs define decisions. Source and executed evidence determine what is implemented.

## Public launch scope

The first public release is personalized Gmail-connected outreach. Homepage/navigation lead with that capability. Candidate, recruiter, verification, job-feed and job-application modules remain in the repository but are not public launch features. Preserve them; do not delete or expose them without approval.

Proposed Free defaults: two research sessions and three automated sends per user per day. The Owner manages these settings. No public pricing or paid plans initially.

## Architecture

Current application: Next.js static export + Node.js Azure Functions HTTP API + Azure SQL/Kysely + existing queue/integration packages + AI port/AgentOrbit adapter. Preserve this boundary unless a new ADR proves a supported and beneficial change. Static Web Apps managed HTTP APIs must not be assumed to provide timer triggers or arbitrary Next.js server runtime.

## Historical records

PRD.md and PRODUCTION-COMPLETION-PLAN-2026-09-29.md preserve the prior broad hiring-platform scope and historical validation. They are not active launch authorities. Old handoffs/audits are context only.

## Evidence and continuation

Inspect main, source, migrations, tests, config, IaC and latest validation before work. Floci is not live Azure proof. A mock is not OAuth/Gmail/Gemini proof. Gmail API acceptance is not delivery. Keep every external gate explicit.

For docs-only work, validate references and report that application tests were not run.

## Implementation reference and validation authority

- [AgentOrbit Mailer reference](OUTREACH-AUTOMATION.md#implementation-reference-agentorbit-mailer) — concrete source patterns plus explicit incompatibilities to avoid.
- [Validation strategy](VALIDATION-STRATEGY.md) — mandatory dummy DB/accounts and physical browser evidence.
- [Ordered implementation issues](IMPLEMENTATION-ISSUES.md) — milestone-by-milestone issue sequence and closure evidence.


## UI design authority

Read [UI-DESIGN-SYSTEM.md](UI-DESIGN-SYSTEM.md) before changing web UI. It requires exact stylesheet parity with Course Platform, all six themes, DaisyUI-only composition and a minimal professional design language with physical browser validation.


## Mandatory identity, validation and toolchain contracts

- [Better Auth + Google identity](SECURITY-PRIVACY.md#authentication-implementation-authority--better-auth) is the only application auth/session path. Use the operator's signed-in browser Google account for authorized provider-console setup.
- [Absolute no-fallback contract](NO-FALLBACKS.md) applies to all runtime and deployable paths. No fallback mode exists.
- [Validation strategy](VALIDATION-STRATEGY.md): synthetic/dummy data and fake providers are CI-only; production validation uses real production integrations and authorized accounts.
- [Vite+ toolchain](VITE-PLUS-TOOLCHAIN.md): replace Biome and overlapping JS/TS tooling with Vite+ where proven; retain Next.js/Azure-specific commands.
