# Short continuation prompt

> Historical prompt. Follow the current authority documents instead; its former provider and server instructions are superseded.

Make this release candidate genuinely production-ready. Read `docs/PRODUCTION-READINESS.md` and `AGENT_PROMPT.md`, then run `npm ci && npm run contract && npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`; fix every failure without weakening contracts, types, authorization, privacy, consent, idempotency or tests. Validate the committed SQL Server migration, Terraform, SWA/Functions packaging, worker queues, Google OAuth/Gmail and Dodo test-mode flows. Preserve demo-only PGlite isolation, configurable branding/contact/social/theme behavior, recruiter protected-field privacy and the Dodo Distribution capability gate—never invent an undocumented payout endpoint. Update validation/handoff docs with only actually executed results and return the corrected archive plus a concise remaining-blocker table.

CI/source hosting is provider-neutral: do not add source-host repository owner/name or other CI-provider identifiers to application `.env` configuration. CI may derive the provider-neutral `WORKER_IMAGE` from its own runtime context before invoking deployment; repository identity is never application configuration.
