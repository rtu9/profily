# Configuration and naming contract

## Identity and naming

`APP_NAME`, `APP_TAGLINE`, and `APP_SLUG` are user-facing/configuration values. `RESOURCE_PREFIX` and `APP_COOKIE_PREFIX` derive logical and infrastructure names. `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_TAGLINE`, and `NEXT_PUBLIC_APP_SLUG` are build-time public equivalents. Keep the internal `@app/*` package scope neutral.

No application source may hard-code a product name, deployment hostname, database name, queue name, storage account, or resource identifier. The pinned Floci runtime comes from `flake.nix`; endpoint, storage account, Functions app name, and Azure custom domain are supplied by environment/workflow configuration.

## Database and runtime

- `APP_MODE`: `production`, `test`, or `development`; production requires Better Auth SSO and never enables test fixtures.
- `DATABASE_URL`: SQL Server URL consumed by Kysely/MSSQL. Pool bounds and request/acquire timeouts are optional deployment settings.
- `AZURE_STORAGE_CONNECTION_STRING`: Azure Queue/Blob connection for the optional browser-worker environment; it is not required when `AUTO_APPLY_SUPPORT_ENABLED=false`.
- `APPLICATION_QUEUE_NAME`, `DISCOVERY_QUEUE_NAME`, and `APPLICATION_DEAD_LETTER_QUEUE_NAME`: optional worker queue overrides; otherwise names derive from `RESOURCE_PREFIX` when the worker is enabled.
- `BETTER_AUTH_SECRET` and `DATA_ENCRYPTION_KEY`: required server-side secrets; generate them outside the repository. Better Auth owns Google SSO, encrypted OAuth tokens, opaque database sessions, and OAuth state.
- `BETTER_AUTH_URL`: the canonical HTTPS origin used for SSO callbacks and trusted-origin checks. Production deployment requires it to match the configured SWA custom domain.
- `CORS_ALLOWED_ORIGINS`: exact origin allowlist. The Azure Functions host expects a JSON array (for example, a deployment-generated array of canonical origins); the application security contract also reads comma-delimited values for local tests.
- `CORS_SUPPORT_CREDENTIALS`: explicit Azure Functions host boolean for credentialed browser requests. Keep it enabled only when the configured exact allowlist is intentional.

CI additionally supplies `FLOCI_AZ_ENDPOINT`, `FLOCI_STORAGE_ACCOUNT_NAME`, and a Functions-specific SQL/storage endpoint so the packaged Functions host joins the Floci network while the test runner uses the published SQL port.

When Floci AZ is used locally or in CI, its gateway must receive the equivalent `QUARKUS_HTTP_CORS_ORIGINS` and `QUARKUS_HTTP_CORS_ACCESS_CONTROL_ALLOW_CREDENTIALS` settings. Those configure the emulator gateway; they do not replace the application/Functions CORS allowlist.

## Provider configuration

Razorpay and RazorpayX credentials are entered in Admin → Integrations and encrypted with `DATA_ENCRYPTION_KEY`. Read endpoints return status and validation metadata, never secret values.

- Razorpay intake: encrypted key ID, key secret, and webhook secret; deployment supplies `RAZORPAY_API_BASE_URL`.
- RazorpayX disbursement: encrypted key ID, key secret, and account/customer identifier; deployment supplies `RAZORPAYX_API_BASE_URL`.
- `AGENTORBIT_BASE_URL`, `AGENTORBIT_API_KEY`, and `AGENTORBIT_MODEL`: server-side AgentOrbit configuration consumed only by the application AI port.

Plan names, prices, currencies, intervals, entitlements, coupons, verifier offerings, and commission policy are database/admin data. One-time plan pricing is sent to Razorpay as a server-created payment link. Recurring versions synchronize an immutable Razorpay plan before they become purchasable; a failed synchronization leaves the version unavailable. Coupon arithmetic is application-owned and recurring coupons fail explicitly until a provider-safe subscription discount path is configured.

## Azure and static web build

- `AZURE_LOCATION`, SQL administrator bootstrap values, and other IaC inputs are deployment secrets/configuration, never source constants.
- `AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN` is the requested custom hostname input. The value is not required for local CI and must not be copied into tracked configuration.
- `AUTO_APPLY_SUPPORT_ENABLED` is an explicit boolean capability gate. Keep it `false` on the free-only profile unless the operator has separately enabled and validated the worker capability; no queue or browser-worker fallback is implied when it is false.
- `NEXT_PUBLIC_API_BASE_URL` remains a relative `/api` path in the static artifact so hosting controls the Functions route.
- `flake.nix` and `flake.lock` pin the Floci runtime and validation toolchain. Do not reintroduce a mutable image variable or an ad-hoc Terraform-container path.

See `.env.example` for names without secret values. Never commit `.env`, provider credentials, browser profiles, deployment output containing secrets, or Terraform state.
