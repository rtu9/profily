# Profily

Profily is a configurable platform whose initial public launch focuses on **personalized, Gmail-connected outreach automation**. The public experience is intentionally small: connect Gmail, edit a reusable Markdown prompt and personal context, preview, enable automation, and inspect activity alongside messages in Gmail Sent.

The repository already contains a broader structured-hiring product. Candidate, recruiter, verification, job discovery and application capabilities are future rollout modules, not initial public capabilities. Preserve their code and data, but do not expose or advertise them until the Owner approves a staged release.

## Initial product direction

- Homepage and public navigation lead with relevant, individually tailored outreach from the user's own Gmail account.
- The first workflow is generic enough for legitimate outreach objectives. Hiring/founder outreach is an example, not a hardcoded task category.
- Google OAuth is the identity and Gmail connection entry point. There is no separate password registration flow.
- Initial Gmail access is send-only. Profily does not read inbox/Sent bodies.
- Platform safety instructions are separate from user-editable Markdown.
- Proposed initial Free settings: two research sessions and three automated sends per user per day. These are owner-managed settings, not code constants or Gmail quota guarantees.
- No public paid plan, pricing, Pro upsell, billing teaser or coming-soon paid tier in the initial release.

## Existing architecture

- apps/web — Next.js App Router UI built as a static export for Azure Static Web Apps.
- apps/api — Node.js Azure Functions HTTP API.
- packages/domain — domain logic and application ports.
- packages/db — Kysely database access and checked-in SQL migrations for Azure SQL.
- packages/integrations — provider adapters, including the current AgentOrbit AI adapter and Azure Queue integration.
- apps/worker — bounded worker capability; no always-on process is implied.
- infra/terraform — reviewed infrastructure declarations.

Keep Next.js as the only web framework and preserve the existing serverless API boundary. Do not add another frontend, permanent Node API server, second database or microservice fleet without an accepted ADR and cost/hosting proof. The current static export does not gain Next.js server-runtime features automatically.

## Start here

1. Read AGENTS.md and UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md.
2. Read docs/START-HERE.md.
3. Read docs/PRODUCT-STRATEGY.md, docs/OUTREACH-AUTOMATION.md and docs/ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md.
4. Read docs/ARCHITECTURE.md, docs/CONFIGURATION.md, docs/SECURITY-PRIVACY.md and docs/NO-FALLBACKS.md.
5. Follow docs/ROADMAP.md.

The former broad hiring-platform PRD and production completion checklist are retained as historical records. They are not the active public-launch scope.

## Local validation

Use Node.js 22 and the committed lockfile. Relevant checks include npm ci, npm run contract, npm run lint, npm run typecheck, npm test and npm run build. Run Floci/Azure-shaped E2E checks only when their disposable dependencies are provisioned. A unit test or emulator does not prove live Google OAuth, Gmail sending, Gemini/AgentOrbit quotas, Azure subscription eligibility or delivery.

Never commit OAuth tokens, provider secrets, .env files, database exports, Terraform state, browser profiles, private prompts or generated production data.