# Agent initialization prompt

> Historical prompt. The current authority is AGENTS.md, the accepted Kysely ADR, the production completion plan, and LOCAL-PRODUCTION-HANDOFF.md.

You are taking over a release-candidate TypeScript monorepo for a configurable structured-hiring platform. Treat the repository as the source of truth; do not assume prior claims of “production ready” are correct.

Start by reading, in this order:

1. `docs/PRODUCTION-READINESS.md`
2. `docs/VALIDATION.md`
3. `docs/HANDOFF.md`
4. `README.md`
5. `docs/PRD.md`
6. `docs/CONFIGURATION.md`
7. `docs/SECURITY-PRIVACY.md`
8. `docs/PAYMENTS.md`
9. `docs/DEPLOYMENT.md`
10. `AGENT_PROMPT.md`

Then inspect the actual code before changing anything. Preserve these contracts:

- Product/operator identity must be configuration, never hardcoded source/fixture/documentation identity.
- Production candidate/recruiter pages must use authenticated APIs; PGlite/demo data is allowed only when `NEXT_PUBLIC_APP_MODE=demo`.
- Protected candidate fields must never be exposed to recruiter search/filtering.
- Persona is immutable per Google identity.
- Dodo is the v1 payment provider; do not invent undocumented Distribution endpoints or silently add another processor.
- Gmail/OAuth secrets and refresh tokens remain server-side/encrypted.
- Do not weaken type safety, tests, repository contracts, permission checks, consent, financial idempotency or capability gates to make a check pass.
- Keep `apps/web/src/app/globals.css` byte-for-byte unchanged unless the owner explicitly changes that contract.
- Do not commit generated JavaScript source/config files.

Your first action after reading should be to run the exact quality gates from `AGENT_PROMPT.md` and capture the real failures. Fix failures in code/configuration rather than deleting tests or suppressing checks.

CI/source hosting is provider-neutral: do not add source-host repository owner/name or other CI-provider identifiers to application `.env` configuration. CI may derive the provider-neutral `WORKER_IMAGE` from its own runtime context before invoking deployment; repository identity is never application configuration.
