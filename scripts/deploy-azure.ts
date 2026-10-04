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
  let dryRun = false;
  let skipQualityGates = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--environment") environment = argv[++index] ?? "";
    else if (arg === "--env-file") envFile = argv[++index] ?? "";
    else if (arg === "--dry-run") dryRun = true;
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

function optionalInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  return value;
}

function tfArgs(options: CliOptions): string[] {
  const prefix = process.env.RESOURCE_PREFIX?.trim() || required("APP_SLUG");
  const location = required("AZURE_LOCATION");
  return [
    `-var=resource_prefix=${prefix}`,
    `-var=environment=${options.environment}`,
    `-var=location=${location}`,
    `-var=sql_admin_login=${required("AZURE_SQL_ADMIN_LOGIN")}`,
  ];
}

function terraformOutputs(): TerraformOutputs {
  return JSON.parse(
    capture("terraform", ["-chdir=infra/terraform", "output", "-json"]),
  ) as TerraformOutputs;
}

function output(outputs: TerraformOutputs, key: string): string {
  const value = outputs[key]?.value;
  if (typeof value !== "string" || !value)
    throw new Error(`Terraform output ${key} is unavailable`);
  return value;
}

function ensureDatabaseMigrationExists(): void {
  const migrationsRoot = resolve("packages/db/migrations");
  if (!existsSync(migrationsRoot)) throw new Error("Kysely SQL migrations directory is missing");
  const migrationFiles = readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      readdirSync(resolve(migrationsRoot, entry.name)).filter((file) => file.endsWith(".sql")),
    );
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

function ensureContainerAppExtension(): void {
  const exists =
    spawnSync("az", ["extension", "show", "--name", "containerapp", "--output", "none"], {
      stdio: "ignore",
    }).status === 0;
  if (!exists) run("az", ["extension", "add", "--name", "containerapp", "--upgrade", "--yes"]);
  else run("az", ["extension", "update", "--name", "containerapp"], { quiet: true });
}

function ensureAzureProviders(): void {
  for (const namespace of [
    "Microsoft.App",
    "Microsoft.OperationalInsights",
    "Microsoft.Storage",
    "Microsoft.Sql",
    "Microsoft.Web",
  ]) {
    run("az", ["provider", "register", "--namespace", namespace, "--wait", "--output", "none"], {
      quiet: true,
    });
  }
}

