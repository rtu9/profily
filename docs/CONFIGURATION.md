# Configuration and naming contract

## No embedded project/brand names

The product name is presentation/configuration, not an architectural identifier. Runtime code and infrastructure must derive names from configuration so rebranding does not require source edits.

Required deployment identity inputs:

- `APP_NAME`: user-facing product name.
- `APP_TAGLINE`: user-facing tagline.
- `APP_SLUG`: stable application slug used for non-Azure logical identifiers.
- `RESOURCE_PREFIX`: stable prefix from which IaC derives Azure resource names.
- `APP_COOKIE_PREFIX`: optional cookie namespace; defaults to `APP_SLUG`.
- `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_TAGLINE`, `NEXT_PUBLIC_APP_SLUG`: build-time public equivalents for the statically exported Next.js UI.
- `COMPOSE_PROJECT_NAME`: local Docker Compose namespace.
- `FLOCI_AZ_IMAGE`: Floci-AZ container image used locally. Keep this configuration-driven; `latest` follows the current stable stream, while a reviewed pinned version is preferable for reproducible CI/local verification.

Queue names default to values derived from `RESOURCE_PREFIX`, but may be overridden by `APPLICATION_QUEUE_NAME` and `DISCOVERY_QUEUE_NAME` where a migration or existing deployment requires stable legacy names.

Internal npm workspaces use the neutral `@app/*` scope. Do not rename packages to the commercial product name.

## What belongs in environment variables

Environment variables are appropriate for values that must exist before the application database/control plane is reachable, including deployment mode, product identity/bootstrap naming, database/bootstrap connectivity, encryption/session master secrets, Google OAuth bootstrap credentials, Azure runtime connectivity and the first system-owner bootstrap email.

Do not use environment variables as the ongoing commercial control plane. The following are database/admin-UI configuration:

- plans and plan versions;
- plan display names and descriptions;
- prices/currencies;
- recurring period unit/count;
- plan state (`enabled`, `disabled`, `coming_soon`);
- entitlements/application caps;
- Dodo product IDs created/synchronized by the platform;
- coupons and promotion rules;
- verifier offerings and prices;
- BGV commission policies;
- BGV quote lifetime/SLA policy;
- Dodo BGV collection approval evidence and dynamic-product configuration;
- Dodo verifier-disbursement approval/API-access evidence and recipient readiness;
- worker/queue policy that the owner is expected to change at runtime;
- job-feed provider, base URL, synchronization freshness, and cache policy;
- profile-field schema.

## Provider secret configuration

The system owner configures Dodo in Admin → Integrations. The browser submits the API key/webhook key once over HTTPS. The backend encrypts the secret payload using the deployment encryption master key and stores only encrypted secret material. Read endpoints return status/environment metadata, never the secret values.

This allows Dodo keys to be rotated without a redeploy while keeping the encryption key itself outside the application database.

Google OAuth client credentials remain deployment secrets because Google sign-in is required before the owner can reach the admin control plane. AgentOrbit may later use the same encrypted-integration pattern; until then its server-side credential remains a deployment secret.

## Owner bootstrap

`OWNER_GOOGLE_EMAIL` exists only to solve the first-admin bootstrap problem. On successful Google sign-in, if the normalized identity matches this configured value, the backend grants the `system-owner` admin role. It must never grant ownership based on display name or unverified client input.

## Resource naming

Terraform should accept `resource_prefix`/`environment` and derive every resource name locally, applying Azure-specific length/character constraints and deterministic hash suffixes when globally unique names are required. Do not expose a large matrix of independently named Azure resources unless a legacy import requires overrides.

The resulting names must be emitted as Terraform outputs and consumed by deployment scripts. Application source should not need to know those names except through generated connection settings/outputs.
