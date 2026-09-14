# Verification matrix

| Layer | In this handoff | Continuation requirement |
| --- | --- | --- |
| Repository contract | Implemented; static checker provided | Run `npm run contract` after install and in CI |
| TypeScript compile | Source authored | Run full `npm run typecheck`; fix library API drift only without weakening types |
| Biome | Configured | Run/fix `npm run lint` |
| Domain tests | Included | Execute with `npm test` |
| Demo SQL | PGlite adapter included | Build in browser; run Playwright demo suite |
| Next static export | Configured | `npm run build -w @app/web` and inspect output |
| Azure Functions API | Structured TypeScript functions | Run via Functions Core Tools/SWA CLI and Floci-AZ |
| Azure queues | Adapter included | Integration test against Floci-AZ and Azure test resource |
| Azure SQL | Prisma schema + IaC baseline | Generate client, migrate SQL Server, verify free-offer config in Azure |
| Playwright worker | Bounded executor + fixture portal | Run fixture flow in Docker, then approved portal-specific fixtures |
| AgentOrbit | Adapter implemented to OpenAI-compatible endpoint | Live test using owner-provided key/model only |
| Gmail | OAuth/Gmail adapters included | Test project, restricted-scope verification before public launch |
| Dodo | Billing adapter/webhook skeleton | Test-mode checkout/subscription/refund/webhook integration |
| Terraform | Baseline | `fmt`, `validate`, authenticated plan, review current provider compatibility |
| Docker Compose Watch | Configured | Execute on host with Docker Compose >=2.22 |
| Azure deployment | TypeScript orchestrator baseline | Dry-run then actual deploy with authenticated `az`/`gh` |

The environment used to generate the archive lacked Docker, Terraform, `az`, `gh`, and reliable npm-registry connectivity. Claims of runtime verification beyond source/static checks would therefore be inaccurate.
