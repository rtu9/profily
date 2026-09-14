# Validation Report

This report records only checks that were actually executed in the constrained handoff environment. It intentionally distinguishes structural/offline validation from dependency-backed builds and cloud deployment validation.

## Executed successfully

The following checks were executed against the repository immediately before packaging:

- Node.js runtime present: `v22.16.0`.
- npm present: `10.9.2`.
- Global TypeScript compiler present: `5.8.3`.
- All 75 `.ts` / `.tsx` source files parsed with the TypeScript compiler API with zero syntax diagnostics.
- All 27 JSON files parsed successfully.
- All 3 YAML files parsed successfully.
- Repository contract executed with Node's TypeScript stripping and passed.
- No `.js`, `.mjs`, or `.cjs` source/configuration files were found outside ignored generated/dependency directories.
- `apps/web/public/` contains no JavaScript, package-manager metadata, package archives, vendored packages, or `node_modules`.
- The required `apps/web/src/app/globals.css` contract matches exactly.
- Repository naming checks found no legacy hard-coded product-name literals covered by the repository contract.
- Four Terraform files passed an offline structural sanity check for balanced delimiters and known stale constructs removed during this handoff (including `regexreplace(` and Nix/flake assumptions).

The repository contract command used was:

```bash
node --experimental-strip-types scripts/verify-repo-contract.ts
```

Result:

```text
Repository contracts passed.
```

## Implemented but not dependency/runtime verified here

The repository includes implementation for:

- Next.js static-export frontend in TypeScript.
- Azure Functions API in TypeScript.
- Prisma relational model targeting Azure SQL / SQL Server.
- Playwright application worker.
- Provider-neutral job-feed integration with FreeHire as the configurable default provider.
- Dodo Payments checkout/webhook integration.
- Candidate-level Dodo background-verification partial-refund execution using authoritative provider line items and webhook reconciliation.
- Dodo Distribution provider-disbursement adapter boundary, intentionally capability-gated until the owner account has a supported Distribution recipient/send interface.
- Owner-managed versioned plans, coupons, commission policies, arbitrary supported billing periods, one-time entitlement duration, and commercial feature flags.
- Candidate-level background-verification consent, completion, refund, payable, and payout accounting.
- Terraform Azure infrastructure definitions.
- GitHub Actions workflows.
- Docker Compose Watch / Floci-AZ development configuration.
- Azure CLI deployment orchestrator skeleton/implementation present in the repository.

These items still require dependency-backed and/or external-system verification before production deployment.

## Checks that could not be completed in this environment

The following were **not** claimed as passing:

- `npm install` / lockfile generation: dependency installation previously exceeded the available network execution window.
- Full TypeScript type checking against installed workspace dependencies.
- Prisma client generation.
- Generation and review of the initial SQL Server migration.
- Next.js/Azure Functions/worker production builds.
- Unit/integration test execution requiring installed dependencies.
- Playwright end-to-end execution.
- Docker Compose Watch / Floci-AZ execution: Docker is not installed in this environment.
- `terraform fmt`, `terraform init`, `terraform validate`, or `terraform plan`: Terraform CLI is not installed and a temporary download attempt was blocked by container DNS/network restrictions.
- Azure CLI deployment checks: Azure CLI is not installed in this environment.
- GitHub CLI/GHCR deployment checks: GitHub CLI is not installed in this environment.
- Live Google OAuth/Gmail restricted-scope verification.
- Live Dodo checkout/webhook/refund sandbox testing.
- Dodo Distribution third-party verifier-disbursement execution because a public Distribution recipient/send SDK/API contract was not verified in the available public developer surface.
- Actual Azure deployment.

## Required continuation gates

Before production deployment, Astra or the next implementation agent must run the dependency and cloud gates documented in `docs/ASTRA-CONTINUATION-PROMPT.md` and `docs/HANDOFF.md`. At minimum:

```bash
npm install
npm run contract
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Then generate/review the Prisma SQL Server migration, validate Terraform with the real Terraform CLI, exercise Docker Compose Watch + Floci-AZ to the extent supported, and run the authenticated Azure deployment workflow.

Do not reinterpret this structural validation report as a compiled, integration-tested, or production-certified release.