function configureStaticWebApp(outputs: TerraformOutputs): void {
  const name = output(outputs, "static_web_app_name");
  const resourceGroup = output(outputs, "resource_group_name");
  const hostname = output(outputs, "static_web_app_hostname");
  const customDomain = process.env.AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN?.trim();
  const origin = `https://${customDomain || hostname}`;
  const redirectUri = `${origin}/api/auth/google/callback`;
  const configuredCorsOrigins = process.env.CORS_ALLOWED_ORIGINS?.trim();
  const corsOrigins = configuredCorsOrigins || JSON.stringify([origin]);
  const corsCredentials = process.env.CORS_SUPPORT_CREDENTIALS?.trim() || "true";

  const settings: Record<string, string> = {
    APP_MODE: "production",
    APP_NAME: required("APP_NAME"),
    APP_TAGLINE: required("APP_TAGLINE"),
    APP_SLUG: required("APP_SLUG"),
    RESOURCE_PREFIX: process.env.RESOURCE_PREFIX?.trim() || required("APP_SLUG"),
    APP_COOKIE_PREFIX: process.env.APP_COOKIE_PREFIX?.trim() || required("APP_SLUG"),
    APP_ORIGIN: origin,
    CORS_ALLOWED_ORIGINS: corsOrigins,
    CORS_SUPPORT_CREDENTIALS: corsCredentials,
    OWNER_GOOGLE_EMAIL: required("OWNER_GOOGLE_EMAIL"),
    SESSION_SECRET: required("SESSION_SECRET"),
    DATA_ENCRYPTION_KEY: required("DATA_ENCRYPTION_KEY"),
    DATABASE_URL: output(outputs, "database_url"),
    AZURE_STORAGE_CONNECTION_STRING: output(outputs, "storage_connection_string"),
    APPLICATION_QUEUE_NAME: output(outputs, "application_queue_name"),
    DISCOVERY_QUEUE_NAME: output(outputs, "discovery_queue_name"),
    APPLICATION_DEAD_LETTER_QUEUE_NAME: output(outputs, "application_dead_letter_queue_name"),
    GOOGLE_CLIENT_ID: required("GOOGLE_CLIENT_ID"),
    GOOGLE_CLIENT_SECRET: required("GOOGLE_CLIENT_SECRET"),
    GOOGLE_REDIRECT_URI: redirectUri,
    GOOGLE_GMAIL_SCOPE:
      process.env.GOOGLE_GMAIL_SCOPE?.trim() || "https://www.googleapis.com/auth/gmail.modify",
    AGENTORBIT_BASE_URL: required("AGENTORBIT_BASE_URL"),
    AGENTORBIT_API_KEY: required("AGENTORBIT_API_KEY"),
    AGENTORBIT_MODEL: required("AGENTORBIT_MODEL"),
    AGENTORBIT_MODEL_STANDARD:
      process.env.AGENTORBIT_MODEL_STANDARD?.trim() || required("AGENTORBIT_MODEL"),
    AGENTORBIT_MODEL_PREMIUM:
      process.env.AGENTORBIT_MODEL_PREMIUM?.trim() || required("AGENTORBIT_MODEL"),
    CAPTCHA_SUPPORT_ENABLED: "false",
  };

  run("az", [
    "staticwebapp",
    "appsettings",
    "set",
    "--name",
    name,
    "--resource-group",
    resourceGroup,
    "--setting-names",
    ...Object.entries(settings).map(([key, value]) => `${key}=${value}`),
    "--output",
    "none",
  ]);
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

function buildAndPushWorker(): WorkerImageInfo {
  const image = required("WORKER_IMAGE");
  run("docker", ["build", "--file", "apps/worker/Dockerfile", "--tag", image, "."]);
  run("docker", ["push", image]);
  return { image, registry: dockerRegistryAuth(image) };
}

function configureWorkerJob(outputs: TerraformOutputs, imageInfo: WorkerImageInfo): void {
  const resourceGroup = output(outputs, "resource_group_name");
  const environment = output(outputs, "container_app_environment_name");
  const jobName = output(outputs, "worker_job_name");
  const storageAccount = output(outputs, "storage_account_name");
  const applicationQueue = output(outputs, "application_queue_name");
  const deadQueue = output(outputs, "application_dead_letter_queue_name");
  const maxExecutions = optionalInt("WORKER_MAX_EXECUTIONS", 1, 1, 100);
  const pollingInterval = optionalInt("WORKER_POLLING_INTERVAL_SECONDS", 30, 10, 300);
  const replicaTimeout = optionalInt("WORKER_REPLICA_TIMEOUT_SECONDS", 180, 30, 1800);
  const visibility = optionalInt("WORKER_QUEUE_VISIBILITY_SECONDS", 660, 30, 3600);
  const maxAttempts = optionalInt("WORKER_MAX_QUEUE_ATTEMPTS", 4, 1, 20);
  const retryBase = optionalInt("WORKER_RETRY_BASE_SECONDS", 60, 1, 3600);
  const retryMax = optionalInt("WORKER_RETRY_MAX_SECONDS", 1800, retryBase, 86400);
  const exists =
    spawnSync(
      "az",
      [
        "containerapp",
        "job",
        "show",
        "--name",
        jobName,
        "--resource-group",
        resourceGroup,
        "--output",
        "none",
      ],
      { stdio: "ignore" },
    ).status === 0;

  const envVars = [
    "APP_MODE=production",
    `APP_NAME=${required("APP_NAME")}`,
    `APP_SLUG=${required("APP_SLUG")}`,
    `RESOURCE_PREFIX=${process.env.RESOURCE_PREFIX?.trim() || required("APP_SLUG")}`,
    "DATABASE_URL=secretref:database-url",
    "AZURE_STORAGE_CONNECTION_STRING=secretref:storage-connection",
    `APPLICATION_QUEUE_NAME=${applicationQueue}`,
    `APPLICATION_DEAD_LETTER_QUEUE_NAME=${deadQueue}`,
    `WORKER_QUEUE_VISIBILITY_SECONDS=${visibility}`,
    `WORKER_MAX_QUEUE_ATTEMPTS=${maxAttempts}`,
    `WORKER_RETRY_BASE_SECONDS=${retryBase}`,
    `WORKER_RETRY_MAX_SECONDS=${retryMax}`,
    "CAPTCHA_SUPPORT_ENABLED=false",
  ];

  if (!exists) {
    run("az", [
      "containerapp",
      "job",
      "create",
      "--name",
      jobName,
      "--resource-group",
      resourceGroup,
      "--environment",
      environment,
      "--trigger-type",
      "Event",
      "--replica-timeout",
      String(replicaTimeout),
      "--replica-retry-limit",
      "0",
      "--replica-completion-count",
      "1",
      "--parallelism",
      "1",
      "--polling-interval",
      String(pollingInterval),
      "--min-executions",
      "0",
      "--max-executions",
      String(maxExecutions),
      "--scale-rule-name",
      "application-queue",
      "--scale-rule-type",
      "azure-queue",
      "--scale-rule-metadata",
      `accountName=${storageAccount}`,
      `queueName=${applicationQueue}`,
      "queueLength=1",
      "cloud=AzurePublicCloud",
      "--scale-rule-auth",
      "connection=storage-connection",
      "--image",
      imageInfo.image,
      "--cpu",
      process.env.WORKER_CPU?.trim() || "0.5",
      "--memory",
      process.env.WORKER_MEMORY?.trim() || "1.0Gi",
      ...(imageInfo.registry
        ? [
            "--registry-server",
            imageInfo.registry.server,
            "--registry-username",
            imageInfo.registry.username,
            "--registry-password",
            imageInfo.registry.password,
          ]
        : []),
      "--secrets",
      `storage-connection=${output(outputs, "storage_connection_string")}`,
      `database-url=${output(outputs, "database_url")}`,
      "--env-vars",
      ...envVars,
      "--output",
      "none",
    ]);
  } else {
    run("az", [
      "containerapp",
      "job",
      "secret",
      "set",
      "--name",
      jobName,
      "--resource-group",
      resourceGroup,
      "--secrets",
      `storage-connection=${output(outputs, "storage_connection_string")}`,
      `database-url=${output(outputs, "database_url")}`,
      "--output",
      "none",
    ]);
    if (imageInfo.registry) {
      run("az", [
        "containerapp",
        "job",
        "registry",
        "set",
        "--name",
        jobName,
        "--resource-group",
        resourceGroup,
        "--server",
        imageInfo.registry.server,
        "--username",
        imageInfo.registry.username,
        "--password",
        imageInfo.registry.password,
        "--output",
        "none",
      ]);
    }
    run("az", [
      "containerapp",
      "job",
      "update",
      "--name",
      jobName,
      "--resource-group",
      resourceGroup,
      "--image",
      imageInfo.image,
      "--replica-timeout",
      String(replicaTimeout),
      "--replica-retry-limit",
      "0",
      "--parallelism",
      "1",
      "--polling-interval",
      String(pollingInterval),
      "--min-executions",
      "0",
      "--max-executions",
      String(maxExecutions),
      "--scale-rule-name",
      "application-queue",
      "--scale-rule-type",
      "azure-queue",
      "--scale-rule-metadata",
      `accountName=${storageAccount}`,
      `queueName=${applicationQueue}`,
      "queueLength=1",
      "cloud=AzurePublicCloud",
      "--scale-rule-auth",
      "connection=storage-connection",
      "--replace-env-vars",
      ...envVars,
      "--output",
      "none",
    ]);
  }
}

async function temporarySqlFirewall<T>(
  outputs: TerraformOutputs,
  action: () => Promise<T>,
): Promise<T> {
  const response = await fetch("https://api.ipify.org?format=json", {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new Error(`Could not determine deployment client's public IP (${response.status})`);
  const body = (await response.json()) as { ip?: string };
  const ip = body.ip?.trim();
  if (!ip || !/^[0-9a-fA-F:.]+$/.test(ip))
    throw new Error("Could not determine a valid deployment client public IP");
  const resourceGroup = output(outputs, "resource_group_name");
  const server = output(outputs, "sql_server_name");
  const rule = `deploy-${Date.now()}`.slice(0, 128);
  run("az", [
    "sql",
    "server",
    "firewall-rule",
    "create",
    "--resource-group",
    resourceGroup,
    "--server",
    server,
    "--name",
    rule,
    "--start-ip-address",
    ip,
    "--end-ip-address",
    ip,
    "--output",
    "none",
  ]);
  try {
    return await action();
  } finally {
    run(
      "az",
      [
        "sql",
        "server",
        "firewall-rule",
        "delete",
        "--resource-group",
        resourceGroup,
        "--server",
        server,
        "--name",
        rule,
        "--output",
        "none",
      ],
      { quiet: true },
    );
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  loadEnvFile(resolve(options.envFile));
  ensurePublicBuildEnv();

  for (const command of ["node", "npm", "git", "az", "docker", "terraform"]) {
    if (!commandExists(command))
      throw new Error(`Required command is not installed or not on PATH: ${command}`);
  }

  run("az", ["account", "show", "--output", "none"], { quiet: true });
  ensureContainerAppExtension();
  ensureAzureProviders();

  // Bootstrap/runtime secrets are supplied through the deployment environment.
  for (const name of [
    "APP_NAME",
    "APP_TAGLINE",
    "APP_SLUG",
    "OWNER_GOOGLE_EMAIL",
    "SESSION_SECRET",
    "DATA_ENCRYPTION_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "AGENTORBIT_BASE_URL",
    "AGENTORBIT_API_KEY",
    "AGENTORBIT_MODEL",
    "AZURE_LOCATION",
    "AZURE_SQL_ADMIN_LOGIN",
  ])
    required(name);

  if (!options.skipQualityGates) {
    run("npm", ["run", "contract"]);
    run("npm", ["run", "lint"]);
    run("npm", ["run", "typecheck"]);
    run("npm", ["test"]);
  }
  run("npm", ["run", "build"]);
  ensureDatabaseMigrationExists();

  run("terraform", ["-chdir=infra/terraform", "init", "-input=false"]);
  run("terraform", ["-chdir=infra/terraform", "validate"]);
  run("terraform", [
    "-chdir=infra/terraform",
    "plan",
    "-input=false",
    ...tfArgs(options),
    ...(options.dryRun ? [] : ["-out=.deploy.tfplan"]),
  ]);
  if (options.dryRun) {
    console.log(
      "\nDry run complete: quality gates, builds, Terraform validation and Terraform plan succeeded. No Azure resources were changed.",
    );
    return;
  }
  run("terraform", [
    "-chdir=infra/terraform",
    "apply",
    "-input=false",
    "-auto-approve",
    ".deploy.tfplan",
  ]);
  const outputs = terraformOutputs();

  process.env.DATABASE_URL = output(outputs, "database_url");
  await temporarySqlFirewall(outputs, async () => {
    run("npm", ["run", "db:migrate"]);
  });

  const imageInfo = buildAndPushWorker();
  configureWorkerJob(outputs, imageInfo);
  configureStaticWebApp(outputs);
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
    run("npx", [
      "swa",
      "deploy",
      "apps/web/out",
      "--api-location",
      apiDirectory,
      "--api-language",
      "node",
      "--api-version",
      "22",
      "--deployment-token",
      deploymentToken,
      "--env",
      "production",
    ]);
  } finally {
    rmSync(apiDirectory, { recursive: true, force: true });
  }

  const hostname = output(outputs, "static_web_app_hostname");
  const customDomain = process.env.AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN?.trim();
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
  console.log(`Google OAuth redirect URI: https://${canonicalHostname}/api/auth/google/callback`);
}

main().catch((error) => {
  console.error(`\nDeployment failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
