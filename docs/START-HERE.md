# Start here

This is the current documentation authority map for Profily.

## Current authority

1. ../AGENTS.md — repository-specific agent rules.
2. ../UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md — universal engineering, security, evidence and configuration standards.
3. ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md — accepted outreach-first product direction.
4. ADR-2026-11-17-DODO-INTAKE-ONLY.md — **latest binding payment decision: Dodo-only intake, zero payouts; not yet implemented/approved.**
5. PRODUCT-STRATEGY.md — public positioning, UX, tiers and rollout scope.
6. OUTREACH-AUTOMATION.md — Gmail, prompt, research, quotas, send ledger and anti-abuse.
7. CURRENT-STATE-2026-11-04.md — source-backed snapshot of current runtime, deployment mismatches and open release gates.
8. ARCHITECTURE.md — intended application boundary and actual implementation notes.
9. CONFIGURATION.md — environment/owner-setting authority.
10. SECURITY-PRIVACY.md and NO-FALLBACKS.md — trust, privacy and truthful failure behavior.
11. COST-AND-SCALE.md — provider cost, scheduling and capacity assumptions.
12. ROADMAP.md — staged implementation checklist.

Latest explicit user instructions win. Accepted ADRs define decisions. Source and executed evidence determine what is implemented.

## Public launch scope

The first public release is personalized Gmail-connected outreach. Homepage/navigation lead with that capability. Candidate, recruiter, verification, job-feed and job-application modules remain in the repository but are not public launch features. Preserve them; do not delete or expose them without approval.

Proposed Free defaults: two research sessions and three automated sends per user per day. The Owner manages these settings. No public pricing or paid plans initially.

## Architecture

Current source: Next.js static export + Azure Functions HTTP handlers + PostgreSQL/Drizzle data access + existing queue/integration packages + AI port/AgentOrbit adapter. Current local Compose also defines PostgreSQL and Floci-AZ. Terraform now targets external PostgreSQL, but the Azure cutover and deployed acceptance remain unverified; track [#23](https://github.com/imxade/profily/issues/23) before claiming a deployable production candidate. The API is hosted through the Static Web Apps managed Functions route; Terraform does not define a separate API Container App or API target port. Do not follow old 7071/8080 container instructions. Static Web Apps managed HTTP APIs must not be assumed to provide timer triggers or arbitrary Next.js server runtime.

## Current release blockers

The release command center [#12](https://github.com/imxade/profily/issues/12), M0 [#13](https://github.com/imxade/profily/issues/13), and M7 [#20](https://github.com/imxade/profily/issues/20) are open again for current-main reconciliation. Preserve prior receipts as historical evidence for their recorded revisions. Dodo intake is the only approved future payment provider, **but is not implemented or approved by Dodo yet**. Legacy Razorpay/RazorpayX handlers remain in historical source while the active Functions registration intentionally excludes them; no payout or public checkout is permitted. Follow [the latest payment ADR](ADR-2026-11-17-DODO-INTAKE-ONLY.md) and [#22](https://github.com/imxade/profily/issues/22), not historical payment/payout instructions. See the current-state snapshot for pre-decision observations.

## Historical records

PRD.md and PRODUCTION-COMPLETION-PLAN-2026-09-29.md preserve the prior broad hiring-platform scope and historical validation. They are not active launch authorities. Old handoffs/audits are context only.

## Evidence and continuation

Inspect main, source, migrations, tests, config, IaC and latest validation before work. Floci is not live Azure proof. A mock is not OAuth/Gmail/Gemini proof. Gmail API acceptance is not delivery. Keep every external gate explicit.

For docs-only work, validate references and report that application tests were not run.

## Implementation reference and validation authority

- [AgentOrbit Mailer reference](OUTREACH-AUTOMATION.md#implementation-reference-agentorbit-mailer) — concrete source patterns plus explicit incompatibilities to avoid.
- [Validation strategy](VALIDATION-STRATEGY.md) — synthetic/dummy data and fake providers are CI-only; local/manual physical browser validation uses real authorized accounts and integrations; production acceptance uses the actual deployment.
- [Ordered implementation issues](IMPLEMENTATION-ISSUES.md) — milestone-by-milestone issue sequence and closure evidence.

## UI design authority

Read [UI-DESIGN-SYSTEM.md](UI-DESIGN-SYSTEM.md) before changing web UI. It requires exact stylesheet parity with Course Platform, all six themes, DaisyUI-only composition and a minimal professional design language with physical browser validation.

## Mandatory identity, validation and toolchain contracts

- [Better Auth + Google identity](SECURITY-PRIVACY.md#authentication-implementation-authority--better-auth) is the only application auth/session path. Use the operator's signed-in browser Google account for authorized provider-console setup.
- [Absolute no-fallback contract](NO-FALLBACKS.md) applies to all runtime and deployable paths. No fallback mode exists.
- [Validation strategy](VALIDATION-STRATEGY.md): synthetic/dummy data and fake providers are CI-only; production validation uses real production integrations and authorized accounts.
- [Vite+ toolchain](VITE-PLUS-TOOLCHAIN.md): replace Biome and overlapping JS/TS tooling with Vite+ where proven; retain Next.js/Azure-specific commands.

Latest infrastructure implementation and migration safeguards: [External PostgreSQL and Terraform deployment](ADR-2026-11-17-EXTERNAL-POSTGRES.md). This supersedes the historical SQL Server provisioning path; live deployment acceptance remains outstanding.
