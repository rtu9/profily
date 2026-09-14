# Deployment and operations

## Production target

Use Azure Static Web Apps Free for the statically exported Next.js UI and managed Node 22 Functions API. Use Azure SQL Database with the current free database allowance configured to auto-pause on free-limit exhaustion where supported by the subscription. Use Azure Queue Storage for work messages. Use Azure Container Apps Jobs for finite Playwright work with zero idle replicas. Worker images use a provider-neutral OCI reference. Set `WORKER_IMAGE` when deploying manually; CI environments may compute `WORKER_IMAGE` from their own runtime metadata before invoking deployment. The application does not require a source-hosting provider.

The exact free allowances are external policy and must be rechecked at deploy time. Terraform variables expose SKUs and safety behavior; the default configuration is cost-minimizing and must not silently upgrade to a paid SKU.

## Local development

`npm run dev` is a TypeScript orchestrator around Docker Compose Watch. It starts Floci-AZ, waits for health, writes local service configuration and starts web/API services. Floci-AZ is the preferred emulator for Storage/Functions/control-plane behavior. Its SQL and Terraform coverage evolves; a known open Azure SQL/azurerm issue existed during this handoff, so do not hide a failed local Terraform apply by changing the production architecture. Keep local runtime integration, Terraform syntax validation and authenticated Azure plan as separate quality gates until upstream compatibility permits all three to converge.

Demo mode is the zero-credential path and uses browser PGlite plus deterministic identity. It is the default E2E target.

## CLI production flow

The deployment orchestrator performs preflight checks, reads the active Azure subscription, derives/accepts resource names, runs Terraform, obtains Static Web Apps deployment credentials through Azure CLI/Terraform outputs, uses the provider-neutral `WORKER_IMAGE` OCI target, builds/pushes the image, configures the Container Apps Job, builds web/API workspaces, configures application settings, and invokes the Static Web Apps CLI. It never writes third-party secrets into source control.

CI is provider-neutral. A CI runner should execute `npm ci` and `npm run ci`, then call the deployment command with its normal Azure authentication. Provider-specific repository identifiers must not be added to application configuration; a CI service may compute `WORKER_IMAGE` in its own job before invoking deployment.

## Launch prerequisites outside automation

Google OAuth restricted-scope approval/security assessment, Dodo merchant approval for the actual the platform SaaS product, privacy/terms pages and jurisdictional employment/background-screening review are launch gates. DNS/custom-domain configuration can be automated after the domain is known; the repository does not guess one.

### Floci-AZ image selection

The emulator image is configured by `FLOCI_AZ_IMAGE`; it is never embedded in application source. `.env.example` follows the upstream stable `latest` stream for convenience. Before a reproducible CI/release verification, resolve a known-good Floci-AZ release and pin `FLOCI_AZ_IMAGE` in the environment used for that run. Changing the emulator image must not change production Terraform resources or application semantics.
