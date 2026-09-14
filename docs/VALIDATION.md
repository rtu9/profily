# Validation report

This report records checks actually executed against the repaired release candidate on 14 September 2026.

## Passed here

- Node.js `v22.16.0` and npm `10.9.2` are present.
- All 84 TypeScript/TSX files parse with the installed TypeScript compiler API with zero syntax diagnostics.
- The repository contract passes with `node --experimental-strip-types scripts/verify-repo-contract.ts`.
- The repository contains a committed SQL Server migration at `packages/db/prisma/migrations/20260914000000_init/migration.sql`.
- Static relative-import inspection found no unexpected missing hand-written local source module. Generated Next.js and Prisma paths are expected to appear during build/generation.
- The previously broken API entrypoint imports are repaired.
- Admin form submit wiring, production/demo page wiring and CI environment variable spellings were statically rechecked after patching.

## Attempted but blocked by this environment

`npm ci --ignore-scripts --no-audit --no-fund` was attempted from a clean dependency state and failed because this execution environment could not resolve the npm registry (`EAI_AGAIN`, `getaddrinfo registry.npmjs.org`) while fetching `azure-functions-core-tools`. No partial `node_modules` tree is retained. Therefore this environment does **not** claim passing dependency-backed lint, typecheck, unit tests, build or Playwright execution.

## Required next execution

Run, in order:

```bash
npm ci
npm run contract
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Then execute SQL Server migration validation, Terraform validation/plan, provider sandbox tests and Azure deployment checks described in `docs/PRODUCTION-READINESS.md` and the agent prompts at repository root.

## Provider-neutral CI/deployment check — 2026-09-14

- No source-host repository owner/name variables are present in `.env` examples, deployment scripts or IaC.
- No bundled source-host-specific workflow directory is required.
- Deployment preflight requires Azure/Docker/Terraform tooling, not a source-host CLI.
- `WORKER_IMAGE` is the generic OCI image input; CI may compute it from its own context.
- Repository contract, JSON/YAML parsing and static repository-identifier scan passed after this cleanup.
