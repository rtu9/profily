import {
  assertNonDestructivePlan,
  deploymentValidationEnvironment,
} from "./deployment-validation.js";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

interface CliOptions {
  environment: string;
  envFile: string;
  dryRun: boolean;
  skipQualityGates: boolean;
}

interface TerraformOutput<T = string> {
  sensitive: boolean;
  type: unknown;
  value: T;
}

type TerraformOutputs = Record<string, TerraformOutput>;

function parseArgs(argv: string[]): CliOptions {
  let environment = "production";
  let envFile = ".env";
  let dryRun = true;
  let skipQualityGates = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--environment") environment = argv[++index] ?? "";
    else if (arg === "--env-file") envFile = argv[++index] ?? "";
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--apply") dryRun = false;
    else if (arg === "--skip-quality-gates") skipQualityGates = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!/^[a-z](?:[a-z0-9-]{0,14}[a-z0-9])?$/.test(environment) || environment.includes("--")) {
    throw new Error("--environment must be a 1-16 lower-case slug without consecutive hyphens");
  }
  return { environment, envFile, dryRun, skipQualityGates };
}

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    )
      value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function commandExists(command: string): boolean {
  const lookup = process.platform === "win32" ? "where" : "which";
  return spawnSync(lookup, [command], { stdio: "ignore" }).status === 0;
}

function run(
  command: string,
  args: string[],
  options: { input?: string; env?: NodeJS.ProcessEnv; quiet?: boolean } = {},
): void {
  const printable = [
    command,
    ...args.map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg)),
  ].join(" ");
  if (!options.quiet) console.log(`\n> ${printable}`);
  const result = spawnSync(command, args, {
    stdio: options.input === undefined ? "inherit" : ["pipe", "inherit", "inherit"],
    input: options.input,
    env: options.env ?? process.env,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} exited with status ${result.status ?? "unknown"}`);
}

function capture(command: string, args: string[]): string {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required deployment variable: ${name}`);
  return value;
}

function requiredBoolean(name: string): boolean {
  const value = required(name).toLowerCase();
  if (value !== "true" && value !== "false")
    throw new Error(`${name} must be exactly true or false`);
  return value === "true";
}

function optionalInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  return value;
}

function optionalNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max)
    throw new Error(`${name} must be a number between ${min} and ${max}`);
  return value;
}

