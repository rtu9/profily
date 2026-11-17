# External PostgreSQL and Terraform deployment

Status: implementation under validation; not deployed or production-certified.

Use Neon PostgreSQL first and Azure PostgreSQL only if Neon cannot be made usable. Supply `DATABASE_URL` securely with `sslmode=verify-full`; Terraform rejects SQL Server DSNs and disabled TLS. `TF_VAR_database_url` and `TF_VAR_application_settings` contain secrets and must never be committed or logged. Terraform state and plan files must remain protected.

The Neon project was verified via its official HTTPS driver with TLS verification: the server reported PostgreSQL 18.7, six migrations applied, and a second run succeeded idempotently. Local contract validation used PostgreSQL 17; deployed PostgreSQL 18 application acceptance remains outstanding.

Fresh deployments create no SQL Server. Existing SQL state must set `RETAIN_LEGACY_SQL=true` with the original login during a separately reviewed data migration. Resource moves preserve Terraform addresses, and `prevent_destroy` blocks accidental removal of legacy SQL resources. Do not remove the safeguard to make a deployment pass. Inventory, backup and verify authoritative data before any separately authorized cutover or decommission.

`OUTREACH_SUPPORT_ENABLED` provisions the outreach storage account and primary/dead-letter queues while `AUTO_APPLY_SUPPORT_ENABLED=false` keeps browser worker infrastructure absent. Azure storage charges and function quotas must be verified before applying; the resource SKU alone is not proof of a free allowance. Timer-trigger deployment is a separate acceptance gate; queue resources do not schedule themselves.

Terraform owns the SWA runtime configuration through its appsettings child resource, including database, queue bindings, deployment origin and Google callback URL. The Azure hostname is available before appsettings are configured; a custom domain is optional. The wrapper deploys the built artifact using the official SWA client without printing the deployment token or placing it in command arguments.

Deployment quality gates use explicit local validation database and Floci storage endpoints, exclude production provider credentials, and prevent dotenv from loading the production environment into tests. Never run synthetic contract fixtures against the Neon or Azure production database. Run final user acceptance on the deployed application with authorized accounts and controlled recipients.

Validation includes `terraform validate`, mock-provider plan tests (configuration evidence only), TypeScript, lint, repository contracts and database/queue tests. Azure apply, actual provider integration, data migration and deployed end-to-end evidence remain mandatory before release.
