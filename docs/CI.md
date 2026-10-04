# CI contract

The application is CI-provider neutral. Source-hosting repository owner/name and provider-specific CI identifiers do not belong in `.env` or runtime application configuration.

A CI runner should install Node 22 and dependencies, install the Playwright browser required by its runner image, then run the complete local gate before creating a remote run or pushing a release commit:

```sh
npm ci
npx playwright install --with-deps chromium
npm run validate:completion
```

The Floci gate creates the Docker network, provisions the declared resources through the checked-in Terraform target, and materializes the declared database in Floci's SQL data plane when the emulator needs that readiness step. This is not a second SQL service or an application fallback. The SQL command path is supplied as `FLOCI_SQLCMD_PATH`, not embedded in application runtime configuration.

Production deployment is `npm run deploy:azure -- --environment production`. Terraform owns the Azure resource graph, including the optional SWA custom-domain binding and optional worker job; the SWA CLI only uploads the already-built static/managed-Functions artifact. Azure authentication is supplied by the CI provider using its preferred short-lived/federated mechanism. Terraform state is remote, protected, and never committed.

The repository contract requires local completion validation on the exact commit before `git push`; a remote Actions run is post-push evidence and cannot replace the local gate because CI minutes are constrained. The final release receipt records the exact commit and every green workflow run ID.

The worker registry is also provider-neutral. Only when `AUTO_APPLY_SUPPORT_ENABLED=true` does deployment require a complete `WORKER_IMAGE` OCI reference from whatever registry/context that CI provider uses; with the free-only default `false`, Terraform creates no worker environment/job and the API reports the capability unavailable. Manual deployments set the same `WORKER_IMAGE` value directly. The deploy script builds and pushes that image using the caller's existing Docker authentication and never needs a repository owner/name variable.
