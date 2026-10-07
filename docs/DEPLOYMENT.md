# Deployment and operations

## Production target

The free-only target is Azure Static Web Apps Free for `apps/web/out`, Floci-hosted Azure Functions for deterministic integration validation, and Azure SQL's eligible free offer for the system of record. Storage/queues are created from Terraform only when the optional browser worker is enabled. Browser automation remains a bounded replaceable worker capability; the free-only profile must not add an idle paid service merely to claim it is deployed. `AUTO_APPLY_SUPPORT_ENABLED=false` is the honest default and creates no worker, Storage Account, or queue resources.

The deployed API boundary is the managed Functions application. Do not run `next dev`, a custom Node API server, or a direct source-level API bridge as production evidence. CI builds the API, packages `apps/api/dist/src`, deploys a wildcard HTTP Function through Floci, and exercises the built static export through `scripts/serve-swa-static.ts`.

The generated package can also be projected into the Azure Static Web Apps managed-Functions layout: set the tool-only `FUNCTION_PACKAGE_OUTPUT_DIR` to an ignored temporary directory while running `npm run deploy:floci-functions`, then pass that directory as the SWA CLI `--api-location`. The output contains `host.json` and an `http/` function directory for SWA discovery, while retaining the same built wildcard handler and dependencies used by Floci. It contains no secrets or Terraform state.

## Local Floci validation

Set the required identity, Floci endpoint, storage, Better Auth secret, and SQL values in an untracked `.env`. Enter the Nix development shell and start Floci AZ through the pinned `floci-az-managed` launcher with Functions enabled and the managed SQL data plane. Then run migrations, build the workspaces/static export, package Functions, and run the Floci E2E command. The command must stop when Floci, SQL, or required environment values are unavailable; do not substitute a standalone MSSQL container or a mock Functions host.

```sh
npm ci
npm run db:migrate
npm run build
npm run test:e2e:floci
```

The CI workflow is the canonical reproducible recipe because the pinned Nix launcher creates the Floci runtime network, provisions Floci-managed SQL through Terraform, applies checked-in Kysely migrations, and records one-day evidence artifacts.

## Azure release flow

Review the Terraform plan for free-only resource types and SKUs, confirm the subscription/tenant, configure secrets through Azure/GitHub/provider secret stores, apply migrations to the real SQL target, deploy the static artifact and Functions package, and validate health/readiness from the public hostname. Never write credentials or Terraform state to the repository.

The custom hostname is a Terraform input named `AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN`. Production deployment requires it, creates the `azurerm_static_web_app_custom_domain` binding with DNS-TXT validation, and leaves the validation token for the operator. Use the Azure CLI/browser to retrieve Azure's current DNS/TLS validation values, and save the exact operator instructions in a separate untracked Markdown file. Do not invent DNS records or mark the custom-domain gate complete without the real Azure response.

## External prerequisites

Google consent/approval, Razorpay/RazorpayX account capabilities, AgentOrbit credentials, Azure subscription quota/free-offer eligibility, and DNS ownership are external gates. Documentation and Floci tests do not prove those account-level conditions.