function optionalText(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

function tfArgs(
  options: CliOptions,
  enableWorker: boolean,
  customDomain: string | undefined,
): string[] {
  const prefix = process.env.RESOURCE_PREFIX?.trim() || required("APP_SLUG");
  const location = required("AZURE_LOCATION");
  return [
    `-var=application_name=${required("APP_NAME")}`,
    `-var=resource_prefix=${prefix}`,
    `-var=environment=${options.environment}`,
    `-var=location=${location}`,
    `-var=enable_worker=${enableWorker}`,
    ...(customDomain ? [`-var=static_web_app_custom_domain=${customDomain}`] : []),
  ];
}

function terraformOutputs(): TerraformOutputs {
  return JSON.parse(
    capture("terraform", ["-chdir=infra/terraform", "output", "-json"]),
  ) as TerraformOutputs;
}

function terraformBackendArgs(): string[] {
  const authMode = required("TF_STATE_AUTH_MODE");
  if (authMode !== "azuread" && authMode !== "access-key") {
    throw new Error("TF_STATE_AUTH_MODE must be azuread or access-key");
  }
  if (authMode === "access-key") required("ARM_ACCESS_KEY");
  return [
    "-reconfigure",
    `-backend-config=resource_group_name=${required("TF_STATE_RESOURCE_GROUP")}`,
    `-backend-config=storage_account_name=${required("TF_STATE_STORAGE_ACCOUNT")}`,
    `-backend-config=container_name=${required("TF_STATE_CONTAINER")}`,
    `-backend-config=key=${required("TF_STATE_KEY")}`,
    ...(authMode === "azuread"
      ? ["-backend-config=use_azuread_auth=true", "-backend-config=use_cli=true"]
      : []),
  ];
}

function output(outputs: TerraformOutputs, key: string): string {
  const value = outputs[key]?.value;
  if (typeof value !== "string" || !value)
    throw new Error(`Terraform output ${key} is unavailable`);
  return value;
}

function ensureDatabaseMigrationExists(): void {
  const migrationsRoot = resolve("packages/db/migrations");
  if (!existsSync(migrationsRoot)) throw new Error("Drizzle migrations directory is missing");
  const migrationFiles = readdirSync(migrationsRoot).filter((file) => file.endsWith(".sql"));
  if (!migrationFiles.length)
    throw new Error("No reviewed SQL migration exists; refusing to provision an empty schema.");
}

function ensurePublicBuildEnv(): void {
  process.env.NEXT_PUBLIC_APP_NAME ||= required("APP_NAME");
  process.env.NEXT_PUBLIC_APP_TAGLINE ||= required("APP_TAGLINE");
  process.env.NEXT_PUBLIC_APP_SLUG ||= required("APP_SLUG");
  process.env.NEXT_PUBLIC_APP_MODE = "production";
  process.env.NEXT_PUBLIC_API_BASE_URL ||= "/api";
  process.env.APP_MODE = "production";
}

function ensureAzureProviders(enableWorker: boolean): void {
  for (const namespace of [
    ...(enableWorker ? ["Microsoft.App"] : []),
    ...(enableWorker ? ["Microsoft.OperationalInsights"] : []),
    ...(enableWorker || process.env.OUTREACH_SUPPORT_ENABLED === "true"
      ? ["Microsoft.Storage"]
      : []),
    "Microsoft.Web",
  ]) {
    run("az", ["provider", "register", "--namespace", namespace, "--wait", "--output", "none"], {
      quiet: true,
    });
  }
}

function configureTerraformSettings(enableWorker: boolean): void {
  const corsCredentials = required("CORS_SUPPORT_CREDENTIALS");
  const settings: Record<string, string> = {
    APP_MODE: "production",
    APP_NAME: required("APP_NAME"),
    APP_TAGLINE: required("APP_TAGLINE"),
    APP_SLUG: required("APP_SLUG"),
    RESOURCE_PREFIX: process.env.RESOURCE_PREFIX?.trim() || required("APP_SLUG"),
    APP_COOKIE_PREFIX: process.env.APP_COOKIE_PREFIX?.trim() || required("APP_SLUG"),
    CORS_SUPPORT_CREDENTIALS: corsCredentials,
    OWNER_GOOGLE_EMAIL: required("OWNER_GOOGLE_EMAIL"),
    OWNER_GOOGLE_SUBJECT: required("OWNER_GOOGLE_SUBJECT"),
    BETTER_AUTH_SECRET: required("BETTER_AUTH_SECRET"),
    DATA_ENCRYPTION_KEY: required("DATA_ENCRYPTION_KEY"),
    DATABASE_URL: required("DATABASE_URL"),
    GOOGLE_CLIENT_ID: required("GOOGLE_CLIENT_ID"),
    GOOGLE_CLIENT_SECRET: required("GOOGLE_CLIENT_SECRET"),
    AGENTORBIT_BASE_URL: required("AGENTORBIT_BASE_URL"),
    AGENTORBIT_API_KEY: required("AGENTORBIT_API_KEY"),
    AGENTORBIT_MODEL: required("AGENTORBIT_MODEL"),
    CAPTCHA_SUPPORT_ENABLED: required("CAPTCHA_SUPPORT_ENABLED"),
    AUTO_APPLY_SUPPORT_ENABLED: String(enableWorker),
    OUTREACH_SCHEDULER_SECRET: required("OUTREACH_SCHEDULER_SECRET"),
  };

  if (process.env.CORS_ALLOWED_ORIGINS?.trim())
    settings.CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS.trim();
  const enableOutreach = requiredBoolean("OUTREACH_SUPPORT_ENABLED");
  if (enableOutreach) {
    settings.TAVILY_API_KEY = required("TAVILY_API_KEY");
    const recoverAfter = Number(required("OUTREACH_SEND_RECOVERY_SECONDS"));
    if (!Number.isInteger(recoverAfter) || recoverAfter < 120 || recoverAfter > 86400)
      throw new Error("OUTREACH_SEND_RECOVERY_SECONDS must be an integer between 120 and 86400");
    settings.OUTREACH_SEND_RECOVERY_SECONDS = String(recoverAfter);
    if (process.env.TAVILY_BASE_URL?.trim())
      settings.TAVILY_BASE_URL = process.env.TAVILY_BASE_URL.trim();
  }
  process.env.TF_VAR_enable_outreach = String(enableOutreach);
  process.env.TF_VAR_database_url = required("DATABASE_URL");
  process.env.TF_VAR_application_settings = JSON.stringify(settings);
  process.env.TF_VAR_retain_legacy_sql =
    process.env.RETAIN_LEGACY_SQL === "true" ? "true" : "false";
  if (process.env.AZURE_RESOURCE_GROUP_NAME)
    process.env.TF_VAR_resource_group_name = process.env.AZURE_RESOURCE_GROUP_NAME;
  if (process.env.AZURE_STATIC_WEB_APP_NAME)
    process.env.TF_VAR_static_web_app_name = process.env.AZURE_STATIC_WEB_APP_NAME;
  if (process.env.AZURE_SQL_ADMIN_LOGIN)
    process.env.TF_VAR_sql_admin_login = process.env.AZURE_SQL_ADMIN_LOGIN;
}

function packageFunctionsForStaticWebApps(): string {
  const outputDirectory = mkdtempSync(join(tmpdir(), `${required("APP_SLUG")}-swa-functions-`));
  run("npm", ["run", "deploy:floci-functions"], {
    env: {
      ...process.env,
      FUNCTION_PACKAGE_ONLY: "true",
      FUNCTION_PACKAGE_OUTPUT_DIR: outputDirectory,
    },
  });
  return outputDirectory;
}

interface WorkerImageInfo {
  image: string;
  registry?: { server: string; username: string; password: string } | undefined;
}

function registryServerForImage(image: string): string {
  const first = image.split("/", 1)[0] ?? "";
  if (first === "localhost" || first.includes(".") || first.includes(":")) return first;
  return "https://index.docker.io/v1/";
}

function dockerRegistryAuth(image: string): WorkerImageInfo["registry"] {
  const server = registryServerForImage(image);
  const dockerConfigDir = process.env.DOCKER_CONFIG?.trim() || resolve(homedir(), ".docker");
  const configPath = resolve(dockerConfigDir, "config.json");
  if (!existsSync(configPath)) return undefined;

  try {
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      auths?: Record<string, { auth?: string }>;
    };
    const candidates = [server, `https://${server}`, `http://${server}`];
    if (server.includes("docker.io")) candidates.push("https://index.docker.io/v1/");
    for (const candidate of candidates) {
      const encoded = config.auths?.[candidate]?.auth;
      if (!encoded) continue;
      const decoded = Buffer.from(encoded, "base64").toString("utf8");
      const separator = decoded.indexOf(":");
      if (separator <= 0) continue;
      return {
        server: server.replace(/^https?:\/\//, "").replace(/\/$/, ""),
        username: decoded.slice(0, separator),
        password: decoded.slice(separator + 1),
      };
    }
  } catch {
    // Docker credential helpers may intentionally keep credentials out of config.json.
  }
  return undefined;
}

function buildAndPushWorker(): void {
  const image = required("WORKER_IMAGE");
  run("docker", ["build", "--file", "apps/worker/Dockerfile", "--tag", image, "."]);
  run("docker", ["push", image]);
}

function configureWorkerTerraformVariables(imageInfo: WorkerImageInfo): void {
  process.env.TF_VAR_worker_image = imageInfo.image;
  process.env.TF_VAR_worker_max_executions = String(
    optionalInt("WORKER_MAX_EXECUTIONS", 1, 1, 100),
  );
  process.env.TF_VAR_worker_polling_interval_seconds = String(
    optionalInt("WORKER_POLLING_INTERVAL_SECONDS", 30, 10, 300),
  );
  process.env.TF_VAR_worker_replica_timeout_seconds = String(
    optionalInt("WORKER_REPLICA_TIMEOUT_SECONDS", 180, 30, 1800),
  );
  process.env.TF_VAR_worker_cpu = String(optionalNumber("WORKER_CPU", 0.5, 0.25, 2));
  process.env.TF_VAR_worker_memory = optionalText("WORKER_MEMORY", "1Gi");
  process.env.TF_VAR_worker_queue_visibility_seconds = String(
    optionalInt("WORKER_QUEUE_VISIBILITY_SECONDS", 660, 30, 3600),
  );
  process.env.TF_VAR_worker_max_queue_attempts = String(
    optionalInt("WORKER_MAX_QUEUE_ATTEMPTS", 4, 1, 20),
  );
  const retryBase = optionalInt("WORKER_RETRY_BASE_SECONDS", 60, 1, 3600);
  process.env.TF_VAR_worker_retry_base_seconds = String(retryBase);
  process.env.TF_VAR_worker_retry_max_seconds = String(
    optionalInt("WORKER_RETRY_MAX_SECONDS", 1800, retryBase, 86400),
  );
  if (imageInfo.registry) {
    process.env.TF_VAR_worker_registry_server = imageInfo.registry.server;
    process.env.TF_VAR_worker_registry_username = imageInfo.registry.username;
    process.env.TF_VAR_worker_registry_password = imageInfo.registry.password;
  } else {
    delete process.env.TF_VAR_worker_registry_server;
    delete process.env.TF_VAR_worker_registry_username;
    delete process.env.TF_VAR_worker_registry_password;
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  loadEnvFile(resolve(options.envFile));
  ensurePublicBuildEnv();
  const enableWorker = requiredBoolean("AUTO_APPLY_SUPPORT_ENABLED");
  const configuredCustomDomain = process.env.AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN?.trim();
  const customDomain = configuredCustomDomain || undefined;

  const requiredCommands = ["node", "npm", "git", "az", "terraform"];
  if (enableWorker && !options.dryRun) requiredCommands.push("docker");
  for (const command of requiredCommands) {
    if (!commandExists(command))
      throw new Error(`Required command is not installed or not on PATH: ${command}`);
  }

  // Bootstrap/runtime secrets are supplied through the deployment environment.
  for (const name of [
    "APP_NAME",
    "APP_TAGLINE",
    "APP_SLUG",
    "OWNER_GOOGLE_EMAIL",
    "OWNER_GOOGLE_SUBJECT",
    "BETTER_AUTH_SECRET",
    "DATA_ENCRYPTION_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "AGENTORBIT_BASE_URL",
    "AGENTORBIT_API_KEY",
    "AGENTORBIT_MODEL",
    "CORS_SUPPORT_CREDENTIALS",
    "CAPTCHA_SUPPORT_ENABLED",
    "OUTREACH_SCHEDULER_SECRET",
    "OUTREACH_SUPPORT_ENABLED",
    "AZURE_LOCATION",
    "DATABASE_URL",
  ])
    required(name);
  if (enableWorker) required("WORKER_IMAGE");
  const migrationTransport = required("DATABASE_MIGRATION_TRANSPORT");
  if (!["tcp", "neon-http"].includes(migrationTransport))
    throw new Error("DATABASE_MIGRATION_TRANSPORT_invalid");
  const migrationUrl = options.dryRun ? undefined : required("DATABASE_MIGRATION_URL");
  if (migrationUrl) {
    const runtime = new URL(required("DATABASE_URL"));
    const migration = new URL(migrationUrl);
    const databaseHost = (host: string) =>
      host.endsWith(".neon.tech") ? host.replace(/-pooler\./, ".") : host;
    if (
      !["postgres:", "postgresql:"].includes(migration.protocol) ||
      databaseHost(runtime.hostname) !== databaseHost(migration.hostname) ||
      runtime.pathname !== migration.pathname ||
      !migration.username ||
      !migration.password ||
      decodeURIComponent(runtime.username) === decodeURIComponent(migration.username) ||
      migration.searchParams.get("sslmode") !== "verify-full"
    )
      throw new Error("DATABASE_MIGRATION_URL_must_use_a_separate_role_for_the_same_database");
  }

  if (!options.skipQualityGates) {
    run("npm", ["run", "contract"]);
    run("npm", ["run", "lint"]);
    run("npm", ["run", "typecheck"]);
    run("npm", ["test"], { env: deploymentValidationEnvironment(process.env) });
  }
  run("npm", ["run", "build"]);
  ensureDatabaseMigrationExists();
  if (enableWorker) {
    const image = required("WORKER_IMAGE");
    process.env.TF_VAR_application_portal_origin = required("APPLICATION_PORTAL_ORIGIN");
    configureWorkerTerraformVariables({ image, registry: dockerRegistryAuth(image) });
  }

  configureTerraformSettings(enableWorker);
  const backendArgs = terraformBackendArgs();
  run("az", ["account", "show", "--output", "none"], { quiet: true });
  if (!options.dryRun) ensureAzureProviders(enableWorker);
  run("terraform", ["-chdir=infra/terraform", "init", "-input=false", ...backendArgs]);
  run("terraform", ["-chdir=infra/terraform", "validate"]);
  const planArgs = [
    "-chdir=infra/terraform",
    "plan",
    "-input=false",
    ...tfArgs(options, enableWorker, customDomain),
  ];
  if (options.dryRun) {
    run("terraform", [...planArgs, "-lock=false"]);
    console.log("\nDry run complete: Terraform validated and produced a read-only plan.");
    return;
  }
  const planDirectory = mkdtempSync(join(tmpdir(), "azure-terraform-"));
  const planPath = join(planDirectory, "deploy.tfplan");
  try {
    run("terraform", [...planArgs, `-out=${planPath}`]);
    const plan = capture("terraform", ["-chdir=infra/terraform", "show", "-json", planPath]);
    assertNonDestructivePlan(JSON.parse(plan));
    if (enableWorker) buildAndPushWorker();
    run("terraform", ["-chdir=infra/terraform", "apply", "-input=false", planPath]);
  } finally {
    rmSync(planDirectory, { recursive: true, force: true });
  }
  const outputs = terraformOutputs();

  run("npm", ["run", migrationTransport === "neon-http" ? "db:migrate:neon" : "db:migrate"], {
    env: { ...process.env, DATABASE_URL: migrationUrl },
  });

  const apiDirectory = packageFunctionsForStaticWebApps();

  try {
    const swaName = output(outputs, "static_web_app_name");
    const resourceGroup = output(outputs, "resource_group_name");
    const deploymentToken = capture("az", [
      "staticwebapp",
      "secrets",
      "list",
      "--name",
      swaName,
      "--resource-group",
      resourceGroup,
      "--query",
      "properties.apiKey",
      "--output",
      "tsv",
    ]);
    run(
      "npx",
      [
        "swa",
        "deploy",
        "apps/web/out",
        "--api-location",
        apiDirectory,
        "--api-language",
        "node",
        "--api-version",
        "22",
        "--env",
        "production",
      ],
      { env: { ...process.env, SWA_CLI_DEPLOYMENT_TOKEN: deploymentToken } },
    );
  } finally {
    rmSync(apiDirectory, { recursive: true, force: true });
  }

  const hostname = output(outputs, "static_web_app_hostname");
  const publicHostnames = [...new Set([customDomain, hostname].filter(Boolean))] as string[];
  for (const publicHostname of publicHostnames) {
    const health = await fetch(`https://${publicHostname}/api/health`, {
      signal: AbortSignal.timeout(20_000),
    });
    if (!health.ok)
      throw new Error(
        `Post-deploy health check failed for ${publicHostname} with HTTP ${health.status}`,
      );
  }
  const canonicalHostname = customDomain || hostname;
  console.log(`\nDeployment complete: https://${canonicalHostname}`);
  console.log(`Google OAuth redirect URI: https://${canonicalHostname}/api/auth/callback/google`);
}

main().catch((error) => {
  console.error(`\nDeployment failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
