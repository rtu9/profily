# CI contract

The application is CI-provider neutral. Source-hosting repository owner/name and provider-specific CI identifiers do not belong in `.env` or runtime application configuration.

A CI runner should install Node 22 and dependencies, install the Playwright browser required by its runner image, then run:

```sh
npm ci
npx playwright install --with-deps chromium
npm run ci
```

Production deployment is `npm run deploy:azure -- --environment production`. Azure authentication is supplied by the CI provider using its preferred short-lived/federated mechanism.

The worker registry is also provider-neutral. Before deployment, CI computes a complete `WORKER_IMAGE` OCI reference from whatever registry/context that CI provider uses. Manual deployments set the same `WORKER_IMAGE` value directly. The deploy script builds and pushes that image using the caller's existing Docker authentication and never needs a repository owner/name variable.
