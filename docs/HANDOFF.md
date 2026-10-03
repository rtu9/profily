# Release-candidate handoff

Read `docs/PRODUCTION-READINESS.md` first. The code-level blockers found in the 20-pass audit were repaired as far as this environment permits. Offline syntax and repository-contract checks pass. Dependency-backed and external-system certification remains mandatory because package installation/network/cloud/provider access is unavailable here.

The next agent must start with `AGENT_PROMPT_INIT.md`, then use `AGENT_PROMPT.md` as the authoritative continuation brief. `AGENT_PROMPT_SHORT.md` is the compact version for an agent that already has repository context.

Critical rule: fix every failing gate rather than weakening tests, types, security checks, privacy restrictions, capability gates or repository contracts. Never claim Google, Razorpay/RazorpayX, Azure SQL, Terraform, Azure, Docker/Floci or E2E success unless it was actually executed.

CI/source hosting is provider-neutral: do not add source-host repository owner/name or other CI-provider identifiers to application `.env` configuration. CI may derive the provider-neutral `WORKER_IMAGE` from its own runtime context before invoking deployment; repository identity is never application configuration.
