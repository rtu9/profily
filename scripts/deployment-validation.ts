import { devNull } from "node:os";
import { z } from "zod";

const planChanges = z.object({
  resource_changes: z
    .array(
      z.object({
        change: z.object({ actions: z.array(z.string()).min(1) }),
      }),
    )
    .optional(),
});

/** Preserve existing infrastructure and data during a release deployment. */
export function assertNonDestructivePlan(plan: unknown): void {
  const parsed = planChanges.safeParse(plan);
  if (!parsed.success) throw new Error("terraform_plan_unreadable");
  if (parsed.data.resource_changes?.some((resource) => resource.change.actions.includes("delete")))
    throw new Error("terraform_plan_contains_removal_or_replacement");
}

export function requireLocalQueueConnection(connectionString: string): void {
  const endpoints = connectionString
    .split(";")
    .filter((part) => /^\s*QueueEndpoint\s*=/i.test(part));
  try {
    if (endpoints.length !== 1) throw new Error();
    const endpoint = new URL(endpoints[0]!.slice(endpoints[0]!.indexOf("=") + 1).trim());
    if (
      !["http:", "https:"].includes(endpoint.protocol) ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash ||
      !["localhost", "127.0.0.1", "[::1]", "floci-az"].includes(endpoint.hostname)
    )
      throw new Error();
  } catch {
    throw new Error("validation_storage_must_be_local");
  }
}

export function requireLocalPostgresConnection(databaseUrl: string): void {
  try {
    const parsed = new URL(databaseUrl);
    if (
      !["postgres:", "postgresql:"].includes(parsed.protocol) ||
      !["localhost", "127.0.0.1", "[::1]", "postgres"].includes(parsed.hostname) ||
      parsed.search ||
      parsed.hash ||
      !parsed.pathname ||
      parsed.pathname === "/"
    )
      throw new Error();
  } catch {
    throw new Error("validation_database_must_be_local");
  }
}

/** Keep automated validation away from the deployment database and provider credentials. */
export function deploymentValidationEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const databaseUrl = source.LOCAL_VALIDATION_DATABASE_URL;
  if (!databaseUrl) throw new Error("LOCAL_VALIDATION_DATABASE_URL_required");
  requireLocalPostgresConnection(databaseUrl);
  if (!source.LOCAL_VALIDATION_STORAGE_CONNECTION_STRING) {
    throw new Error("LOCAL_VALIDATION_STORAGE_CONNECTION_STRING_required");
  }
  requireLocalQueueConnection(source.LOCAL_VALIDATION_STORAGE_CONNECTION_STRING);
  const allowed = new Set([
    "PATH",
    "HOME",
    "USERPROFILE",
    "SYSTEMROOT",
    "SystemRoot",
    "COMSPEC",
    "PATHEXT",
    "TMPDIR",
    "TEMP",
    "TMP",
    "LANG",
    "LC_ALL",
    "TZ",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "no_proxy",
    "NODE_EXTRA_CA_CERTS",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "npm_config_cache",
  ]);
  return {
    ...Object.fromEntries(Object.entries(source).filter(([key]) => allowed.has(key))),
    APP_MODE: "test",
    OUTREACH_SEND_RECOVERY_SECONDS: "300",
    CI: "true",
    APP_NAME: "Application",
    APP_TAGLINE: "Isolated validation",
    APP_SLUG: "app",
    RESOURCE_PREFIX: "app",
    APP_COOKIE_PREFIX: "app",
    APP_ORIGIN: "http://127.0.0.1:3000",
    CORS_ALLOWED_ORIGINS: '["http://127.0.0.1:3000","http://localhost:3000"]',
    CORS_SUPPORT_CREDENTIALS: "true",
    DOTENV_CONFIG_PATH: devNull,
    DATABASE_URL: databaseUrl,
    AZURE_STORAGE_CONNECTION_STRING: source.LOCAL_VALIDATION_STORAGE_CONNECTION_STRING,
    GOOGLE_CLIENT_ID: "test-only-client.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "test-only-client-secret",
  };
}
