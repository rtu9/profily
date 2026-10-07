# CI contract

The repository is CI-provider neutral. Source-hosting repository owner/name and provider-specific CI identifiers do not belong in `.env` or runtime application configuration.

The checked-in `flake.nix` and `flake.lock` are the source of truth for the validation toolchain and the pinned `floci-nix` input. They provide Node 22, Terraform, Playwright prerequisites, and the `floci-az-managed` launcher for supported Linux systems:

```sh
nix flake check --no-build
nix develop .#ci --command npm ci
nix develop .#ci --command npx playwright install --with-deps chromium
nix develop .#ci --command npm run validate:completion
```

The launcher owns Floci image loading, network creation, container lifecycle, and the required managed SQL/Functions environment. The Actions workflow invokes that launcher and does not contain ad-hoc image, network, or container commands. Real Floci Functions and managed Azure SQL still require a Docker-compatible daemon socket; Nix makes that runtime dependency pinned and reproducible, but does not pretend the upstream runtime is container-free. No mocked Functions mode, dummy database, standalone SQL service, direct API server, or fallback provider path is permitted.

The Floci gate provisions the declared resources through the checked-in Terraform target and materializes the declared database in Floci's managed SQL data plane. Terraform and SQL materialization are invoked through the Nix toolchain; there is no Terraform-container fallback or direct Docker command in repository provisioning code. The SQL command path is supplied as `FLOCI_SQLCMD_PATH`, not embedded in application runtime configuration. `FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER=managed` is enforced by the Nix launcher.

Production deployment is `npm run deploy:azure -- --environment production`. Terraform owns the Azure resource graph, including the optional SWA custom-domain binding and optional worker job; the SWA CLI only uploads the already-built static/managed-Functions artifact. Azure authentication is supplied by the CI provider using its preferred short-lived/federated mechanism. Terraform state is remote, protected, and never committed.

The repository contract requires local completion validation on the exact commit before `git push`; a remote Actions run is post-push evidence and cannot replace the local gate because CI minutes are constrained. The final release receipt records the exact commit and every green workflow run ID.

The worker registry is also provider-neutral. Only when `AUTO_APPLY_SUPPORT_ENABLED=true` does deployment require a complete `WORKER_IMAGE` OCI reference from whatever registry/context that CI provider uses; with the free-only default `false`, Terraform creates no worker environment/job, Storage Account, or queues and the API reports the capability unavailable. Manual deployments set the same `WORKER_IMAGE` value directly. The deploy script builds and pushes that image using the caller's existing Docker authentication and never needs a repository owner/name variable.
